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

    // Horizontal: integrate the full delta then push the body out of every
    // overlapping box and project velocity onto the wall tangent. Closest-point
    // pushing (instead of axis snapping) keeps diagonal movement smooth and
    // stops the body sticking on wall corners.
    const feet = this.position.y;
    this.position.x += this.velocity.x * h;
    this.position.z += this.velocity.z * h;
    this.resolveHorizontal(boxes, feet);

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

  /**
   * Circle-vs-AABB resolution for the XZ plane.
   *
   * Each pass finds the closest point on every box to the body centre, pushes
   * the body out along that normal and removes only the velocity component that
   * points into the wall. Running it a couple of times resolves corners where
   * two walls overlap the body at once.
   */
  private resolveHorizontal(boxes: CollisionBox[], feet: number) {
    const t = this.tuning;
    const r = t.radius;
    const footprint = r * r;
    const iterations = Math.max(1, t.slideIterations);

    for (let pass = 0; pass < iterations; pass++) {
      let touched = false;

      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        const top = b.maxY ?? Infinity;
        if (top <= feet + t.stepOffset) continue;
        const bottom = b.minY ?? -Infinity;
        if (bottom >= feet + t.height) continue;

        const px = this.position.x;
        const pz = this.position.z;
        const nearestX = px < b.minX ? b.minX : px > b.maxX ? b.maxX : px;
        const nearestZ = pz < b.minZ ? b.minZ : pz > b.maxZ ? b.maxZ : pz;
        const dx = px - nearestX;
        const dz = pz - nearestZ;
        const d2 = dx * dx + dz * dz;
        if (d2 >= footprint) continue;

        let nx: number;
        let nz: number;
        let penetration: number;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          nx = dx / d;
          nz = dz / d;
          penetration = r - d;
        } else {
          // Centre is inside the box: escape through the nearest face.
          const toLeft = px - b.minX;
          const toRight = b.maxX - px;
          const toFront = pz - b.minZ;
          const toBack = b.maxZ - pz;
          const min = Math.min(toLeft, toRight, toFront, toBack);
          if (min === toLeft) {
            nx = -1;
            nz = 0;
            penetration = toLeft + r;
          } else if (min === toRight) {
            nx = 1;
            nz = 0;
            penetration = toRight + r;
          } else if (min === toFront) {
            nx = 0;
            nz = -1;
            penetration = toFront + r;
          } else {
            nx = 0;
            nz = 1;
            penetration = toBack + r;
          }
        }

        this.position.x += nx * penetration;
        this.position.z += nz * penetration;

        // Cancel only the inward velocity; the tangential part is the slide.
        const intoWall = this.velocity.x * nx + this.velocity.z * nz;
        if (intoWall < 0) {
          this.velocity.x -= nx * intoWall;
          this.velocity.z -= nz * intoWall;
        }
        touched = true;
      }

      if (!touched) break;
    }
  }
}
