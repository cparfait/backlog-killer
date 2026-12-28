// app/api/library/genres/route.ts
//
// Agrège les genres "possédés" vs "joués" pour mettre en lumière les
// biais d'achat. Comme appdetails ne donne les genres qu'au coup par
// coup, on échantillonne :
//   - les N most-played pour le côté "joués"
//   - les N most-owned (selon dernière session) pour "possédés"
// Avec le cache mémoire, les appels suivants sont gratuits.

import { NextResponse } from "next/server";
import { loadLibrary, requireUser } from "@/lib/api";
import { mapWithConcurrency } from "@/lib/http";
import { getGameMeta } from "@/lib/steam/steamApi";

const SAMPLE_PLAYED = 80;
const SAMPLE_OWNED = 60;
const CONCURRENCY = 8;

export async function GET() {
  const user = await requireUser("genres", 20);
  if (!user.ok) return user.response;

  const library = await loadLibrary(user.steamid, "genres");
  if (!library.ok) return library.response;
  const { games } = library;

  const played = games
    .filter((g) => g.playtime_forever > 0)
    .sort((a, b) => b.playtime_forever - a.playtime_forever)
    .slice(0, SAMPLE_PLAYED);

  const ownedSample = [...games]
    .sort((a, b) => (b.rtime_last_played ?? 0) - (a.rtime_last_played ?? 0))
    .slice(0, SAMPLE_OWNED);

  const uniqueAppids = Array.from(
    new Set([...played.map((g) => g.appid), ...ownedSample.map((g) => g.appid)])
  );

  const metas = await mapWithConcurrency(uniqueAppids, CONCURRENCY, (id) =>
    getGameMeta(id)
  );
  const metaByAppid = new Map<number, { genres: string[] }>();
  for (const m of metas) {
    if (m) metaByAppid.set(m.appid, { genres: m.genres });
  }

  // Pondère par playtime pour "joués", par compte simple pour "possédés".
  const playedGenres = new Map<string, number>();
  let playedTotalMinutes = 0;
  for (const g of played) {
    const meta = metaByAppid.get(g.appid);
    if (!meta) continue;
    playedTotalMinutes += g.playtime_forever;
    for (const genre of meta.genres) {
      playedGenres.set(genre, (playedGenres.get(genre) ?? 0) + g.playtime_forever);
    }
  }

  const ownedGenres = new Map<string, number>();
  let ownedTotal = 0;
  for (const g of ownedSample) {
    const meta = metaByAppid.get(g.appid);
    if (!meta) continue;
    ownedTotal++;
    for (const genre of meta.genres) {
      ownedGenres.set(genre, (ownedGenres.get(genre) ?? 0) + 1);
    }
  }

  const sortedPlayed = [...playedGenres.entries()]
    .map(([name, minutes]) => ({
      name,
      hours: Math.round(minutes / 60),
      ratio: playedTotalMinutes > 0 ? minutes / playedTotalMinutes : 0,
    }))
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 8);

  const sortedOwned = [...ownedGenres.entries()]
    .map(([name, count]) => ({
      name,
      count,
      ratio: ownedTotal > 0 ? count / ownedTotal : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  return NextResponse.json({
    played: sortedPlayed,
    owned: sortedOwned,
    sampleSizes: {
      played: played.length,
      owned: ownedSample.length,
      resolved: metaByAppid.size,
    },
  });
}
