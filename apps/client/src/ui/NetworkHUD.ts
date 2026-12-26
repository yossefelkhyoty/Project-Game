import type { Room } from "colyseus.js";

export interface PingStyle {
  labelAr: string;
  qualityAr: string;
  dotColor: string;
  bgColor: string;
  borderColor: string;
  textColor: string;
}

export function classifyPingLatency(rttMs: number | null): PingStyle {
  if (rttMs === null || !Number.isFinite(rttMs)) {
    return {
      labelAr: "-- ms",
      qualityAr: "جاري القياس",
      dotColor: "#9A8F82",
      bgColor: "#F2E4CB",
      borderColor: "#D8C5A5",
      textColor: "#1F4B4F",
    };
  }
  const rounded = Math.max(1, Math.round(rttMs));
  if (rounded < 80) {
    return {
      labelAr: `${rounded}ms`,
      qualityAr: "ممتاز",
      dotColor: "#28A766",
      bgColor: "#EAF9F0",
      borderColor: "#7FBFB0",
      textColor: "#145A38",
    };
  }
  if (rounded <= 160) {
    return {
      labelAr: `${rounded}ms`,
      qualityAr: "متوسط",
      dotColor: "#E8B04B",
      bgColor: "#FFF6DF",
      borderColor: "#E8B04B",
      textColor: "#7A5208",
    };
  }
  return {
    labelAr: `${rounded}ms`,
    qualityAr: "ضعيف",
    dotColor: "#D94B38",
    bgColor: "#FDECE9",
    borderColor: "#F07A5B",
    textColor: "#8A2417",
  };
}

/**
 * Lightweight 2-second heartbeat RTT monitor updating `#hud-ping-pill` in the top HUD.
 */
export class NetworkPingMonitor {
  private timerId: number | null = null;
  private room: Room | null = null;
  private currentRttMs: number | null = null;

  public attach(room: Room): void {
    this.detach();
    this.room = room;
    this.currentRttMs = null;

    room.onMessage("pong", (payload: { clientTime?: number }) => {
      const sentAt = Number(payload?.clientTime || 0);
      if (sentAt <= 0) return;
      const sample = Math.max(1, performance.now() - sentAt);
      this.currentRttMs =
        this.currentRttMs === null ? sample : this.currentRttMs * 0.45 + sample * 0.55;
      this.render();
    });

    const sendPing = () => {
      if (!this.room) return;
      try {
        this.room.send("ping", { clientTime: performance.now() });
      } catch {
        // ignore if socket closed
      }
    };

    sendPing();
    this.timerId = window.setInterval(sendPing, 2000);
    this.render();
  }

  public getPingMs(): number | null {
    return this.currentRttMs === null ? null : Math.round(this.currentRttMs);
  }

  public render(): void {
    const el = document.getElementById("hud-ping-pill");
    if (!el) return;
    const style = classifyPingLatency(this.currentRttMs);
    el.style.background = style.bgColor;
    el.style.borderColor = style.borderColor;
    el.style.color = style.textColor;
    el.title = `جودة الاتصال بالسيرفر: ${style.qualityAr} (${style.labelAr})`;
    el.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:999px;background:${style.dotColor};box-shadow:0 0 5px ${style.dotColor};flex-shrink:0;"></span><span dir="ltr" style="font-weight:900;font-size:11px;line-height:1;">${style.labelAr}</span>`;
  }

  public detach(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.room = null;
    this.currentRttMs = null;
  }
}
