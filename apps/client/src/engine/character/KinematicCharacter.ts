import * as THREE from "three";
import type { MovementTuning } from "../config";

/** Axis-aligned obstacle the character slides against. */
export interface CollisionBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Defaults to -Infinity (a full-height wall). */
  minY?: number;
  /** Defaults to +Infinity. Boxes whose top is below the step offset are ignored. */
  maxY?: number;
}

export interface MoveIntent {
  /** Movement direction in world space (does not need to be normalized). */
  dirX: number;
  dirZ: number;
  /** Analog strength 0..1 (joystick tilt or 1 for keyboard). */
  magnitude: number;
  sprint: boolean;
  /** True when the input points backwards; the body keeps facing forward. */
  backpedal: boolean;
  /** Global speed multiplier (e.g. 0.82 while carrying a box). */
  speedScale?: number;
}

export interface GroundSample {
  height: number;
  /** 1 = perfectly flat. Used for slope limits. */
  normalY?: number;
}

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Frame-rate independent kinematic character controller.
 *
 * - Velocity based (acceleration / braking), never moves the transform directly.
 * - Fixed sub-steps so collision resolution is stable on any refresh rate.
 * - Axis separated collide-and-slide against AABB prisms, with step-up support.
 * - Gravity + ground snapping so curbs, thresholds and (future) slopes behave.
 * - Writes into reused vectors: no per-frame allocations.
 */
export class KinematicCharacter {
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public facingYaw = Math.PI;
  public grounded = true;
  public speed = 0;
  public moving = false;
  public backpedaling = false;

  private tuning: MovementTuning;
  private pendingTime = 0;
  private steps = 0;

  constructor(tuning: MovementTuning, x = 0, y = 0, z = 0) {
    this.tuning = tuning;
    this.position.set(x, y, z);
  }

  public setTuning(tuning: MovementTuning) {
    this.tuning = tuning;
  }

