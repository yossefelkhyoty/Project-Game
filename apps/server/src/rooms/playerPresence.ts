const SKIN_ID_RE = /^[a-z0-9_]{1,32}$/;

/** Keeps synced player skin ids stable and safe across both room schemas. */
export function normalizeSelectedSkin(raw: unknown, fallback: unknown = "manager"): string {
  const candidate = String(raw ?? "").trim();
  if (SKIN_ID_RE.test(candidate)) return candidate;
  const fallbackCandidate = String(fallback ?? "").trim();
  return SKIN_ID_RE.test(fallbackCandidate) ? fallbackCandidate : "manager";
<<<<<<< HEAD
}
=======
}
>>>>>>> fix/door-duplicate-characters
