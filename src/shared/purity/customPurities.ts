"use client";

import { useSyncExternalStore } from "react";
import { canonicalGoldPurity } from "./goldPurity";
import { canonicalSilverPurity } from "./purityLists";

const STORAGE_KEY = "octis.bullion.customPurities";
const SKIP = new Set(["92.5", "925", "999", "999.9", "99.9"]);

type Lists = { gold: string[]; silver: string[] };

let cached: Lists = emptyLists();
const listeners = new Set<() => void>();

function emptyLists(): Lists {
  return { gold: [], silver: [] };
}

function listKey(metal: string): "gold" | "silver" {
  return metal === "silver" ? "silver" : "gold";
}

function pushUnique(list: string[], value: string) {
  if (value && !list.includes(value)) list.push(value);
}

function karatToken(raw: unknown) {
  const match = String(raw ?? "")
    .trim()
    .match(/^(\d{1,2}(?:\.\d+)?)\s*K$/i);
  if (!match) return "";
  const value = `${match[1]}K`;
  return canonicalGoldPurity(value) ? "" : value;
}

function bareKaratValue(raw: unknown) {
  const text = String(raw ?? "")
    .trim()
    .replace(/%/g, "");
  const withK = text.match(/^(\d{1,2}(?:\.\d+)?)\s*K$/i);
  if (withK) return canonicalGoldPurity(`${withK[1]}K`) || `${withK[1]}K`;
  if (!/^\d{1,2}$/.test(text)) return "";
  const n = parseInt(text, 10);
  if (n < 1 || n > 24) return "";
  return canonicalGoldPurity(`${n}K`) || `${n}K`;
}

function upgradeStoredValue(raw: unknown) {
  const text = String(raw ?? "").trim();
  const asKarat = bareKaratValue(text);
  if (asKarat) return asKarat;
  return text;
}

function classifyLegacy(raw: unknown) {
  const text = upgradeStoredValue(raw);
  if (!text || canonicalGoldPurity(text) || canonicalSilverPurity(text)) return null;
  const karat = karatToken(text);
  if (karat) return { metal: "gold" as const, value: karat };
  const value = normalizeCustomPurity(text);
  if (!value) return null;
  return {
    metal: /K$/i.test(value) ? ("gold" as const) : ("silver" as const),
    value,
  };
}

function cleanList(values: unknown) {
  const next: string[] = [];
  if (!Array.isArray(values)) return next;
  values.forEach((value) => {
    const upgraded = upgradeStoredValue(value);
    const normalized = normalizeCustomPurity(upgraded);
    pushUnique(next, normalized);
  });
  return next;
}

function readStored(): Lists {
  if (typeof window === "undefined") return emptyLists();
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(parsed)) {
      const next = emptyLists();
      parsed.forEach((value) => {
        const slot = classifyLegacy(value);
        if (slot) pushUnique(next[slot.metal], slot.value);
      });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    }
    if (parsed && typeof parsed === "object") {
      return { gold: cleanList(parsed.gold), silver: cleanList(parsed.silver) };
    }
  } catch {
    /* empty */
  }
  return emptyLists();
}

if (typeof window !== "undefined") {
  cached = readStored();
}

function publish(next: Lists) {
  cached = next;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    /* ignore quota */
  }
  listeners.forEach((listener) => listener());
}

export function normalizeCustomPurity(raw: unknown) {
  const text = String(raw ?? "")
    .trim()
    .replace(/%/g, "");
  if (!text || text.toLowerCase() === "custom") return "";
  const asKarat = karatToken(text);
  if (asKarat) return asKarat;
  const bare = bareKaratValue(text);
  if (bare && !canonicalGoldPurity(bare)) return bare;
  if (canonicalGoldPurity(text) || canonicalSilverPurity(text) || canonicalGoldPurity(bare)) {
    return "";
  }
  if (!/^\d+(\.\d+)?$/.test(text) && !/K$/i.test(text)) return "";
  if (/K$/i.test(text)) return text;
  const n = parseFloat(text);
  if (!(n > 0) || n > 1000) return "";
  const value = String(Math.round(n * 1000) / 1000);
  if (SKIP.has(value)) return "";
  return value;
}

