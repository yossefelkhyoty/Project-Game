import type { PublicChatMessage } from "@mashro3/shared/types";

/**
 * PublicChatUI.ts — Collapsible small public chat window for shopState.publicChat.
 * All user-supplied text is HTML-escaped before rendering.
 */
export type ChatMessage = PublicChatMessage;

export interface PublicChatRenderOpts {
  open: boolean;
  messages: ChatMessage[];
  draft?: string;
}

function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function roleLabelAr(role: string): string {
  if (role === "owner") return "صاحب المحل";
  if (role === "staff") return "موظف";
  return "زبون";
}

export function renderPublicChatMessages(messages: ChatMessage[]): string {
  const valid = (Array.isArray(messages) ? messages : []).filter(
    (m) => m && typeof m.text === "string" && m.text.trim().length > 0,
  );
  const sorted = [...valid]
    .sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0))
    .slice(-50);

  if (sorted.length === 0) {
    return `<div class="public-chat-empty">لا رسائل جديدة — ابدأ الحديث 👋</div>`;
  }

  return sorted
    .map((msg) => {
      const time = new Date(Number(msg.timestamp) || Date.now()).toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const safeText = escapeHtml(msg.text);
      const safeSender = escapeHtml(msg.senderName || "لاعب");
      const roleTag =
        msg.role === "owner" || msg.role === "staff"
          ? `<span class="public-chat-role">${roleLabelAr(msg.role)}</span>`
          : "";
      return `
        <div class="public-chat-msg">
          <div class="public-chat-msg-head">
            <span class="public-chat-sender">${safeSender}${roleTag}</span>
            <span class="public-chat-time">${time}</span>
          </div>
          <span class="public-chat-text">${safeText}</span>
        </div>
      `;
    })
    .join("");
}

export function renderPublicChat(opts: PublicChatRenderOpts): string {
  const messages = (Array.isArray(opts.messages) ? opts.messages : []).filter(
    (m) => m && typeof m.text === "string" && m.text.trim().length > 0,
  );
  const unreadBadge =
    messages.length > 0
      ? `<span class="public-chat-count">${messages.length > 99 ? "99+" : messages.length}</span>`
      : "";

  if (!opts.open) {
    return `
      <div class="public-chat-root">
        <button type="button" id="btn-toggle-public-chat" class="public-chat-toggle clay-btn btn-teal" title="الشات العام">
          <span>💬</span>
          <span>الشات العام</span>
          ${unreadBadge}
        </button>
      </div>
    `;
  }

  const listHtml = renderPublicChatMessages(messages);

  return `
    <div class="public-chat-root is-open">
      <div class="public-chat-panel" role="dialog" aria-label="الشات العام">
        <div class="public-chat-head">
          <b>💬 الشات العام</b>
          <button type="button" id="btn-close-public-chat" class="public-chat-close" title="طي الشات">✕</button>
        </div>
        <div class="public-chat-list" id="public-chat-list">${listHtml}</div>
        <form class="public-chat-form" id="public-chat-form">
          <input
            type="text"
            id="public-chat-input"
            class="clay-input public-chat-input"
            maxlength="180"
            placeholder="اكتب رسالة للجميع..."
            value="${escapeHtml(opts.draft || "")}"
            autocomplete="off"
          />
          <button type="submit" id="btn-send-public-chat" class="clay-btn btn-coral public-chat-send">إرسال</button>
        </form>
      </div>
    </div>
  `;
}
