import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildQuery,
  DEFAULT_FILTERS,
  parseStoredFilters,
  type Filters,
} from "../filters.ts";
import { parseFiltersFromQuery } from "../steam/drawGame.ts";

test("parseStoredFilters — contenu invalide → filtres par défaut", () => {
  for (const raw of [null, "", "pas du json", "null", "[]", "42"]) {
    assert.deepEqual(parseStoredFilters(raw), DEFAULT_FILTERS, String(raw));
  }
});

test("parseStoredFilters — écarte les valeurs inconnues", () => {
  const stored = {
    unplayed: "oui",
    maxHours: 3,
    minScore: 80,
    genres: ["Indé", "RPG"], // « Indé » : ancien libellé, jamais reconnu
    decades: "2010",
  };
  assert.deepEqual(parseStoredFilters(JSON.stringify(stored)), {
    ...DEFAULT_FILTERS,
    minScore: 80,
    genres: ["RPG"],
  });
});

test("buildQuery → parseFiltersFromQuery : aller-retour fidèle", () => {
  const filters: Filters = {
    unplayed: true,
    maxHours: 10,
    minScore: 80,
    notPlayedSinceMonths: 12,
    genres: ["Indépendant", "Course automobile"],
    decades: [2010],
  };
  assert.deepEqual(
    parseFiltersFromQuery(new URLSearchParams(buildQuery(filters))),
    filters
  );
  assert.equal(buildQuery(DEFAULT_FILTERS), "");
});
