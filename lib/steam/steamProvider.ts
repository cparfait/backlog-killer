// lib/steam/steamProvider.ts
//
// Implémentation manuelle d'OpenID 2.0 contre Steam.
// La lib `openid` historique repose sur des APIs Node dépréciées
// (url.parse) et échoue silencieusement sur Node 20+. Steam OpenID
// est suffisamment simple pour être implémenté à la main de manière
// plus fiable et auditable.

import crypto from "node:crypto";
import { getAppBaseUrl } from "../appUrl.ts";
import { fetchWithTimeout } from "../http.ts";

const STEAM_OPENID_URL = "https://steamcommunity.com/openid/login";
const OPENID_NS = "http://specs.openid.net/auth/2.0";
const IDENTIFIER_SELECT = "http://specs.openid.net/auth/2.0/identifier_select";

// Champs dont on dépend : ils doivent être couverts par la signature,
// sinon Steam validerait une assertion dont ils ont été modifiés.
const REQUIRED_SIGNED_FIELDS = [
  "op_endpoint",
  "claimed_id",
  "identity",
  "return_to",
  "response_nonce",
];

// Cookie posé au départ du login et relu au retour. Il lie l'assertion au
// navigateur qui a démarré la connexion : sans lui, un attaquant peut
// connecter sa victime à SON compte (login CSRF) ou rejouer une URL.
export const LOGIN_STATE_COOKIE = "backlog-killer-login";
export const LOGIN_STATE_MAX_AGE = 60 * 10; // 10 minutes

export function createLoginState(): string {
  return crypto.randomBytes(32).toString("hex");
}

function getReturnUrl(state: string): string {
  return `${getAppBaseUrl()}/api/auth/callback?state=${state}`;
}

// Construit l'URL Steam vers laquelle rediriger l'utilisateur pour login
export function buildSteamLoginUrl(state: string): string {
  const params = new URLSearchParams({
    "openid.ns": OPENID_NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": getReturnUrl(state),
    "openid.realm": getAppBaseUrl(),
    "openid.identity": IDENTIFIER_SELECT,
    "openid.claimed_id": IDENTIFIER_SELECT,
  });
  return `${STEAM_OPENID_URL}?${params.toString()}`;
}

// Vérifie l'assertion OpenID renvoyée par Steam.
// Renvoie le SteamID64 si l'assertion est authentique, sinon null.
export async function verifySteamAssertion(
  searchParams: URLSearchParams,
  expectedState: string | undefined
): Promise<string | null> {
  if (!expectedState || !/^[a-f0-9]{64}$/.test(expectedState)) return null;

  // Un paramètre en double permettrait de faire vérifier par Steam une
  // valeur différente de celle qu'on lit : on refuse toute ambiguïté.
  const params = new Map<string, string>();
  for (const [key, value] of searchParams.entries()) {
    if (!key.startsWith("openid.")) continue;
    if (params.has(key)) return null;
    params.set(key, value);
  }

  if (params.get("openid.mode") !== "id_res") return null;
  if (params.get("openid.ns") !== OPENID_NS) return null;
  if (params.get("openid.op_endpoint") !== STEAM_OPENID_URL) return null;

  // Égalité stricte : l'assertion doit viser notre callback ET porter le
  // state de ce navigateur.
  if (params.get("openid.return_to") !== getReturnUrl(expectedState)) {
    return null;
  }

  const signed = new Set((params.get("openid.signed") ?? "").split(","));
  if (!REQUIRED_SIGNED_FIELDS.every((field) => signed.has(field))) return null;

  // claimed_id contient le SteamID64. On l'extrait avant de demander
  // la vérification à Steam, mais on ne lui fait confiance qu'APRÈS
  // que Steam ait confirmé la signature.
  const claimedId = params.get("openid.claimed_id") ?? "";
  if (params.get("openid.identity") !== claimedId) return null;
  const steamIdMatch = claimedId.match(
    /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/
  );
  if (!steamIdMatch) return null;

  // On renvoie tous les paramètres openid.* à Steam en remplaçant
  // openid.mode=id_res par openid.mode=check_authentication.
  // Steam recalcule la signature de son côté et nous dit si elle est valide.
  const verifyParams = new URLSearchParams([...params]);
  verifyParams.set("openid.mode", "check_authentication");

  const res = await fetchWithTimeout(STEAM_OPENID_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: verifyParams.toString(),
    cache: "no-store",
  });

  if (!res.ok) return null;
  const body = await res.text();

  // La réponse est en Key-Value form ; on cherche `is_valid:true`
  const isValid = body
    .split("\n")
    .some((line) => line.trim() === "is_valid:true");

  return isValid ? steamIdMatch[1] : null;
}
