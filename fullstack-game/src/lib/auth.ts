import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

const SECRET = process.env.JWT_SECRET ?? "dev-secret";

const TTL = {
  access: 60 * 60 * 2,
  refresh: 60 * 60 * 24 * 7,
} as const;

export type TokenType = keyof typeof TTL;

type TokenPayload = {
  sub: number;
  name: string;
  typ: TokenType;
  exp: number;
};

function b64url(value: string) {
  return Buffer.from(value).toString("base64url");
}

export function signToken(
  user: { sub: number; name: string },
  typ: TokenType,
) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(
    JSON.stringify({
      sub: user.sub,
      name: user.name,
      typ,
      exp: Math.floor(Date.now() / 1000) + TTL[typ],
    }),
  );
  const data = `${header}.${body}`;
  const sig = createHmac("sha256", SECRET).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyToken(token: string | undefined, typ: TokenType) {
  if (!token) return null;

  const [header, body, sig] = token.split(".");
  if (!header || !body || !sig) return null;

  const expected = createHmac("sha256", SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");
  const actual = Buffer.from(sig);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString(),
    ) as TokenPayload;
    if (payload.typ !== typ || payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function cookieOptions(typ: TokenType) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: TTL[typ],
    secure: process.env.NODE_ENV === "production",
  };
}

export function withAuthCookies(
  response: NextResponse,
  token: string,
  rtoken?: string,
) {
  response.cookies.set("token", token, cookieOptions("access"));
  if (rtoken) response.cookies.set("rtoken", rtoken, cookieOptions("refresh"));
  return response;
}

export function clearAuthCookies(response: NextResponse) {
  const expired = { ...cookieOptions("access"), maxAge: 0 };
  response.cookies.set("token", "", expired);
  response.cookies.set("rtoken", "", { ...cookieOptions("refresh"), maxAge: 0 });
  return response;
}
