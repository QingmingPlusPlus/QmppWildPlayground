import { randomInt, randomUUID } from 'node:crypto';
import { transaction } from './database.js';
import { HttpError } from './http-error.js';

const deckSize = 60;
const handSize = 7;
const prizeSize = 6;
const queueDuration = 2 * 60 * 1_000;

function serializeDeck(cardIds) {
  if (!Array.isArray(cardIds) || cardIds.length !== deckSize ||
      !cardIds.every((id) => Number.isSafeInteger(id) && id > 0)) {
    throw new HttpError(400, 'invalid_deck', 'Provide exactly 60 positive integer card IDs.');
  }
  return JSON.stringify([...cardIds].sort((a, b) => a - b));
}

function deal(submittedCards) {
  const deck = JSON.parse(submittedCards);
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1);
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  const hand = deck.splice(0, handSize);
  const prizes = deck.splice(0, prizeSize);
  return JSON.stringify({ hand, prizes, deck });
}

function playerView(player, revealHand) {
  const opening = JSON.parse(player.opening_cards);
  const view = {
    id: player.user_id,
    username: player.username,
    deckSubmitted: player.submitted_cards !== null,
    handCount: opening?.hand.length ?? null,
    prizeCount: opening?.prizes.length ?? null,
    deckCount: opening?.deck.length ?? null,
  };
  if (revealHand) {
    view.hand = opening?.hand ?? null;
  }
  return view;
}

export function createGame(db) {
  const findActiveMatch = db.prepare('SELECT match_id FROM match_players WHERE user_id = ? AND active = 1');
  const findQueued = db.prepare('SELECT expires_at FROM lobby_queue WHERE user_id = ? AND expires_at > ?');
  const findOpponent = db.prepare('SELECT user_id FROM lobby_queue WHERE user_id != ? ORDER BY queued_at, user_id LIMIT 1');
  const removeExpired = db.prepare('DELETE FROM lobby_queue WHERE expires_at <= ?');
  const removeQueued = db.prepare('DELETE FROM lobby_queue WHERE user_id = ?');
  const enqueue = db.prepare(`
    INSERT INTO lobby_queue (user_id, queued_at, expires_at) VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET expires_at = excluded.expires_at
  `);
  const createMatch = db.prepare("INSERT INTO matches (id, status) VALUES (?, 'deck_selection')");
  const addPlayer = db.prepare('INSERT INTO match_players (match_id, user_id) VALUES (?, ?)');
  const findMatch = db.prepare('SELECT id, status, first_player_id, closed_by_id FROM matches WHERE id = ?');
  const findPlayers = db.prepare(`
    SELECT match_players.user_id, match_players.submitted_cards, match_players.opening_cards, users.username
    FROM match_players JOIN users ON users.id = match_players.user_id
    WHERE match_players.match_id = ?
  `);
  const saveDeck = db.prepare('UPDATE match_players SET submitted_cards = ? WHERE match_id = ? AND user_id = ?');
  const saveOpening = db.prepare('UPDATE match_players SET opening_cards = ? WHERE match_id = ? AND user_id = ?');
  const startMatch = db.prepare("UPDATE matches SET status = 'started', first_player_id = ? WHERE id = ?");
  const closeMatch = db.prepare("UPDATE matches SET status = 'closed', closed_by_id = ? WHERE id = ?");
  const releasePlayers = db.prepare('UPDATE match_players SET active = 0 WHERE match_id = ?');

  function getLobby(userId) {
    const activeMatch = findActiveMatch.get(userId);
    if (activeMatch) {
      return { status: 'in_match', matchId: activeMatch.match_id, queueExpiresAt: null };
    }
    const queued = findQueued.get(userId, Date.now());
    return { status: queued ? 'queued' : 'idle', matchId: null, queueExpiresAt: queued?.expires_at ?? null };
  }

  function joinQueue(userId) {
    return transaction(db, () => {
      if (findActiveMatch.get(userId)) {
        return [];
      }

      const now = Date.now();
      removeExpired.run(now);
      const opponent = findOpponent.get(userId);
      if (!opponent) {
        enqueue.run(userId, now, now + queueDuration);
        return [userId];
      }

      const matchId = randomUUID();
      createMatch.run(matchId);
      const userIds = [opponent.user_id, userId];
      for (const id of userIds) {
        addPlayer.run(matchId, id);
        removeQueued.run(id);
      }
      return userIds;
    });
  }

  function matchForPlayer(matchId, userId) {
    const match = findMatch.get(matchId);
    const players = findPlayers.all(matchId);
    const you = players.find((player) => player.user_id === userId);
    if (!match || !you) {
      throw new HttpError(404, 'match_not_found', 'Match not found.');
    }
    const opponent = players.find((player) => player.user_id !== userId);
    return { match, you, opponent };
  }

  function getMatch(matchId, userId) {
    const { match, you, opponent } = matchForPlayer(matchId, userId);
    return {
      id: match.id,
      status: match.status,
      firstPlayerId: match.first_player_id,
      closedById: match.closed_by_id,
      you: playerView(you, true),
      opponent: playerView(opponent, false),
    };
  }

  function submitDeck(matchId, userId, cardIds) {
    return transaction(db, () => {
      const { match, you, opponent } = matchForPlayer(matchId, userId);
      if (match.status === 'closed') {
        throw new HttpError(409, 'match_closed', 'This match is closed.');
      }

      const submittedCards = serializeDeck(cardIds);
      if (you.submitted_cards === submittedCards) {
        return [];
      }
      if (you.submitted_cards !== null) {
        throw new HttpError(409, 'deck_already_submitted', 'The submitted deck is locked.');
      }

      saveDeck.run(submittedCards, matchId, userId);
      if (opponent.submitted_cards !== null) {
        saveOpening.run(deal(opponent.submitted_cards), matchId, opponent.user_id);
        saveOpening.run(deal(submittedCards), matchId, userId);
        startMatch.run(randomInt(2) === 0 ? opponent.user_id : userId, matchId);
      }
      return [userId, opponent.user_id];
    });
  }

  function leaveMatch(matchId, userId) {
    return transaction(db, () => {
      const { match, opponent } = matchForPlayer(matchId, userId);
      if (match.status === 'closed') {
        return [];
      }
      closeMatch.run(userId, matchId);
      releasePlayers.run(matchId);
      return [userId, opponent.user_id];
    });
  }

  function getSnapshot(userId) {
    const lobby = getLobby(userId);
    return { lobby, match: lobby.matchId ? getMatch(lobby.matchId, userId) : null };
  }

  return {
    getLobby,
    joinQueue,
    cancelQueue: (userId) => removeQueued.run(userId),
    getMatch,
    submitDeck,
    leaveMatch,
    getSnapshot,
  };
}
