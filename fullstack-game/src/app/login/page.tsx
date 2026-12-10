"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export default function LoginPage() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");

    const form = new FormData(event.currentTarget);

    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          password: form.get("password"),
        }),
      });

      if (!response.ok) {
        setError("Login failed");
        return;
      }

      router.push("/");
    } catch {
      setError("Login failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={login}
      className="mx-auto flex w-full max-w-xs flex-col gap-4 px-6 py-16"
    >
      <label className="flex flex-col gap-1 text-sm" htmlFor="name">
        Name
        <input
          id="name"
          name="name"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          className="rounded-md border border-current/20 bg-transparent px-3 py-2 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm" htmlFor="password">
        Password
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="rounded-md border border-current/20 bg-transparent px-3 py-2 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="rounded-md border border-current/20 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
      >
        Login
      </button>
      {error ? (
        <p role="alert" className="text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}
