// app/api/auth/friends/route.ts
//
// Renvoie la liste d'amis Steam de l'utilisateur connecté, enrichie
// avec les noms et avatars. Nécessite que la liste d'amis du joueur
// soit publique côté Steam (sinon 401).

import { NextResponse } from "next/server";
import { apiError, requireUser } from "@/lib/api";
import { FriendsPrivateError, getFriends } from "@/lib/steam/steamApi";

export async function GET() {
  const user = await requireUser("friends", 20);
  if (!user.ok) return user.response;

  try {
    return NextResponse.json({ friends: await getFriends(user.steamid) });
  } catch (e) {
    if (e instanceof FriendsPrivateError) {
      return apiError(
        502,
        "Ta liste d'amis Steam est privée",
        "friends_private"
      );
    }
    console.error("[friends] failed:", e);
    return apiError(502, "Liste d'amis indisponible", "friends_error");
  }
}
