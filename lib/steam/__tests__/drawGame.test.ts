// Tests pour la logique de filtrage de drawGame.
// Lancement : `npm test`
//
// On teste uniquement les fonctions pures (applyPreFilters, parseFiltersFromQuery)
// drawOne est couvert séparément dans drawOne.test.ts.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyPreFilters,
  parseFiltersFromQuery,
  type DrawFilters,
} from "../drawGame.ts";
import type { SteamGame } from "../steamApi.ts";

function game(
  appid: number,
  playtime = 0,
  rtimeLastPlayed = 0,
  name = `Game ${appid}`
): SteamGame {
  return {
    appid,
    name,
    playtime_forever: playtime,
    rtime_last_played: rtimeLastPlayed,
    img_icon_url: "",
    has_community_visible_stats: false,
  };
}

test("applyPreFilters — sans filtre, renvoie tout", () => {
  const games = [game(1, 60), game(2, 0)];
  assert.equal(applyPreFilters(games, {}).length, 2);
});

test("applyPreFilters — unplayed garde uniquement playtime=0", () => {
  const games = [game(1, 60), game(2, 0), game(3, 120)];
  const filtered = applyPreFilters(games, { unplayed: true });
  assert.deepEqual(filtered.map((g) => g.appid), [2]);
});

test("applyPreFilters — notPlayedSinceMonths exclut les jeux récents", () => {
  const now = Math.floor(Date.now() / 1000);
  const sevenMonthsAgo = now - 7 * 30 * 24 * 3600;
  const oneMonthAgo = now - 30 * 24 * 3600;
  const games = [
    game(1, 60, oneMonthAgo, "récent"),
    game(2, 60, sevenMonthsAgo, "ancien"),
    game(3, 0, 0, "jamais lancé"),
  ];
  const filtered = applyPreFilters(games, { notPlayedSinceMonths: 6 });
  // récent exclu, ancien gardé, jamais lancé gardé
  assert.deepEqual(
    filtered.map((g) => g.appid).sort(),
    [2, 3]
  );
});

test("applyPreFilters — combine unplayed + notPlayedSince", () => {
  const now = Math.floor(Date.now() / 1000);
  const games = [
    game(1, 60, now - 365 * 24 * 3600, "joué mais ancien"),
    game(2, 0, 0, "jamais lancé"),
    game(3, 30, now - 60 * 24 * 3600, "joué récent"),
  ];
  const filtered = applyPreFilters(games, {
    unplayed: true,
    notPlayedSinceMonths: 6,
  });
  // Avec unplayed, seul appid=2 reste avant le second filtre, qui le garde.
  assert.deepEqual(filtered.map((g) => g.appid), [2]);
});

test("parseFiltersFromQuery — flags simples", () => {
  const params = new URLSearchParams("unplayed=1&maxHours=3&minScore=80");
  const f = parseFiltersFromQuery(params);
  assert.equal(f.unplayed, true);
  assert.equal(f.maxHours, 3);
  assert.equal(f.minScore, 80);
});

test("parseFiltersFromQuery — listes (genres, decades)", () => {
  const params = new URLSearchParams(
    "genres=Action,RPG&decades=2010,2020&notPlayedSinceMonths=12"
  );
  const f = parseFiltersFromQuery(params);
  assert.deepEqual(f.genres, ["Action", "RPG"]);
  assert.deepEqual(f.decades, [2010, 2020]);
  assert.equal(f.notPlayedSinceMonths, 12);
});

test("parseFiltersFromQuery — décennies invalides ignorées", () => {
  const params = new URLSearchParams("decades=2015,1800,2020");
  const f = parseFiltersFromQuery(params);
  // 2015 n'est pas un multiple de 10, 1800 < 1970 → ne reste que 2020
  assert.deepEqual(f.decades, [2020]);
});

test("parseFiltersFromQuery — minScore hors borne ignoré", () => {
  const params = new URLSearchParams("minScore=150");
  const f = parseFiltersFromQuery(params);
  assert.equal(f.minScore, undefined);
});

test("parseFiltersFromQuery — vide", () => {
  const f: DrawFilters = parseFiltersFromQuery(new URLSearchParams(""));
  assert.deepEqual(f, {});
});
