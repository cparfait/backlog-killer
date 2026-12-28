// app/api/library/compare/route.ts
//
// Compare la bibliothèque de l'utilisateur à celle d'un autre joueur.

import { NextResponse, type NextRequest } from "next/server";
import { apiError, requireUser } from "@/lib/api";
import { mapWithConcurrency } from "@/lib/http";
import {
  getOwnedGames,
  getSteamProfile,
  getStorePrices,
  sumPrices,
  type SteamGame,
} from "@/lib/steam/steamApi";
import { getOpenCriticScore } from "@/lib/enrichment/opencritic";

// Limite le nombre de jeux qu'on enrichit avec un score OpenCritic —
// au-delà, l'appel devient trop lent et OpenCritic risque de throttler.
const FRIEND_ONLY_OC_LIMIT = 40;

export async function GET(request: NextRequest) {
  const user = await requireUser("compare", 10);
  if (!user.ok) return user.response;
  const { session, steamid } = user;

  const friendId = request.nextUrl.searchParams.get("steamid")?.trim() ?? "";
  if (!/^\d{17}$/.test(friendId)) {
    return apiError(
      400,
      "SteamID invalide (17 chiffres attendus, ex. 76561198…)",
      "invalid_id"
    );
  }
  if (friendId === steamid) {
    return apiError(400, "C'est ton propre SteamID", "self");
  }

  const [meGames, friendGames, meProfile, friendProfile] = await Promise.all([
    getOwnedGames(steamid).catch((e) => {
      console.error("[compare] me games:", e);
      return null;
    }),
    getOwnedGames(friendId).catch((e) => {
      console.error("[compare] friend games:", e);
      return null;
    }),
    getSteamProfile(steamid).catch(() => null),
    getSteamProfile(friendId).catch(() => null),
  ]);

  if (!meGames) {
    return apiError(502, "Ta bibliothèque est inaccessible", "me_private");
  }
  if (!friendGames) {
    return apiError(
      502,
      "La bibliothèque de cet ami est privée ou injoignable",
      "friend_private"
    );
  }

  const mePlaytime = meGames.reduce((acc, g) => acc + g.playtime_forever, 0);
  const friendPlaytime = friendGames.reduce((acc, g) => acc + g.playtime_forever, 0);

  // Une seule passe pour les deux bibliothèques : les jeux communs ne sont
  // demandés qu'une fois au Store.
  const prices = await getStorePrices([
    ...new Set([...meGames, ...friendGames].map((g) => g.appid)),
  ]);

  const meMap = new Map<number, SteamGame>(
    meGames.map((g) => [g.appid, g])
  );
  const friendMap = new Map<number, SteamGame>(
    friendGames.map((g) => [g.appid, g])
  );

  const common = friendGames
    .filter((g) => meMap.has(g.appid))
    .map((friendGame) => {
      const mine = meMap.get(friendGame.appid)!;
      return {
        appid: friendGame.appid,
        name: friendGame.name || mine.name,
        myPlaytime: mine.playtime_forever,
        friendPlaytime: friendGame.playtime_forever,
      };
    })
    .sort(
      (a, b) =>
        b.myPlaytime + b.friendPlaytime - (a.myPlaytime + a.friendPlaytime)
    );

  // Ce que l'ami a et que je n'ai pas — top candidats par playtime ami
  // (s'il y a investi du temps, c'est probablement bon). On enrichit
  // les N premiers avec OpenCritic pour pouvoir trier par note.
  const friendOnlyAll = friendGames
    .filter((g) => !meMap.has(g.appid))
    .sort((a, b) => b.playtime_forever - a.playtime_forever);

  const friendOnlyTop = friendOnlyAll.slice(0, FRIEND_ONLY_OC_LIMIT);
  const ocScores = await mapWithConcurrency(friendOnlyTop, 5, (g) =>
    getOpenCriticScore(g.name)
  );

  const friendOnly = friendOnlyTop
    .map((g, i) => ({
      appid: g.appid,
      name: g.name,
      friendPlaytime: g.playtime_forever,
      opencritic: ocScores[i].score,
      tier: ocScores[i].tier,
    }))
    .sort((a, b) => {
      // Triés par score OC desc (null en dernier), tie-break par playtime ami
      const sa = a.opencritic ?? -1;
      const sb = b.opencritic ?? -1;
      if (sb !== sa) return sb - sa;
      return b.friendPlaytime - a.friendPlaytime;
    });

  // Ce que J'AI et que l'ami n'a pas (utile pour suggérer un cadeau)
  const meOnly = meGames
    .filter((g) => !friendMap.has(g.appid))
    .sort((a, b) => b.playtime_forever - a.playtime_forever)
    .slice(0, 40)
    .map((g) => ({
      appid: g.appid,
      name: g.name,
      myPlaytime: g.playtime_forever,
    }));

  return NextResponse.json({
    me: {
      steamid,
      name: meProfile?.personaname || session.name || "Toi",
      avatar: meProfile?.avatarfull ?? session.avatar ?? "",
      total: meGames.length,
      totalPlaytimeMinutes: mePlaytime,
      cost: sumPrices(meGames, prices),
    },
    friend: {
      steamid: friendId,
      name: friendProfile?.personaname || "Ami",
      avatar: friendProfile?.avatarfull ?? "",
      total: friendGames.length,
      totalPlaytimeMinutes: friendPlaytime,
      cost: sumPrices(friendGames, prices),
    },
    common,
    friendOnly,
    friendOnlyTotal: friendOnlyAll.length,
    meOnly,
  });
}
