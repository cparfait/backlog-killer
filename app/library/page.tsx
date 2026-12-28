"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  formatPlaytime,
  GameCard,
  type DrawnGame,
} from "@/app/_components/GameCard";
import { GameThumb } from "@/app/_components/GameThumb";
import type { DrawNotice } from "@/lib/steam/drawGame";
import { buildQuery, DECADES, DEFAULT_FILTERS, GENRES } from "@/lib/filters";
import { useStoredFilters } from "./useStoredFilters";

// ─── Types ────────────────────────────────────────────────────────────
interface RandomResult extends DrawnGame {
  notice?: DrawNotice | null;
  totalGames: number;
  poolSize: number;
}

interface DuelResult {
  contenders: [DrawnGame, DrawnGame];
  notice: DrawNotice | null;
  totalGames: number;
  poolSize: number;
}

interface SteamGame {
  appid: number;
  name: string;
  playtime_forever: number;
}

interface Session {
  isLoggedIn: boolean;
  name?: string;
  avatar?: string;
}

type Mode = "solo" | "duel";

const NOTICES: Record<DrawNotice, string> = {
  duration_unavailable:
    "HowLongToBeat ne répond pas : le filtre de durée a été ignoré.",
  closest_match:
    "Aucun jeu ne respecte tous tes filtres : voici le plus proche.",
};

