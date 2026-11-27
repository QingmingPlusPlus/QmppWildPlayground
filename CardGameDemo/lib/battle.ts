import { randomInt } from "node:crypto";

export type Player = "test1" | "test2";
export const players = ["test1", "test2"] as const;

type Phase = "waiting" | "order" | "setup" | "bonus-draw" | "bonus-bench" | "ready";
type Card = number;
type ShownCard = Card | "hidden";

type PlayerState = {
  joined: boolean;
  deck: Card[];
  hand: Card[];
  active: Card | null;
  bench: Card[];
  prizes: Card[];
};

type Mulligan = { player: Player; hand: Card[] };

export type Battle = {
  round: number;
  revision: number;
  phase: Phase;
  seats: Record<Player, PlayerState>;
  coinWinner: Player | null;
  first: Player | null;
  mulligans: Mulligan[];
  bonusPlayer: Player | null;
  bonusCount: number;
  bonusCards: Card[];
};

export type BattleAction =
  | { kind: "choose-first"; player: Player }
  | { kind: "place"; card: Card; zone: "active" | "bench" }
  | { kind: "take-back"; card: Card }
  | { kind: "draw-bonus"; count: number }
  | { kind: "confirm" }
  | { kind: "replay" };

export type BattleCommand = { kind: "join" } | (BattleAction & { round: number });

export type SeatView = {
  player: Player;
  joined: boolean;
  deckCount: number;
  hand: ShownCard[];
  active: ShownCard | null;
  bench: ShownCard[];
  prizeCount: number;
};

export type BattleView = {
  round: number;
  revision: number;
  phase: Phase;
  self: SeatView;
  opponent: SeatView;
  coinWinner: Player | null;
  first: Player | null;
  mulligans: Mulligan[];
  redealing: boolean;
  bonusPlayer: Player | null;
  bonusCount: number;
  canPlaceActive: boolean;
  playable: Card[];
  returnable: Card[];
  canConfirm: boolean;
};

const openingHandSize = 7;
const prizeCount = 6;
const benchLimit = 5;

export function isPlayer(value: unknown): value is Player {
  return value === "test1" || value === "test2";
}

function otherPlayer(player: Player): Player {
  return player === "test1" ? "test2" : "test1";
}

function makeSeat(player: Player, joined: boolean): PlayerState {
  const offset = player === "test1" ? 100 : 200;
  return {
    joined,
    deck: Array.from({ length: 60 }, (_, index) => offset + index + 1),
    hand: [],
    active: null,
    bench: [],
    prizes: [],
  };
}

export function newBattle(round = 1, revision = 0, bothJoined = false): Battle {
  return {
    round,
    revision,
    phase: bothJoined ? "order" : "waiting",
    seats: { test1: makeSeat("test1", bothJoined), test2: makeSeat("test2", bothJoined) },
    coinWinner: bothJoined ? players[randomInt(players.length)] : null,
    first: null,
    mulligans: [],
    bonusPlayer: null,
    bonusCount: 0,
    bonusCards: [],
  };
}

function isBasic(card: Card) {
  // The first 18 IDs in each demo deck stand in for Basic Pokémon.
  return card % 100 >= 1 && card % 100 <= 18;
}

function shuffle(deck: Card[]) {
  for (let index = deck.length - 1; index > 0; index--) {
    const swap = randomInt(index + 1);
    [deck[index], deck[swap]] = [deck[swap], deck[index]];
  }
}

function needsMulligan(seat: PlayerState) {
  return seat.active === null && !seat.hand.some(isBasic);
}

function redraw(battle: Battle, player: Player) {
  const seat = battle.seats[player];
  battle.mulligans.push({ player, hand: seat.hand });
  seat.deck.push(...seat.hand);
  shuffle(seat.deck);
  seat.hand = seat.deck.splice(0, openingHandSize);
}

function deal(battle: Battle) {
  for (const seat of Object.values(battle.seats)) {
    shuffle(seat.deck);
    seat.hand = seat.deck.splice(0, openingHandSize);
  }
  while (players.every((player) => needsMulligan(battle.seats[player]))) {
    for (const player of players) redraw(battle, player);
  }
  battle.phase = "setup";
}

function finishPlacement(battle: Battle, player: Player) {
  const seat = battle.seats[player];
  seat.prizes = seat.deck.splice(0, prizeCount);

  const opponent = otherPlayer(player);
  const other = battle.seats[opponent];
  while (needsMulligan(other)) redraw(battle, opponent);
  if (!other.prizes.length) return;

  const difference = battle.mulligans.reduce(
    (total, mulligan) => total + (mulligan.player === "test1" ? 1 : -1),
    0,
  );
  if (difference === 0) {
    battle.phase = "ready";
    return;
  }

  const bonusPlayer = difference > 0 ? "test2" : "test1";
  battle.bonusPlayer = bonusPlayer;
  battle.bonusCount = Math.min(Math.abs(difference), battle.seats[bonusPlayer].deck.length);
  battle.phase = "bonus-draw";
}

