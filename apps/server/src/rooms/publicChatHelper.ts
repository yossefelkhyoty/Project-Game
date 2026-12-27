import type { PublicChatMessage } from "@mashro3/shared/types";

export const PUBLIC_CHAT_MAX_LENGTH = 140;
export const PUBLIC_CHAT_RATE_LIMIT_MS = 1500;
export const PUBLIC_CHAT_MAX_HISTORY = 40;

export type PublicChatProcessResult =
  | {
      ok: true;
      entry: PublicChatMessage;
      history: PublicChatMessage[];
    }
  | {
      ok: false;
      reasonAr: string;
    };

/**
 * Server-authoritative public chat validator & rate-limiter shared between ShopRoom and StreetRoom.
 * Sender name and role MUST always come from the server room state, never the client payload.
 */
export function processPublicChatMessage(opts: {
  sessionId: string;
  senderName: string;
  role: string;
  rawText: unknown;
  lastSentBySession: Map<string, number>;
  history: PublicChatMessage[];
  now?: number;
}): PublicChatProcessResult {
  const now = opts.now ?? Date.now();
  const cleanText = String(opts.rawText ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, PUBLIC_CHAT_MAX_LENGTH);

  if (!cleanText) {
    return { ok: false, reasonAr: "اكتب رسالة قبل الإرسال!" };
  }

  const lastAt = opts.lastSentBySession.get(opts.sessionId) || 0;
  if (now - lastAt < PUBLIC_CHAT_RATE_LIMIT_MS) {
    return { ok: false, reasonAr: "⏳ استنى لحظة قبل إرسال رسالة تانية!" };
  }

  opts.lastSentBySession.set(opts.sessionId, now);

  const entry: PublicChatMessage = {
    id: `chat_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    senderName: String(opts.senderName || "لاعب").trim().slice(0, 24) || "لاعب",
    role: String(opts.role || "ops").trim().slice(0, 16) || "ops",
    text: cleanText,
    timestamp: now,
  };

  const nextHistory = [...opts.history, entry].slice(-PUBLIC_CHAT_MAX_HISTORY);
  return {
    ok: true,
    entry,
    history: nextHistory,
  };
}
