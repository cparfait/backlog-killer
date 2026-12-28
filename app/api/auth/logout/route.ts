// app/api/auth/logout/route.ts
// Détruit la session et redirige vers l'accueil.
//
// POST uniquement : SameSite=lax laisse passer le cookie sur une
// navigation GET, donc un simple lien externe pouvait déconnecter
// l'utilisateur.

import { NextResponse, type NextRequest } from "next/server";
import { getSession, rejectCrossOrigin } from "@/lib/api";
import { appUrl } from "@/lib/appUrl";

export async function POST(request: NextRequest) {
  const rejected = rejectCrossOrigin(request);
  if (rejected) return rejected;

  const session = await getSession();
  session.destroy();
  return NextResponse.redirect(appUrl("/"), { status: 303 });
}
