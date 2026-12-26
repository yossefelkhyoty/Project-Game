export const PLAYER_ID_STORAGE_KEY = "mashro3_player_id_v1";
export const GUEST_PLAYER_ID_KEY = "guest_player_id";
export const GUEST_TOKEN_KEY = "guest_token";
export const REMEMBERED_AUTH_KEY = "mashro3_remembered_auth_v1";

export interface RememberedAuthRecord {
  playerId: string;
  token: string;
  guestToken?: string;
  displayName: string;
  selectedSkin: string;
  isGuest: boolean;
  savedAt: number;
}

const LEGACY_LOCAL_DATA_KEYS = [
  "el_mashro3_saved_projects",
  "el_mashro3_friends_cache",
  "mashro3_onboard_steps",
  "mashro3_onboard_skip",
  "mashro3_session_v1",
];

/**
 * Deletes all legacy local saved projects, friends, and session snapshots
 * so Supabase is the single authoritative data source.
 */
export function purgeLegacyLocalSavedData(): void {
  try {
    for (const key of LEGACY_LOCAL_DATA_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function saveGuestSessionKeys(playerId: string, token: string): void {
  try {
    if (playerId) localStorage.setItem(GUEST_PLAYER_ID_KEY, playerId);
    if (token) localStorage.setItem(GUEST_TOKEN_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function loadGuestSessionKeys(): { guestPlayerId: string | null; guestToken: string | null } {
  try {
    return {
      guestPlayerId: localStorage.getItem(GUEST_PLAYER_ID_KEY),
      guestToken: localStorage.getItem(GUEST_TOKEN_KEY),
    };
  } catch {
    return { guestPlayerId: null, guestToken: null };
  }
}

export function clearGuestSessionKeys(): void {
  try {
    localStorage.removeItem(GUEST_PLAYER_ID_KEY);
    localStorage.removeItem(GUEST_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function saveStoredPlayerId(playerId: string): void {
  if (!playerId) return;
  try {
    localStorage.setItem(PLAYER_ID_STORAGE_KEY, playerId);
  } catch {
    // ignore storage errors
  }
}

export function loadStoredPlayerId(): string | null {
  try {
    return localStorage.getItem(PLAYER_ID_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearStoredPlayerId(): void {
  try {
    localStorage.removeItem(PLAYER_ID_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function saveRememberedAuth(rec: RememberedAuthRecord): void {
  if (!rec.playerId || !rec.token) return;
  try {
    localStorage.setItem(REMEMBERED_AUTH_KEY, JSON.stringify(rec));
  } catch {
    // ignore storage errors
  }
}

export function loadRememberedAuth(): RememberedAuthRecord | null {
  try {
    const raw = localStorage.getItem(REMEMBERED_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedAuthRecord>;
    if (!parsed.playerId || !parsed.token) return null;
    return {
      playerId: String(parsed.playerId),
      token: String(parsed.token),
      guestToken: parsed.guestToken ? String(parsed.guestToken) : undefined,
      displayName: String(parsed.displayName || "لاعب"),
      selectedSkin: String(parsed.selectedSkin || "mr_hazem"),
      isGuest: Boolean(parsed.isGuest),
      savedAt: Number(parsed.savedAt || Date.now()),
    };
  } catch {
    return null;
  }
}

export function clearRememberedAuth(): void {
  try {
    localStorage.removeItem(REMEMBERED_AUTH_KEY);
  } catch {
    // ignore storage errors
  }
}