function placementOptions(battle: Battle, player: Player) {
  const seat = battle.seats[player];
  const initial = battle.phase === "setup" && seat.prizes.length === 0 && !needsMulligan(seat);
  const bonus = battle.phase === "bonus-bench" && battle.bonusPlayer === player;
  const playable = initial ? seat.hand.filter(isBasic) : bonus
    ? seat.hand.filter((card) => isBasic(card) && battle.bonusCards.includes(card))
    : [];
  const returnable = initial
    ? [...(seat.active === null ? [] : [seat.active]), ...seat.bench]
    : bonus ? seat.bench.filter((card) => battle.bonusCards.includes(card)) : [];

  return {
    canPlaceActive: initial,
    playable,
    returnable,
    canConfirm: (initial && seat.active !== null) || bonus,
  };
}

// Returns null for a command that cannot be applied to the current room.
export function applyCommand(battle: Battle, player: Player, command: BattleCommand): Battle | null {
  const seat = battle.seats[player];
  if (command.kind === "join") {
    if (seat.joined) return battle;
    seat.joined = true;
    if (battle.seats[otherPlayer(player)].joined) {
      battle.phase = "order";
      battle.coinWinner = players[randomInt(players.length)];
    }
    battle.revision++;
    return battle;
  }
  if (!seat.joined || command.round !== battle.round) return null;

  switch (command.kind) {
    case "choose-first":
      if (battle.phase !== "order" || battle.coinWinner !== player) return null;
      battle.first = command.player;
      deal(battle);
      break;
    case "place": {
      const options = placementOptions(battle, player);
      if (!options.playable.includes(command.card)) return null;
      if (command.zone === "active") {
        if (!options.canPlaceActive) return null;
        if (seat.active !== null) seat.hand.push(seat.active);
        seat.active = command.card;
      } else {
        if (seat.active === null || seat.bench.length >= benchLimit) return null;
        seat.bench.push(command.card);
      }
      seat.hand.splice(seat.hand.indexOf(command.card), 1);
      break;
    }
    case "take-back":
      if (!placementOptions(battle, player).returnable.includes(command.card)) return null;
      if (seat.active === command.card) {
        seat.active = null;
      } else {
        seat.bench.splice(seat.bench.indexOf(command.card), 1);
      }
      seat.hand.push(command.card);
      break;
    case "confirm":
      if (!placementOptions(battle, player).canConfirm) return null;
      if (battle.phase === "setup") {
        finishPlacement(battle, player);
      } else {
        battle.phase = "ready";
      }
      break;
    case "draw-bonus":
      if (battle.phase !== "bonus-draw" || battle.bonusPlayer !== player ||
        command.count < 0 || command.count > battle.bonusCount) return null;
      battle.bonusCards = seat.deck.splice(0, command.count);
      seat.hand.push(...battle.bonusCards);
      battle.phase = seat.bench.length < benchLimit && battle.bonusCards.some(isBasic)
        ? "bonus-bench"
        : "ready";
      break;
    case "replay":
      if (battle.phase !== "ready") return null;
      return newBattle(battle.round + 1, battle.revision + 1, true);
  }
  battle.revision++;
  return battle;
}

function seatView(battle: Battle, player: Player, own: boolean): SeatView {
  const { joined, deck, hand, active, bench, prizes } = battle.seats[player];
  const publicField = own || battle.phase === "ready";
  return {
    player,
    joined,
    deckCount: joined ? deck.length : 0,
    hand: hand.map((card) => own ? card : "hidden"),
    active: active === null ? null : publicField ? active : "hidden",
    bench: bench.map((card) => publicField ? card : "hidden"),
    prizeCount: prizes.length,
  };
}

export function viewBattle(battle: Battle, player: Player): BattleView {
  return {
    round: battle.round,
    revision: battle.revision,
    phase: battle.phase,
    self: seatView(battle, player, true),
    opponent: seatView(battle, otherPlayer(player), false),
    coinWinner: battle.coinWinner,
    first: battle.first,
    mulligans: battle.mulligans,
    redealing: battle.phase === "setup" && needsMulligan(battle.seats[player]),
    bonusPlayer: battle.bonusPlayer,
    bonusCount: battle.bonusCount,
    ...placementOptions(battle, player),
  };
}
