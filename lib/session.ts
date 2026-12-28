// lib/session.ts
//
// Configuration de la session iron-session : cookie HTTP-only chiffré.

import type { SessionOptions } from "iron-session";
import { getSessionSecret } from "./localConfig.ts";
import { isHttpsApp } from "./appUrl.ts";

export interface SessionData {
  steamid: string;
  name: string;
  avatar: string;
  profileurl: string;
  isLoggedIn: boolean;
}

// Évalué à l'usage (pas à l'import) pour ne pas crasher le serveur
// si la config locale n'a pas encore été initialisée.
export const sessionOptions: SessionOptions = {
  get password() {
    return getSessionSecret();
  },
  cookieName: "backlog-killer-session",
  // Durée de validité du contenu chiffré ET du cookie : sans elle, un
  // cookie volé resterait utilisable 14 jours (défaut d'iron-session).
  ttl: 60 * 60 * 24 * 7, // 7 jours
  get cookieOptions() {
    return {
      // Suit le protocole réel : `next start` en http://localhost est
      // aussi NODE_ENV=production, et Safari y refuse un cookie Secure.
      secure: isHttpsApp(),
      httpOnly: true,
      sameSite: "lax" as const,
      path: "/",
    };
  },
};
