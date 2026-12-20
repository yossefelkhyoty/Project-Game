export const PLAYER_ID_STORAGE_KEY = "mashro3_player_id_v1";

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
