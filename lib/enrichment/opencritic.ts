// lib/enrichment/opencritic.ts
//
// OpenCritic agrège les notes de la presse spécialisée. Son API publique
// exige désormais une clé (RapidAPI) : sans réponse exploitable, le
// coupe-circuit s'ouvre et l'app se rabat sur la note Metacritic fournie
// par Steam (voir pressScore).

import { memoize, TTL } from "../cache.ts";
import { CircuitBreaker, fetchWithTimeout } from "../http.ts";

const API_BASE = "https://api.opencritic.com/api";

export interface OpenCriticData {
  score: number | null;      // Note moyenne (sur 100)
  tier: string | null;       // "Mighty", "Strong", "Fair", "Weak"
  reviewCount: number | null;
}

const EMPTY: OpenCriticData = { score: null, tier: null, reviewCount: null };

const breaker = new CircuitBreaker("opencritic", TTL.sixHours);

export async function getOpenCriticScore(
  gameName: string
): Promise<OpenCriticData> {
  if (breaker.isOpen) return EMPTY;
  return memoize(
    "opencritic",
    gameName.toLowerCase().trim(),
    // Panne : pas de cache. Jeu sans note : on réessaie demain.
    (value) =>
      breaker.isOpen ? 0 : value.score == null ? TTL.oneDay : TTL.oneMonth,
    () => fetchOpenCriticScore(gameName)
  );
}

// Note presse utilisée par le filtre « Bien noté ».
export function pressScore(
  opencritic: OpenCriticData,
  metacriticScore: number | null
): number | null {
  return opencritic.score ?? metacriticScore;
}

async function fetchJson(path: string): Promise<unknown> {
  const res = await fetchWithTimeout(`${API_BASE}${path}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchOpenCriticScore(
  gameName: string
): Promise<OpenCriticData> {
  try {
    const results = (await fetchJson(
      `/game/search?criteria=${encodeURIComponent(gameName)}`
    )) as { id?: unknown }[] | null;

    // On prend le premier résultat
    const gameId = results?.[0]?.id;
    if (!Number.isInteger(gameId)) return EMPTY;

    const detail = (await fetchJson(`/game/${gameId}`)) as {
      averageScore?: number;
      tier?: string;
      numReviews?: number;
    };
    return {
      score: Math.round(detail.averageScore ?? 0) || null,
      tier: detail.tier || null,
      reviewCount: detail.numReviews || null,
    };
  } catch (e) {
    breaker.trip(e instanceof Error ? e.message : "erreur réseau");
    return EMPTY;
  }
}
