import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bk-cache-"));
process.env.BACKLOG_DATA_DIR = dir;
const { memoize } = await import("../cache.ts");
const { rateLimit } = await import("../rateLimit.ts");
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test("memoize — appels simultanés dédupliqués, puis servis du cache", async () => {
  let calls = 0;
  const load = () =>
    memoize("a", "k", 1000, async () => ++calls, { persist: false });
  assert.deepEqual(await Promise.all([load(), load(), load()]), [1, 1, 1]);
  assert.equal(await load(), 1);
});

test("memoize — TTL 0 : un échec n'est pas mémorisé", async () => {
  let calls = 0;
  const load = () =>
    memoize("b", "k", (v) => (v === null ? 0 : 1000), async () =>
      ++calls === 1 ? null : "ok"
    );
  assert.equal(await load(), null);
  assert.equal(await load(), "ok");
  assert.equal(await load(), "ok");
  assert.equal(calls, 2);
});

test("memoize — une erreur est propagée et laisse réessayer", async () => {
  let calls = 0;
  const load = () =>
    memoize("c", "k", 1000, async () => {
      if (++calls === 1) throw new Error("boom");
      return calls;
    });
  await assert.rejects(load(), /boom/);
  assert.equal(await load(), 2);
});

test("memoize — persist:false n'écrit rien sur le disque", async () => {
  await memoize("secret", "k", 1000, async () => 1, { persist: false });
  await memoize("public", "k", 60_000, async () => 1);
  await new Promise((resolve) => setTimeout(resolve, 2200));
  const files = fs.readdirSync(path.join(dir, ".cache"));
  assert.ok(files.includes("public.json"));
  assert.ok(!files.includes("secret.json"));
  assert.ok(files.every((f) => !f.endsWith(".tmp")));
});

test("rateLimit — bloque au-delà du quota, par clé, puis se réarme", () => {
  assert.equal(rateLimit("u1", 2, 1000, 0), 0);
  assert.equal(rateLimit("u1", 2, 1000, 0), 0);
  assert.equal(rateLimit("u1", 2, 1000, 500), 1);
  assert.equal(rateLimit("u2", 2, 1000, 500), 0);
  assert.equal(rateLimit("u1", 2, 1000, 1000), 0);
});