export function getCustomPurities(metal = "gold") {
  return cached[listKey(metal)];
}

export function isSavedCustomPurity(purity: unknown, metal?: string) {
  const value = normalizeCustomPurity(purity);
  if (!value) return false;
  if (metal === "gold" || metal === "silver") return cached[metal].includes(value);
  return cached.gold.includes(value) || cached.silver.includes(value);
}

export function metalForPurityValue(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text || /^custom$/i.test(text)) return "";
  if (canonicalSilverPurity(text)) return "silver";
  if (canonicalGoldPurity(text) || /K$/i.test(text.replace(/\s/g, ""))) return "gold";
  if (isSavedCustomPurity(text, "gold")) return "gold";
  if (isSavedCustomPurity(text, "silver")) return "silver";
  return "";
}

function listForCommit(metal: string, candidate: string) {
  if (metal === "silver") return "silver";
  if (metal === "auto") {
    if (canonicalSilverPurity(candidate)) return "silver";
    if (canonicalGoldPurity(candidate) || /K$/i.test(String(candidate))) return "gold";
    return "silver";
  }
  return "gold";
}

export function commitTypedCustomPurity(typed: unknown, metal = "gold") {
  const text = String(typed ?? "").trim();
  if (!text) return { error: "Enter a custom purity between 0 and 100" as const };
  const treatAsKarat = metal !== "silver";
  const bareKarat = treatAsKarat ? bareKaratValue(text) : "";
  let candidate = "";
  if (bareKarat) {
    candidate = bareKarat;
  } else {
    const known = canonicalGoldPurity(text);
    if (known) candidate = known;
    else {
      const n = parseFloat(text.replace(/%/g, ""));
      if (!Number.isFinite(n) || n <= 0 || n > 1000) {
        return { error: "Enter a custom purity between 0 and 100" as const };
      }
      candidate = canonicalSilverPurity(text) || text;
    }
  }
  const knownGold = canonicalGoldPurity(candidate);
  if (knownGold) return { purity: knownGold, metal: "gold" as const };
  if (/K$/i.test(String(candidate))) {
    const savedKarat = rememberCustomPurity(candidate, "gold");
    return savedKarat
      ? { purity: savedKarat, metal: "gold" as const }
      : { error: "Enter a custom purity between 0 and 100" as const };
  }
  const knownSilver = canonicalSilverPurity(candidate);
  if (knownSilver) {
    if (metal === "gold") return { error: "Enter a custom purity between 0 and 100" as const };
    return { purity: knownSilver, metal: "silver" as const };
  }
  const list = listForCommit(metal, candidate);
  const saved = rememberCustomPurity(candidate, list);
  return saved
    ? { purity: saved, metal: list as "gold" | "silver" }
    : { error: "Enter a custom purity between 0 and 100" as const };
}

export function rememberCustomPurity(raw: unknown, metal = "gold") {
  const known = canonicalGoldPurity(raw);
  if (known) return known;
  const silver = canonicalSilverPurity(raw);
  if (silver) return silver;
  const value = normalizeCustomPurity(raw);
  if (!value) return "";
  const key = listKey(metal);
  if (!cached[key].includes(value)) {
    publish({ ...cached, [key]: [...cached[key], value] });
  }
  return value;
}

export function subscribeCustomPurities(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER_CUSTOM_PURITIES: Lists = emptyLists();

function getServerCustomPurities(metal = "gold") {
  return SERVER_CUSTOM_PURITIES[listKey(metal)];
}

export function useCustomPurities(metal = "gold") {
  return useSyncExternalStore(
    subscribeCustomPurities,
    () => getCustomPurities(metal),
    () => getServerCustomPurities(metal),
  );
}
