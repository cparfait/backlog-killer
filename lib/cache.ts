// lib/cache.ts
//
// Cache à deux étages :
//   1. Map en mémoire (très rapide, perdue au redémarrage)
//   2. Fichier JSON par namespace dans `.cache/` (persistant)
//
// Pas de DB lourde — on stocke des objets sérialisables avec TTL. Les
// écritures disque sont throttlées (max 1 par 2s par namespace) pour
// éviter de saturer le filesystem en cas de bursts de requêtes.

import fs from "node:fs";
import { dataPath } from "./paths.ts";

interface Entry<T> {
  value: T;
  expiresAt: number;
}

interface NamespaceState {
  data: Map<string, Entry<unknown>>;
  // Appels en cours : deux demandes simultanées de la même clé partagent
  // la même requête réseau.
  inFlight: Map<string, Promise<unknown>>;
  persist: boolean;
  dirty: boolean;
  writeTimer: NodeJS.Timeout | null;
}

interface MemoizeOptions {
  // false : mémoire uniquement, rien n'est écrit sur le disque.
  persist?: boolean;
}

const WRITE_DEBOUNCE_MS = 2000;
const MAX_ENTRIES = 5000;

const stores = new Map<string, NamespaceState>();

function fileFor(namespace: string): string {
  return dataPath(".cache", `${namespace}.json`);
}

function loadNamespace(namespace: string, persist: boolean): NamespaceState {
  const existing = stores.get(namespace);
  if (existing) return existing;

  const state: NamespaceState = {
    data: new Map(),
    inFlight: new Map(),
    persist,
    dirty: false,
    writeTimer: null,
  };

  if (persist) {
    try {
      const raw = fs.readFileSync(fileFor(namespace), "utf-8");
      const parsed = JSON.parse(raw) as Record<string, Entry<unknown>>;
      const now = Date.now();
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v.expiresAt === "number" && v.expiresAt > now) {
          state.data.set(k, v);
        }
      }
    } catch {
      // pas de fichier ou JSON corrompu → on repart vide
    }
  }

  stores.set(namespace, state);
  return state;
}

function evict(state: NamespaceState, now: number) {
  if (state.data.size <= MAX_ENTRIES) return;
  for (const [k, v] of state.data) {
    if (v.expiresAt <= now) state.data.delete(k);
  }
  // Une Map conserve l'ordre d'insertion : on retire les plus anciennes.
  for (const k of state.data.keys()) {
    if (state.data.size <= MAX_ENTRIES) break;
    state.data.delete(k);
  }
}

function flushNamespace(namespace: string) {
  const state = stores.get(namespace);
  if (!state || !state.dirty) return;

  const target = fileFor(namespace);
  const tmp = `${target}.tmp`;
  try {
    fs.mkdirSync(dataPath(".cache"), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(state.data)));
    fs.renameSync(tmp, target);
    state.dirty = false;
  } catch (e) {
    console.error(`[cache] flush ${namespace} failed:`, e);
  }
}

function scheduleFlush(namespace: string, state: NamespaceState) {
  if (!state.persist) return;
  state.dirty = true;
  if (state.writeTimer) return;
  state.writeTimer = setTimeout(() => {
    state.writeTimer = null;
    flushNamespace(namespace);
  }, WRITE_DEBOUNCE_MS);
  // Permet au process de sortir si le timer est seul à le retenir.
  state.writeTimer.unref?.();
}

// `ttlMs` peut dépendre du résultat : un échec ou une absence de donnée ne
// doit pas être mémorisé aussi longtemps qu'une vraie réponse. Un TTL de 0
// signifie « ne pas mettre en cache ».
export async function memoize<T>(
  namespace: string,
  key: string,
  ttlMs: number | ((value: T) => number),
  fn: () => Promise<T>,
  { persist = true }: MemoizeOptions = {}
): Promise<T> {
  const state = loadNamespace(namespace, persist);
  const hit = state.data.get(key) as Entry<T> | undefined;
  if (hit && hit.expiresAt > Date.now()) return hit.value;

  const pending = state.inFlight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const promise = (async () => {
    const value = await fn();
    const ttl = typeof ttlMs === "function" ? ttlMs(value) : ttlMs;
    if (ttl > 0) {
      const now = Date.now();
      state.data.delete(key); // réinsertion en fin de Map
      state.data.set(key, { value, expiresAt: now + ttl });
      evict(state, now);
      scheduleFlush(namespace, state);
    }
    return value;
  })();

  state.inFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    state.inFlight.delete(key);
  }
}

export const TTL = {
  twoMinutes: 2 * 60 * 1000,
  oneHour: 60 * 60 * 1000,
  sixHours: 6 * 60 * 60 * 1000,
  oneDay: 24 * 60 * 60 * 1000,
  oneWeek: 7 * 24 * 60 * 60 * 1000,
  oneMonth: 30 * 24 * 60 * 60 * 1000,
};
