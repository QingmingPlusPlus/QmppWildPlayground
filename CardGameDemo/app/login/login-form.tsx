"use client";

import { useActionState } from "react";
import { login } from "../auth-actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, { username: "" });

  return (
    <form action={action} className="login-form">
      <label>
        用户名
        <input name="username" autoComplete="username" defaultValue={state.username} maxLength={64} required />
      </label>
      <label>
        密码
        <input name="password" type="password" autoComplete="current-password" maxLength={256} required />
      </label>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>{pending ? "登录中…" : "登录"}</button>
    </form>
  );
}
