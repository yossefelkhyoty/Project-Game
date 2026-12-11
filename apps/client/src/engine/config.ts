import type { FurnitureKind } from "@mashro3/shared/types";

/**
 * Central tuning for character movement, camera and touch controls.
 * Everything that a designer may want to tweak lives here; the runtime only
 * reads these values, so changing a number is enough (no code edits).
 */

export interface MovementTuning {
  /** Slowest speed when the stick is barely tilted (digital walk on keyboard). */
  walkSpeed: number;
  /** Default speed with the stick fully tilted / WASD. */
  jogSpeed: number;
  /** Speed while sprinting. */
  sprintSpeed: number;
  /** Horizontal acceleration in m/s² while there is input (higher = snappier). */
  acceleration: number;
  /** Deceleration in m/s² after input is released (higher = less sliding). */
  braking: number;
  /** Maximum body turn rate in rad/s. */
  turnRate: number;
  /** Multiplier applied to all speeds while backpedalling. */
  backpedalFactor: number;
  /** Character radius used for horizontal collision. */
  radius: number;
  /** Character height used to ignore low obstacles. */
  height: number;
  /** Ledges up to this height are stepped over instead of blocking. */
  stepOffset: number;
  /** Surfaces steeper than this are not walkable. */
  slopeLimitDeg: number;
  gravity: number;
  /** Max distance the feet snap down to the ground without falling. */
  groundSnap: number;
  /** Physics sub-step length in seconds. */
  fixedStep: number;
  /** Upper bound on physics sub-steps per rendered frame (spiral-of-death guard). */
  maxSubSteps: number;
  /** Collision solver passes per sub-step (2 resolves wall corners cleanly). */
  slideIterations: number;
}

const SHARED_MOVEMENT: Omit<MovementTuning, "walkSpeed" | "jogSpeed" | "sprintSpeed"> = {
  acceleration: 30,
  braking: 34,
  turnRate: 13,
  backpedalFactor: 0.72,
  radius: 0.36,
  height: 1.74,
  stepOffset: 0.34,
  slopeLimitDeg: 46,
  gravity: 24,
  groundSnap: 0.28,
  fixedStep: 1 / 60,
  maxSubSteps: 5,
  slideIterations: 2,
};

/** Outdoor: roomy streets, a bit faster than indoors. */
export const STREET_MOVEMENT: MovementTuning = {
  ...SHARED_MOVEMENT,
  walkSpeed: 4.2,
  jogSpeed: 7.2,
  sprintSpeed: 11.2,
};

/** Indoors: tighter aisles, slower and more precise. */
export const SHOP_MOVEMENT: MovementTuning = {
  ...SHARED_MOVEMENT,
  walkSpeed: 3.0,
  jogSpeed: 4.6,
  sprintSpeed: 7.1,
  acceleration: 26,
  braking: 30,
  turnRate: 14,
};

export const CAMERA = {
  fov: 54,
  /** Ideal arm length per environment (wheel / pinch can change it at runtime). */
  streetDistance: 6.2,
  shopDistance: 4.1,
  minDistance: 2.0,
  maxDistanceStreet: 13,
  maxDistanceShop: 6.6,
  /** Look target height above the feet. */
  targetHeight: 1.08,
  shoulderStreet: 0.18,
  shoulderShop: 0.32,
  /** How fast the camera position chases its ideal spot (per second). */
  followSharpness: 17,
  minPitch: -1.05,
  maxPitch: 0.4,
  mouseSensitivity: 0.0045,
  pointerLockSensitivity: 0.0024,
  touchSensitivity: 0.0062,
  /** Extra space kept between the camera and a wall/shelf. */
  collisionPadding: 0.18,
  minArm: 0.12,
  hideAvatarBelow: 0.55,
  hideLabelBelow: 0.95,
  /** Raise the look target when an obstacle squeezes the camera onto the player. */
  obstructionLift: 0.42,
  recenter: {
    enabled: true,
    delayMs: 1100,
    rate: 1.5,
    minError: 0.22,
    maxError: 2.2,
  },
  wheelZoom: 0.004,
} as const;

export const TOUCH = {
  /** Below this the joystick is considered idle (fraction of its radius). */
  deadzone: 0.14,
  /** Pushing the stick this far engages auto-sprint. */
  sprintEngage: 0.96,
  /** Auto-sprint disengages below this. */
  sprintRelease: 0.78,
  lookSensitivity: CAMERA.touchSensitivity,
  /** Long-press guard so tiny finger jitter does not fire a tap action. */
  tapSlop: 8,
} as const;

export const QUALITY = {
  desktopPixelRatio: 2,
  mobilePixelRatio: 1.6,
  desktopShadows: true,
  mobileShadows: true,
} as const;

/** Ground heights already used by the game (kept so visuals do not shift). */
export const GROUND_Y = {
  street: 0.14,
  shop: 0.04,
} as const;

/**
 * Visual footprint of shop furniture, reused by both the camera spring arm and
 * the player collision boxes so the two can never disagree.
 */
export const FURNITURE_BOUNDS: Record<string, { w: number; d: number; h: number }> = {
  shelf_mint: { w: 1.4, d: 0.8, h: 1.5 },
  fridge_double: { w: 1.3, d: 0.8, h: 2.0 },
  counter_coral: { w: 1.5, d: 0.85, h: 1.05 },
  storage_rack: { w: 1.4, d: 0.8, h: 1.6 },
};

export const DEFAULT_FURNITURE_BOUNDS = { w: 1.2, d: 0.8, h: 1.5 };

export function furnitureBounds(kind: FurnitureKind | string): { w: number; d: number; h: number } {
  return FURNITURE_BOUNDS[kind] ?? DEFAULT_FURNITURE_BOUNDS;
}

let cachedIsMobile: boolean | null = null;

/**
 * Mid-range phones are the target: treat coarse pointers and small viewports as
 * mobile. Cached because it is queried from the render loop.
 */
export function isMobileDevice(): boolean {
  if (cachedIsMobile !== null) return cachedIsMobile;
  if (typeof window === "undefined") return false;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const touch = (navigator.maxTouchPoints ?? 0) > 0;
  const forced = new URLSearchParams(window.location.search).has("touch");
  cachedIsMobile = forced || (coarse && window.innerWidth <= 1100) || (touch && window.innerWidth <= 900);
  return cachedIsMobile;
}
