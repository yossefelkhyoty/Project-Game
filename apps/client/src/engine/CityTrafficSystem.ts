import * as THREE from "three";
import {
  CITY_HORIZONTAL_ROADS_Z,
  CITY_VERTICAL_ROADS_X,
  getTrafficSignalState,
  getVehicleWorldAABB,
  type ExteriorColliderBox,
  type TrafficLightPhase,
  type TrafficSignalState,
} from "@mashro3/shared";

export type TrafficVehicleKind = "mint_taxi" | "mustard_scooter" | "coral_tuktuk";

interface TrafficVehicleBuilt {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  brakeLights: THREE.MeshStandardMaterial[];
  wheelRadius: number;
  colliderKind: "sedan_teal" | "scooter_red" | "van_tan";
}

interface TrafficAgent {
  kind: TrafficVehicleKind;
  colliderKind: "sedan_teal" | "scooter_red" | "van_tan";
  obj: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  brakeLights: THREE.MeshStandardMaterial[];
  wheelRadius: number;
  mode: "loop" | "line";
  waypoints: Array<[number, number]>;
  wpIdx: number;
  axis?: "x" | "z";
  dir?: number;
  minBound?: number;
  maxBound?: number;
  cruiseSpeed: number;
  curSpeed: number;
  yaw: number;
  blockedTime: number;
}

interface TrafficPoleVisual {
  axis: "ew" | "ns";
  redMat: THREE.MeshStandardMaterial;
  amberMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  pedMat: THREE.MeshStandardMaterial;
}

function clayMat(hex: number, roughness = 0.55, metalness = 0.06): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: hex, roughness, metalness });
}

function buildRubberWheel(radius: number, width: number): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 14),
    clayMat(0x23272c, 0.85, 0.05),
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width + 0.02, 12),
    clayMat(0xf2e4cb, 0.4, 0.12),
  );
  hub.rotation.z = Math.PI / 2;
  g.add(tire, hub);
  return g;
}

/**
 * Builds our 3 stylized rounded clay city traffic vehicles:
 * 1) Mint Green Taxi / Compact Hatchback (#7FBFB0)
 * 2) Mustard & Deep Teal Delivery Scooter (#E8B04B / #1F4B4F)
 * 3) Coral Red Mini Tuk-Tuk (#F07A5B)
 */
