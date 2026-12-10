import { NextResponse } from "next/server";
import { signToken, withAuthCookies } from "@/lib/auth";
import { findUserByName } from "@/models/user.model";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const name = body?.name;
  const password = body?.password;

  if (typeof name !== "string" || typeof password !== "string") {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const user = findUserByName(name);
  if (!user || user.password !== password) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const token = signToken({ sub: user.id, name: user.name }, "access");
  const rtoken = signToken({ sub: user.id, name: user.name }, "refresh");

  return withAuthCookies(
    NextResponse.json({ token, rtoken }),
    token,
    rtoken,
  );
}
