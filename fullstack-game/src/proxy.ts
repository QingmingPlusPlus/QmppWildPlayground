import { NextResponse, type NextRequest } from "next/server";
import { signToken, verifyToken, withAuthCookies } from "@/lib/auth";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const access = verifyToken(request.cookies.get("token")?.value, "access");
  const refresh = access
    ? null
    : verifyToken(request.cookies.get("rtoken")?.value, "refresh");
  const token = refresh
    ? signToken({ sub: refresh.sub, name: refresh.name }, "access")
    : null;
  const signedIn = Boolean(access || token);

  if (pathname === "/login") {
    if (!signedIn) return NextResponse.next();
    const response = NextResponse.redirect(new URL("/", request.url));
    return token ? withAuthCookies(response, token) : response;
  }

  if (
    pathname === "/api/login" ||
    pathname === "/api/refresh" ||
    pathname === "/api/logout"
  ) {
    return NextResponse.next();
  }

  if (!signedIn) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const response = NextResponse.next();
  return token ? withAuthCookies(response, token) : response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
