import { redirect } from "next/navigation";
import { getCurrentUsername } from "../lib/auth";
import { logout } from "./auth-actions";

export default async function Home() {
  const username = await getCurrentUsername();
  if (!username) redirect("/login");

  return (
    <main>
      <div className="home-content">
        <h1>卡牌游戏 Demo</h1>
        <p className="account-name">{username}</p>
        <form action={logout}>
          <button type="submit">退出登录</button>
        </form>
      </div>
    </main>
  );
}