  public teleport(x: number, y: number, z: number) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.pendingTime = 0;
    this.speed = 0;
    this.moving = false;
    this.backpedaling = false;
    this.grounded = true;
  }

  /** Stops all momentum while keeping the current position (mode switches). */
  public stop() {
    this.velocity.set(0, 0, 0);
    this.pendingTime = 0;
    this.speed = 0;
    this.moving = false;
  }

  public setFacing(yaw: number) {
    this.facingYaw = wrapAngle(yaw);
  }

  /**
   * @param dt       frame delta in seconds
   * @param intent   desired movement for this frame
   * @param boxes    current static colliders (reused array, not copied)
   * @param groundAt ground height sampler for the current position
   */
  public update(
    dt: number,
    intent: MoveIntent,
    boxes: CollisionBox[],
    groundAt: (x: number, z: number) => GroundSample,
  ) {
    const t = this.tuning;
    const maxFrameTime = t.fixedStep * t.maxSubSteps;
    this.pendingTime = Math.min(Math.max(0, dt), maxFrameTime);
    this.steps = 0;

    while (this.pendingTime > 1e-5 && this.steps < t.maxSubSteps) {
      const h = Math.min(t.fixedStep, this.pendingTime);
      this.simulate(h, intent, boxes, groundAt);
      this.pendingTime -= h;
      this.steps++;
    }

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.moving = intent.magnitude > 0.02 && this.speed > 0.12;
    this.backpedaling = intent.backpedal && this.moving;
  }

  private simulate(
    h: number,
    intent: MoveIntent,
    boxes: CollisionBox[],
    groundAt: (x: number, z: number) => GroundSample,
  ) {
    const t = this.tuning;
    const dirLen = Math.hypot(intent.dirX, intent.dirZ);
    const magnitude = Math.max(0, Math.min(1, intent.magnitude));

    let targetSpeed = 0;
    let nx = 0;
    let nz = 0;
    if (dirLen > 1e-4 && magnitude > 0.01) {
      nx = intent.dirX / dirLen;
      nz = intent.dirZ / dirLen;
      targetSpeed = t.walkSpeed + (t.jogSpeed - t.walkSpeed) * magnitude;
      if (intent.sprint && magnitude > 0.35) {
        targetSpeed = Math.max(targetSpeed, t.sprintSpeed * (0.72 + 0.28 * magnitude));
      }
      if (intent.backpedal) targetSpeed *= t.backpedalFactor;
      targetSpeed *= intent.speedScale ?? 1;
    }

    // Smooth acceleration / natural braking (frame-rate independent because the
    // integration below is sub-stepped).
    const dvx = nx * targetSpeed - this.velocity.x;
    const dvz = nz * targetSpeed - this.velocity.z;
    const dv = Math.hypot(dvx, dvz);
    const maxDelta = (targetSpeed > 0.05 ? t.acceleration : t.braking) * h;
    if (dv > 1e-6) {
      const k = Math.min(1, maxDelta / dv);
      this.velocity.x += dvx * k;
      this.velocity.z += dvz * k;
    }
    if (targetSpeed <= 0.05 && Math.hypot(this.velocity.x, this.velocity.z) < 0.02) {
      this.velocity.x = 0;
      this.velocity.z = 0;
    }

    if (targetSpeed > 0.05 && !intent.backpedal) {
      const targetYaw = Math.atan2(nx, nz);
      const diff = wrapAngle(targetYaw - this.facingYaw);
      const maxTurn = t.turnRate * h;
      this.facingYaw = wrapAngle(
        this.facingYaw + (Math.abs(diff) <= maxTurn ? diff : Math.sign(diff) * maxTurn),
      );
    }

    // Horizontal: move then resolve per axis so the body slides along walls.
    const feet = this.position.y;
    if (this.velocity.x !== 0) {
      this.position.x += this.velocity.x * h;
      this.resolveAxis("x", this.velocity.x, boxes, feet);
    }
    if (this.velocity.z !== 0) {
      this.position.z += this.velocity.z * h;
      this.resolveAxis("z", this.velocity.z, boxes, feet);
    }
    this.depenetrate(boxes, feet);

    // Vertical: gravity + ground snapping (steps up to `stepOffset`).
    const ground = groundAt(this.position.x, this.position.z);
    const slopeCos = Math.cos((t.slopeLimitDeg * Math.PI) / 180);
    const walkable = (ground.normalY ?? 1) >= slopeCos;
    const rise = ground.height - this.position.y;

    this.velocity.y -= t.gravity * h;
    this.position.y += this.velocity.y * h;

    if (walkable && this.velocity.y <= 0.001) {
      const snapRise = ground.height - this.position.y;
      if (snapRise <= t.stepOffset && snapRise >= -t.groundSnap) {
        this.position.y = ground.height;
        this.velocity.y = 0;
        this.grounded = true;
        return;
      }
    }

    // A small upward error (spawned 1cm below the floor) should not fall forever.
    if (walkable && rise > -0.02 && this.position.y < ground.height) {
      this.position.y = ground.height;
      this.velocity.y = 0;
      this.grounded = true;
      return;
    }

    this.grounded = false;
  }

  private resolveAxis(
    axis: "x" | "z",
    delta: number,
    boxes: CollisionBox[],
    feet: number,
  ) {
    const t = this.tuning;
    const r = t.radius;
    const px = this.position.x;
    const pz = this.position.z;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const top = b.maxY ?? Infinity;
      if (top <= feet + t.stepOffset) continue;
      const bottom = b.minY ?? -Infinity;
      if (bottom >= feet + t.height) continue;

      if (
        px + r <= b.minX ||
        px - r >= b.maxX ||
        pz + r <= b.minZ ||
        pz - r >= b.maxZ
      ) {
        continue;
      }

      if (axis === "x") {
        this.position.x = delta > 0 ? b.minX - r - 1e-4 : b.maxX + r + 1e-4;
        this.velocity.x = 0;
      } else {
        this.position.z = delta > 0 ? b.minZ - r - 1e-4 : b.maxZ + r + 1e-4;
        this.velocity.z = 0;
      }
      return;
    }
  }

  /** Pushes the body out if furniture/item spawns inside it while standing still. */
  private depenetrate(boxes: CollisionBox[], feet: number) {
    const t = this.tuning;
    const r = t.radius;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const top = b.maxY ?? Infinity;
      if (top <= feet + t.stepOffset) continue;
      const bottom = b.minY ?? -Infinity;
      if (bottom >= feet + t.height) continue;

      const px = this.position.x;
      const pz = this.position.z;
      if (
        px + r <= b.minX ||
        px - r >= b.maxX ||
        pz + r <= b.minZ ||
        pz - r >= b.maxZ
      ) {
        continue;
      }

      const dLeft = px + r - b.minX;
      const dRight = b.maxX - (px - r);
      const dTop = pz + r - b.minZ;
      const dBottom = b.maxZ - (pz - r);
      const min = Math.min(dLeft, dRight, dTop, dBottom);
      if (min === dLeft) {
        this.position.x = b.minX - r - 1e-4;
        if (this.velocity.x > 0) this.velocity.x = 0;
      } else if (min === dRight) {
        this.position.x = b.maxX + r + 1e-4;
        if (this.velocity.x < 0) this.velocity.x = 0;
      } else if (min === dTop) {
        this.position.z = b.minZ - r - 1e-4;
        if (this.velocity.z > 0) this.velocity.z = 0;
      } else {
        this.position.z = b.maxZ + r + 1e-4;
        if (this.velocity.z < 0) this.velocity.z = 0;
      }
    }
  }
}
