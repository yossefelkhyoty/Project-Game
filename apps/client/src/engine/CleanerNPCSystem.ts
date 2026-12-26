import * as THREE from "three";
import { computeStoreBuildingFootprint } from "@mashro3/shared";
import { createArabicLabelSprite } from "./FloatingLabelFactory";
import { makeCardboardTexture } from "./textures";

export type CleanerWorkStatus = "idle" | "cleaning" | "returning";

export interface CleanerRigParts {
  root: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  broomGroup: THREE.Group;
  cartGroup?: THREE.Group;
}

function clayMat(hex: number, roughness = 0.62, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });
}

/**
 * Builds a rounded stylized low-poly 3D clay Cleaner NPC:
 * - Cream cap (#F2E4CB)
 * - Mint (#7FBFB0) + Mustard (#E8B04B) high-vis vest over Deep Teal (#1F4B4F) jumpsuit
 * - Wooden broom with bristle head
 * - Optional rolling mint-teal mop cart (#7FBFB0)
 */
export function buildCleanerClayMesh(withCart: boolean, badgeAr = "عامل النظافة"): CleanerRigParts {
  const root = new THREE.Group();

  const skinMat = clayMat(0xdca97d, 0.58);
  const tealSuitMat = clayMat(0x1f4b4f, 0.64);
  const mintVestMat = clayMat(0x7fbfb0, 0.55);
  const mustardMat = clayMat(0xe8b04b, 0.5);
  const creamMat = clayMat(0xf2e4cb, 0.55);
  const darkMat = clayMat(0x23272c, 0.72);
  const woodMat = clayMat(0x9b6b43, 0.75);

  // Legs
  const makeLeg = (xOff: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0.46, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.24, 6, 10), tealSuitMat);
    leg.position.y = -0.18;
    leg.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.3), darkMat);
    shoe.position.set(0, -0.4, 0.05);
    shoe.castShadow = true;
    legPivot.add(leg, shoe);
    return legPivot;
  };

  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);
  root.add(leftLeg, rightLeg);

  // Torso (Deep teal jumpsuit + Mint vest + Mustard reflective belt & stripes)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.34, 8, 12), tealSuitMat);
  torso.position.y = 0.84;
  torso.castShadow = true;
  root.add(torso);

  const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.285, 0.44, 14), mintVestMat);
  vest.position.y = 0.85;
  vest.castShadow = true;
  root.add(vest);

  const hiVisBelt = new THREE.Mesh(new THREE.CylinderGeometry(0.292, 0.292, 0.07, 14), mustardMat);
  hiVisBelt.position.y = 0.74;
  const hiVisChest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.56), mustardMat);
  hiVisChest.position.y = 0.94;
  root.add(hiVisBelt, hiVisChest);

  // Head + Cream Cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), skinMat);
  head.position.y = 1.38;
  head.castShadow = true;
  root.add(head);

  const eyeGeo = new THREE.SphereGeometry(0.028, 8, 8);
  const eyeL = new THREE.Mesh(eyeGeo, darkMat);
  eyeL.position.set(-0.08, 1.4, 0.21);
  const eyeR = new THREE.Mesh(eyeGeo, darkMat);
  eyeR.position.set(0.08, 1.4, 0.21);
  const stache = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.032, 0.04), darkMat);
  stache.position.set(0, 1.31, 0.22);
  root.add(eyeL, eyeR, stache);

  const capCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.252, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
    creamMat,
  );
  capCrown.position.y = 1.43;
  capCrown.castShadow = true;
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.24), creamMat);
  capBrim.position.set(0, 1.46, 0.19);
  capBrim.rotation.x = 0.14;
  const capBadge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.03), clayMat(0x1f4b4f));
  capBadge.position.set(0, 1.54, 0.23);
  root.add(capCrown, capBrim, capBadge);

  // Arms
  const makeArm = (xOff: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(xOff, 1.04, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.24, 6, 10), tealSuitMat);
    sleeve.position.y = -0.16;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), skinMat);
    hand.position.y = -0.34;
    pivot.add(sleeve, hand);
    return pivot;
  };
  const leftArm = makeArm(-0.34);
  const rightArm = makeArm(0.34);
  root.add(leftArm, rightArm);

  // Wooden broom attached to right arm so sweeping animates naturally
  const broomGroup = new THREE.Group();
  broomGroup.position.set(-0.04, -0.3, 0.12);
  broomGroup.rotation.x = 0.42;
  const broomHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.18, 8), woodMat);
  broomHandle.position.y = -0.15;
  broomHandle.castShadow = true;
  const broomCap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.1), clayMat(0xc4623f));
  broomCap.position.y = -0.74;
  const broomBristles = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.12), mustardMat);
  broomBristles.position.y = -0.82;
  broomBristles.castShadow = true;
  broomGroup.add(broomHandle, broomCap, broomBristles);
  rightArm.add(broomGroup);

  // Optional Rolling Teal Mop Cart
  let cartGroup: THREE.Group | undefined;
  if (withCart) {
    cartGroup = new THREE.Group();
    cartGroup.position.set(-0.62, 0, 0.18);

    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.72), clayMat(0x1f4b4f));
    tray.position.y = 0.16;
    tray.castShadow = true;
    const bucket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.44), mintVestMat);
    bucket.position.set(0, 0.38, 0.06);
    bucket.castShadow = true;
    const wringer = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.2), mustardMat);
    wringer.position.set(0, 0.6, 0.18);
    const pushBarL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.65, 6), clayMat(0x5a686c));
    pushBarL.position.set(-0.2, 0.5, -0.26);
    const pushBarR = pushBarL.clone();
    pushBarR.position.x = 0.2;
    const pushBarTop = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.44, 6), creamMat);
    pushBarTop.rotation.z = Math.PI / 2;
    pushBarTop.position.set(0, 0.82, -0.26);

    cartGroup.add(tray, bucket, wringer, pushBarL, pushBarR, pushBarTop);
    for (const [wx, wz] of [
      [-0.22, -0.26],
      [0.22, -0.26],
      [-0.22, 0.26],
      [0.22, 0.26],
    ]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 10), darkMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.075, wz);
      cartGroup.add(wheel);
    }
    root.add(cartGroup);
  }

  const tag = createArabicLabelSprite({
    text: badgeAr,
    icon: "🧹",
    bgHex: "#1F4B4F",
    fgHex: "#F2E4CB",
    worldHeight: 0.3,
    alwaysOnTop: true,
    maxDistanceFade: { fadeStart: 15, fadeEnd: 32 },
  });
  tag.position.set(0, 1.98, 0);
  root.add(tag);

  return { root, leftArm, rightArm, leftLeg, rightLeg, broomGroup, cartGroup };
}

