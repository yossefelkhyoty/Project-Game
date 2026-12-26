/**
 * Client-side multiplayer movement smoothing & outbound send throttling.
 * Buffers incoming remote player snapshots across ~90ms so partner avatars glide
 * smoothly at full frame rate despite 15-20Hz network updates.
 */

export interface RemoteSyncSample {
  fromX: number;
  fromZ: number;
  fromYaw: number;
  toX: number;
  toZ: number;
  toYaw: number;
  startTimeMs: number;
  endTimeMs: number;
  lastServerAtMs: number;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(from: number, to: number, t: number): number {
  const diff = normalizeAngle(to - from);
  return normalizeAngle(from + diff * t);
}

export class RemotePlayerSyncBuffer {
  private readonly samples = new Map<string, RemoteSyncSample>();
  private readonly interpWindowMs = 95;

  public pushSnapshot(sessionId: string, x: number, z: number, yaw?: number): void {
    const now = performance.now();
    const existing = this.samples.get(sessionId);
    const nextYaw = typeof yaw === "number" && Number.isFinite(yaw)
      ? yaw
      : existing
        ? Math.abs(x - existing.toX) + Math.abs(z - existing.toZ) > 0.02
          ? Math.atan2(x - existing.toX, z - existing.toZ)
          : existing.toYaw
        : 0;

    if (!existing) {
      this.samples.set(sessionId, {
        fromX: x,
        fromZ: z,
        fromYaw: nextYaw,
        toX: x,
        toZ: z,
        toYaw: nextYaw,
        startTimeMs: now,
        endTimeMs: now + this.interpWindowMs,
        lastServerAtMs: now,
      });
      return;
    }

    const cur = this.sample(sessionId, now, { x: existing.toX, z: existing.toZ, yaw: existing.toYaw });
    const jumpDist = Math.hypot(x - cur.x, z - cur.z);
    if (jumpDist > 8) {
      // Snap cleanly on door teleport / lot warp
      this.samples.set(sessionId, {
        fromX: x,
        fromZ: z,
        fromYaw: nextYaw,
        toX: x,
        toZ: z,
        toYaw: nextYaw,
        startTimeMs: now,
        endTimeMs: now + 16,
        lastServerAtMs: now,
      });
      return;
    }

    const adaptiveDuration = Math.max(65, Math.min(130, now - existing.lastServerAtMs || this.interpWindowMs));
    this.samples.set(sessionId, {
      fromX: cur.x,
      fromZ: cur.z,
      fromYaw: cur.yaw,
      toX: x,
      toZ: z,
      toYaw: nextYaw,
      startTimeMs: now,
      endTimeMs: now + adaptiveDuration,
      lastServerAtMs: now,
    });
  }

  public sample(
    sessionId: string,
    nowMs: number,
    fallback: { x: number; z: number; yaw?: number },
  ): { x: number; z: number; yaw: number } {
    const rec = this.samples.get(sessionId);
    if (!rec) {
      return { x: fallback.x, z: fallback.z, yaw: fallback.yaw ?? 0 };
    }
    const span = Math.max(16, rec.endTimeMs - rec.startTimeMs);
    const t = Math.max(0, Math.min(1, (nowMs - rec.startTimeMs) / span));
    return {
      x: rec.fromX + (rec.toX - rec.fromX) * t,
      z: rec.fromZ + (rec.toZ - rec.fromZ) * t,
      yaw: lerpAngle(rec.fromYaw, rec.toYaw, t),
    };
  }

  public pruneExcept(activeIds: Set<string>): void {
    for (const id of Array.from(this.samples.keys())) {
      if (!activeIds.has(id)) {
        this.samples.delete(id);
      }
    }
  }

  public clear(): void {
    this.samples.clear();
  }
}

export class LocalMoveThrottler {
  private lastSentAt = 0;
  private lastX = Number.NaN;
  private lastZ = Number.NaN;
  private lastYaw = Number.NaN;
  private lastStreet = false;

  constructor(private readonly intervalMs = 58) {}

  public shouldSend(
    x: number,
    z: number,
    yaw: number,
    inStreet: boolean,
    force = false,
  ): boolean {
    const now = performance.now();
    const modeChanged = inStreet !== this.lastStreet;
    const dist = Number.isNaN(this.lastX) ? 99 : Math.hypot(x - this.lastX, z - this.lastZ);
    const yawDiff = Number.isNaN(this.lastYaw) ? 99 : Math.abs(normalizeAngle(yaw - this.lastYaw));
    if (!force && !modeChanged) {
      if (now - this.lastSentAt < this.intervalMs) return false;
      if (dist < 0.005 && yawDiff < 0.03) return false;
    }
    this.lastSentAt = now;
    this.lastX = x;
    this.lastZ = z;
    this.lastYaw = yaw;
    this.lastStreet = inStreet;
    return true;
  }

  public reset(): void {
    this.lastSentAt = 0;
    this.lastX = Number.NaN;
  }
}
