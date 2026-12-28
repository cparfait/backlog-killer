"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseStoredFilters, type Filters } from "@/lib/filters";

const STORAGE_KEY = "bk:library-filters:v2";

// `current` fait foi pendant la visite : si localStorage est bloqué
// (navigation privée), les filtres marchent quand même.
let current: string | null = null;
const listeners = new Set<() => void>();

function read(): string {
  if (current === null) {
    try {
      current = window.localStorage.getItem(STORAGE_KEY) ?? "{}";
    } catch {
      current = "{}";
    }
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function write(filters: Filters) {
  current = JSON.stringify(filters);
  try {
    window.localStorage.setItem(STORAGE_KEY, current);
  } catch {
    // quota dépassé ou stockage bloqué
  }
  listeners.forEach((listener) => listener());
}

// `filters` vaut null pendant le rendu serveur et l'hydratation.
export function useStoredFilters() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const filters = useMemo(
    () => (raw === null ? null : parseStoredFilters(raw)),
    [raw]
  );
  const setFilters = useCallback((update: (prev: Filters) => Filters) => {
    write(update(parseStoredFilters(read())));
  }, []);
  return { filters, setFilters };
}
