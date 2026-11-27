import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUsername } from "../../lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "登录 · 卡牌游戏 Demo",
};

export default async function LoginPage() {
  if (await getCurrentUsername()) redirect("/");

  return (
    <main>
      <div className="login-panel">
        <h1>登录卡牌游戏 Demo</h1>
        <LoginForm />
      </div>
    </main>
  );
}
