// app/api/library/cost/route.ts
//
// Calcule le coût total actuel de la collection Steam : on récupère
// les prix actuels de tous les jeux possédés (en lots de 50) et on
// somme. Les jeux gratuits sont comptés à 0. Les jeux dont le prix
// est introuvable (retirés du store, freeware tiers...) sont comptés
// à part.

import { NextResponse } from "next/server";
import { loadLibrary, requireUser } from "@/lib/api";
import { getStorePrices, sumPrices } from "@/lib/steam/steamApi";

export async function GET() {
  const user = await requireUser("cost", 20);
  if (!user.ok) return user.response;

  const library = await loadLibrary(user.steamid, "cost");
  if (!library.ok) return library.response;

  const prices = await getStorePrices(library.games.map((g) => g.appid));

  const counts = { total: library.games.length, priced: 0, free: 0, unknown: 0 };
  // Détail par jeu — utilisé côté UI pour trier par prix.
  const games = library.games.map((g) => {
    const price = prices.get(g.appid);
    if (!price) counts.unknown++;
    else if (price.isFree) counts.free++;
    else counts.priced++;
    return {
      appid: g.appid,
      name: g.name,
      playtime_forever: g.playtime_forever,
      finalCents: price?.finalCents ?? null,
      formatted: price?.formatted ?? null,
      isFree: price?.isFree ?? false,
    };
  });

  return NextResponse.json({
    ...sumPrices(library.games, prices),
    counts,
    games,
  });
}
