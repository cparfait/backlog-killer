// proxy.ts
//
// Exécuté avant chaque page et route API :
//   - refuse les requêtes dont le Host n'est pas celui de l'app
//     (DNS rebinding, accès réseau non prévu) ;
//   - pose une Content-Security-Policy avec un nonce par requête.

import { NextResponse, type NextRequest } from "next/server";
import { isAllowedHost, isHttpsApp } from "@/lib/appUrl";

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    // 'unsafe-eval' : nécessaire à React en développement uniquement.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${
      isDev ? " 'unsafe-eval'" : ""
    }`,
    // Les attributs style="" (barres de progression, next/image) ne
    // peuvent pas porter de nonce.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://*.steamstatic.com",
    "media-src 'self' blob: https://*.steamstatic.com",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isHttpsApp() ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function proxy(request: NextRequest) {
  if (!isAllowedHost(request.headers.get("host"))) {
    return new NextResponse(
      "Hôte non autorisé. Définis APP_BASE_URL avec l'adresse utilisée dans le navigateur (voir README).",
      {
        status: 421,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }
    );
  }

  const csp = buildCsp(Buffer.from(crypto.randomUUID()).toString("base64"));
  // Next lit le nonce dans le header de requête pour l'appliquer à ses
  // propres scripts.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  if (isHttpsApp()) {
    response.headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|favicon.ico).*)"],
};
