import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { signToken, verifyToken, withAuthCookies } from "@/lib/auth";

export async function POST() {
  const rtoken = (await cookies()).get("rtoken")?.value;
  const payload = verifyToken(rtoken, "refresh");

  if (!payload) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const token = signToken({ sub: payload.sub, name: payload.name }, "access");
  return withAuthCookies(NextResponse.json({ token }), token);
}
