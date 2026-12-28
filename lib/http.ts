// lib/http.ts
//
// Tous les appels sortants passent par ici : sans délai maximal, un
// service tiers qui ne répond plus bloquerait la requête indéfiniment.

const DEFAULT_TIMEOUT_MS = 10_000;

export function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return out;
}

// Coupe-circuit : quand un service tiers refuse nos appels (clé exigée,
// anti-robot, quota), on cesse de l'interroger pendant un moment au lieu
// de ralentir chaque tirage avec des requêtes vouées à l'échec.
export class CircuitBreaker {
  private openUntil = 0;
  private readonly name: string;
  private readonly pauseMs: number;

  constructor(name: string, pauseMs: number) {
    this.name = name;
    this.pauseMs = pauseMs;
  }

  get isOpen(): boolean {
    return Date.now() < this.openUntil;
  }

  trip(reason: string) {
    if (!this.isOpen) {
      console.warn(
        `[${this.name}] indisponible (${reason}), pause de ${Math.round(
          this.pauseMs / 60_000
        )} min`
      );
    }
    this.openUntil = Date.now() + this.pauseMs;
  }
}
