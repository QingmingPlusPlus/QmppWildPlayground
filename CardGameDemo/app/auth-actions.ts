"use server";

import { redirect } from "next/navigation";
import { signIn, signOut } from "../lib/auth";

type LoginState = {
  username: string;
  error?: string;
};

export async function login(_state: LoginState, formData: FormData): Promise<LoginState> {
  const submittedUsername = formData.get("username");
  const username = typeof submittedUsername === "string" ? submittedUsername.trim() : "";
  const password = formData.get("password");

  if (
    username.length > 0 && username.length <= 64 &&
    typeof password === "string" && password.length > 0 && password.length <= 256 &&
    await signIn(username, password)
  ) {
    redirect("/");
  }

  return { username: username.slice(0, 64), error: "用户名或密码错误。" };
}

export async function logout() {
  await signOut();
  redirect("/login");
}
