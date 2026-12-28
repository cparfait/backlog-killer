// lib/steam/steamApi.ts
// Client de l'API Web Steam (côté serveur uniquement — la clé API ne
// doit JAMAIS être exposée au navigateur).

import { getSteamApiKey } from "../localConfig.ts";
import { memoize, TTL } from "../cache.ts";
import { fetchWithTimeout, mapWithConcurrency } from "../http.ts";

const STEAM_API_BASE = "https://api.steampowered.com";
const STEAM_STORE_BASE = "https://store.steampowered.com/api";

export interface SteamGame {
  appid: number;
  name: string;
  playtime_forever: number;
  playtime_2weeks?: number;
  rtime_last_played?: number; // Unix timestamp, 0 si jamais lancé
  img_icon_url: string;
  has_community_visible_stats: boolean;
}

export interface RecentGame {
  appid: number;
  name: string;
  playtime_2weeks: number;
  playtime_forever: number;
}

export interface PlayerAchievements {
  total: number;
  unlocked: number;
  percent: number;          // 0..100
  unlockedAt: number[];     // timestamps d'unlock (pour mini-heatmap)
}

export interface PriceOverview {
  finalCents: number;       // prix actuel en centimes (après remise)
  initialCents: number;     // prix avant remise (= final s'il n'y en a pas)
  discountPercent: number;  // 0..100
  currency: string;         // "EUR", "USD"...
  formatted: string;        // "19,99€" / "Gratuit"
  isFree: boolean;
}

export interface GameMovie {
  // Steam ne sert plus de MP4/WebM, uniquement du streaming HLS/DASH.
  hls: string;
  thumbnail: string;
}

export interface GameDetails {
  appid: number;
  name: string;
  headerImage: string;
  description: string;
  genres: string[];
  tags: string[];
  metacriticScore: number | null;
  releaseDate: string;
  developers: string[];
  playtimeForever: number;
  screenshots: string[];
  movies: GameMovie[];
  price: PriceOverview | null;
}

function parsePriceOverview(
  rawPrice: {
    final?: number;
    initial?: number;
    discount_percent?: number;
    currency?: string;
    final_formatted?: string;
  } | undefined,
  isFree: boolean
): PriceOverview | null {
  if (isFree) {
    return {
      finalCents: 0,
      initialCents: 0,
      discountPercent: 0,
      currency: "EUR",
      formatted: "Gratuit",
      isFree: true,
    };
  }
  if (!rawPrice) return null;
  return {
    finalCents: rawPrice.final ?? 0,
    initialCents: rawPrice.initial ?? rawPrice.final ?? 0,
    discountPercent: rawPrice.discount_percent ?? 0,
    currency: rawPrice.currency ?? "EUR",
    formatted: rawPrice.final_formatted ?? "—",
    isFree: false,
  };
}

function getApiKey(): string {
  const apiKey = getSteamApiKey();
  if (!apiKey) {
    throw new Error("Setup requis — clé API Steam manquante");
  }
  return apiKey;
}

export interface SteamProfile {
  personaname: string;
  avatarfull: string;
  profileurl: string;
}

export interface Friend {
  steamid: string;
  name: string;
  avatar: string;
  friendSince: number; // timestamp Unix (0 si inconnu)
}

// Récupère la liste d'amis du joueur, enrichie avec les noms et
// avatars (via GetPlayerSummaries en batchs de 100).
// Throw FriendsPrivateError si Steam refuse l'accès.
export class FriendsPrivateError extends Error {}

