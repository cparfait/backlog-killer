// app/api/library/heatmap/route.ts
//
// Renvoie l'activité Steam des 12 derniers mois, bucketée par mois.
// Source : rtime_last_played de chaque jeu possédé. Steam ne donne pas
// l'historique complet, donc on capture la "dernière session" : un jeu
// joué en mai et août comptera dans août uniquement. C'est une vue
// approximative mais utile pour repérer ses mois actifs vs creux.

import { NextResponse } from "next/server";
import { loadLibrary, requireUser } from "@/lib/api";
import { getRecentlyPlayedGames } from "@/lib/steam/steamApi";

interface MonthBucket {
  year: number;
  month: number;     // 1..12
  label: string;
  gameCount: number; // nb de jeux dont la dernière session est dans ce mois
  topGameAppid: number | null;
  topGameName: string | null;
}

export async function GET() {
  const user = await requireUser("heatmap", 20);
  if (!user.ok) return user.response;

  const library = await loadLibrary(user.steamid, "heatmap");
  if (!library.ok) return library.response;
  const { games } = library;

  // 12 derniers mois en partant du mois courant.
  const now = new Date();
  const buckets: MonthBucket[] = [];
  const bucketByKey = new Map<string, MonthBucket>();

  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const key = `${year}-${month}`;
    const label = d.toLocaleDateString("fr-FR", { month: "short" });
    const bucket: MonthBucket = {
      year,
      month,
      label,
      gameCount: 0,
      topGameAppid: null,
      topGameName: null,
    };
    buckets.push(bucket);
    bucketByKey.set(key, bucket);
  }

  // Pour chaque mois, on retient le jeu le plus joué (par playtime_forever
  // — approximation : ce n'est pas le temps joué CE mois-là, mais ça
  // donne au moins le titre marquant).
  const topByKey = new Map<string, { appid: number; name: string; playtime: number }>();

  for (const g of games) {
    const last = g.rtime_last_played ?? 0;
    if (last === 0) continue;
    const d = new Date(last * 1000);
    const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
    const bucket = bucketByKey.get(key);
    if (!bucket) continue;
    bucket.gameCount++;
    const top = topByKey.get(key);
    if (!top || g.playtime_forever > top.playtime) {
      topByKey.set(key, {
        appid: g.appid,
        name: g.name,
        playtime: g.playtime_forever,
      });
    }
  }

  for (const [key, top] of topByKey) {
    const bucket = bucketByKey.get(key);
    if (bucket) {
      bucket.topGameAppid = top.appid;
      bucket.topGameName = top.name;
    }
  }

  // Récents (2 dernières semaines) — bonus, pour le mois courant.
  let recent2Weeks: { appid: number; name: string; minutes: number }[] = [];
  try {
    const recents = await getRecentlyPlayedGames(user.steamid);
    recent2Weeks = recents
      .map((r) => ({
        appid: r.appid,
        name: r.name,
        minutes: r.playtime_2weeks ?? 0,
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 5);
  } catch {
    // ignore
  }

  return NextResponse.json({
    months: buckets,
    recent2Weeks,
  });
}
