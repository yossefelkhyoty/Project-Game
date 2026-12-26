import * as THREE from "three";

export interface DeliveryVanRig {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Object3D[];
  hazardMats: THREE.MeshStandardMaterial[];
  brakeMats: THREE.MeshStandardMaterial[];
  rearDoorPivot: THREE.Group;
  cargoBoxes: THREE.Mesh[];
  wheelRadius: number;
  setHazards(active: boolean, elapsed: number): void;
  setBraking(braking: boolean, dt: number): void;
  setDoorOpen(open: boolean, dt: number): void;
  spinWheels(speed: number, dt: number): void;
  setCargoCount(count: number): void;
}

/**
 * Rounded 3D clay delivery van matching the El-Mashro3 palette:
 * Cream (#F2E4CB) cargo body, Mint (#7FBFB0) stripe & cab trim, Deep Teal (#1F4B4F) bumper,
 * warm glowing headlights, amber hazard blinkers, rotating dark wheels, and hinged rear door.
 */
export function buildClayDeliveryVan(): DeliveryVanRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf2e4cb, roughness: 0.66, metalness: 0.04 });
  const mintMat = new THREE.MeshStandardMaterial({ color: 0x7fbfb0, roughness: 0.56, metalness: 0.05 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x1f4b4f, roughness: 0.52, metalness: 0.08 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8fd6e1, roughness: 0.16, metalness: 0.18 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x262d32, roughness: 0.85 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xe8b04b, roughness: 0.38, metalness: 0.25 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd670,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xc8925b, roughness: 0.82 });

  // Chassis base
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.22, 3.85), tealMat);
  chassis.position.set(0, 0.42, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  body.add(chassis);

  // Front & rear rounded bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.2, 0.22), tealMat);
  frontBumper.position.set(0, 0.4, 1.94);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.2, 0.22), tealMat);
  rearBumper.position.set(0, 0.4, -1.94);
  body.add(frontBumper, rearBumper);

  // Cab (front nose + cabin)
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(1.74, 1.18, 1.24), creamMat);
  cabBody.position.set(0, 1.05, 1.22);
  cabBody.castShadow = true;
  body.add(cabBody);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.62, 0.56), creamMat);
  hood.position.set(0, 0.82, 1.68);
  hood.castShadow = true;
  body.add(hood);

  // Mint roof & side stripe on cab
  const cabStripe = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.16, 1.22), mintMat);
  cabStripe.position.set(0, 0.82, 1.22);
  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.14, 1.1), mintMat);
  cabRoof.position.set(0, 1.68, 1.2);
  body.add(cabStripe, cabRoof);

  // Windshield + side cab windows
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.52, 0.08), glassMat);
  windshield.position.set(0, 1.32, 1.82);
  windshield.rotation.x = -0.22;
  const sideWinL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.72), glassMat);
  sideWinL.position.set(-0.88, 1.32, 1.2);
  const sideWinR = sideWinL.clone();
  sideWinR.position.x = 0.88;
  body.add(windshield, sideWinL, sideWinR);

  // Cargo box (hollow back so rear cargo door opens cleanly!)
  const cargoTop = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.18, 2.52), mintMat);
  cargoTop.position.set(0, 1.98, -0.64);
  cargoTop.castShadow = true;
  const cargoFloor = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 2.48), tealMat);
  cargoFloor.position.set(0, 0.56, -0.64);
  const cargoWallL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.38, 2.52), creamMat);
  cargoWallL.position.set(-0.86, 1.24, -0.64);
  cargoWallL.castShadow = true;
  const cargoWallR = cargoWallL.clone();
  cargoWallR.position.x = 0.86;
  const cargoWallFront = new THREE.Mesh(new THREE.BoxGeometry(1.84, 1.38, 0.14), creamMat);
  cargoWallFront.position.set(0, 1.24, 0.56);
  body.add(cargoTop, cargoFloor, cargoWallL, cargoWallR, cargoWallFront);

  // Signature teal + coral cargo stripes
  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 2.46), mintMat);
  stripeL.position.set(-0.94, 1.1, -0.64);
  const stripeR = stripeL.clone();
  stripeR.position.x = 0.94;
  const accentL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 2.46), tealMat);
  accentL.position.set(-0.945, 0.92, -0.64);
  const accentR = accentL.clone();
  accentR.position.x = 0.945;
  body.add(stripeL, stripeR, accentL, accentR);

  // Interior stacked cargo boxes visible when rear door opens
  const cargoBoxes: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const cb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.56), boxMat);
    cb.position.set(i % 2 === 0 ? -0.34 : 0.34, 0.86 + Math.floor(i / 2) * 0.45, -1.25);
    cb.castShadow = true;
    cargoBoxes.push(cb);
    body.add(cb);
  }

  // Hinged rear cargo roll-up / swing door
  const rearDoorPivot = new THREE.Group();
  rearDoorPivot.position.set(0, 1.88, -1.88);
  const rearDoorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.64, 1.26, 0.08), creamMat);
  rearDoorLeaf.position.set(0, -0.63, 0);
  const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.12), tealMat);
  doorHandle.position.set(0, -1.06, -0.02);
  rearDoorPivot.add(rearDoorLeaf, doorHandle);
  body.add(rearDoorPivot);

  // Warm headlights
  for (const sx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), headlightMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(sx, 0.72, 1.97);
    body.add(hl);
  }

  // Brake lights + 4 corner amber hazard blinkers
  const brakeMats: THREE.MeshStandardMaterial[] = [];
  const hazardMats: THREE.MeshStandardMaterial[] = [];
  for (const sx of [-0.72, 0.72]) {
    const bMat = new THREE.MeshStandardMaterial({
      color: 0xd93829,
      emissive: 0xff2a1a,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    brakeMats.push(bMat);
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.08), bMat);
    bl.position.set(sx, 0.56, -1.97);
    body.add(bl);
  }

  for (const [hx, hz] of [
    [-0.82, 1.95],
    [0.82, 1.95],
    [-0.88, -1.94],
    [0.88, -1.94],
  ]) {
    const hMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xff9f1c,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    hazardMats.push(hMat);
    const blinker = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), hMat);
    blinker.position.set(hx, hz > 0 ? 0.66 : 0.74, hz);
    body.add(blinker);
  }

  // Rotating rounded clay wheels
  const wheels: THREE.Object3D[] = [];
  const wheelRadius = 0.36;
  for (const [wx, wz] of [
    [-0.86, 1.24],
    [0.86, 1.24],
    [-0.86, -1.16],
    [0.86, -1.16],
  ]) {
    const wGrp = new THREE.Group();
    wGrp.position.set(wx, wheelRadius, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.26, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 12), hubMat);
    hub.rotation.z = Math.PI / 2;
    wGrp.add(tire, hub);
    wheels.push(wGrp);
    root.add(wGrp);
  }

  let doorAngle = 0;

  return {
    root,
    body,
    wheels,
    hazardMats,
    brakeMats,
    rearDoorPivot,
    cargoBoxes,
    wheelRadius,
    setHazards(active: boolean, elapsed: number) {
      const glow = active && Math.floor(elapsed * 3.6) % 2 === 0 ? 1.85 : 0;
      for (const hm of hazardMats) hm.emissiveIntensity = glow;
    },
    setBraking(braking: boolean, dt: number) {
      const target = braking ? 1.6 : 0.32;
      for (const bm of brakeMats) {
        bm.emissiveIntensity = THREE.MathUtils.lerp(bm.emissiveIntensity, target, Math.min(1, dt * 10));
      }
    },
    setDoorOpen(open: boolean, dt: number) {
      const target = open ? -Math.PI * 0.52 : 0;
      doorAngle = THREE.MathUtils.lerp(doorAngle, target, Math.min(1, dt * 7));
      rearDoorPivot.rotation.x = doorAngle;
    },
    spinWheels(speed: number, dt: number) {
      const spin = (speed * dt) / Math.max(0.1, wheelRadius);
      for (const w of wheels) w.rotation.x += spin;
    },
    setCargoCount(count: number) {
      cargoBoxes.forEach((b, idx) => {
        b.visible = idx < count;
      });
    },
  };
}