// ─── Roue de la chance ────────────────────────────────────────────────
function SpinningWheel({ games }: { games: SteamGame[] }) {
  // Point de départ aléatoire, puis un pas fixe premier avec 16 : la roue
  // varie d'un tirage à l'autre sans changer pendant l'animation.
  const [seed] = useState(() => Math.random());
  const samples = useMemo(() => {
    if (games.length === 0) return [];
    const start = Math.floor(seed * games.length);
    return Array.from(
      { length: 16 },
      (_, i) => games[(start + i * 7919) % games.length]
    );
  }, [games, seed]);

  if (samples.length === 0) {
    return (
      <div className="bg-zinc-900/60 backdrop-blur rounded-3xl h-[420px] flex items-center justify-center border border-zinc-800">
        <p className="text-zinc-500 animate-pulse">Tirage en cours...</p>
      </div>
    );
  }

  return (
    <div className="bg-zinc-900/60 backdrop-blur rounded-3xl border border-zinc-800 overflow-hidden h-[420px] flex flex-col items-center justify-center gap-6 relative">
      <p className="text-zinc-400 text-sm font-medium tracking-wider uppercase animate-pulse">
        🎰 Tirage en cours
      </p>
      <div className="relative w-full max-w-2xl h-32 overflow-hidden">
        <div className="absolute inset-y-0 left-1/2 w-0.5 bg-gradient-to-b from-transparent via-blue-500 to-transparent -translate-x-1/2 z-10" />
        <div className="flex animate-wheel-spin gap-3 absolute top-1/2 -translate-y-1/2">
          {[...samples, ...samples].map((g, i) => (
            <div
              key={i}
              className="w-52 h-28 rounded-xl overflow-hidden flex-shrink-0 bg-black shadow-xl"
            >
              <GameThumb appid={g.appid} name={g.name} variant="header" className="w-full h-full object-cover opacity-70" />
            </div>
          ))}
        </div>
        <div className="absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-zinc-900 to-transparent z-10 pointer-events-none" />
        <div className="absolute inset-y-0 right-0 w-32 bg-gradient-to-l from-zinc-900 to-transparent z-10 pointer-events-none" />
      </div>
      <style jsx>{`
        @keyframes wheel-spin {
          0% { transform: translateX(0) translateY(-50%); }
          100% { transform: translateX(-50%) translateY(-50%); }
        }
        .animate-wheel-spin {
          animation: wheel-spin 1.6s cubic-bezier(0.2, 0.8, 0.3, 1) infinite;
        }
      `}</style>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────
export default function LibraryPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("solo");
  const { filters: storedFilters, setFilters } = useStoredFilters();
  const filters = storedFilters ?? DEFAULT_FILTERS;
  const [solo, setSolo] = useState<RandomResult | null>(null);
  const [duel, setDuel] = useState<DuelResult | null>(null);
  const [chosen, setChosen] = useState<DrawnGame | null>(null);
  const [games, setGames] = useState<SteamGame[]>([]);
  const [search, setSearch] = useState("");
  const [loadingDraw, setLoadingDraw] = useState(true);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const drawSeq = useRef(0);

  // Fermeture du drawer avec Escape
  useEffect(() => {
    if (!libraryOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLibraryOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [libraryOpen]);

  const fetchDraw = async () => {
    const seq = ++drawSeq.current;
    setLoadingDraw(true);
    setError(null);
    setChosen(null);
    try {
      const path = mode === "duel" ? "/api/library/duel" : "/api/library/random";
      const res = await fetch(`${path}${buildQuery(filters)}`);
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (data.code === "setup_required") {
        router.replace("/setup");
        return;
      }
      if (seq !== drawSeq.current) return;
      if (data.error) throw new Error(data.error);
      if (mode === "duel") {
        setDuel(data);
        setSolo(null);
      } else {
        setSolo(data);
        setDuel(null);
      }
    } catch (e) {
      if (seq !== drawSeq.current) return;
      setError(e instanceof Error ? e.message : "Erreur inconnue");
    } finally {
      if (seq === drawSeq.current) setLoadingDraw(false);
    }
  };

  const fetchGame = async (appid: number) => {
    const seq = ++drawSeq.current;
    setMode("solo");
    setLoadingDraw(true);
    setError(null);
    setChosen(null);
    setDuel(null);
    setLibraryOpen(false); // ferme le drawer après sélection
    try {
      const res = await fetch(`/api/library/game/${appid}`);
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      if (data.code === "setup_required") {
        router.replace("/setup");
        return;
      }
      if (seq !== drawSeq.current) return;
      if (data.error) throw new Error(data.error);
      setSolo(data);
    } catch (e) {
      if (seq !== drawSeq.current) return;
      setError(e instanceof Error ? e.message : "Erreur inconnue");
    } finally {
      if (seq === drawSeq.current) setLoadingDraw(false);
    }
  };

  useEffect(() => {
    if (!storedFilters) return;
    // Si on arrive avec ?game=APPID, on charge directement ce jeu
    // au lieu de tirer au hasard.
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const gameParam = params.get("game");
      if (gameParam) {
        const appid = Number(gameParam);
        if (Number.isInteger(appid) && appid > 0) {
          // Lance un chargement réseau : l'indicateur d'attente doit
          // s'afficher tout de suite.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          fetchGame(appid);
          // Nettoie l'URL pour éviter qu'un refresh recharge en boucle
          window.history.replaceState({}, "", "/library");
          return;
        }
      }
    }
    fetchDraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, storedFilters]);

  useEffect(() => {
    fetch("/api/library")
      .then((r) => r.json())
      .then((data) => setGames(data.games ?? []))
      .catch(() => {}) // le tirage affiche déjà l'erreur
      .finally(() => setLoadingLibrary(false));
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then(setSession)
      .catch(() => {});
  }, []);

  const filteredGames = games.filter((g) =>
    g.name.toLowerCase().includes(search.toLowerCase())
  );

  const totalGames = solo?.totalGames ?? duel?.totalGames ?? games.length ?? 0;
  const poolSize = solo?.poolSize ?? duel?.poolSize ?? null;
  const notice = solo?.notice ?? duel?.notice ?? null;
  const hasFilters =
    filters.unplayed ||
    filters.maxHours > 0 ||
    filters.minScore > 0 ||
    filters.notPlayedSinceMonths > 0 ||
    filters.genres.length > 0 ||
    filters.decades.length > 0;

  return (
    <main className="min-h-screen bg-gradient-to-br from-zinc-950 via-zinc-950 to-zinc-900 text-white">

      {/* ── Header ── */}
      <header className="sticky top-0 z-30 bg-zinc-950/80 backdrop-blur border-b border-zinc-800/60">
        <div className="max-w-[1600px] mx-auto px-6 lg:px-10 py-4 flex items-center gap-4">
          <Link
            href="/"
            className="text-zinc-400 hover:text-white transition-colors text-sm font-medium"
          >
            ← Accueil
          </Link>
          <div className="h-6 w-px bg-zinc-800" />
          <h1 className="text-lg font-bold tracking-tight">🎮 Backlog Killer</h1>
          <div className="ml-auto flex items-center gap-3">
            <button
              onClick={() => setLibraryOpen(true)}
              className="text-sm text-zinc-300 hover:text-white bg-zinc-900/60 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 px-4 py-2 rounded-lg transition-all flex items-center gap-2"
            >
              📚 Bibliothèque
              {games.length > 0 && (
                <span className="bg-zinc-800 text-zinc-400 text-xs px-1.5 py-0.5 rounded-md font-medium">
                  {games.length}
                </span>
              )}
            </button>
            <Link
              href="/library/compare"
              className="text-sm text-zinc-300 hover:text-white bg-zinc-900/60 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 px-4 py-2 rounded-lg transition-all"
            >
              👥 Comparer
            </Link>
            {session?.isLoggedIn && session.avatar && (
              <div className="flex items-center gap-2 bg-zinc-900/60 border border-zinc-800 px-3 py-1.5 rounded-lg">
                <Image
                  src={session.avatar}
                  alt={session.name ?? ""}
                  width={28}
                  height={28}
                  className="rounded-full"
                />
                <span className="text-sm text-zinc-300 hidden sm:inline">
                  {session.name}
                </span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── Main : tirage en pleine largeur ── */}
      <div className="max-w-5xl mx-auto px-6 lg:px-10 py-8">

        <div className="space-y-6 min-w-0">

          {/* Mode + filtres */}
          <div className="bg-zinc-900/40 backdrop-blur border border-zinc-800 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="inline-flex bg-black/40 rounded-xl p-1 border border-zinc-800">
                <ModePill
                  active={mode === "solo"}
                  onClick={() => setMode("solo")}
                  label="🎲 Solo"
                />
                <ModePill
                  active={mode === "duel"}
                  onClick={() => setMode("duel")}
                  label="⚔️ Duel"
                />
              </div>
              <button
                onClick={fetchDraw}
                disabled={loadingDraw}
                className="text-sm font-medium text-blue-300 hover:text-blue-200 bg-blue-950/40 hover:bg-blue-900/40 border border-blue-900/50 hover:border-blue-700 px-4 py-2 rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                🎲 Re-tirer
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-zinc-500 uppercase tracking-wider mr-1">
                Filtres
              </span>
              <FilterChip
                label="🌱 Jamais joué"
                active={filters.unplayed}
                onClick={() =>
                  setFilters((f) => ({ ...f, unplayed: !f.unplayed }))
                }
              />
              <FilterChip
                label="⚡ Ce soir (<2h)"
                active={filters.maxHours === 2}
                onClick={() =>
                  setFilters((f) => ({
                    ...f,
                    maxHours: f.maxHours === 2 ? 0 : 2,
                  }))
                }
              />
              <FilterChip
                label="📖 Court (<10h)"
                active={filters.maxHours === 10}
                onClick={() =>
                  setFilters((f) => ({
                    ...f,
                    maxHours: f.maxHours === 10 ? 0 : 10,
                  }))
                }
              />
              <FilterChip
                label="⭐ Bien noté (≥80)"
                active={filters.minScore === 80}
                onClick={() =>
                  setFilters((f) => ({
                    ...f,
                    minScore: f.minScore === 80 ? 0 : 80,
                  }))
                }
              />
              <FilterChip
                label="💤 Oublié 6 mois"
                active={filters.notPlayedSinceMonths === 6}
                onClick={() =>
                  setFilters((f) => ({
                    ...f,
                    notPlayedSinceMonths:
                      f.notPlayedSinceMonths === 6 ? 0 : 6,
                  }))
                }
              />
              <FilterChip
                label="🕰️ Oublié 1 an"
                active={filters.notPlayedSinceMonths === 12}
                onClick={() =>
                  setFilters((f) => ({
                    ...f,
                    notPlayedSinceMonths:
                      f.notPlayedSinceMonths === 12 ? 0 : 12,
                  }))
                }
              />
              {hasFilters && (
                <button
                  onClick={() => setFilters(() => DEFAULT_FILTERS)}
                  className="text-xs text-zinc-500 hover:text-zinc-300 ml-auto"
                >
                  Tout réinitialiser
                </button>
              )}
            </div>

            {/* Filtres avancés : genres + décennies */}
            <div className="space-y-3 pt-1 border-t border-zinc-800/40">
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2 mt-2">
                  Genre
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {GENRES.map(({ value: genre, label }) => {
                    const active = filters.genres.includes(genre);
                    return (
                      <FilterChip
                        key={genre}
                        label={label}
                        active={active}
                        onClick={() =>
                          setFilters((f) => ({
                            ...f,
                            genres: active
                              ? f.genres.filter((x) => x !== genre)
                              : [...f.genres, genre],
                          }))
                        }
                      />
                    );
                  })}
                </div>
              </div>
              <div>
                <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2">
                  Décennie de sortie
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DECADES.map((d) => {
                    const active = filters.decades.includes(d.value);
                    return (
                      <FilterChip
                        key={d.value}
                        label={d.label}
                        active={active}
                        onClick={() =>
                          setFilters((f) => ({
                            ...f,
                            decades: active
                              ? f.decades.filter((x) => x !== d.value)
                              : [...f.decades, d.value],
                          }))
                        }
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {poolSize !== null && (
              <p className="text-xs text-zinc-500">
                Pool actuel :{" "}
                <span className="text-zinc-300 font-medium">{poolSize}</span> /{" "}
                {totalGames} jeux
              </p>
            )}
          </div>

          {notice && !loadingDraw && !error && (
            <p
              role="status"
              className="bg-amber-950/30 border border-amber-900/50 text-amber-200 text-sm rounded-xl px-4 py-3"
            >
              {NOTICES[notice]}
            </p>
          )}

          {/* Contenu : roue / erreur / résultat */}
          {loadingDraw ? (
            <SpinningWheel games={games} />
          ) : error ? (
            <div className="bg-rose-950/40 border border-rose-800/60 rounded-3xl p-8 text-center">
              <p className="text-rose-300 mb-2 text-lg">⚠️ {error}</p>
              <p className="text-zinc-500 text-sm">
                Essaie d&apos;assouplir les filtres ou vérifie que ton profil
                Steam est en mode Public.
              </p>
            </div>
          ) : mode === "solo" && solo ? (
            <GameCard drawn={solo} />
          ) : mode === "duel" && duel ? (
            chosen ? (
              <div className="space-y-4">
                <p className="text-center text-zinc-400 text-sm">
                  ✅ Tu as choisi :
                </p>
                <GameCard drawn={chosen} highlight />
                <button
                  onClick={() => {
                    setChosen(null);
                    fetchDraw();
                  }}
                  className="w-full bg-zinc-900/60 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-zinc-300 py-3 rounded-xl transition-colors"
                >
                  ⚔️ Nouveau duel
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4">
                {duel.contenders.map((c, i) => (
                  <GameCard
                    key={c.game.appid + "-" + i}
                    drawn={c}
                    onAccept={() => setChosen(c)}
                    compact
                  />
                ))}
              </div>
            )
          ) : null}
        </div>

      </div>

      {/* ── Drawer bibliothèque ── */}
      <LibraryDrawer
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        games={filteredGames}
        totalGames={totalGames}
        search={search}
        onSearchChange={setSearch}
        loading={loadingLibrary}
        activeAppId={
          mode === "solo" && solo?.game.appid ? solo.game.appid : null
        }
        onSelect={fetchGame}
      />
    </main>
  );
}

function LibraryDrawer({
  open,
  onClose,
  games,
  totalGames,
  search,
  onSearchChange,
  loading,
  activeAppId,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  games: SteamGame[];
  totalGames: number;
  search: string;
  onSearchChange: (v: string) => void;
  loading: boolean;
  activeAppId: number | null;
  onSelect: (appid: number) => void;
}) {
  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity ${
          open ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <aside
        className={`fixed top-0 right-0 bottom-0 w-full sm:w-[440px] bg-zinc-950/95 backdrop-blur-xl border-l border-zinc-800 z-50 flex flex-col transition-transform duration-300 shadow-2xl ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
        role="dialog"
        inert={!open}
        aria-label="Ma bibliothèque Steam"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/60 flex-shrink-0">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              📚 Bibliothèque
            </h2>
            {totalGames > 0 && (
              <p className="text-xs text-zinc-500 mt-0.5">
                {totalGames.toLocaleString("fr-FR")} jeux Steam
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white bg-zinc-900/60 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 w-9 h-9 rounded-lg transition-all flex items-center justify-center"
            aria-label="Fermer"
          >
            ✕
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-4 flex-shrink-0">
          <input
            type="text"
            placeholder="🔍 Rechercher un jeu..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full bg-zinc-900/60 border border-zinc-800 text-white placeholder-zinc-500 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-blue-600 focus:bg-zinc-900 transition-colors"
          />
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto px-5 pb-5 space-y-1.5 scrollbar-thin">
          {loading ? (
            <div className="text-zinc-500 text-sm text-center py-12 animate-pulse">
              Chargement...
            </div>
          ) : (
            games.map((game) => {
              const isActive = activeAppId === game.appid;
              return (
                <button
                  key={game.appid}
                  onClick={() => onSelect(game.appid)}
                  className={`w-full flex items-center gap-3 border rounded-lg px-3 py-2 transition-all group text-left ${
                    isActive
                      ? "bg-blue-950/40 border-blue-700"
                      : "bg-zinc-900/40 hover:bg-zinc-800/60 border-zinc-800 hover:border-zinc-700"
                  }`}
                >
                  <GameThumb appid={game.appid} name={game.name} className="w-12 h-6 object-cover rounded flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-sm font-medium truncate ${
                        isActive
                          ? "text-white"
                          : "text-zinc-200 group-hover:text-white"
                      }`}
                    >
                      {game.name}
                    </p>
                    <p className="text-zinc-600 text-xs">
                      {formatPlaytime(game.playtime_forever)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
          {!loading && games.length === 0 && (
            <p className="text-zinc-500 text-sm text-center py-12">
              Aucun résultat pour &quot;{search}&quot;
            </p>
          )}
        </div>
      </aside>
    </>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`text-xs font-medium px-3 py-1.5 rounded-full border transition-all ${
        active
          ? "bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-900/40"
          : "bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-600"
      }`}
    >
      {label}
    </button>
  );
}

function ModePill({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${
        active
          ? "bg-blue-600 text-white shadow-md shadow-blue-900/40"
          : "text-zinc-400 hover:text-white"
      }`}
    >
      {label}
    </button>
  );
}
