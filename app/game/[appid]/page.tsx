"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GameCard } from "@/app/_components/GameCard";
import type { DrawnGame } from "@/app/_components/GameCard";

export default function GamePage({
  params,
}: {
  params: Promise<{ appid: string }>;
}) {
  const { appid } = use(params);
  const router = useRouter();
  const [data, setData] = useState<DrawnGame | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/library/game/${appid}`)
      .then(async (r) => {
        const json = await r.json();
        if (json.code === "setup_required") {
          router.replace("/setup");
          return;
        }
        if (r.status === 401) {
          router.replace("/");
          return;
        }
        if (!r.ok) throw new Error(json.error || "Erreur");
        setData(json);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Erreur"))
      .finally(() => setLoading(false));
  }, [appid, router]);

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white">
      <nav className="sticky top-0 z-30 bg-[#0a0a0f]/70 backdrop-blur-2xl border-b border-white/[0.06]">
        <div className="max-w-5xl mx-auto px-5 lg:px-8 h-16 flex items-center gap-5">
          <Link
            href="/"
            className="text-white/30 hover:text-white/70 transition-colors text-sm font-medium"
          >
            ← Accueil
          </Link>
          <div className="h-5 w-px bg-white/[0.06]" />
          <Link
            href="/library"
            className="text-white/30 hover:text-white/70 transition-colors text-sm font-medium"
          >
            Bibliothèque
          </Link>
          <div className="h-5 w-px bg-white/[0.06]" />
          <h1 className="text-[15px] font-semibold tracking-tight text-white/80">
            Fiche jeu
          </h1>
        </div>
      </nav>

      <div className="max-w-3xl mx-auto px-5 lg:px-8 py-10">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <div className="w-10 h-10 border-2 border-white/10 border-t-blue-500 rounded-full animate-spin" />
            <p className="text-white/30 text-sm">Chargement…</p>
          </div>
        ) : error ? (
          <div className="bg-rose-950/30 border border-rose-900/40 rounded-2xl p-6 text-rose-300">
            {error}
          </div>
        ) : data ? (
          <GameCard drawn={data} />
        ) : null}
      </div>
    </main>
  );
}