export function buildCityVehicleMesh(kind: TrafficVehicleKind): TrafficVehicleBuilt {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const wheels: THREE.Object3D[] = [];
  const brakeLights: THREE.MeshStandardMaterial[] = [];

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e2,
    emissive: 0xffe094,
    emissiveIntensity: 1.05,
    roughness: 0.2,
  });
  const makeBrakeMat = () =>
    new THREE.MeshStandardMaterial({
      color: 0xd93829,
      emissive: 0xff2b1c,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x9cd1de,
    roughness: 0.15,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(kind === "mustard_scooter" ? 0.78 : 1.75, kind === "mustard_scooter" ? 1.55 : 2.9),
    new THREE.MeshBasicMaterial({ color: 0x1e1812, transparent: true, opacity: 0.2, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  if (kind === "mint_taxi") {
    const wheelRadius = 0.32;
    const mint = clayMat(0x7fbfb0, 0.45);
    const cream = clayMat(0xf2e4cb, 0.5);
    const teal = clayMat(0x1f4b4f, 0.52);
    const gold = new THREE.MeshStandardMaterial({
      color: 0xe8b04b,
      emissive: 0xe8b04b,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.58, 2.86), mint);
    chassis.position.y = 0.58;
    chassis.castShadow = true;

    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.22), teal);
    bumperF.position.set(0, 0.36, 1.42);
    const bumperR = bumperF.clone();
    bumperR.position.z = -1.42;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.52, 1.55), cream);
    cabin.position.set(0, 1.1, -0.1);
    cabin.castShadow = true;

    const sideBand = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 2.4), teal);
    sideBand.position.set(0, 0.62, 0);

    const winF = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.38, 1.62), glassMat);
    winF.position.set(0, 1.09, -0.1);
    const winSide = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.36, 1.36), glassMat);
    winSide.position.set(0, 1.09, -0.1);

    const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.24), gold);
    taxiSign.position.set(0, 1.44, 0.05);

    for (const sx of [-0.52, 0.52]) {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(sx, 0.62, 1.44);
      body.add(hl);

      const bm = makeBrakeMat();
      brakeLights.push(bm);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), bm);
      bl.position.set(sx, 0.64, -1.44);
      body.add(bl);
    }

    body.add(chassis, bumperF, bumperR, cabin, sideBand, winF, winSide, taxiSign);
    for (const [wx, wz] of [
      [-0.76, 0.92],
      [0.76, 0.92],
      [-0.76, -0.92],
      [0.76, -0.92],
    ]) {
      const w = buildRubberWheel(wheelRadius, 0.22);
      w.position.set(wx, wheelRadius, wz);
      wheels.push(w);
      root.add(w);
    }
    return { root, body, wheels, brakeLights, wheelRadius, colliderKind: "sedan_teal" };
  }

  if (kind === "mustard_scooter") {
    const wheelRadius = 0.22;
    const mustard = clayMat(0xe8b04b, 0.44);
    const teal = clayMat(0x1f4b4f, 0.52);
    const cream = clayMat(0xf2e4cb, 0.55);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 1.32), mustard);
    frame.position.set(0, 0.38, 0);
    frame.castShadow = true;

    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 0.22), teal);
    shield.position.set(0, 0.62, 0.48);
    shield.rotation.x = -0.18;
    shield.castShadow = true;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.54), clayMat(0x4b3121, 0.72));
    seat.position.set(0, 0.62, -0.1);

    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.54, 8), clayMat(0xd4dce2, 0.3, 0.6));
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position.set(0, 0.92, 0.46);

    const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.38, 0.46), cream);
    cargoBox.position.set(0, 0.8, -0.48);
    cargoBox.castShadow = true;
    const cargoLid = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.48), teal);
    cargoLid.position.set(0, 1.0, -0.48);

    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), headlightMat);
    hl.position.set(0, 0.78, 0.6);

    const bm = makeBrakeMat();
    brakeLights.push(bm);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.06), bm);
    tl.position.set(0, 0.5, -0.68);

    // Stylized clay rider in deep teal helmet
    const rider = new THREE.Group();
    const jacket = clayMat(0x1f4b4f, 0.58);
    const pants = clayMat(0x3a4a4e, 0.7);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.2), jacket);
    torso.position.set(0, 0.96, -0.04);
    torso.rotation.x = 0.22;
    torso.castShadow = true;
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.22), pants);
    pelvis.position.set(0, 0.72, -0.08);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 12), clayMat(0x7fbfb0, 0.35));
    helmet.position.set(0, 1.28, 0.02);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.08), clayMat(0x1b262c, 0.2, 0.4));
    visor.position.set(0, 1.27, 0.15);
    rider.add(torso, pelvis, helmet, visor);

    body.add(frame, shield, seat, handleBar, cargoBox, cargoLid, hl, tl, rider);
    for (const wz of [0.48, -0.48]) {
      const w = buildRubberWheel(wheelRadius, 0.16);
      w.position.set(0, wheelRadius, wz);
      wheels.push(w);
      root.add(w);
    }
    return { root, body, wheels, brakeLights, wheelRadius, colliderKind: "scooter_red" };
  }

  // Coral Red Mini Tuk-Tuk (3-wheeler)
  const wheelRadius = 0.24;
  const coral = clayMat(0xf07a5b, 0.46);
  const cream = clayMat(0xf2e4cb, 0.54);
  const teal = clayMat(0x1f4b4f, 0.55);

  const lowerCab = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.52, 1.72), coral);
  lowerCab.position.set(0, 0.52, -0.08);
  lowerCab.castShadow = true;

  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.62, 10, 1, false, -Math.PI * 0.5, Math.PI), coral);
  nose.position.set(0, 0.56, 0.78);
  nose.castShadow = true;

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.88), cream);
  canopy.position.set(0, 1.48, -0.04);
  canopy.castShadow = true;

  for (const [px, pz] of [
    [-0.52, 0.62],
    [0.52, 0.62],
    [-0.52, -0.82],
    [0.52, -0.82],
  ]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.76, 8), teal);
    post.position.set(px, 1.1, pz);
    body.add(post);
  }

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.52, 0.05), glassMat);
  windshield.position.set(0, 1.12, 0.72);
  windshield.rotation.x = -0.15;

  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), headlightMat);
  hl.position.set(0, 0.62, 1.18);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 1.74), teal);
  stripe.position.set(0, 0.62, -0.08);

  for (const sx of [-0.42, 0.42]) {
    const bm = makeBrakeMat();
    brakeLights.push(bm);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.06), bm);
    bl.position.set(sx, 0.58, -0.96);
    body.add(bl);
  }

  body.add(lowerCab, nose, canopy, windshield, hl, stripe);
  // 3 wheels: 1 front center, 2 rear
  const frontW = buildRubberWheel(wheelRadius, 0.18);
  frontW.position.set(0, wheelRadius, 0.88);
  const rearL = buildRubberWheel(wheelRadius, 0.2);
  rearL.position.set(-0.62, wheelRadius, -0.62);
  const rearR = buildRubberWheel(wheelRadius, 0.2);
  rearR.position.set(0.62, wheelRadius, -0.62);
  wheels.push(frontW, rearL, rearR);
  root.add(frontW, rearL, rearR);

  return { root, body, wheels, brakeLights, wheelRadius, colliderKind: "van_tan" };
}

