// lib/filters.ts
//
// Filtres de tirage côté interface : valeurs proposées, validation de ce
// qui est relu depuis localStorage, conversion en query string.

export interface Filters {
  unplayed: boolean;
  maxHours: 0 | 2 | 10;
  minScore: 0 | 70 | 80;
  notPlayedSinceMonths: 0 | 6 | 12 | 24;
  genres: string[];
  decades: number[];
}

export const DEFAULT_FILTERS: Filters = {
  unplayed: false,
  maxHours: 0,
  minScore: 0,
  notPlayedSinceMonths: 0,
  genres: [],
  decades: [],
};

// `value` doit être le libellé exact renvoyé par le Store en français.
export const GENRES: { value: string; label: string }[] = [
  { value: "Action", label: "Action" },
  { value: "Aventure", label: "Aventure" },
  { value: "RPG", label: "RPG" },
  { value: "Indépendant", label: "Indé" },
  { value: "Stratégie", label: "Stratégie" },
  { value: "Simulation", label: "Simulation" },
  { value: "Sport", label: "Sport" },
  { value: "Course automobile", label: "Course" },
  { value: "Occasionnel", label: "Casual" },
  { value: "Coopération", label: "Coopération" },
];

export const DECADES: { value: number; label: string }[] = [
  { value: 2020, label: "2020s" },
  { value: 2010, label: "2010s" },
  { value: 2000, label: "2000s" },
  { value: 1990, label: "90s" },
];

function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function subset<T>(value: unknown, allowed: readonly T[]): T[] {
  return Array.isArray(value) ? allowed.filter((a) => value.includes(a)) : [];
}

// Relit des filtres enregistrés par une version antérieure de l'app, ou
// modifiés à la main : toute valeur inconnue est écartée.
export function parseStoredFilters(raw: string | null): Filters {
  let stored: Partial<Record<keyof Filters, unknown>>;
  try {
    stored = JSON.parse(raw || "{}") ?? {};
  } catch {
    return DEFAULT_FILTERS;
  }
  return {
    unplayed: stored.unplayed === true,
    maxHours: oneOf(stored.maxHours, [0, 2, 10] as const, 0),
    minScore: oneOf(stored.minScore, [0, 70, 80] as const, 0),
    notPlayedSinceMonths: oneOf(
      stored.notPlayedSinceMonths,
      [0, 6, 12, 24] as const,
      0
    ),
    genres: subset(
      stored.genres,
      GENRES.map((g) => g.value)
    ),
    decades: subset(
      stored.decades,
      DECADES.map((d) => d.value)
    ),
  };
}

export function buildQuery(filters: Filters): string {
  const params = new URLSearchParams();
  if (filters.unplayed) params.set("unplayed", "1");
  if (filters.maxHours > 0) params.set("maxHours", String(filters.maxHours));
  if (filters.minScore > 0) params.set("minScore", String(filters.minScore));
  if (filters.notPlayedSinceMonths > 0)
    params.set("notPlayedSinceMonths", String(filters.notPlayedSinceMonths));
  if (filters.genres.length > 0) params.set("genres", filters.genres.join(","));
  if (filters.decades.length > 0)
    params.set("decades", filters.decades.join(","));
  const q = params.toString();
  return q ? `?${q}` : "";
}
