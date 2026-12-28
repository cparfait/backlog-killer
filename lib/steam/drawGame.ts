import {
  type GameDetails,
  type PlayerAchievements,
  type SteamGame,
  getGameDetails,
  pickRandomGame,
  parseReleaseYear,
} from "./steamApi.ts";
import {
  getHowLongToBeat,
  isHltbAvailable,
  type HLTBData,
} from "../enrichment/howlongtobeat.ts";
import {
  getOpenCriticScore,
  pressScore,
  type OpenCriticData,
} from "../enrichment/opencritic.ts";

export interface DrawFilters {
  unplayed?: boolean;
  notPlayedSinceMonths?: number | null;  // exclus les jeux lancés dans les X derniers mois
  genres?: string[];                      // intersection : au moins un de ces genres
  decades?: number[];                     // ex. [2010, 2020] pour "années 2010+2020"
  maxHours?: number | null;
  minScore?: number | null;
}

export interface DrawnGame {
  game: GameDetails;
  hltb: HLTBData;
  opencritic: OpenCriticData;
  achievements?: PlayerAchievements | null;
}

// Pourquoi un tirage ne respecte pas exactement les filtres demandés :
//   "duration_unavailable" → HowLongToBeat injoignable, filtre durée ignoré
//   "closest_match"        → aucun jeu conforme trouvé, voici le plus proche
export type DrawNotice = "duration_unavailable" | "closest_match";

export interface DrawResult {
  drawn: DrawnGame;
  notice: DrawNotice | null;
}

// Bornes d'un tirage : le Store Steam limite à ~200 appels par 5 minutes.
const MAX_ATTEMPTS = 60;
const MAX_DURATION_MS = 20_000;

// Filtres rapides applicables sans appel d'API (sur la liste brute).
export function applyPreFilters(
  games: SteamGame[],
  filters: DrawFilters
): SteamGame[] {
  let pool = games;
  if (filters.unplayed) {
    pool = pool.filter((g) => g.playtime_forever === 0);
  }
  if (filters.notPlayedSinceMonths != null) {
    const cutoff =
      Math.floor(Date.now() / 1000) -
      filters.notPlayedSinceMonths * 30 * 24 * 3600;
    pool = pool.filter((g) => {
      // jamais lancé OU dernière session avant le cutoff
      const last = g.rtime_last_played ?? 0;
      return last === 0 || last < cutoff;
    });
  }
  return pool;
}

// Chaque filtre renvoie des points : positif = respecté, négatif = non
// respecté, 0 = information absente (non respecté, mais pas disqualifiant
// pour le choix du « plus proche »).
function scoreDetails(details: GameDetails, filters: DrawFilters): number[] {
  const points: number[] = [];

  if (filters.genres?.length) {
    // « Coopération » est une catégorie Steam, pas un genre : on cherche
    // dans les deux listes.
    const has = new Set(
      [...details.genres, ...details.tags].map((g) => g.toLowerCase())
    );
    points.push(
      filters.genres.some((g) => has.has(g.toLowerCase())) ? 3 : -2
    );
  }

  if (filters.decades?.length) {
    const year = parseReleaseYear(details.releaseDate);
    if (year == null) points.push(0);
    else {
      const decade = Math.floor(year / 10) * 10;
      points.push(filters.decades.includes(decade) ? 2 : -2);
    }
  }

  return points;
}

export async function enrichGame(details: GameDetails): Promise<DrawnGame> {
  const [hltb, opencritic] = await Promise.all([
    getHowLongToBeat(details.name),
    getOpenCriticScore(details.name),
  ]);
  return { game: details, hltb, opencritic };
}

export async function drawOne(
  pool: SteamGame[],
  filters: DrawFilters,
  excludeAppIds: Set<number> = new Set()
): Promise<DrawResult | null> {
  const remaining = pool.filter((g) => !excludeAppIds.has(g.appid));
  const deadline = Date.now() + MAX_DURATION_MS;
  let closest: GameDetails | null = null;
  let closestScore = -Infinity;

  for (
    let attempt = 0;
    attempt < MAX_ATTEMPTS && remaining.length > 0 && Date.now() < deadline;
    attempt++
  ) {
    const candidate = pickRandomGame(remaining);
    remaining.splice(remaining.indexOf(candidate), 1);

    let details: GameDetails;
    try {
      details = await getGameDetails(
        candidate.appid,
        candidate.playtime_forever
      );
    } catch {
      continue; // retiré du Store
    }

    const points = scoreDetails(details, filters);

    // Durée et note coûtent des appels supplémentaires : inutile de les
    // demander pour un jeu déjà écarté par son genre ou sa date.
    if (points.every((p) => p > 0)) {
      const drawn = await enrichGame(details);

      if (filters.minScore != null) {
        const score = pressScore(drawn.opencritic, details.metacriticScore);
        points.push(score == null ? 0 : score >= filters.minScore ? 2 : -1);
      }
      const durationUnavailable =
        filters.maxHours != null && !isHltbAvailable();
      if (filters.maxHours != null && !durationUnavailable) {
        const hours = drawn.hltb.mainStory;
        points.push(hours == null ? 0 : hours <= filters.maxHours ? 2 : -1);
      }

      if (points.every((p) => p > 0)) {
        return {
          drawn,
          notice: durationUnavailable ? "duration_unavailable" : null,
        };
      }
    }

    const total = points.reduce((sum, p) => sum + p, 0);
    if (total > closestScore) {
      closestScore = total;
      closest = details;
    }
  }

  if (!closest) return null;
  return { drawn: await enrichGame(closest), notice: "closest_match" };
}

const MAX_LIST_ITEMS = 20;
const MAX_GENRE_LENGTH = 40;

export function parseFiltersFromQuery(
  searchParams: URLSearchParams
): DrawFilters {
  const filters: DrawFilters = {};
  if (searchParams.get("unplayed") === "1") filters.unplayed = true;

  const notSince = searchParams.get("notPlayedSinceMonths");
  if (notSince) {
    const n = Number(notSince);
    if (Number.isFinite(n) && n > 0 && n <= 600) {
      filters.notPlayedSinceMonths = n;
    }
  }

  const genres = searchParams.get("genres");
  if (genres) {
    const list = genres
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && s.length <= MAX_GENRE_LENGTH)
      .slice(0, MAX_LIST_ITEMS);
    if (list.length > 0) filters.genres = list;
  }

  const decades = searchParams.get("decades");
  if (decades) {
    const list = decades
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1970 && n <= 2100 && n % 10 === 0)
      .slice(0, MAX_LIST_ITEMS);
    if (list.length > 0) filters.decades = list;
  }

  const maxHours = searchParams.get("maxHours");
  if (maxHours) {
    const n = Number(maxHours);
    if (Number.isFinite(n) && n > 0) filters.maxHours = n;
  }

  const minScore = searchParams.get("minScore");
  if (minScore) {
    const n = Number(minScore);
    if (Number.isFinite(n) && n >= 0 && n <= 100) filters.minScore = n;
  }

  return filters;
}
