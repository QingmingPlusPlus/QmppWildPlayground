import { NextResponse } from "next/server";
import { clearAuthCookies } from "@/lib/auth";

export async function POST(request: Request) {
  return clearAuthCookies(
    NextResponse.redirect(new URL("/login", request.url), 303),
  );
}
