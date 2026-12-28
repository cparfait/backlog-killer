// app/api/library/random/route.ts
//
// Tire un jeu au hasard dans la bibliothèque Steam, avec filtres
// optionnels (voir parseFiltersFromQuery) :
//   ?unplayed=1              → uniquement les jeux jamais joués
//   ?maxHours=2              → durée HowLongToBeat <= 2h
//   ?minScore=80             → note presse >= 80
//   ?notPlayedSinceMonths=6  → pas lancé depuis 6 mois
//   ?genres=Action,RPG       → au moins un de ces genres
//   ?decades=2010,2020       → sorti dans ces décennies

import { NextResponse, type NextRequest } from "next/server";
import { apiError, loadLibrary, requireUser } from "@/lib/api";
import { getPlayerAchievements } from "@/lib/steam/steamApi";
import {
  applyPreFilters,
  drawOne,
  parseFiltersFromQuery,
} from "@/lib/steam/drawGame";

export async function GET(request: NextRequest) {
  const user = await requireUser("draw", 30);
  if (!user.ok) return user.response;

  const library = await loadLibrary(user.steamid, "random");
  if (!library.ok) return library.response;

  const filters = parseFiltersFromQuery(request.nextUrl.searchParams);
  const pool = applyPreFilters(library.games, filters);
  if (pool.length === 0) {
    return apiError(404, "Aucun jeu ne correspond aux filtres", "no_match");
  }

  const result = await drawOne(pool, filters);
  if (!result) {
    return apiError(
      404,
      "Aucun jeu trouvé après plusieurs essais",
      "no_match"
    );
  }

  const achievements = await getPlayerAchievements(
    user.steamid,
    result.drawn.game.appid
  ).catch(() => null);

  return NextResponse.json({
    ...result.drawn,
    achievements,
    notice: result.notice,
    totalGames: library.games.length,
    poolSize: pool.length,
  });
}
