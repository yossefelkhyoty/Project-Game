import { ROLES } from "@mashro3/shared";
import type { RoleId } from "@mashro3/shared/types";
import type { Room } from "colyseus.js";
import { audioManager } from "../audio/AudioManager";
import { sfx } from "../audio/sfx";

export type ToastNotifier = (text: string, type?: "info" | "success" | "error") => void;

export interface PlayerActivityEvent {
  sessionId?: string;
  name?: string;
  role?: RoleId;
}

const ROLE_TITLES_AR: Record<string, string> = {
  manager: "المدير العام",
  marketing: "التسويق والترند",
  ops: "العمليات والمخزن",
  finance: "المالية والكاشير",
};

function roleLabelAr(role?: RoleId): string {
  if (!role) return "الشريك";
  return ROLE_TITLES_AR[role] || ROLES[role]?.titleAr || String(role);
}

/**
 * Binds Colyseus multiplayer room events (`player_joined`, `player_left`,
 * `player_role_changed`) and clean `state.players.onRemove` callbacks so
 * teammates see instant Arabic RTL activity toasts and ghost meshes despawn immediately.
 */
export function bindMultiplayerNotifications(
  room: Room,
  opts: {
    showToast: ToastNotifier;
    onPlayerRemoved?: (sessionId: string) => void;
    locationLabelAr?: string;
  },
): void {
  const seenRecent = new Map<string, number>();
  const shouldEmit = (key: string) => {
    const now = performance.now();
    const prev = seenRecent.get(key) ?? 0;
    if (now - prev < 1200) return false;
    seenRecent.set(key, now);
    return true;
  };

  room.onMessage("player_joined", (ev: PlayerActivityEvent) => {
    if (ev?.sessionId === room.sessionId) return;
    const playerName = (ev?.name || "شريك").trim();
    if (!shouldEmit(`join:${ev?.sessionId || playerName}`)) return;
    audioManager.playDoorbell();
    const place = opts.locationLabelAr || "السوبر ماركت";
    opts.showToast(`👋 انضم ${playerName} إلى ${place}!`, "success");
  });

  room.onMessage("player_left", (ev: PlayerActivityEvent) => {
    if (ev?.sessionId === room.sessionId) return;
    const playerName = (ev?.name || "شريك").trim();
    if (ev?.sessionId) {
      opts.onPlayerRemoved?.(ev.sessionId);
    }
    if (!shouldEmit(`leave:${ev?.sessionId || playerName}`)) return;
    sfx.playPop();
    opts.showToast(`🚪 غادر ${playerName} السيرفر`, "info");
  });

  room.onMessage("player_role_changed", (ev: PlayerActivityEvent) => {
    const playerName = (ev?.name || "شريك").trim();
    const roleText = roleLabelAr(ev?.role);
    if (!shouldEmit(`role:${ev?.sessionId || playerName}:${ev?.role || ""}`)) return;
    sfx.playPop();
    opts.showToast(`👔 أصبح ${playerName} مسؤول ${roleText}`, "info");
  });

  // Also bind Colyseus Schema MapSchema onRemove directly so ghost 3D meshes
  // despawn immediately on disconnect regardless of message timing.
  const playersMap = (room.state as { players?: { onRemove?: (cb: (_p: unknown, key: string) => void) => void } } | undefined)?.players;
  if (playersMap && typeof playersMap.onRemove === "function") {
    playersMap.onRemove((_player: unknown, sessionId: string) => {
      if (sessionId && sessionId !== room.sessionId) {
        opts.onPlayerRemoved?.(sessionId);
      }
    });
  }
}
