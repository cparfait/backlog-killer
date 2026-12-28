// app/api/library/game/[appid]/route.ts
//
// Renvoie la fiche complète (Steam Store + HLTB + OpenCritic) d'un
// jeu donné par son appid, à condition qu'il appartienne bien à la
// bibliothèque de l'utilisateur connecté.

import { NextResponse } from "next/server";
import { apiError, loadLibrary, parseAppid, requireUser } from "@/lib/api";
import { getGameDetails, getPlayerAchievements } from "@/lib/steam/steamApi";
import { enrichGame } from "@/lib/steam/drawGame";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ appid: string }> }
) {
  const user = await requireUser("game", 60);
  if (!user.ok) return user.response;

  const appid = parseAppid((await params).appid);
  if (appid === null) return apiError(400, "appid invalide");

  const library = await loadLibrary(user.steamid, "game");
  if (!library.ok) return library.response;

  const owned = library.games.find((g) => g.appid === appid);
  if (!owned) return apiError(404, "Jeu non trouvé dans ta bibliothèque");

  let details;
  try {
    details = await getGameDetails(appid, owned.playtime_forever);
  } catch (error) {
    console.error("[game] getGameDetails failed:", error);
    return apiError(502, "Détails introuvables sur le Steam Store");
  }

  const [drawn, achievements] = await Promise.all([
    enrichGame(details),
    getPlayerAchievements(user.steamid, appid).catch(() => null),
  ]);

  return NextResponse.json({
    ...drawn,
    achievements,
    totalGames: library.games.length,
    poolSize: library.games.length,
  });
}