function animateCleanerRig(
  rig: CleanerRigParts,
  walking: boolean,
  sweeping: boolean,
  elapsed: number,
  speedScale = 1,
): void {
  if (sweeping) {
    const sw = Math.sin(elapsed * 8.5);
    rig.leftLeg.rotation.x = 0.08;
    rig.rightLeg.rotation.x = -0.08;
    rig.rightArm.rotation.x = -0.55 + sw * 0.26;
    rig.rightArm.rotation.z = -0.15 + sw * 0.28;
    rig.leftArm.rotation.x = -0.35 - sw * 0.16;
    rig.broomGroup.rotation.z = sw * 0.22;
    return;
  }

  if (walking) {
    const t = elapsed * 6.5 * speedScale;
    const swing = Math.sin(t) * 0.45;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 0.65;
    rig.rightArm.rotation.x = swing * 0.45 - 0.18;
    rig.rightArm.rotation.z = 0;
    rig.broomGroup.rotation.z = 0;
    return;
  }

  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.leftArm.rotation.x = 0;
  rig.rightArm.rotation.x = -0.1;
  rig.rightArm.rotation.z = 0;
  rig.broomGroup.rotation.z = 0;
}

interface SidewalkLitterProp {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  active: boolean;
}

const SIDEWALK_PATROL_ROUTE: Array<[number, number]> = [
  [-12.5, -4.4],
  [12.5, -4.4],
  [13.4, 5.4],
  [13.4, 21.6],
  [-13.4, 21.6],
  [-13.4, 5.4],
];

const LITTER_SPAWN_SPOTS: Array<[number, number]> = [
  [-7.5, -4.2],
  [5.2, -4.5],
  [13.2, 11.4],
  [7.8, 21.7],
  [-6.4, 21.8],
  [-13.1, 13.5],
  [31.0, -4.3],
  [-30.5, -4.3],
];

/**
 * Ambient Municipal Street Cleaner patrolling the city sidewalks with a broom
 * and rolling teal cart, automatically sweeping stray cardboard/litter props.
 */
export class StreetCleanerController {
  public readonly group = new THREE.Group();
  private readonly rig: CleanerRigParts;
  private readonly litterPool: SidewalkLitterProp[] = [];
  private routeIdx = 0;
  private sweepTargetIdx = -1;
  private sweepTimer = 0;
  private spawnTimer = 4.5;

