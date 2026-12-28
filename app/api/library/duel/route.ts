// app/api/library/duel/route.ts
//
// Tire DEUX jeux au hasard pour permettre à l'utilisateur de choisir.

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

  const library = await loadLibrary(user.steamid, "duel");
  if (!library.ok) return library.response;

  const filters = parseFiltersFromQuery(request.nextUrl.searchParams);
  const pool = applyPreFilters(library.games, filters);
  if (pool.length < 2) {
    return apiError(
      404,
      "Pas assez de jeux pour un duel avec ces filtres",
      "no_match"
    );
  }

  const first = await drawOne(pool, filters);
  if (!first) return apiError(404, "Aucun jeu trouvé", "no_match");

  const second = await drawOne(
    pool,
    filters,
    new Set([first.drawn.game.appid])
  );
  if (!second) {
    return apiError(404, "Un seul jeu trouvé pour le duel", "no_match");
  }

  const contenders = await Promise.all(
    [first.drawn, second.drawn].map(async (drawn) => ({
      ...drawn,
      achievements: await getPlayerAchievements(
        user.steamid,
        drawn.game.appid
      ).catch(() => null),
    }))
  );

  return NextResponse.json({
    contenders,
    notice: first.notice ?? second.notice,
    totalGames: library.games.length,
    poolSize: pool.length,
  });
}
