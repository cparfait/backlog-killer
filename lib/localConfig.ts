// lib/localConfig.ts
//
// Stockage local de la configuration sensible (clé API Steam,
// secret de session). Les valeurs sont lues d'abord depuis les
// variables d'environnement, puis depuis `.local-config.json`
// à la racine du projet. Si SESSION_SECRET n'est défini nulle part,
// un secret aléatoire est généré automatiquement et persisté.
//
// `.local-config.json` est gitignoré et écrit en mode 0600 (lecture
// uniquement par le propriétaire). Sous Windows ce mode est ignoré : le
// fichier hérite des droits du dossier.

import fs from "node:fs";
import crypto from "node:crypto";
import { dataPath } from "./paths.ts";

interface LocalConfig {
  steamApiKey?: string;
  sessionSecret?: string;
}

const MIN_SECRET_LENGTH = 32;
let cache: LocalConfig | null = null;

function configPath(): string {
  return dataPath(".local-config.json");
}

function read(): LocalConfig {
  if (cache) return cache;
  let raw: string;
  try {
    raw = fs.readFileSync(configPath(), "utf-8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    cache = {};
    return cache;
  }
  try {
    cache = JSON.parse(raw) as LocalConfig;
  } catch {
    // Repartir de zéro écraserait la clé API au prochain enregistrement.
    throw new Error(
      ".local-config.json est illisible : corrige-le ou supprime-le"
    );
  }
  return cache;
}

function write(next: LocalConfig) {
  // Écriture puis renommage : un arrêt en cours d'écriture ne laisse
  // jamais un fichier tronqué.
  const target = configPath();
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, target);
  cache = next;
}

export function getSteamApiKey(): string | null {
  if (process.env.STEAM_API_KEY) return process.env.STEAM_API_KEY;
  return read().steamApiKey ?? null;
}

export function setSteamApiKey(key: string) {
  write({ ...read(), steamApiKey: key });
}

export function getSessionSecret(): string {
  const fromEnv =
    process.env.SESSION_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";
  if (fromEnv.length >= MIN_SECRET_LENGTH) return fromEnv;
  if (fromEnv) {
    throw new Error(
      `SESSION_SECRET doit faire au moins ${MIN_SECRET_LENGTH} caractères`
    );
  }

  const config = read();
  if (
    config.sessionSecret &&
    config.sessionSecret.length >= MIN_SECRET_LENGTH
  ) {
    return config.sessionSecret;
  }
  // Génère et persiste un secret aléatoire de 64 caractères hex
  const generated = crypto.randomBytes(32).toString("hex");
  write({ ...config, sessionSecret: generated });
  return generated;
}

export function isSetupComplete(): boolean {
  return !!getSteamApiKey();
}
