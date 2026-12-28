// drawOne avec un faux réseau : Store Steam simulé, HLTB et OpenCritic en
// panne (leur état réel depuis qu'ils ont fermé leurs accès).

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SteamGame } from "../steamApi.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bk-draw-"));
process.env.BACKLOG_DATA_DIR = dir;
const { drawOne } = await import("../drawGame.ts");

const STORE: Record<string, object> = {
  1: { genre: "Action", year: 2012, score: 90 },
  2: { genre: "Indépendant", year: 2021, score: 60 },
  3: { genre: "RPG", year: 1998 },
};
const calls = { store: 0, hltb: 0, opencritic: 0 };
const realFetch = globalThis.fetch;

before(() => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "howlongtobeat.com") {
      calls.hltb++;
      return new Response("<title>Client Challenge</title>");
    }
    if (url.hostname === "api.opencritic.com") {
      calls.opencritic++;
      return new Response("{}", { status: 400 });
    }
    assert.equal(url.hostname, "store.steampowered.com");
    calls.store++;
    const appid = url.searchParams.get("appids")!;
    const game = STORE[appid] as
      | { genre: string; year: number; score?: number }
      | undefined;
    if (!game) return Response.json({ [appid]: { success: false } });
    return Response.json({
      [appid]: {
        success: true,
        data: {
          name: `Jeu ${appid}`,
          genres: [{ description: game.genre }],
          categories: [{ description: "Solo" }, { description: "Solo" }],
          release_date: { date: `10 mai ${game.year}` },
          metacritic: game.score ? { score: game.score } : undefined,
          movies: [
            { hls_h264: "http://video.akamai.steamstatic.com/a.m3u8" },
          ],
          screenshots: [{ path_full: "https://evil.example/x.jpg" }],
        },
      },
    });
  };
});
after(() => {
  globalThis.fetch = realFetch;
  fs.rmSync(dir, { recursive: true, force: true });
});

const pool = [1, 2, 3, 404].map(
  (appid): SteamGame => ({
    appid,
    name: `Jeu ${appid}`,
    playtime_forever: 0,
    img_icon_url: "",
    has_community_visible_stats: false,
  })
);

test("respecte genre et décennie", async () => {
  const byGenre = await drawOne(pool, { genres: ["Indépendant"] });
  assert.equal(byGenre?.drawn.game.appid, 2);
  assert.equal(byGenre?.notice, null);
  const byDecade = await drawOne(pool, { decades: [1990] });
  assert.equal(byDecade?.drawn.game.appid, 3);
});

test("note : Metacritic prend le relais d'OpenCritic", async () => {
  const result = await drawOne(pool, { minScore: 80 });
  assert.equal(result?.drawn.game.appid, 1);
  assert.equal(result?.notice, null);
});

test("HLTB en panne : filtre durée ignoré et signalé", async () => {
  const result = await drawOne(pool, { maxHours: 2, genres: ["RPG"] });
  assert.equal(result?.drawn.game.appid, 3);
  assert.equal(result?.notice, "duration_unavailable");
});

test("aucun jeu conforme : renvoie le plus proche et le signale", async () => {
  const result = await drawOne(pool, { genres: ["RPG"], decades: [2020] });
  assert.equal(result?.notice, "closest_match");
  assert.equal(result?.drawn.game.appid, 3); // bon genre > bonne décennie
});

test("exclusion, bibliothèque vide, jeux retirés du Store", async () => {
  const second = await drawOne(pool, { genres: ["RPG"] }, new Set([3]));
  assert.notEqual(second?.drawn.game.appid, 3);
  assert.equal(await drawOne([], {}), null);
  assert.equal(await drawOne([pool[3]], {}), null);
});

test("médias : https forcé, domaines étrangers et doublons écartés", async () => {
  const result = await drawOne([pool[0]], {});
  const game = result!.drawn.game;
  assert.equal(
    game.movies[0].hls,
    "https://video.akamai.steamstatic.com/a.m3u8"
  );
  assert.deepEqual(game.screenshots, []);
  assert.deepEqual(game.tags, ["Solo"]);
});

test("services en panne : interrogés une seule fois", () => {
  assert.equal(calls.hltb, 1);
  assert.equal(calls.opencritic, 1);
});