/**
 * Manages synchronized intersection Traffic Lights and our fleet of 3 rounded clay vehicles
 * (Mint Green Taxi, Mustard Delivery Scooter, Coral Mini Tuk-Tuk) stopping smoothly
 * behind crosswalk stop lines on Red/Amber.
 */
export class CityTrafficSystem {
  public readonly group = new THREE.Group();
  private poles: TrafficPoleVisual[] = [];
  private vehicles: TrafficAgent[] = [];
  private signalState: TrafficSignalState = getTrafficSignalState("ew_green");
  private cachedColliders: ExteriorColliderBox[] = [];

  constructor(parent: THREE.Group) {
    parent.add(this.group);
    this.buildTrafficLightPoles();
    this.spawnTrafficFleet();
    this.setTrafficPhase("ew_green");
  }

  private buildTrafficLightPoles(): void {
    const poleMat = clayMat(0x1f4b4f, 0.52, 0.18);
    const housingMat = clayMat(0x163538, 0.45, 0.25);

    const intersections: Array<[number, number]> = [
      [-17.5, 0.5],
      [17.5, 0.5],
      [-17.5, 26.5],
      [17.5, 26.5],
      [-17.5, -23.5],
      [17.5, -23.5],
    ];

    for (const [ix, iz] of intersections) {
      // Corner 1: controls East-West lanes (rotY = Math.PI / 2)
      this.createPoleAt(ix - 3.75, iz - 3.75, Math.PI / 2, "ew", poleMat, housingMat);
      // Corner 2: controls North-South lanes (rotY = 0)
      this.createPoleAt(ix + 3.75, iz + 3.75, 0, "ns", poleMat, housingMat);
    }
  }

