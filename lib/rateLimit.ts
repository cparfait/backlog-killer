// lib/rateLimit.ts
//
// Limiteur à fenêtre fixe, en mémoire. Protège surtout le quota de la clé
// API Steam (100 000 appels/jour) et du Store (~200 appels / 5 min) : un
// seul appel à /compare ou /genres peut en déclencher des dizaines.

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;
const buckets = new Map<string, Bucket>();

// Renvoie 0 si l'appel est autorisé, sinon le nombre de secondes à attendre.
export function rateLimit(
  key: string,
  limit: number,
  windowMs = 60_000,
  now = Date.now()
): number {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) prune(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return 0;
  }
  if (bucket.count >= limit) {
    return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  }
  bucket.count++;
  return 0;
}

function prune(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  if (buckets.size >= MAX_BUCKETS) buckets.clear();
}
