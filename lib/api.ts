// lib/api.ts
//
// Contrôles communs à toutes les routes /api : setup, session, quota,
// origine. Centralisés pour qu'une nouvelle route ne puisse pas en
// oublier un.

import { NextResponse } from "next/server";
import { getIronSession, type IronSession } from "iron-session";
import { cookies } from "next/headers";
import { sessionOptions, type SessionData } from "./session.ts";
import { isSetupComplete } from "./localConfig.ts";
import { isAllowedOrigin } from "./appUrl.ts";
import { rateLimit } from "./rateLimit.ts";
import { getOwnedGames, type SteamGame } from "./steam/steamApi.ts";

export async function getSession(): Promise<IronSession<SessionData>> {
  return getIronSession<SessionData>(await cookies(), sessionOptions);
}

export function apiError(
  status: number,
  error: string,
  code?: string,
  headers?: HeadersInit
) {
  return NextResponse.json({ error, ...(code && { code }) }, { status, headers });
}

export function tooManyRequests(retryAfter: number) {
  return apiError(
    429,
    `Trop de requêtes, réessaie dans ${retryAfter} s`,
    "rate_limited",
    { "Retry-After": String(retryAfter) }
  );
}

type UserCheck =
  | { ok: true; session: IronSession<SessionData>; steamid: string }
  | { ok: false; response: NextResponse };

// `bucket` identifie la route, `perMinute` son quota par utilisateur.
export async function requireUser(
  bucket: string,
  perMinute: number
): Promise<UserCheck> {
  if (!isSetupComplete()) {
    return {
      ok: false,
      response: apiError(503, "Setup requis", "setup_required"),
    };
  }
  const session = await getSession();
  if (!session.isLoggedIn || !session.steamid) {
    return { ok: false, response: apiError(401, "Non connecté") };
  }
  const retryAfter = rateLimit(`${bucket}:${session.steamid}`, perMinute);
  if (retryAfter > 0) {
    return { ok: false, response: tooManyRequests(retryAfter) };
  }
  return { ok: true, session, steamid: session.steamid };
}

// Anti-CSRF pour les requêtes qui modifient un état. Les navigateurs
// envoient toujours Origin sur un POST ; son absence vaut refus.
export function rejectCrossOrigin(request: Request): NextResponse | null {
  if (isAllowedOrigin(request.headers.get("origin"))) return null;
  return apiError(403, "Origine non autorisée", "bad_origin");
}

// Bibliothèque de l'utilisateur, ou réponse d'erreur prête à renvoyer.
export async function loadLibrary(
  steamid: string,
  logTag: string
): Promise<
  { ok: true; games: SteamGame[] } | { ok: false; response: NextResponse }
> {
  try {
    return { ok: true, games: await getOwnedGames(steamid) };
  } catch (error) {
    console.error(`[${logTag}] getOwnedGames failed:`, error);
    return {
      ok: false,
      response: apiError(
        502,
        "Bibliothèque inaccessible — profil probablement privé",
        "library_inaccessible"
      ),
    };
  }
}

// Valide un appid venant de l'URL. Number("1e3") ou Number("0x10") sont
// des entiers valides pour JS, d'où la vérification sur le texte.
export function parseAppid(raw: string): number | null {
  return /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
}