  constructor(parent: THREE.Group) {
    parent.add(this.group);
    this.rig = buildCleanerClayMesh(true, "نظافة الحي");
    this.rig.root.position.set(SIDEWALK_PATROL_ROUTE[0][0], 0.13, SIDEWALK_PATROL_ROUTE[0][1]);
    this.group.add(this.rig.root);

    const cardMat = new THREE.MeshStandardMaterial({ map: makeCardboardTexture(), roughness: 0.9 });
    const wrapMat = clayMat(0xf07a5b, 0.72);
    for (let i = 0; i < 4; i += 1) {
      const prop = new THREE.Group();
      const flatBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.32), cardMat);
      flatBox.position.y = 0.03;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.13, 8), wrapMat);
      cup.position.set(0.18, 0.05, 0.1);
      cup.rotation.z = Math.PI / 2.3;
      prop.add(flatBox, cup);
      prop.visible = false;
      this.group.add(prop);
      this.litterPool.push({ mesh: prop, pos: new THREE.Vector3(), active: false });
    }
    this.spawnSidewalkLitter();
  }

  private spawnSidewalkLitter(): void {
    const slot = this.litterPool.find((l) => !l.active);
    if (!slot) return;
    const spot = LITTER_SPAWN_SPOTS[Math.floor(Math.random() * LITTER_SPAWN_SPOTS.length)];
    slot.pos.set(spot[0], 0.13, spot[1]);
    slot.mesh.position.copy(slot.pos);
    slot.mesh.rotation.y = Math.random() * Math.PI * 2;
    slot.mesh.visible = true;
    slot.active = true;
  }

  public update(dt: number, elapsed: number): void {
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));
    const pos = this.rig.root.position;

    this.spawnTimer -= safeDt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 9 + Math.random() * 5;
      this.spawnSidewalkLitter();
    }

    // Pick nearest sidewalk litter item if not currently sweeping
    if (this.sweepTargetIdx < 0) {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < this.litterPool.length; i += 1) {
        if (!this.litterPool[i].active) continue;
        const d = pos.distanceTo(this.litterPool[i].pos);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        this.sweepTargetIdx = bestIdx;
      }
    }

    if (this.sweepTargetIdx >= 0 && this.litterPool[this.sweepTargetIdx]?.active) {
      const target = this.litterPool[this.sweepTargetIdx];
      const dx = target.pos.x - pos.x;
      const dz = target.pos.z - pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= 0.85) {
        this.sweepTimer += safeDt;
        this.rig.root.rotation.y = Math.atan2(dx, dz);
        animateCleanerRig(this.rig, false, true, elapsed);
        if (this.sweepTimer >= 1.7) {
          target.active = false;
          target.mesh.visible = false;
          this.sweepTargetIdx = -1;
          this.sweepTimer = 0;
        }
        return;
      }

      const speed = 2.05;
      pos.x += (dx / dist) * speed * safeDt;
      pos.z += (dz / dist) * speed * safeDt;
      pos.y = 0.13;
      this.rig.root.rotation.y = Math.atan2(dx, dz);
      animateCleanerRig(this.rig, true, false, elapsed, 1.0);
      return;
    }

    // Default sidewalk patrol
    const wp = SIDEWALK_PATROL_ROUTE[this.routeIdx];
    const dx = wp[0] - pos.x;
    const dz = wp[1] - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.7) {
      this.routeIdx = (this.routeIdx + 1) % SIDEWALK_PATROL_ROUTE.length;
    } else {
      const speed = 1.65;
      pos.x += (dx / dist) * speed * safeDt;
      pos.z += (dz / dist) * speed * safeDt;
      pos.y = 0.13;
      this.rig.root.rotation.y = Math.atan2(dx, dz);
    }
    animateCleanerRig(this.rig, true, false, elapsed, 0.85);
  }
}

/**
 * Hireable In-Store Maintenance Worker (driven by Colyseus store.meta.cleanerStatus)
 * who walks out from the backroom to sweep floor spills and trash automatically.
 */
export class InStoreCleanerController {
  public readonly group = new THREE.Group();
  private readonly rig: CleanerRigParts;
  private readonly target = new THREE.Vector3(4.2, 0.02, -13.6);
  private readonly spillSpot = new THREE.Vector3(0.2, 0.02, -10.5);
  private lastStatus: CleanerWorkStatus = "idle";
  private burstCooldown = 0;

  constructor(parent: THREE.Group) {
    parent.add(this.group);
    this.rig = buildCleanerClayMesh(false, "عامل النظافة");
    this.group.add(this.rig.root);
    this.group.visible = false;
  }

  public sync(hired: boolean, status: CleanerWorkStatus, gridSize = 10): void {
    this.group.visible = hired;
    if (!hired) return;

    const fp = computeStoreBuildingFootprint(gridSize);
    const homeX = Math.min(fp.floorBounds.maxX - 1.1, 4.2);
    const homeZ = fp.floorBounds.minZ + 1.1;

    if (status === "cleaning") {
      this.target.copy(this.spillSpot);
    } else if (status === "returning") {
      this.target.set(homeX, 0.02, homeZ);
    } else {
      this.target.set(homeX, 0.02, homeZ);
    }
    this.lastStatus = status;
  }

  public update(dt: number, elapsed: number, onCleanBurst?: () => void): void {
    if (!this.group.visible) return;
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));
    const pos = this.rig.root.position;
    const dx = this.target.x - pos.x;
    const dz = this.target.z - pos.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.28) {
      const speed = 2.9;
      pos.x += (dx / dist) * speed * safeDt;
      pos.z += (dz / dist) * speed * safeDt;
      pos.y = 0.02;
      this.rig.root.rotation.y = Math.atan2(dx, dz);
      animateCleanerRig(this.rig, true, false, elapsed, 1.1);
      return;
    }

    if (this.lastStatus === "cleaning") {
      animateCleanerRig(this.rig, false, true, elapsed);
      this.burstCooldown -= safeDt;
      if (this.burstCooldown <= 0) {
        this.burstCooldown = 1.6;
        onCleanBurst?.();
      }
      return;
    }

    animateCleanerRig(this.rig, false, false, elapsed);
  }
}
