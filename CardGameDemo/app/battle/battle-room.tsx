"use client";

import { useEffect, useReducer, useState, type FormEvent, type ReactNode } from "react";
import type { BattleAction, BattleCommand, BattleView, SeatView } from "../../lib/battle";

type BattleReply = { battle?: BattleView; error?: string };

async function requestBattle(command?: BattleCommand, signal?: AbortSignal): Promise<BattleReply> {
  const response = command
    ? await fetch("/api/battle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(command),
      signal,
    })
    : await fetch("/api/battle", { cache: "no-store", signal });

  if (response.status === 401) window.location.replace("/login");
  return response.json();
}

function CardFace({ card }: { card: SeatView["active"] }) {
  if (card === null) return <span className="battle-card card-slot" aria-hidden="true" />;
  if (card === "hidden") return <span className="battle-card card-back" aria-hidden="true" />;
  return <span className="battle-card card-id">{card}</span>;
}

function CardZone({ label, accessibleLabel = label, children }: {
  label: string; accessibleLabel?: string; children: ReactNode;
}) {
  return (
    <div className="card-zone" role="group" aria-label={accessibleLabel}>
      <span className="zone-label" aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

function PlayArea({
  seat, own, first, playable = [], returnable = [], selected, pending, onSelect, onTakeBack,
}: {
  seat: SeatView;
  own?: boolean;
  first: boolean;
  playable?: number[];
  returnable?: number[];
  selected?: number;
  pending?: boolean;
  onSelect?: (card: number) => void;
  onTakeBack?: (card: number) => void;
}) {
  const name = own ? `我方 · ${seat.player}` : `对手 · ${seat.player}`;

  function fieldCard(card: SeatView["active"]) {
    return typeof card === "number" && returnable.includes(card) ? (
      <button className="battle-card card-id" type="button" aria-label={`将 ${card} 收回手牌`}
        disabled={pending} onClick={() => onTakeBack?.(card)}>
        {card}
      </button>
    ) : <CardFace card={card} />;
  }

  return (
    <section className={`battle-seat ${own ? "seat-self" : "seat-opponent"}`} aria-label={name}>
      <div className="seat-heading">
        <p>{name}</p>
        {!seat.joined && <span>未入座</span>}
        {first && <span className="first-player">先攻</span>}
      </div>

      <div className="seat-zones">
        <CardZone label={`奖赏卡 · ${seat.prizeCount}`}>
          <div className="prize-grid">
            {Array.from({ length: 6 }, (_, index) => (
              <CardFace key={index} card={index < seat.prizeCount ? "hidden" : null} />
            ))}
          </div>
        </CardZone>

        <div className="field-zones">
          <CardZone label="战斗区" accessibleLabel={seat.active === null ? "战斗区 · 空" :
            seat.active === "hidden" ? "战斗区 · 盖放 1 张" : "战斗区"}>
            {fieldCard(seat.active)}
          </CardZone>
          <CardZone label={`备战区 · ${seat.bench.length}/5`}>
            <div className="card-row">
              {Array.from({ length: 5 }, (_, index) => (
                <div className="bench-slot" key={index}>{fieldCard(seat.bench[index] ?? null)}</div>
              ))}
            </div>
          </CardZone>
        </div>

        <div className="deck-zones">
          <CardZone label={`牌库 · ${seat.deckCount}`}>
            <span className={seat.deckCount > 1 ? "card-stack" : undefined}>
              <CardFace card={seat.deckCount ? "hidden" : null} />
            </span>
          </CardZone>
          <CardZone label="弃牌区"><CardFace card={null} /></CardZone>
        </div>
      </div>

      <div className="hand-zone">
        <CardZone label={`手牌 · ${seat.hand.length}`}>
          <div className="card-row">
            {seat.hand.map((card, index) => typeof card === "number" && playable.includes(card) ? (
              <button className="battle-card card-id" key={card} type="button" disabled={pending}
                aria-label={`选择基础宝可梦 ${card}`} aria-pressed={selected === card}
                onClick={() => onSelect?.(card)}>
                {card}
              </button>
            ) : <CardFace key={card === "hidden" ? `hidden-${index}` : card} card={card} />)}
          </div>
        </CardZone>
      </div>
    </section>
  );
}

function phaseStatus(battle: BattleView) {
  const me = battle.self.player;
  switch (battle.phase) {
    case "waiting": return "等待另一位玩家入座";
    case "order": return battle.coinWinner === me ? "你赢得掷硬币，请选择先攻方" : "等待对手选择先攻方";
    case "setup":
      if (battle.redealing) return "手牌无基础宝可梦，待对手确认后重抽";
      if (battle.self.prizeCount) return "摆放已确认，等待对手";
      return battle.self.active === null ? "从手牌选择战斗宝可梦" : "可添加备战宝可梦或确认摆放";
    case "bonus-draw": return battle.bonusPlayer === me ? "选择重抽补牌张数" : "等待对手领取重抽补牌";
    case "bonus-bench": return battle.bonusPlayer === me ? "可将补抽的基础宝可梦放入备战区" : "等待对手确认补牌摆放";
    case "ready": return "开局准备完成";
  }
}

export function BattleRoom() {
  const [battle, receive] = useReducer(
    (current: BattleView | null, next: BattleView) => !current || current.revision < next.revision ? next : current,
    null,
  );
  const [selection, select] = useState<{ round: number; card: number } | null>(null);
  const [connectionError, setConnectionError] = useState(false);
  const [actionError, setActionError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let joined = false;
    let timer: ReturnType<typeof setTimeout>;

    async function sync() {
      try {
        const result = await requestBattle(joined ? undefined : { kind: "join" }, controller.signal);
        if (!result.battle || result.error) throw new Error("Room unavailable");
        receive(result.battle);
        joined = true;
        setConnectionError(false);
      } catch {
        if (!controller.signal.aborted) setConnectionError(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(sync, 1000);
      }
    }

    void sync();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  if (!battle) {
    return <p role="status">{connectionError ? "连接中断，正在重连…" : "正在进入房间…"}</p>;
  }

  const { phase, self, opponent, round } = battle;
  const selected = selection?.round === round && battle.playable.includes(selection.card) ? selection.card : undefined;
  const placing = (phase === "setup" && battle.canPlaceActive) ||
    (phase === "bonus-bench" && battle.bonusPlayer === self.player);

  async function act(action: BattleAction) {
    setPending(true);
    setActionError("");
    try {
      const result = await requestBattle({ ...action, round });
      if (result.battle) receive(result.battle);
      if (result.error || !result.battle) {
        setActionError(result.error ?? "操作未完成，请重试。");
      } else if (action.kind === "place") {
        select(null);
      }
    } catch {
      setActionError("操作未完成，请重试。");
    } finally {
      setPending(false);
    }
  }

  function drawBonus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = Number(new FormData(event.currentTarget).get("count"));
    void act({ kind: "draw-bonus", count });
  }

  return (
    <>
      <div className="battle-status">
        <span>第 {round} 局</span>
        <p role="status">{connectionError ? "连接中断，正在重连…" : phaseStatus(battle)}</p>
      </div>
      <div className="battle-table">
        <PlayArea seat={opponent} first={battle.first === opponent.player} />
        <PlayArea seat={self} own first={battle.first === self.player} playable={battle.playable}
          returnable={battle.returnable} selected={selected} pending={pending}
          onSelect={(card) => select(card === selected ? null : { round, card })}
          onTakeBack={(card) => void act({ kind: "take-back", card })} />
      </div>

      <div className="battle-controls">
        {phase === "order" && battle.coinWinner === self.player && (
          <>
            <button type="button" disabled={pending} onClick={() => act({ kind: "choose-first", player: self.player })}>我方先攻</button>
            <button type="button" disabled={pending} onClick={() => act({ kind: "choose-first", player: opponent.player })}>对手先攻</button>
          </>
        )}
        {placing && (
          <>
            {battle.canPlaceActive && (
              <button type="button" disabled={pending || selected === undefined}
                onClick={() => { if (selected !== undefined) void act({ kind: "place", card: selected, zone: "active" }); }}>
                放入战斗区
              </button>
            )}
            <button type="button" disabled={pending || selected === undefined || self.active === null || self.bench.length >= 5}
              onClick={() => { if (selected !== undefined) void act({ kind: "place", card: selected, zone: "bench" }); }}>
              放入备战区
            </button>
            <button className="primary-action" type="button" disabled={pending || !battle.canConfirm}
              onClick={() => act({ kind: "confirm" })}>确认摆放</button>
          </>
        )}
        {phase === "bonus-draw" && battle.bonusPlayer === self.player && (
          <form onSubmit={drawBonus}>
            <label>
              补牌张数
              <select name="count" defaultValue={battle.bonusCount} disabled={pending}>
                {Array.from({ length: battle.bonusCount + 1 }, (_, count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
            <button className="primary-action" type="submit" disabled={pending}>确认补牌</button>
          </form>
        )}
        {phase === "ready" && (
          <button type="button" disabled={pending} onClick={() => act({ kind: "replay" })}>再开一局</button>
        )}
      </div>
      {actionError && <p className="form-error" role="alert">{actionError}</p>}

      {battle.mulligans.length > 0 && (
        <details key={round} className="mulligan-log">
          <summary>重抽公开记录 · {battle.mulligans.length}</summary>
          <ul>
            {battle.mulligans.map(({ player, hand }, index) => (
              <li key={index}>
                <span>{player}</span>
                <div className="card-row">{hand.map((card) => <CardFace key={card} card={card} />)}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
