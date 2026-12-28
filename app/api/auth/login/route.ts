// app/api/auth/login/route.ts
// Redirige le navigateur vers la page de connexion Steam OpenID.

import { NextResponse, type NextRequest } from "next/server";
import { appUrl, isHttpsApp } from "@/lib/appUrl";
import {
  buildSteamLoginUrl,
  createLoginState,
  LOGIN_STATE_COOKIE,
  LOGIN_STATE_MAX_AGE,
} from "@/lib/steam/steamProvider";

export async function GET(request: NextRequest) {
  // Steam renverra vers l'URL publique : si on est arrivé par un alias
  // (127.0.0.1 au lieu de localhost), le cookie doit y être posé.
  const loginUrl = appUrl("/api/auth/login");
  if (request.headers.get("host") !== loginUrl.host) {
    return NextResponse.redirect(loginUrl);
  }

  const state = createLoginState();
  const response = NextResponse.redirect(buildSteamLoginUrl(state));
  response.cookies.set(LOGIN_STATE_COOKIE, state, {
    httpOnly: true,
    secure: isHttpsApp(),
    sameSite: "lax",
    path: "/api/auth",
    maxAge: LOGIN_STATE_MAX_AGE,
  });
  return response;
}
