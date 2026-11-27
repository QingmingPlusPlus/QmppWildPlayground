import "server-only";

import { applyCommand, newBattle, viewBattle, type Battle, type BattleCommand, type Player } from "./battle";
import { withDatabase } from "./db";
import type { DatabaseSync } from "node:sqlite";

function readBattle(database: DatabaseSync): Battle {
  const row = database.prepare("SELECT state FROM battle_room WHERE id = 1").get();
  return row ? JSON.parse(row.state as string) as Battle : newBattle();
}

export function getBattle(player: Player) {
  return withDatabase((database) => viewBattle(readBattle(database), player));
}

export function updateBattle(player: Player, command: BattleCommand) {
  return withDatabase((database) => {
    database.exec("BEGIN IMMEDIATE");
    try {
      const battle = readBattle(database);
      const revision = battle.revision;
      const updated = applyCommand(battle, player, command);
      if (updated && updated.revision !== revision) {
        database.prepare(`
          INSERT INTO battle_room (id, state) VALUES (1, ?)
          ON CONFLICT (id) DO UPDATE SET state = excluded.state
        `).run(JSON.stringify(updated));
      }
      const result = { battle: viewBattle(updated ?? battle, player), accepted: updated !== null };
      database.exec("COMMIT");
      return result;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  });
}
