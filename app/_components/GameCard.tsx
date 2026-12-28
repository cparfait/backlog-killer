"use client";

import { useState } from "react";
import Image from "next/image";

import type {
  PlayerAchievements,
  PriceOverview,
} from "@/lib/steam/steamApi";
import type { DrawnGame } from "@/lib/steam/drawGame";

export type { DrawnGame };

// ─── Helpers ──────────────────────────────────────────────────────────
export function formatPlaytime(minutes: number): string {
  if (minutes === 0) return "Jamais joué";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return `${h}h ${m.toString().padStart(2, "0")}`;
}

function scoreColor(score: number | null): string {
  if (!score) return "text-zinc-500";
  if (score >= 85) return "text-emerald-400";
  if (score >= 70) return "text-amber-400";
  return "text-rose-400";
}

const HLS_MIME = "application/vnd.apple.mpegurl";

// ─── Composant ────────────────────────────────────────────────────────
export function GameCard({
  drawn,
  onAccept,
  highlight,
  compact,
}: {
  drawn: DrawnGame;
  onAccept?: () => void;
  highlight?: boolean;
  compact?: boolean;
}) {
  const { game, hltb, opencritic, achievements } = drawn;
  const [showVideo, setShowVideo] = useState(false);
  const trailer = game.movies[0];
  const score = opencritic.score ?? game.metacriticScore;
  const storeUrl = `https://store.steampowered.com/app/${game.appid}`;

  // Steam ne diffuse plus ses trailers qu'en HLS. Les navigateurs qui ne
  // le lisent pas (Firefox) ouvrent la page du jeu à la place.
  const playTrailer = () => {
    if (document.createElement("video").canPlayType(HLS_MIME)) {
      setShowVideo(true);
    } else {
      window.open(storeUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <article
      className={`bg-zinc-900/60 backdrop-blur rounded-3xl overflow-hidden border transition-all ${
        highlight
          ? "border-blue-500 ring-2 ring-blue-500/30 shadow-2xl shadow-blue-900/30"
          : "border-zinc-800 shadow-xl shadow-black/40"
      }`}
    >
      <div className="relative w-full aspect-[460/215] bg-black">
        {showVideo && trailer ? (
          <video
            src={trailer.hls}
            poster={trailer.thumbnail || undefined}
            onError={() => setShowVideo(false)}
            controls
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover bg-black"
          />
        ) : (
          <>
            <Image
              src={game.headerImage}
              alt={game.name}
              fill
              className="object-cover"
              unoptimized
              priority
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            {trailer && (
              <button
                onClick={playTrailer}
                className="absolute inset-0 flex items-center justify-center bg-black/30 hover:bg-black/50 transition-colors group"
                aria-label="Lire le trailer"
              >
                <span className="bg-white/95 text-black w-16 h-16 rounded-full flex items-center justify-center text-2xl shadow-2xl group-hover:scale-110 transition-transform">
                  ▶
                </span>
              </button>
            )}
            {game.price?.discountPercent ? (
              <div className="absolute top-4 left-4 bg-emerald-500 text-black font-bold text-sm px-3 py-1.5 rounded-lg shadow-lg">
                -{game.price.discountPercent}%
              </div>
            ) : null}
            {score != null && score >= 85 && (
              <div className="absolute top-4 right-4 bg-amber-500 text-black font-bold text-xs px-3 py-1.5 rounded-lg shadow-lg flex items-center gap-1">
                ⭐ {score}
              </div>
            )}
          </>
        )}
      </div>

      <div className={`${compact ? "p-5 space-y-4" : "p-7 space-y-5"}`}>
        <header>
          <h3
            className={`${compact ? "text-2xl" : "text-3xl"} font-bold text-white tracking-tight`}
          >
            {game.name}
          </h3>
          <p className="text-zinc-500 text-sm mt-1.5">
            {game.developers.join(", ")}{" "}
            <span className="text-zinc-700 mx-1">·</span> {game.releaseDate}
          </p>
        </header>

        <p className="text-zinc-300 text-sm leading-relaxed line-clamp-3">
          {game.description}
        </p>

        {(game.genres.length > 0 || game.tags.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {[...new Set([...game.genres, ...game.tags])].slice(0, 7).map((tag) => (
              <span
                key={tag}
                className="bg-zinc-800/60 border border-zinc-700/60 text-zinc-300 text-xs px-2.5 py-1 rounded-md"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {!compact && game.screenshots.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-thin">
            {game.screenshots.slice(0, 5).map((url) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={url}
                src={url}
                loading="lazy"
                alt=""
                className="h-24 rounded-lg flex-shrink-0 object-cover border border-zinc-800"
              />
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat
            value={score ?? "—"}
            label={
              opencritic.score == null && score != null
                ? "Metacritic"
                : "OpenCritic"
            }
            colorClass={scoreColor(score)}
          />
          <Stat
            value={hltb.mainStory ? `${hltb.mainStory}h` : "—"}
            label="Histoire"
          />
          <Stat
            value={formatPlaytime(game.playtimeForever)}
            label="Ton temps"
            colorClass="text-blue-400"
          />
          <PriceStat price={game.price} />
        </div>

        {achievements && achievements.total > 0 && (
          <AchievementsBar achievements={achievements} />
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <a
            href={`steam://run/${game.appid}`}
            className="flex-1 bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-semibold text-center py-3 rounded-xl transition-all flex items-center justify-center gap-2"
          >
            ▶ Lancer dans Steam
          </a>
          <a
            href={storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-zinc-800/60 hover:bg-zinc-800 border border-zinc-700 hover:border-zinc-600 text-zinc-200 font-medium px-5 py-3 rounded-xl transition-colors text-center"
          >
            Steam Store
          </a>
        </div>

        {onAccept && (
          <button
            onClick={onAccept}
            className="w-full bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-semibold py-3 rounded-xl transition-all"
          >
            ⚔️ Je choisis celui-ci
          </button>
        )}
      </div>
    </article>
  );
}

function Stat({
  value,
  label,
  colorClass,
}: {
  value: React.ReactNode;
  label: string;
  colorClass?: string;
}) {
  return (
    <div className="bg-black/30 rounded-xl p-3 text-center min-w-0 border border-zinc-800/50">
      <p className={`text-lg font-bold truncate ${colorClass ?? "text-white"}`}>
        {value}
      </p>
      <p className="text-zinc-500 text-[10px] mt-1 uppercase tracking-wider truncate">
        {label}
      </p>
    </div>
  );
}

function AchievementsBar({
  achievements,
}: {
  achievements: PlayerAchievements;
}) {
  const { unlocked, total, percent } = achievements;
  const fillClass =
    percent >= 90
      ? "bg-gradient-to-r from-amber-400 to-amber-300"
      : percent >= 50
      ? "bg-gradient-to-r from-blue-500 to-violet-500"
      : percent > 0
      ? "bg-gradient-to-r from-emerald-500 to-emerald-400"
      : "bg-zinc-700";
  const textClass =
    percent >= 90
      ? "text-amber-300"
      : percent >= 50
      ? "text-blue-300"
      : percent > 0
      ? "text-emerald-300"
      : "text-zinc-400";
  return (
    <div className="bg-black/30 border border-zinc-800/50 rounded-xl p-3">
      <div className="flex items-baseline justify-between mb-2">
        <p className="text-zinc-500 text-[10px] uppercase tracking-wider">
          🏆 Succès débloqués
        </p>
        <p className={`text-sm font-semibold ${textClass}`}>
          {unlocked} / {total}{" "}
          <span className="text-zinc-500 font-normal">· {percent}%</span>
        </p>
      </div>
      <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-700 ${fillClass}`}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function PriceStat({ price }: { price: PriceOverview | null }) {
  return (
    <div className="bg-black/30 rounded-xl p-3 text-center min-w-0 border border-zinc-800/50">
      {price?.isFree ? (
        <p className="text-lg font-bold text-emerald-400 truncate">Gratuit</p>
      ) : price ? (
        <>
          <p className="text-lg font-bold text-white truncate">
            {price.formatted}
          </p>
          {price.discountPercent > 0 && (
            <p className="text-[10px] text-zinc-500 line-through truncate">
              {(price.initialCents / 100).toLocaleString("fr-FR", {
                style: "currency",
                currency: price.currency,
              })}
            </p>
          )}
        </>
      ) : (
        <p className="text-lg font-bold text-zinc-500">—</p>
      )}
      <p className="text-zinc-500 text-[10px] mt-1 uppercase tracking-wider truncate">
        Prix
      </p>
    </div>
  );
}
