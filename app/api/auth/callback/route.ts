// app/api/auth/callback/route.ts
//
// Steam redirige l'utilisateur ici avec une assertion OpenID signée.
// On vérifie l'assertion auprès de Steam, on récupère le profil,
// puis on crée une session cookie chiffrée.

import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/api";
import { appUrl } from "@/lib/appUrl";
import {
  LOGIN_STATE_COOKIE,
  verifySteamAssertion,
} from "@/lib/steam/steamProvider";
import { getSteamApiKey } from "@/lib/localConfig";
import { getSteamProfile } from "@/lib/steam/steamApi";

// Redirige en supprimant le state : il ne sert qu'une fois.
function finish(path: string) {
  const response = NextResponse.redirect(appUrl(path));
  response.cookies.set(LOGIN_STATE_COOKIE, "", {
    path: "/api/auth",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: NextRequest) {
  let steamId: string | null;
  try {
    steamId = await verifySteamAssertion(
      request.nextUrl.searchParams,
      request.cookies.get(LOGIN_STATE_COOKIE)?.value
    );
  } catch (e) {
    console.error("[steam-auth] verification error:", e);
    return finish("/?error=auth");
  }

  if (!steamId) {
    return finish("/?error=auth");
  }

  // Si la clé API n'est pas configurée, on envoie au setup
  if (!getSteamApiKey()) {
    return finish("/setup");
  }

  let profile = null;
  try {
    profile = await getSteamProfile(steamId);
  } catch (e) {
    console.error("[steam-auth] profile fetch failed:", e);
  }

  if (!profile?.personaname) {
    console.warn(
      "[steam-auth] profil Steam vide pour",
      steamId,
      "— vérifie la clé API et la confidentialité du profil."
    );
  }

  const session = await getSession();
  session.steamid = steamId;
  session.name = profile?.personaname || "";
  session.avatar = profile?.avatarfull || "";
  session.profileurl = profile?.profileurl || "";
  session.isLoggedIn = true;
  await session.save();

  return finish("/onboarding");
}
