// app/api/library/game/[appid]/achievements/route.ts
//
// Récupère le pourcentage de succès débloqués par l'utilisateur sur un
// jeu donné. Endpoint séparé du game detail pour ne pas ralentir le
// drawer principal — l'UI peut le charger lazy si besoin.

import { NextResponse } from "next/server";
import { apiError, parseAppid, requireUser } from "@/lib/api";
import { getPlayerAchievements } from "@/lib/steam/steamApi";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ appid: string }> }
) {
  const user = await requireUser("achievements", 60);
  if (!user.ok) return user.response;

  const appid = parseAppid((await params).appid);
  if (appid === null) return apiError(400, "appid invalide");

  try {
    return NextResponse.json({
      achievements: await getPlayerAchievements(user.steamid, appid),
    });
  } catch (e) {
    console.error("[achievements] failed:", e);
    return apiError(502, "Succès indisponibles");
  }
}
