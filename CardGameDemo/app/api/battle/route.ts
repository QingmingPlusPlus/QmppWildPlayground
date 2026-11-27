import { getCurrentUsername } from "../../../lib/auth";
import { isPlayer, type BattleCommand } from "../../../lib/battle";
import { getBattle, updateBattle } from "../../../lib/battle-room";

export const runtime = "nodejs";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function parseCommand(value: unknown): BattleCommand | null {
  if (!value || typeof value !== "object") return null;
  const { kind, round, player, card, zone, count } = value as Record<string, unknown>;
  if (kind === "join") return { kind };
  if (typeof round !== "number" || !Number.isSafeInteger(round) || round < 1) return null;

  switch (kind) {
    case "choose-first":
      return isPlayer(player) ? { kind, round, player } : null;
    case "place":
      return typeof card === "number" && Number.isInteger(card) && (zone === "active" || zone === "bench")
        ? { kind, round, card, zone }
        : null;
    case "take-back":
      return typeof card === "number" && Number.isInteger(card) ? { kind, round, card } : null;
    case "draw-bonus":
      return typeof count === "number" && Number.isInteger(count) ? { kind, round, count } : null;
    case "confirm":
    case "replay":
      return { kind, round };
    default:
      return null;
  }
}

export async function GET() {
  const username = await getCurrentUsername();
  if (!isPlayer(username)) return reply({ error: "请使用测试账号登录。" }, username ? 403 : 401);
  return reply({ battle: getBattle(username) });
}

export async function POST(request: Request) {
  const username = await getCurrentUsername();
  if (!isPlayer(username)) return reply({ error: "请使用测试账号登录。" }, username ? 403 : 401);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return reply({ error: "请求格式无效。" }, 415);
  }

  const command = parseCommand(await request.json().catch(() => null));
  if (!command) return reply({ error: "对战操作无效。" }, 400);
  const { battle, accepted } = updateBattle(username, command);
  return accepted
    ? reply({ battle })
    : reply({ battle, error: "当前无法执行该操作。" }, 409);
}
