import * as THREE from "three";

export type CharacterPresetId =
  | "manager"
  | "marketing"
  | "ops"
  | "finance"
  | "cake_cap"
  | "drink_cap"
  | "director";

export const ALL_CHARACTER_PRESETS: CharacterPresetId[] = [
  "manager",
  "marketing",
  "ops",
  "finance",
  "cake_cap",
  "drink_cap",
  "director",
];

interface CharacterStyleDef {
  skin: number;
  hair: number;
  shirt: number;
  sleeve?: number;
  pants: number;
  cuff?: number;
  shoes: number;
  shoeAccent?: number;
  heavyBuild?: boolean;
  openOvershirt?: boolean;
  hoodie?: boolean;
  bomberJacket?: boolean;
  hairStyle: "wavy" | "curly" | "spiky" | "short";
  beard: "none" | "mustache" | "trimmed" | "full";
  capColor?: number;
  glasses?: "none" | "round" | "square";
  neckAccessory?: "none" | "tie_suspenders" | "headphones";
  prop: "none" | "selfie" | "clipboard" | "gamepad" | "cash" | "cake" | "cup" | "camera";
}

const CHARACTER_PRESETS: Record<CharacterPresetId, CharacterStyleDef> = {
  // Image 3 (465c3a4e): Manager — curly hair, round glasses, mustache, cream shirt + flower tie + olive suspenders + clipboard
  manager: {
    skin: 0xdca57c,
    hair: 0x221b18,
    shirt: 0xf4ebd7,
    pants: 0x4b3b30,
    cuff: 0x3b2e25,
    shoes: 0x6f4329,
    hairStyle: "curly",
    beard: "mustache",
    glasses: "round",
    neckAccessory: "tie_suspenders",
    prop: "clipboard",
  },
  // Image 6 (59533db6): Marketing Hero — wavy hair, trimmed beard, coral open overshirt over white tee, mint pants, selfie ring-light
  marketing: {
    skin: 0xe6b289,
    hair: 0x2c2019,
    shirt: 0xef7b5b,
    pants: 0x74b4a3,
    cuff: 0x63a291,
    shoes: 0xf4ede2,
    openOvershirt: true,
    hairStyle: "wavy",
    beard: "trimmed",
    glasses: "none",
    neckAccessory: "none",
    prop: "none",
  },
  // Image 2 (aa1363c7): Ops Gamer — spiky brown hair, square black glasses, neck headphones, mint & coral raglan hoodie, gamepad
  ops: {
    skin: 0xe8b691,
    hair: 0x32231a,
    shirt: 0x7bc2b2,
    sleeve: 0xb85e43,
    pants: 0xc26546,
    shoes: 0xe87b59,
    shoeAccent: 0xf5ede2,
    hoodie: true,
    hairStyle: "spiky",
    beard: "none",
    glasses: "square",
    neckAccessory: "headphones",
    prop: "gamepad",
  },
  // Image 5 (73c477c6): Finance Boss / VIP — husky build, blue backwards cap, full beard, white tee + belt, khaki pants, cash + gold watch
  finance: {
    skin: 0xd3956e,
    hair: 0x231b17,
    shirt: 0xf7f5ef,
    pants: 0xcab38f,
    shoes: 0x4b565e,
    heavyBuild: true,
    hairStyle: "short",
    beard: "full",
    capColor: 0x455a78,
    glasses: "none",
    neckAccessory: "none",
    prop: "cash",
  },
  // Image 1 (9b8ec5f4): Cake Guy — cream backwards cap, beard, peach-coral tee, deep teal pants, holding cake slice
  cake_cap: {
    skin: 0xdda278,
    hair: 0x29201a,
    shirt: 0xf08b69,
    pants: 0x2a575b,
    shoes: 0xf3ece0,
    shoeAccent: 0x2a575b,
    heavyBuild: true,
    hairStyle: "short",
    beard: "trimmed",
    capColor: 0xf0e4cf,
    glasses: "none",
    neckAccessory: "none",
    prop: "cake",
  },
  // Image 4 (37778517): Drink Guy — mustard backwards cap, beard, rust-orange sweater, deep teal pants, iced coffee cup + phone
  drink_cap: {
    skin: 0xdfaa83,
    hair: 0x261d18,
    shirt: 0xc86641,
    pants: 0x2b555a,
    shoes: 0xe6b24c,
    shoeAccent: 0xf4ede0,
    hairStyle: "short",
    beard: "trimmed",
    capColor: 0xe2ad4c,
    glasses: "none",
    neckAccessory: "none",
    prop: "cup",
  },
  // Image 7 (d7524e69): Director — curly fluffy hair, square glasses, beard, coral & cream bomber jacket, camera + stopwatch
  director: {
    skin: 0xe3af88,
    hair: 0x241d1a,
    shirt: 0xed7f5c,
    sleeve: 0xf3ead8,
    pants: 0x2b5a5f,
    shoes: 0xf2ede4,
    shoeAccent: 0xed7f5c,
    bomberJacket: true,
    hairStyle: "curly",
    beard: "trimmed",
    glasses: "square",
    neckAccessory: "none",
    prop: "none",
  },
};

