// app/api/library/route.ts
// Renvoie la liste complète des jeux du joueur connecté.

import { NextResponse } from "next/server";
import { loadLibrary, requireUser } from "@/lib/api";

export async function GET() {
  const user = await requireUser("library", 60);
  if (!user.ok) return user.response;

  const library = await loadLibrary(user.steamid, "library");
  if (!library.ok) return library.response;

  const games = [...library.games].sort(
    (a, b) => b.playtime_forever - a.playtime_forever
  );
  return NextResponse.json({ games, total: games.length });
}
