// lib/paths.ts
//
// Emplacement des fichiers écrits par l'app (config locale, cache).
// Par défaut la racine du projet ; BACKLOG_DATA_DIR permet de les sortir
// du dossier de code (déploiement, tests).

import path from "node:path";

export function dataPath(...segments: string[]): string {
  const root = process.env.BACKLOG_DATA_DIR || process.cwd();
  return path.join(/*turbopackIgnore: true*/ root, ...segments);
}
