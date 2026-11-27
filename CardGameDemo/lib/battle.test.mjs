import assert from "node:assert/strict";
import test from "node:test";
import { applyCommand, newBattle, players, viewBattle } from "./battle.ts";

function act(battle, player, kind, fields = {}) {
  const updated = applyCommand(battle, player, { kind, round: battle.round, ...fields });
  assert.ok(updated, `${player}: ${kind}`);
  return updated;
}

function setOpeningHand(battle, player, hand) {
  const seat = battle.seats[player];
  seat.hand = hand;
  seat.deck = seat.deck.filter((card) => !hand.includes(card));
}

function assertDecksIntact(battle) {
  for (const [index, player] of players.entries()) {
    const { deck, prizes, hand, bench, active } = battle.seats[player];
    const cards = [...deck, ...prizes, ...hand, ...bench, ...(active === null ? [] : [active])];
    assert.deepEqual(cards.sort((a, b) => a - b), Array.from({ length: 60 }, (_, i) => (index + 1) * 100 + i + 1));
  }
}

test("two distinct seats start one deal with a private seven-card hand for each player", () => {
  const battle = newBattle();
  act(battle, "test2", "join");
  act(battle, "test2", "join");
  assert.equal(battle.revision, 1);
  assert.equal(battle.phase, "waiting");
  act(battle, "test1", "join");
  assert.equal(battle.phase, "order");
  act(battle, battle.coinWinner, "choose-first", { player: "test2" });

  for (const player of players) {
    const { self, opponent, first } = viewBattle(battle, player);
    assert.equal(first, "test2");
    assert.equal(self.hand.length, 7);
    assert.deepEqual(self.hand, battle.seats[player].hand);
    assert.deepEqual(opponent.hand, Array(7).fill("hidden"));
    assert.equal(self.deckCount, 53);
    assert.deepEqual(Object.keys(self).sort(), ["active", "bench", "deckCount", "hand", "joined", "player", "prizeCount"]);
  }
  assertDecksIntact(battle);
});

test("setup validates placement and conceals field IDs until both players confirm", () => {
  const battle = newBattle(1, 0, true);
  battle.phase = "setup";
  setOpeningHand(battle, "test1", [101, 102, 103, 104, 105, 106, 107]);
  setOpeningHand(battle, "test2", [201, 202, 219, 220, 221, 222, 223]);
  const place = (card, zone) => ({ kind: "place", round: battle.round, card, zone });
  assert.equal(applyCommand(battle, "test2", place(101, "active")), null);
  assert.equal(applyCommand(battle, "test2", place(219, "active")), null);
  assert.equal(applyCommand(battle, "test1", place(101, "bench")), null);

  act(battle, "test1", "place", { card: 101, zone: "active" });
  for (const card of [102, 103, 104, 105, 106]) {
    act(battle, "test1", "place", { card, zone: "bench" });
  }
  assert.equal(applyCommand(battle, "test1", place(107, "bench")), null);
  act(battle, "test1", "confirm");
  assert.equal(viewBattle(battle, "test1").self.prizeCount, 6);
  assert.equal(viewBattle(battle, "test2").opponent.active, "hidden");
  assert.deepEqual(viewBattle(battle, "test2").opponent.bench, Array(5).fill("hidden"));

  act(battle, "test2", "place", { card: 201, zone: "active" });
  act(battle, "test2", "take-back", { card: 201 });
  act(battle, "test2", "place", { card: 202, zone: "active" });
  act(battle, "test2", "confirm");
  assert.equal(battle.phase, "ready");
  assert.equal(viewBattle(battle, "test1").opponent.active, 202);
  assert.deepEqual(viewBattle(battle, "test1").opponent.hand, Array(6).fill("hidden"));
  assert.deepEqual(viewBattle(battle, "test2").opponent.bench, [102, 103, 104, 105, 106]);
  assertDecksIntact(battle);

  const next = act(battle, "test2", "replay");
  assert.equal(next.round, battle.round + 1);
  assert.equal(applyCommand(next, "test2", place(201, "active")), null);
});

test("only disclosed mulligan hands are shared and the opponent may bench a bonus Basic", () => {
  const battle = newBattle(1, 0, true);
  battle.phase = "setup";
  setOpeningHand(battle, "test1", [101, 102, 119, 120, 121, 122, 123]);
  setOpeningHand(battle, "test2", [219, 220, 221, 222, 223, 224, 225]);
  assert.equal(viewBattle(battle, "test2").redealing, true);
  assert.deepEqual(viewBattle(battle, "test1").mulligans, []);

  act(battle, "test1", "place", { card: 101, zone: "active" });
  act(battle, "test1", "confirm");
  const { mulligans } = viewBattle(battle, "test1");
  assert.deepEqual(mulligans[0], { player: "test2", hand: [219, 220, 221, 222, 223, 224, 225] });
  assert.equal(viewBattle(battle, "test2").redealing, false);
  act(battle, "test2", "place", { card: viewBattle(battle, "test2").playable[0], zone: "active" });
  act(battle, "test2", "confirm");
  assert.equal(battle.phase, "bonus-draw");
  assert.equal(battle.bonusCount, Math.min(mulligans.length, 47));
  assert.equal(applyCommand(battle, "test2", { kind: "draw-bonus", round: battle.round, count: 1 }), null);

  act(battle, "test1", "draw-bonus", { count: 1 });
  assert.equal(battle.phase, "bonus-bench");
  assert.deepEqual(viewBattle(battle, "test1").playable, [109]);
  act(battle, "test1", "place", { card: 109, zone: "bench" });
  assert.deepEqual(viewBattle(battle, "test2").opponent.bench, ["hidden"]);
  act(battle, "test1", "confirm");
  assert.deepEqual(viewBattle(battle, "test2").opponent.bench, [109]);
  assertDecksIntact(battle);
});
