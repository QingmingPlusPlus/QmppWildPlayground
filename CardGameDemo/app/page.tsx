import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUsername } from "../lib/auth";
import { isPlayer } from "../lib/battle";
import { logout } from "./auth-actions";

export default async function Home() {
  const username = await getCurrentUsername();
  if (!username) redirect("/login");

  return (
    <main>
      <div className="home-content">
        <h1>卡牌游戏 Demo</h1>
        <p className="account-name">{username}</p>
        {isPlayer(username) && <Link className="room-link" href="/battle">进入 PTCG 对战房间</Link>}
        <form action={logout}>
          <button type="submit">退出登录</button>
        </form>
      </div>
    </main>
  );
}