export async function getFriends(steamId: string): Promise<Friend[]> {
  assertValidSteamId(steamId);
  const apiKey = getApiKey();

  const friendsUrl = `${STEAM_API_BASE}/ISteamUser/GetFriendList/v0001/?key=${encodeURIComponent(
    apiKey
  )}&steamid=${steamId}&relationship=friend`;

  const friendsRes = await fetchWithTimeout(friendsUrl, { cache: "no-store" });
  if (friendsRes.status === 401) {
    throw new FriendsPrivateError();
  }
  if (!friendsRes.ok) {
    throw new Error(`Steam API ${friendsRes.status}`);
  }

  const friendsData = await friendsRes.json();
  const rawFriends = (friendsData?.friendslist?.friends ?? []) as Array<{
    steamid: string;
    friend_since?: number;
  }>;
  if (rawFriends.length === 0) return [];

  // Lookup des profils par batchs de 100 (limite Steam).
  const profiles = new Map<
    string,
    { personaname: string; avatarfull: string }
  >();
  for (let i = 0; i < rawFriends.length; i += 100) {
    const batch = rawFriends.slice(i, i + 100);
    const ids = batch.map((f) => f.steamid).join(",");
    const profilesRes = await fetchWithTimeout(
      `${STEAM_API_BASE}/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(
        apiKey
      )}&steamids=${ids}`,
      { cache: "no-store" }
    );
    if (!profilesRes.ok) continue;
    const pData = await profilesRes.json();
    for (const player of (pData?.response?.players ?? []) as Array<{
      steamid: string;
      personaname: string;
      avatarfull: string;
    }>) {
      profiles.set(player.steamid, {
        personaname: player.personaname,
        avatarfull: player.avatarfull,
      });
    }
  }

  return rawFriends
    .map((f): Friend => {
      const p = profiles.get(f.steamid);
      return {
        steamid: f.steamid,
        name: p?.personaname ?? "Joueur Steam",
        avatar: p?.avatarfull ?? "",
        friendSince: f.friend_since ?? 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
}

// Récupère le profil public Steam d'un utilisateur (nom, avatar, URL).
// Renvoie null si l'API ne répond pas ou si le profil est introuvable.
export async function getSteamProfile(
  steamId: string
): Promise<SteamProfile | null> {
  assertValidSteamId(steamId);
  const apiKey = getApiKey();
  const url = `${STEAM_API_BASE}/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(
    apiKey
  )}&steamids=${steamId}`;

  const res = await fetchWithTimeout(url, { cache: "no-store" });
  if (!res.ok) return null;

  const data = await res.json();
  const player = data?.response?.players?.[0];
  if (!player) return null;

  return {
    personaname: player.personaname ?? "",
    avatarfull: player.avatarfull ?? "",
    profileurl: player.profileurl ?? "",
  };
}

// SteamID64 = 17 chiffres (commence par 7656…). On valide pour éviter
// d'injecter des caractères arbitraires dans l'URL d'appel API.
function assertValidSteamId(steamId: string) {
  if (!/^\d{17}$/.test(steamId)) {
    throw new Error("SteamID invalide");
  }
}

// La page d'accueil demande la bibliothèque via quatre routes en parallèle :
// un cache court évite quatre appels identiques. Mémoire uniquement, pour
// ne pas écrire la bibliothèque des joueurs sur le disque.
export async function getOwnedGames(steamId: string): Promise<SteamGame[]> {
  assertValidSteamId(steamId);
  return memoize(
    "ownedGames",
    steamId,
    TTL.twoMinutes,
    () => fetchOwnedGames(steamId),
    { persist: false }
  );
}

async function fetchOwnedGames(steamId: string): Promise<SteamGame[]> {
  const apiKey = getApiKey();
  // include_extended_appinfo=true expose rtime_last_played et playtime_2weeks
  const url = `${STEAM_API_BASE}/IPlayerService/GetOwnedGames/v0001/?key=${encodeURIComponent(
    apiKey
  )}&steamid=${steamId}&include_appinfo=true&include_extended_appinfo=true&include_played_free_games=true&format=json`;

  const res = await fetchWithTimeout(url, { cache: "no-store" });

  if (!res.ok) {
    throw new Error(`Steam API ${res.status}`);
  }

  const data = await res.json();
  if (!data?.response?.games) {
    throw new Error("Bibliothèque vide ou profil privé");
  }
  return data.response.games as SteamGame[];
}

// Liste des jeux joués dans les 2 dernières semaines (Steam ne donne
// pas mieux sans scraper le profil) — utilisé pour la heatmap récente.
export async function getRecentlyPlayedGames(
  steamId: string
): Promise<RecentGame[]> {
  assertValidSteamId(steamId);
  const apiKey = getApiKey();
  const url = `${STEAM_API_BASE}/IPlayerService/GetRecentlyPlayedGames/v0001/?key=${encodeURIComponent(
    apiKey
  )}&steamid=${steamId}&format=json`;

  const res = await fetchWithTimeout(url, { cache: "no-store" });
  if (!res.ok) return [];

  const data = await res.json();
  return (data?.response?.games ?? []) as RecentGame[];
}

// Récupère le pourcentage de succès du joueur pour un jeu donné. Renvoie
// null si le profil est privé, ou si le jeu n'a pas de succès.
export async function getPlayerAchievements(
  steamId: string,
  appid: number
): Promise<PlayerAchievements | null> {
  assertValidSteamId(steamId);
  if (!Number.isInteger(appid) || appid <= 0) return null;
  const apiKey = getApiKey();

  return memoize(
    "achievements",
    `${steamId}:${appid}`,
    (value) => (value ? TTL.sixHours : TTL.oneHour),
    async () => {
      const url = `${STEAM_API_BASE}/ISteamUserStats/GetPlayerAchievements/v0001/?appid=${appid}&key=${encodeURIComponent(
        apiKey
      )}&steamid=${steamId}`;
      const res = await fetchWithTimeout(url, { cache: "no-store" });
      if (!res.ok) return null;
      const data = await res.json();
      const achievements = data?.playerstats?.achievements;
      if (!Array.isArray(achievements) || achievements.length === 0) {
        return null;
      }
      const unlocked = achievements.filter(
        (a: { achieved?: number }) => a.achieved === 1
      );
      const unlockedAt = unlocked
        .map((a: { unlocktime?: number }) => a.unlocktime ?? 0)
        .filter((t: number) => t > 0);
      return {
        total: achievements.length,
        unlocked: unlocked.length,
        percent: Math.round((unlocked.length / achievements.length) * 100),
        unlockedAt,
      };
    }
  );
}

export function pickRandomGame(games: SteamGame[]): SteamGame {
  if (games.length === 0) throw new Error("Bibliothèque vide");
  // crypto.getRandomValues pour un tirage uniforme et imprévisible
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const index = buf[0] % games.length;
  return games[index];
}

// N'accepte que les médias du CDN Steam, en https (l'API en sert parfois
// en http, bloqué par le navigateur).
export function steamCdnUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!url.hostname.endsWith(".steamstatic.com")) return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}

// Variante mise en cache (sans le playtimeForever, qui change). On
// stocke uniquement les données issues du Store, le playtime étant
// injecté à la sortie.
async function fetchGameDetailsRaw(
  appid: number
): Promise<Omit<GameDetails, "playtimeForever">> {
  if (!Number.isInteger(appid) || appid <= 0) {
    throw new Error("appid invalide");
  }
  return memoize(
    "gameDetails",
    String(appid),
    TTL.oneWeek,
    async () => {
      const url = `${STEAM_STORE_BASE}/appdetails?appids=${appid}&l=french&cc=fr`;
      const res = await fetchWithTimeout(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`Steam Store ${res.status}`);

      const data = await res.json();
      const entry = data?.[appid.toString()];
      if (!entry?.success || !entry.data) {
        throw new Error(`Détails introuvables pour appid ${appid}`);
      }
      const game = entry.data;

      return {
        appid,
        name: game.name,
        // Les jeux récents ont une URL de jaquette imprévisible (hash) :
        // on prend celle de l'API, l'ancienne forme en secours.
        headerImage:
          steamCdnUrl(game.header_image) ??
          `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg`,
        description: game.short_description || "Aucune description disponible.",
        genres: (game.genres || []).map(
          (g: { description: string }) => g.description
        ),
        // Steam renvoie parfois deux fois la même catégorie.
        tags: [
          ...new Set<string>(
            (game.categories || []).map(
              (c: { description: string }) => c.description
            )
          ),
        ].slice(0, 5),
        metacriticScore: game.metacritic?.score ?? null,
        releaseDate: game.release_date?.date || "Date inconnue",
        developers: game.developers || [],
        screenshots: (game.screenshots || [])
          .slice(0, 6)
          .map((shot: { path_full?: string }) => steamCdnUrl(shot.path_full))
          .filter(Boolean),
        movies: (game.movies || [])
          .slice(0, 1)
          .map((m: { hls_h264?: string; thumbnail?: string }) => ({
            hls: steamCdnUrl(m.hls_h264),
            thumbnail: steamCdnUrl(m.thumbnail) ?? "",
          }))
          .filter((m: { hls: string | null }) => m.hls),
        price: parsePriceOverview(game.price_overview, !!game.is_free),
      };
    }
  );
}

export async function getGameDetails(
  appid: number,
  playtimeForever: number
): Promise<GameDetails> {
  const raw = await fetchGameDetailsRaw(appid);
  return { ...raw, playtimeForever };
}

// Récupère uniquement les genres/release pour un échantillon de jeux —
// utilisé par l'agrégat genres et le filtre par décennie.
export interface GameMeta {
  appid: number;
  genres: string[];
  releaseYear: number | null;
}

export async function getGameMeta(appid: number): Promise<GameMeta | null> {
  try {
    const raw = await fetchGameDetailsRaw(appid);
    const year = parseReleaseYear(raw.releaseDate);
    return { appid, genres: raw.genres, releaseYear: year };
  } catch {
    return null;
  }
}

export function parseReleaseYear(releaseDate: string): number | null {
  // Steam renvoie au format "10 mai 2018" en français ou "May 10, 2018" en anglais.
  // On extrait juste les 4 chiffres de l'année.
  const m = releaseDate.match(/(\d{4})/);
  if (!m) return null;
  const year = Number(m[1]);
  return year >= 1970 && year <= 2100 ? year : null;
}

// Récupère les prix de plusieurs jeux d'un coup en passant des
// appids séparés par des virgules à appdetails avec filters=price_overview.
// Steam tolère plusieurs appids sur cet endpoint UNIQUEMENT avec ce filtre.
export async function getStorePrices(
  appids: number[],
  cc = "fr"
): Promise<Map<number, PriceOverview | null>> {
  const result = new Map<number, PriceOverview | null>();
  const BATCH_SIZE = 50;
  const batches: number[][] = [];
  for (let i = 0; i < appids.length; i += BATCH_SIZE) {
    batches.push(appids.slice(i, i + BATCH_SIZE));
  }

  await mapWithConcurrency(batches, 4, async (batch) => {
    const url = `${STEAM_STORE_BASE}/appdetails?appids=${batch.join(
      ","
    )}&filters=price_overview&cc=${encodeURIComponent(cc)}&l=french`;

    try {
      const res = await fetchWithTimeout(url, {
        next: { revalidate: 60 * 60 * 6 },
      });
      if (!res.ok) return;
      const data = await res.json();
      for (const appid of batch) {
        const entry = data?.[appid.toString()];
        result.set(
          appid,
          entry?.success
            ? parsePriceOverview(entry.data?.price_overview, false)
            : null
        );
      }
    } catch (e) {
      console.error("[steam] price batch failed:", e);
    }
  });

  return result;
}

export interface LibraryValue {
  totalCents: number;
  totalFormatted: string;
  currency: string;
}

export function sumPrices(
  games: SteamGame[],
  prices: Map<number, PriceOverview | null>
): LibraryValue {
  let totalCents = 0;
  let currency = "EUR";
  for (const game of games) {
    const price = prices.get(game.appid);
    if (!price || price.isFree) continue;
    totalCents += price.finalCents;
    currency = price.currency;
  }
  return {
    totalCents,
    totalFormatted: formatPrice(totalCents, currency),
    currency,
  };
}

function formatPrice(cents: number, currency: string): string {
  const value = cents / 100;
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value.toFixed(0)} ${currency}`;
  }
}
