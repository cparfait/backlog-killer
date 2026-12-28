// lib/appUrl.ts
//
// Source unique de vérité pour l'URL publique de l'application. On ne se
// fie jamais au header Host pour construire une redirection : il est
// contrôlé par le client.

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

// Next définit process.env.PORT au démarrage : le login fonctionne donc
// aussi quand le port 3000 est occupé et que l'app démarre sur un autre.
export function getAppBaseUrl(): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return new URL(configured).origin;
  return `http://localhost:${process.env.PORT || "3000"}`;
}

export function appUrl(path: string): URL {
  return new URL(path, getAppBaseUrl());
}

export function isHttpsApp(): boolean {
  return getAppBaseUrl().startsWith("https://");
}

export function isLoopbackApp(): boolean {
  return LOOPBACK_HOSTNAMES.has(new URL(getAppBaseUrl()).hostname);
}

// Compare une origine à celle de l'app. En local, localhost, 127.0.0.1 et
// [::1] sont équivalents tant que le port est le même.
export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  let candidate: URL;
  try {
    candidate = new URL(origin);
  } catch {
    return false;
  }
  const base = new URL(getAppBaseUrl());
  if (candidate.origin === base.origin) return true;
  return (
    isLoopbackApp() &&
    LOOPBACK_HOSTNAMES.has(candidate.hostname) &&
    candidate.protocol === base.protocol &&
    candidate.port === base.port
  );
}

// Bloque le DNS rebinding : un domaine malveillant qui résout vers
// 127.0.0.1 arrive avec son propre nom dans le header Host.
export function isAllowedHost(host: string | null): boolean {
  if (!host || /[/@?#\\\s]/.test(host)) return false;
  return isAllowedOrigin(`${new URL(getAppBaseUrl()).protocol}//${host}`);
}
