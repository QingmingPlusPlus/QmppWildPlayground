import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUsername } from "../../lib/auth";
import { isPlayer } from "../../lib/battle";
import { BattleRoom } from "./battle-room";
import "./battle.css";

export const metadata: Metadata = { title: "PTCG 对战房间" };

export default async function BattlePage() {
  const username = await getCurrentUsername();
  if (!username) redirect("/login");
  if (!isPlayer(username)) redirect("/");

  return (
    <main className="battle-page">
      <header className="battle-header">
        <h1>PTCG 对战房间</h1>
        <Link href="/">返回首页</Link>
      </header>
      <BattleRoom />
    </main>
  );
}