export class HeroCharacterRig extends THREE.Group {
  private leftArmPivot = new THREE.Group();
  private rightArmPivot = new THREE.Group();
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private headGroup = new THREE.Group();
  private handPropGroup = new THREE.Group();

  private animMode: "idle" | "walk" | "jog" | "sprint" = "idle";
  private animPhase = 0;
  private animSpeed = 1;
  private holdingBox = false;

  constructor(presetOrHex: CharacterPresetId | number = "marketing") {
    super();
    const def =
      typeof presetOrHex === "string"
        ? CHARACTER_PRESETS[presetOrHex] ?? CHARACTER_PRESETS.marketing
        : { ...CHARACTER_PRESETS.marketing, shirt: presetOrHex };
    this.buildCharacter(def);
  }

  private mat(color: number, roughness = 0.62, metalness = 0.04) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness });
  }

  private buildCharacter(def: CharacterStyleDef) {
    const skinMat = this.mat(def.skin, 0.66);
    const hairMat = this.mat(def.hair, 0.74);
    const shirtMat = this.mat(def.shirt, 0.62);
    const sleeveMat = this.mat(def.sleeve ?? def.shirt, 0.62);
    const teeMat = this.mat(0xf8f1e4, 0.72);
    const pantsMat = this.mat(def.pants, 0.68);
    const cuffMat = this.mat(def.cuff ?? def.pants, 0.72);
    const shoeMat = this.mat(def.shoes, 0.55);
    const shoeAccMat = this.mat(def.shoeAccent ?? 0xcab99f, 0.65);
    const darkMat = this.mat(0x25272d, 0.42, 0.28);

    const torsoW = def.heavyBuild ? 1.18 : 1.0;
    this.bodyGroup.position.y = 0;
    this.add(this.bodyGroup);

    // --- LEGS (Hip pivot at Y = 0.78) ---
    const buildLeg = (pivot: THREE.Group, offsetX: number) => {
      pivot.position.set(offsetX, 0.78, 0);
      const thigh = new THREE.Mesh(
        new THREE.CapsuleGeometry(def.heavyBuild ? 0.105 : 0.092, 0.38, 6, 10),
        pantsMat,
      );
      thigh.position.y = -0.3;
      thigh.castShadow = true;

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.08, 12), cuffMat);
      cuff.position.y = -0.57;

      const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.08, 10), skinMat);
      ankle.position.y = -0.63;

      const shoeBody = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.11, 0.27), shoeMat);
      shoeBody.position.set(0, -0.71, 0.04);
      shoeBody.castShadow = true;
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.04, 0.28), shoeAccMat);
      sole.position.set(0, -0.76, 0.04);

      pivot.add(thigh, cuff, ankle, shoeBody, sole);
      this.bodyGroup.add(pivot);
    };
    buildLeg(this.leftLegPivot, def.heavyBuild ? -0.14 : -0.12);
    buildLeg(this.rightLegPivot, def.heavyBuild ? 0.14 : 0.12);

    // --- TORSO ---
    const torsoCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2 * torsoW, 0.185 * torsoW, 0.56, 14),
      def.openOvershirt || def.bomberJacket ? teeMat : shirtMat,
    );
    torsoCore.position.y = 1.06;
    torsoCore.scale.set(1.06, 1, def.heavyBuild ? 0.94 : 0.78);
    torsoCore.castShadow = true;
    this.bodyGroup.add(torsoCore);

    if (def.openOvershirt || def.bomberJacket) {
      const backPanel = new THREE.Mesh(new THREE.BoxGeometry(0.42 * torsoW, 0.55, 0.18), shirtMat);
      backPanel.position.set(0, 1.06, -0.06);
      backPanel.castShadow = true;
      this.bodyGroup.add(backPanel);
      for (const side of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.14 * torsoW, 0.54, 0.2), shirtMat);
        panel.position.set(side * 0.145 * torsoW, 1.06, 0.03);
        panel.castShadow = true;
        this.bodyGroup.add(panel);
      }
      if (def.bomberJacket) {
        const hemBand = new THREE.Mesh(new THREE.CylinderGeometry(0.195 * torsoW, 0.19 * torsoW, 0.07, 14), sleeveMat);
        hemBand.position.y = 0.81;
        this.bodyGroup.add(hemBand);
      }
    }

    if (def.hoodie) {
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.055, 8, 16), shirtMat);
      hood.rotation.x = Math.PI / 2 - 0.3;
      hood.position.set(0, 1.33, -0.05);
      this.bodyGroup.add(hood);
    }

    if (def.neckAccessory === "tie_suspenders") {
      const suspMat = this.mat(0x4b5c3e, 0.7);
      const tieMat = this.mat(0x8e7c64, 0.7);
      for (const side of [-1, 1]) {
        const strapF = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.52, 0.02), suspMat);
        strapF.position.set(side * 0.11, 1.05, 0.155);
        const strapB = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.5, 0.02), suspMat);
        strapB.position.set(side * 0.09, 1.06, -0.155);
        this.bodyGroup.add(strapF, strapB);
      }
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.02), tieMat);
      tie.position.set(0, 1.15, 0.165);
      this.bodyGroup.add(tie);
    } else if (def.neckAccessory === "headphones") {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.024, 8, 16, Math.PI * 1.4), darkMat);
      band.rotation.x = Math.PI / 2 + 0.35;
      band.rotation.z = -Math.PI * 0.2;
      band.position.set(0, 1.35, 0.01);
      for (const side of [-1, 1]) {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), darkMat);
        cup.rotation.z = Math.PI / 2;
        cup.position.set(side * 0.135, 1.29, 0.07);
        this.bodyGroup.add(cup);
      }
      this.bodyGroup.add(band);
    }

    if (def.heavyBuild && !def.capColor?.toString().includes("0")) {
      // Belt detail for crisp street style
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.205 * torsoW, 0.205 * torsoW, 0.045, 14), this.mat(0x2a5458));
      belt.position.y = 0.81;
      belt.scale.set(1.04, 1, 0.92);
      this.bodyGroup.add(belt);
    }

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 10), skinMat);
    neck.position.y = 1.38;
    this.bodyGroup.add(neck);

    // --- HEAD ---
    this.headGroup.position.set(0, 1.56, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 16), skinMat);
    head.scale.set(0.96, 1.04, 0.96);
    head.castShadow = true;
    this.headGroup.add(head);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), skinMat);
      ear.position.set(side * 0.195, -0.01, -0.01);
      ear.scale.set(0.55, 0.9, 0.7);
      this.headGroup.add(ear);
    }

    // Hair / Cap
    const hairBase = new THREE.Mesh(new THREE.SphereGeometry(0.216, 16, 14), hairMat);
    hairBase.position.set(0, 0.055, -0.02);
    hairBase.scale.set(1.0, 0.88, 1.02);
    hairBase.castShadow = true;
    this.headGroup.add(hairBase);

    if (def.hairStyle === "curly") {
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), hairMat);
        puff.position.set(Math.cos(angle) * 0.13, 0.17 + (i % 2) * 0.03, Math.sin(angle) * 0.12 - 0.02);
        this.headGroup.add(puff);
      }
    } else if (def.hairStyle === "spiky" || def.hairStyle === "wavy") {
      const wave = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), hairMat);
      wave.position.set(-0.02, 0.18, 0.07);
      wave.scale.set(1.35, 0.68, 0.9);
      this.headGroup.add(wave);
    }

    if (typeof def.capColor === "number") {
      const capMat = this.mat(def.capColor, 0.58);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.224, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
        capMat,
      );
      dome.position.set(0, 0.03, -0.01);
      // Backwards baseball visor pointing behind (-z) sloping cleanly downward
      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 0.024, 14, 1, false, -0.95, 1.9), capMat);
      visor.rotation.order = "YXZ";
      visor.rotation.y = Math.PI;
      visor.rotation.x = 0.28;
      visor.position.set(0, 0.024, -0.195);
      const capBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 10), capMat);
      capBtn.position.set(0, 0.252, -0.01);
      this.headGroup.add(dome, visor, capBtn);
    }

    // Beard / Mustache
    if (def.beard === "trimmed" || def.beard === "full") {
      const beard = new THREE.Mesh(
        new THREE.SphereGeometry(def.beard === "full" ? 0.212 : 0.2, 14, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
        hairMat,
      );
      beard.position.set(0, -0.025, 0.026);
      beard.scale.set(0.95, def.beard === "full" ? 1.05 : 0.95, 0.95);
      this.headGroup.add(beard);
    }
    if (def.beard !== "none") {
      const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.03, 0.04), hairMat);
      mustache.position.set(0, -0.052, 0.195);
      this.headGroup.add(mustache);
    }

    // Eyes, Eyebrows, Glasses, Nose
    const eyeWhiteMat = this.mat(0xffffff, 0.2);
    const pupilMat = this.mat(0x1e1511, 0.1);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), eyeWhiteMat);
      eye.position.set(side * 0.068, 0.025, 0.182);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), pupilMat);
      pupil.position.set(side * 0.068, 0.025, 0.205);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.02, 0.025), hairMat);
      brow.position.set(side * 0.068, 0.072, 0.192);
      brow.rotation.z = side * -0.08;
      this.headGroup.add(eye, pupil, brow);

      if (def.glasses && def.glasses !== "none") {
        const rim = new THREE.Mesh(
          def.glasses === "round"
            ? new THREE.TorusGeometry(0.044, 0.008, 8, 18)
            : new THREE.TorusGeometry(0.048, 0.01, 6, 4),
          darkMat,
        );
        rim.position.set(side * 0.068, 0.025, 0.208);
        if (def.glasses === "square") rim.rotation.z = Math.PI / 4;
        this.headGroup.add(rim);
      }
    }
    if (def.glasses && def.glasses !== "none") {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.012), darkMat);
      bridge.position.set(0, 0.03, 0.21);
      this.headGroup.add(bridge);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), this.mat(def.skin - 0x0c1012, 0.65));
    nose.position.set(0, -0.015, 0.21);
    nose.scale.set(0.85, 1.0, 1.1);
    this.headGroup.add(nose);

    this.bodyGroup.add(this.headGroup);

    // --- ARMS (Shoulder pivot at Y = 1.26) ---
    const buildArm = (pivot: THREE.Group, offsetX: number) => {
      pivot.position.set(offsetX, 1.26, 0);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.18, 6, 10), sleeveMat);
      sleeve.position.y = -0.14;
      sleeve.castShadow = true;

      const sleeveRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.05, 10), sleeveMat);
      sleeveRoll.position.y = -0.24;

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.16, 6, 10), skinMat);
      forearm.position.y = -0.36;
      forearm.castShadow = true;

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), skinMat);
      hand.position.y = -0.49;

      pivot.add(sleeve, sleeveRoll, forearm, hand);
      this.bodyGroup.add(pivot);
    };
    const shoulderX = def.heavyBuild ? 0.31 : 0.28;
    buildArm(this.leftArmPivot, -shoulderX);
    buildArm(this.rightArmPivot, shoulderX);

    // --- SIGNATURE HAND PROP PER CHARACTER ---
    this.handPropGroup.position.set(0, -0.49, 0.05);
    this.attachHandProp(def.prop, darkMat);
    this.rightArmPivot.add(this.handPropGroup);
  }

  private attachHandProp(prop: CharacterStyleDef["prop"], darkMat: THREE.MeshStandardMaterial) {
    if (prop === "selfie") {
      this.handPropGroup.rotation.x = Math.PI / 2 - 0.18;
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.34, 8), darkMat);
      handle.position.y = 0.14;
      const phone = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.025), darkMat);
      phone.position.y = 0.34;
      const ringLight = new THREE.Mesh(
        new THREE.TorusGeometry(0.058, 0.014, 8, 18),
        new THREE.MeshStandardMaterial({ color: 0xfff8e2, emissive: 0xffdf94, emissiveIntensity: 1.5 }),
      );
      ringLight.position.set(0, 0.45, 0);
      this.handPropGroup.add(handle, phone, ringLight);
    } else if (prop === "clipboard") {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.025), this.mat(0xb88656));
      board.position.set(0, 0.05, 0.06);
      const paper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.19, 0.028), this.mat(0xfaf6ec));
      paper.position.set(0, 0.04, 0.065);
      this.handPropGroup.add(board, paper);
    } else if (prop === "gamepad") {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.1), this.mat(0xd76646));
      pad.position.set(-0.1, 0.02, 0.1);
      this.handPropGroup.add(pad);
    } else if (prop === "cash") {
      const bills = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.09), this.mat(0x64ad7d));
      bills.position.set(0, 0, 0.05);
      const watch = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.014, 6, 12), this.mat(0xe8be54, 0.25, 0.6));
      watch.rotation.x = Math.PI / 2;
      watch.position.set(0, 0.06, -0.04);
      this.handPropGroup.add(bills, watch);
    } else if (prop === "cake") {
      const slice = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.12), this.mat(0xf4c971));
      const frosting = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.03, 0.125), this.mat(0xf27a9c));
      frosting.position.y = 0.05;
      this.handPropGroup.add(slice, frosting);
    } else if (prop === "cup") {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.04, 0.14, 10),
        new THREE.MeshStandardMaterial({ color: 0xffe4b8, emissive: 0xffc66e, emissiveIntensity: 0.45 }),
      );
      cup.position.set(0, 0.06, 0.04);
      const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6), this.mat(0xf3d4a0));
      straw.position.set(0, 0.15, 0.04);
      this.handPropGroup.add(cup, straw);
    } else if (prop === "camera") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.09), darkMat);
      body.position.set(0, 0.06, 0.06);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.07, 10), darkMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, 0.06, 0.12);
      this.handPropGroup.add(body, lens);
    }
  }

  public setHoldingBox(holding: boolean) {
    this.holdingBox = holding;
    this.handPropGroup.visible = !holding;
  }

  public play(clipName: string, _fade = 0.18, timeScale = 1) {
    if (clipName === "sprint") this.animMode = "sprint";
    else if (clipName === "jog") this.animMode = "jog";
    else if (clipName === "walk") this.animMode = "walk";
    else this.animMode = "idle";
    this.animSpeed = timeScale;
  }

  public playLocomotion(
    speed: number,
    runThreshold = 4.6,
    backpedal = false,
    walkThreshold = runThreshold * 0.55,
  ) {
    if (speed < 0.22) {
      this.play("idle", 0.2, 1);
    } else if (backpedal) {
      this.play("walk", 0.18, -THREE.MathUtils.clamp(speed / 3.4, 0.8, 1.35));
    } else if (speed >= runThreshold) {
      this.play("sprint", 0.15, THREE.MathUtils.clamp(speed / 9.5, 0.9, 1.4));
    } else if (speed >= walkThreshold * 1.35) {
      this.play("jog", 0.16, THREE.MathUtils.clamp(speed / (walkThreshold * 1.8), 0.85, 1.25));
    } else {
      this.play("walk", 0.16, THREE.MathUtils.clamp(speed / (walkThreshold * 1.4), 0.8, 1.2));
    }
  }

  public update(dt: number) {
    if (this.animMode === "idle") {
      this.animPhase += dt * 2.4;
      const breath = Math.sin(this.animPhase) * 0.015;
      this.bodyGroup.position.y = breath;
      this.leftLegPivot.rotation.x = THREE.MathUtils.lerp(this.leftLegPivot.rotation.x, 0, Math.min(1, dt * 10));
      this.rightLegPivot.rotation.x = THREE.MathUtils.lerp(this.rightLegPivot.rotation.x, 0, Math.min(1, dt * 10));
      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, this.holdingBox ? -0.95 : 0.04, Math.min(1, dt * 10));
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, this.holdingBox ? -0.95 : -0.35, Math.min(1, dt * 10));
      this.headGroup.rotation.y = Math.sin(this.animPhase * 0.5) * 0.06;
      return;
    }

    const sprinting = this.animMode === "sprint";
    const jogging = this.animMode === "jog";
    const freq = sprinting ? 11.8 : jogging ? 9.6 : 7.0;
    const amp = sprinting ? 0.72 : jogging ? 0.58 : 0.44;
    this.animPhase += dt * freq * this.animSpeed;

    const swing = Math.sin(this.animPhase) * amp;
    this.leftLegPivot.rotation.x = swing;
    this.rightLegPivot.rotation.x = -swing;

    if (this.holdingBox) {
      this.leftArmPivot.rotation.x = -1.05;
      this.rightArmPivot.rotation.x = -1.05;
      this.bodyGroup.rotation.x = 0.06;
    } else {
      const armSwing = sprinting ? 1.15 : jogging ? 1.0 : 0.85;
      this.leftArmPivot.rotation.x = -swing * armSwing;
      this.rightArmPivot.rotation.x = -0.32 + swing * (armSwing * 0.55);
      this.bodyGroup.rotation.x = THREE.MathUtils.lerp(this.bodyGroup.rotation.x, 0, Math.min(1, dt * 8));
    }

    const bob = sprinting ? 0.06 : jogging ? 0.045 : 0.03;
    this.bodyGroup.position.y = Math.abs(Math.cos(this.animPhase)) * bob;
    this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, 0, Math.min(1, dt * 8));
  }
}
