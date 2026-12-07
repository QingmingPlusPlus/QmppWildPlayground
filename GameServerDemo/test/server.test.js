import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/database.js';

const frontendOrigin = 'http://localhost:5173';
const password = 'example-password';

async function serve(filename) {
  const db = openDatabase(filename);
  const server = createApp({ db, frontendOrigin }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function request(method, path, { token, body, status = 200 } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, {
      method,
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
    const data = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, `${method} ${path} returned ${JSON.stringify(data)}`);
    return data;
  }

  async function login(username) {
    await request('POST', '/auth/register', { body: { username, password }, status: 201 });
    return request('POST', '/auth/login', { body: { username, password } });
  }

  async function subscribe(token) {
    const response = await fetch(`${base}/events`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/event-stream/);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';

    async function nextState() {
      for (;;) {
        const separator = buffer.indexOf('\n\n');
        if (separator !== -1) {
          const event = buffer.slice(0, separator);
          buffer = buffer.slice(separator + 2);
          const prefix = 'event: state\ndata: ';
          if (event.startsWith(prefix)) return JSON.parse(event.slice(prefix.length));
          continue;
        }
        const { value, done } = await reader.read();
        if (done) return null;
        buffer += value;
      }
    }

    return { nextState, cancel: () => reader.cancel() };
  }

  async function close() {
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
    db.close();
  }

  return { base, db, request, login, subscribe, close };
}

function assertOpening(view, owner, ownDeck, opponent) {
  assert.equal(view.status, 'started');
  assert.equal(view.you.id, owner.id);
  assert.equal(view.opponent.id, opponent.id);
  assert.ok([owner.id, opponent.id].includes(view.firstPlayerId));
  assert.equal(view.you.hand.length, 7);
  assert.ok(view.you.hand.every((id) => ownDeck.includes(id)));
  assert.deepEqual(Object.keys(view.opponent).sort(), [
    'deckCount', 'deckSubmitted', 'handCount', 'id', 'prizeCount', 'username',
  ]);
  for (const player of [view.you, view.opponent]) {
    assert.equal(player.handCount, 7);
    assert.equal(player.prizeCount, 6);
    assert.equal(player.deckCount, 47);
  }
  assert.deepEqual(Object.keys(view.you).sort(), [...Object.keys(view.opponent), 'hand'].sort());
}

test('two accounts match, receive private opening hands and resume after restart', { timeout: 20_000 }, async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'ptcg-server-'));
  const filename = join(folder, 'game.sqlite');
  let server = await serve(filename);
  t.after(async () => {
    await server.close();
    await unlink(filename);
    await rmdir(folder);
  });

  const [alice, bob, outsider] = await Promise.all(['Alice', 'Bob', 'Outside'].map(server.login));
  await server.request('POST', '/auth/register', { body: { username: 'ALICE', password }, status: 409 });
  await server.request('POST', '/auth/login', { body: { username: 'Alice', password: 'wrong-password' }, status: 401 });
  await server.request('GET', '/lobby', { status: 401 });
  const preflight = await fetch(`${server.base}/lobby`, { method: 'OPTIONS', headers: { Origin: frontendOrigin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), frontendOrigin);

  const aliceStream = await server.subscribe(alice.token);
  const bobStream = await server.subscribe(bob.token);
  assert.equal((await aliceStream.nextState()).lobby.status, 'idle');
  assert.equal((await bobStream.nextState()).lobby.status, 'idle');
  assert.equal((await server.request('POST', '/lobby/queue', alice)).status, 'queued');
  assert.equal((await aliceStream.nextState()).lobby.status, 'queued');
  const { matchId } = await server.request('POST', '/lobby/queue', bob);
  const path = `/matches/${matchId}`;
  for (const stream of [aliceStream, bobStream]) {
    const state = await stream.nextState();
    assert.equal(state.lobby.matchId, matchId);
    assert.equal(state.match.status, 'deck_selection');
    assert.equal(state.match.you.hand, null);
  }
  assert.equal((await server.request('POST', '/lobby/queue', alice)).matchId, matchId);
  await server.request('GET', path, { ...outsider, status: 404 });
  await server.request('PUT', `${path}/deck`, { ...outsider, body: { cardIds: [] }, status: 404 });
  await server.request('PUT', `${path}/deck`, { ...bob, body: { cardIds: [1] }, status: 400 });
  await server.request('PUT', `${path}/deck`, { ...bob, body: { cardIds: Array(60).fill('1') }, status: 400 });

  const aliceDeck = Array.from({ length: 60 }, (_, index) => Math.floor(index / 4) + 1);
  const bobDeck = Array.from({ length: 60 }, (_, index) => index + 101);
  const submit = (account, cardIds, status) => server.request('PUT', `${path}/deck`, {
    ...account, body: { cardIds }, status,
  });
  const submissions = await Promise.all([submit(alice, aliceDeck), submit(bob, bobDeck)]);
  assert.deepEqual(submissions.map(({ status }) => status).sort(), ['deck_selection', 'started']);
  for (const stream of [aliceStream, bobStream]) {
    assert.equal((await stream.nextState()).match.status, 'deck_selection');
  }
  const aliceOpening = (await aliceStream.nextState()).match;
  const bobOpening = (await bobStream.nextState()).match;
  assertOpening(aliceOpening, alice.user, aliceDeck, bob.user);
  assertOpening(bobOpening, bob.user, bobDeck, alice.user);
  assert.equal(aliceOpening.firstPlayerId, bobOpening.firstPlayerId);
  assert.deepEqual(await submit(alice, [...aliceDeck].reverse()), aliceOpening);
  await submit(alice, bobDeck, 409);

  await Promise.all([aliceStream.cancel(), bobStream.cancel()]);
  await server.close();
  server = await serve(filename);
  assert.deepEqual(await server.request('GET', path, alice), aliceOpening);
  assert.deepEqual(await server.request('GET', path, bob), bobOpening);
  const reconnected = await server.subscribe(bob.token);
  assert.deepEqual((await reconnected.nextState()).match, bobOpening);

  const closed = await server.request('POST', `${path}/leave`, alice);
  assert.equal(closed.status, 'closed');
  assert.equal(closed.closedById, alice.user.id);
  assert.deepEqual(await reconnected.nextState(), {
    lobby: { status: 'idle', matchId: null, queueExpiresAt: null }, match: null,
  });
  assert.equal((await server.request('GET', path, bob)).status, 'closed');
  await server.request('POST', '/auth/logout', { ...bob, status: 204 });
  assert.equal(await reconnected.nextState(), null);
  await server.request('GET', '/lobby', { ...bob, status: 401 });
});

test('canceled and expired matchmaking entries cannot form a match', { timeout: 10_000 }, async (t) => {
  const server = await serve(':memory:');
  t.after(server.close);
  const [alice, bob] = await Promise.all(['Alice', 'Bob'].map(server.login));

  assert.equal((await server.request('POST', '/lobby/queue', alice)).status, 'queued');
  assert.equal((await server.request('DELETE', '/lobby/queue', alice)).status, 'idle');
  assert.equal((await server.request('POST', '/lobby/queue', bob)).status, 'queued');
  server.db.prepare('UPDATE lobby_queue SET expires_at = ? WHERE user_id = ?').run(Date.now() - 1, bob.user.id);
  assert.equal((await server.request('GET', '/lobby', bob)).status, 'idle');
  assert.equal((await server.request('POST', '/lobby/queue', alice)).status, 'queued');
  assert.equal((await server.request('POST', '/lobby/queue', bob)).status, 'in_match');
});
