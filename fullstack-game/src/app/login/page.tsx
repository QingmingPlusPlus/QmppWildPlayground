"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function login() {
    setPending(true);

    try {
      const response = await fetch("/api/login", { method: "POST" });
      const ok = await response.json();

      if (ok === true) {
        router.push("/");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      {/* <h1>Login</h1> */}
      <button type="button" onClick={login} disabled={pending} aria-busy={pending}>
        Login
      </button>
    </div>
  );
}