  private createPoleAt(
    x: number,
    z: number,
    rotY: number,
    axis: "ew" | "ns",
    poleMat: THREE.Material,
    housingMat: THREE.Material,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0.12, z);
    g.rotation.y = rotY;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.24, 12), poleMat);
    base.position.y = 0.12;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.6, 12), poleMat);
    mast.position.y = 1.9;
    mast.castShadow = true;

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 1.35, 10), poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.62, 3.45, 0);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.05, 0.36), housingMat);
    head.position.set(1.15, 3.4, 0);
    head.castShadow = true;

    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.15, roughness: 0.25 });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, emissive: 0xe8b04b, emissiveIntensity: 0.15, roughness: 0.25 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x5fe0b8, emissive: 0x5fe0b8, emissiveIntensity: 0.15, roughness: 0.25 });
    const pedMat = new THREE.MeshStandardMaterial({ color: 0x5fe0b8, emissive: 0x5fe0b8, emissiveIntensity: 0.2, roughness: 0.25 });

    const lampGeo = new THREE.SphereGeometry(0.11, 10, 10);
    for (const [mat, ly] of [
      [redMat, 3.7],
      [amberMat, 3.4],
      [greenMat, 3.1],
    ] as Array<[THREE.MeshStandardMaterial, number]>) {
      const lF = new THREE.Mesh(lampGeo, mat);
      lF.position.set(1.15, ly, 0.17);
      const lB = new THREE.Mesh(lampGeo, mat);
      lB.position.set(1.15, ly, -0.17);
      g.add(lF, lB);
    }

    const pedBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.24), housingMat);
    pedBox.position.set(0, 2.05, 0.12);
    const pedLamp = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), pedMat);
    pedLamp.position.set(0, 2.05, 0.24);

    g.add(base, mast, arm, head, pedBox, pedLamp);
    this.group.add(g);
    this.poles.push({ axis, redMat, amberMat, greenMat, pedMat });
  }

  private spawnTrafficFleet(): void {
    const ccwPlazaLoop: Array<[number, number]> = [
      [19.1, -1.1],
      [-19.1, -1.1],
      [-19.1, 28.1],
      [19.1, 28.1],
    ];
    const cwInnerLoop: Array<[number, number]> = [
      [-15.9, 2.1],
      [15.9, 2.1],
      [15.9, 24.9],
      [-15.9, 24.9],
    ];

    const loopDefs: Array<{
      kind: TrafficVehicleKind;
      waypoints: Array<[number, number]>;
      startWp: number;
      t: number;
      speed: number;
    }> = [
      { kind: "mint_taxi", waypoints: ccwPlazaLoop, startWp: 0, t: 0.25, speed: 6.4 },
      { kind: "coral_tuktuk", waypoints: ccwPlazaLoop, startWp: 2, t: 0.42, speed: 5.8 },
      { kind: "mustard_scooter", waypoints: ccwPlazaLoop, startWp: 1, t: 0.58, speed: 8.2 },
      { kind: "mint_taxi", waypoints: cwInnerLoop, startWp: 0, t: 0.22, speed: 6.6 },
      { kind: "coral_tuktuk", waypoints: cwInnerLoop, startWp: 2, t: 0.48, speed: 5.6 },
    ];

    for (const lv of loopDefs) {
      const built = buildCityVehicleMesh(lv.kind);
      const a = lv.waypoints[lv.startWp];
      const b = lv.waypoints[(lv.startWp + 1) % lv.waypoints.length];
      const sx = THREE.MathUtils.lerp(a[0], b[0], lv.t);
      const sz = THREE.MathUtils.lerp(a[1], b[1], lv.t);
      const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);

      built.root.position.set(sx, 0.06, sz);
      built.root.rotation.y = yaw;
      this.group.add(built.root);
      this.vehicles.push({
        kind: lv.kind,
        colliderKind: built.colliderKind,
        obj: built.root,
        body: built.body,
        wheels: built.wheels,
        brakeLights: built.brakeLights,
        wheelRadius: built.wheelRadius,
        mode: "loop",
        waypoints: lv.waypoints,
        wpIdx: (lv.startWp + 1) % lv.waypoints.length,
        cruiseSpeed: lv.speed,
        curSpeed: lv.speed * 0.65,
        yaw,
        blockedTime: 0,
      });
    }

    const lineDefs: Array<{
      kind: TrafficVehicleKind;
      axis: "x" | "z";
      lane: number;
      start: number;
      dir: number;
      speed: number;
      minBound: number;
      maxBound: number;
    }> = [
      { kind: "mint_taxi", axis: "x", lane: 2.35, start: -52, dir: 1, speed: 7.0, minBound: -66, maxBound: 66 },
      { kind: "coral_tuktuk", axis: "x", lane: 28.35, start: 42, dir: 1, speed: 5.9, minBound: -66, maxBound: 66 },
      { kind: "mustard_scooter", axis: "x", lane: -21.65, start: 10, dir: -1, speed: 8.1, minBound: -66, maxBound: 66 },
      { kind: "mint_taxi", axis: "x", lane: 54.35, start: -22, dir: 1, speed: 6.8, minBound: -66, maxBound: 66 },
      { kind: "mustard_scooter", axis: "z", lane: -19.35, start: -15, dir: 1, speed: 8.4, minBound: -39, maxBound: 66 },
      { kind: "coral_tuktuk", axis: "z", lane: 19.35, start: 36, dir: -1, speed: 6.0, minBound: -39, maxBound: 66 },
      { kind: "mustard_scooter", axis: "z", lane: 47.35, start: -10, dir: 1, speed: 8.0, minBound: -39, maxBound: 66 },
      { kind: "mint_taxi", axis: "z", lane: -47.35, start: 20, dir: -1, speed: 6.5, minBound: -39, maxBound: 66 },
    ];

    for (const v of lineDefs) {
      const built = buildCityVehicleMesh(v.kind);
      const yaw =
        v.axis === "x" ? (v.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : v.dir > 0 ? 0 : Math.PI;
      if (v.axis === "x") built.root.position.set(v.start, 0.06, v.lane);
      else built.root.position.set(v.lane, 0.06, v.start);
      built.root.rotation.y = yaw;
      this.group.add(built.root);
      this.vehicles.push({
        kind: v.kind,
        colliderKind: built.colliderKind,
        obj: built.root,
        body: built.body,
        wheels: built.wheels,
        brakeLights: built.brakeLights,
        wheelRadius: built.wheelRadius,
        mode: "line",
        waypoints: [],
        wpIdx: 0,
        axis: v.axis,
        dir: v.dir,
        minBound: v.minBound,
        maxBound: v.maxBound,
        cruiseSpeed: v.speed,
        curSpeed: v.speed * 0.65,
        yaw,
        blockedTime: 0,
      });
    }
  }

  public setTrafficPhase(phase: TrafficLightPhase | string): void {
    const next = getTrafficSignalState(phase);
    this.signalState = next;
    for (const p of this.poles) {
      const vehSig = p.axis === "ew" ? next.ewVehicle : next.nsVehicle;
      p.redMat.emissiveIntensity = vehSig === "red" ? 2.2 : 0.1;
      p.amberMat.emissiveIntensity = vehSig === "amber" ? 2.2 : 0.1;
      p.greenMat.emissiveIntensity = vehSig === "green" ? 2.2 : 0.1;

      const pedGreen = p.axis === "ew" ? next.ewPedWalk : next.nsPedWalk;
      p.pedMat.color.setHex(pedGreen ? 0x5fe0b8 : 0xef4444);
      p.pedMat.emissive.setHex(pedGreen ? 0x5fe0b8 : 0xef4444);
      p.pedMat.emissiveIntensity = pedGreen ? 1.8 : 1.1;
    }
  }

  public getSignalState(): TrafficSignalState {
    return this.signalState;
  }

  public canPedestrianCross(crossingRoadAxis: "ew" | "ns"): boolean {
    // Crossing a North-South road (x = ±17.5) is safe when ewPedWalk or nsVehicle is red -> nsPedWalk
    return crossingRoadAxis === "ns" ? this.signalState.nsPedWalk : this.signalState.ewPedWalk;
  }

  private isStoppedForTrafficLight(pos: THREE.Vector3, fwdX: number, fwdZ: number): boolean {
    const movingEw = Math.abs(fwdX) >= Math.abs(fwdZ);
    if (movingEw) {
      if (this.signalState.ewVehicle === "green") return false;
      // Check matching road Z
      const nearHorizRoad = CITY_HORIZONTAL_ROADS_Z.some((rz) => Math.abs(pos.z - rz) < 3.4);
      if (!nearHorizRoad) return false;
      for (const ix of CITY_VERTICAL_ROADS_X) {
        const delta = (ix - pos.x) * Math.sign(fwdX || 1);
        // Crosswalk edge sits at ~4.8m; stop neatly behind 5.2m..9.2m
        if (delta > 5.2 && delta < 9.2) return true;
      }
      return false;
    }

    if (this.signalState.nsVehicle === "green") return false;
    const nearVertRoad = CITY_VERTICAL_ROADS_X.some((rx) => Math.abs(pos.x - rx) < 3.4);
    if (!nearVertRoad) return false;
    for (const iz of CITY_HORIZONTAL_ROADS_Z) {
      const delta = (iz - pos.z) * Math.sign(fwdZ || 1);
      if (delta > 5.2 && delta < 9.2) return true;
    }
    return false;
  }

  public update(dt: number, elapsed: number, playerPos?: THREE.Vector3): void {
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));

    for (let i = 0; i < this.vehicles.length; i += 1) {
      const car = this.vehicles[i];
      const pos = car.obj.position;
      const fwdX = Math.sin(car.yaw);
      const fwdZ = Math.cos(car.yaw);

      const stoppedByLight = this.isStoppedForTrafficLight(pos, fwdX, fwdZ);
      let blocked = stoppedByLight;

      if (!blocked) {
        for (let j = 0; j < this.vehicles.length; j += 1) {
          if (i === j) continue;
          const other = this.vehicles[j];
          const dx = other.obj.position.x - pos.x;
          const dz = other.obj.position.z - pos.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < 32 && distSq > 0.01) {
            const dist = Math.sqrt(distSq);
            const forwardDot = (dx * fwdX + dz * fwdZ) / dist;
            const headingDot = fwdX * Math.sin(other.yaw) + fwdZ * Math.cos(other.yaw);
            if (forwardDot > 0.78 && ((headingDot > 0.4 && dist < 5.2) || dist < 3.2)) {
              blocked = true;
              break;
            }
          }
        }
      }

      if (!blocked && playerPos) {
        const dx = playerPos.x - pos.x;
        const dz = playerPos.z - pos.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < 18 && distSq > 0.01) {
          const dist = Math.sqrt(distSq);
          const forwardDot = (dx * fwdX + dz * fwdZ) / dist;
          if (forwardDot > 0.8 && dist < 4.0) blocked = true;
        }
      }

      let turnRate = 0;
      if (car.mode === "loop" && car.waypoints.length > 0) {
        const wp = car.waypoints[car.wpIdx];
        const dist = Math.hypot(wp[0] - pos.x, wp[1] - pos.z);
        if (dist < 2.2) {
          car.wpIdx = (car.wpIdx + 1) % car.waypoints.length;
        }
        const nextWp = car.waypoints[car.wpIdx];
        const desiredYaw = Math.atan2(nextWp[0] - pos.x, nextWp[1] - pos.z);
        let diff = desiredYaw - car.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        car.yaw += Math.min(1, safeDt * 5.6) * diff;
        turnRate = THREE.MathUtils.clamp(diff, -1, 1);
      }

      const cornerFactor = Math.abs(turnRate) > 0.25 ? 0.65 : 1.0;
      const targetSpeed = blocked ? 0 : car.cruiseSpeed * cornerFactor;
      const prevSpeed = car.curSpeed;
      car.curSpeed = THREE.MathUtils.lerp(
        car.curSpeed,
        targetSpeed,
        1 - Math.exp(-safeDt * (blocked ? 8.2 : 3.8)),
      );
      const isBraking = blocked || car.curSpeed < prevSpeed - 0.02;

      if (car.mode === "loop") {
        pos.x += Math.sin(car.yaw) * car.curSpeed * safeDt;
        pos.z += Math.cos(car.yaw) * car.curSpeed * safeDt;
      } else if (car.axis === "x") {
        pos.x += (car.dir ?? 1) * car.curSpeed * safeDt;
        if (pos.x > (car.maxBound ?? 66)) pos.x = car.minBound ?? -66;
        if (pos.x < (car.minBound ?? -66)) pos.x = car.maxBound ?? 66;
      } else {
        pos.z += (car.dir ?? 1) * car.curSpeed * safeDt;
        if (pos.z > (car.maxBound ?? 66)) pos.z = car.minBound ?? -39;
        if (pos.z < (car.minBound ?? -39)) pos.z = car.maxBound ?? 66;
      }

      car.obj.rotation.y = car.yaw;
      const wheelSpin = (car.curSpeed * safeDt) / Math.max(0.1, car.wheelRadius);
      for (const w of car.wheels) w.rotation.x += wheelSpin;

      const targetRoll = -turnRate * 0.08 * (car.curSpeed / Math.max(1, car.cruiseSpeed));
      const targetPitch = isBraking ? 0.04 : -(car.curSpeed / Math.max(1, car.cruiseSpeed)) * 0.015;
      car.body.rotation.z = THREE.MathUtils.lerp(car.body.rotation.z, targetRoll, Math.min(1, safeDt * 8));
      car.body.rotation.x = THREE.MathUtils.lerp(car.body.rotation.x, targetPitch, Math.min(1, safeDt * 8));
      car.body.position.y = Math.sin(elapsed * 18 + i * 2) * (car.curSpeed > 0.4 ? 0.008 : 0.003);

      const brakeGlow = isBraking ? 1.65 : 0.3;
      for (const bm of car.brakeLights) {
        bm.emissiveIntensity = THREE.MathUtils.lerp(bm.emissiveIntensity, brakeGlow, Math.min(1, safeDt * 10));
      }
    }
  }

  public getDynamicColliders(): ExteriorColliderBox[] {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      this.cachedColliders[i] = getVehicleWorldAABB(
        v.obj.position.x,
        v.obj.position.z,
        v.yaw,
        v.colliderKind,
        `traffic_${v.kind}`,
      );
    }
    this.cachedColliders.length = this.vehicles.length;
    return this.cachedColliders;
  }
}
