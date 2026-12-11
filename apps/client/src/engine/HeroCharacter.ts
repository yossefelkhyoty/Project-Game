import * as THREE from "three";

export class HeroCharacterRig extends THREE.Group {
  private leftArmPivot = new THREE.Group();
  private rightArmPivot = new THREE.Group();
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private headGroup = new THREE.Group();
  private selfieStickGroup = new THREE.Group();

  private animMode: "idle" | "walk" | "jog" | "sprint" = "idle";
  private animPhase = 0;
  private animSpeed = 1;
  private holdingBox = false;

  constructor(shirtHex = 0xef7b5b) {
    super();
    this.buildCharacter(shirtHex);
  }

  private mat(color: number, roughness = 0.62, metalness = 0.04) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness });
  }

  private buildCharacter(shirtHex: number) {
    const skinMat = this.mat(0xe6b289, 0.68);
    const hairMat = this.mat(0x2c2019, 0.72);
    const shirtMat = this.mat(shirtHex, 0.62);
    const teeMat = this.mat(0xf8f0e2, 0.72);
    const pantsMat = this.mat(0x74b4a3, 0.68);
    const cuffMat = this.mat(0x63a291, 0.7);
    const shoeMat = this.mat(0xf4ede2, 0.55);
    const soleMat = this.mat(0xcab99f, 0.75);
    const darkMat = this.mat(0x2b2d34, 0.45, 0.3);

    // Subtle overall scale so total height is ~1.74m with feet at y = 0
    this.bodyGroup.position.y = 0;
    this.add(this.bodyGroup);

    // --- LEGS (Hip pivot at Y = 0.78) ---
    const buildLeg = (pivot: THREE.Group, offsetX: number) => {
      pivot.position.set(offsetX, 0.78, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.38, 6, 10), pantsMat);
      thigh.position.y = -0.3;
      thigh.castShadow = true;

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.08, 12), cuffMat);
      cuff.position.y = -0.57;

      const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.08, 10), skinMat);
      ankle.position.y = -0.63;

      // Clean cream sneaker
      const shoeBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.27), shoeMat);
      shoeBody.position.set(0, -0.71, 0.04);
      shoeBody.castShadow = true;
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.28), soleMat);
      sole.position.set(0, -0.76, 0.04);

      pivot.add(thigh, cuff, ankle, shoeBody, sole);
      this.bodyGroup.add(pivot);
    };
    buildLeg(this.leftLegPivot, -0.12);
    buildLeg(this.rightLegPivot, 0.12);

    // --- TORSO (Cream tee + Coral open overshirt with pocket & collar) ---
    const tee = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.175, 0.56, 14), teeMat);
    tee.position.y = 1.06;
    tee.scale.set(1.08, 1, 0.78);
    tee.castShadow = true;
    this.bodyGroup.add(tee);

    // Open coral overshirt panels (left, right, back)
    const backShirt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.18), shirtMat);
    backShirt.position.set(0, 1.06, -0.06);
    backShirt.castShadow = true;
    this.bodyGroup.add(backShirt);

    for (const side of [-1, 1]) {
      const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.54, 0.21), shirtMat);
      frontPanel.position.set(side * 0.145, 1.06, 0.03);
      frontPanel.castShadow = true;
      this.bodyGroup.add(frontPanel);

      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.16), shirtMat);
      collar.position.set(side * 0.11, 1.34, 0.04);
      collar.rotation.z = side * -0.25;
      this.bodyGroup.add(collar);
    }

    // Chest pocket & small shirt buttons
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.03), this.mat(0xe06848, 0.65));
    pocket.position.set(-0.14, 1.15, 0.135);
    this.bodyGroup.add(pocket);

    for (let b = 0; b < 3; b++) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), teeMat);
      btn.position.set(0.085, 1.2 - b * 0.13, 0.138);
      this.bodyGroup.add(btn);
    }

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 10), skinMat);
    neck.position.y = 1.38;
    this.bodyGroup.add(neck);

    // --- HEAD (Face, Hair, Beard, Mustache, Expressive Eyes) ---
    this.headGroup.position.set(0, 1.56, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 16), skinMat);
    head.scale.set(0.95, 1.04, 0.96);
    head.castShadow = true;
    this.headGroup.add(head);

    // Ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), skinMat);
      ear.position.set(side * 0.195, -0.01, -0.01);
      ear.scale.set(0.55, 0.9, 0.7);
      this.headGroup.add(ear);
    }

    // Wavy short dark-brown hair (top crown + back + front wave)
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.218, 16, 14), hairMat);
    hairTop.position.set(0, 0.055, -0.02);
    hairTop.scale.set(1.0, 0.88, 1.02);
    hairTop.castShadow = true;
    this.headGroup.add(hairTop);

    const hairWave = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), hairMat);
    hairWave.position.set(-0.02, 0.17, 0.07);
    hairWave.scale.set(1.35, 0.65, 0.9);
    this.headGroup.add(hairWave);

    // Trimmed beard + mustache framing jaw
    const beard = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 14, 12, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
      hairMat,
    );
    beard.position.set(0, -0.025, 0.025);
    beard.scale.set(0.94, 0.95, 0.94);
    this.headGroup.add(beard);

    const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.028, 0.04), hairMat);
    mustache.position.set(0, -0.055, 0.195);
    this.headGroup.add(mustache);

    // Eyes & eyebrows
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
    }

    // Nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), this.mat(0xd99e75, 0.65));
    nose.position.set(0, -0.015, 0.21);
    nose.scale.set(0.85, 1.0, 1.1);
    this.headGroup.add(nose);

    this.bodyGroup.add(this.headGroup);

    // --- ARMS (Shoulder pivot at Y = 1.26) ---
    const buildArm = (pivot: THREE.Group, offsetX: number) => {
      pivot.position.set(offsetX, 1.26, 0);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.18, 6, 10), shirtMat);
      sleeve.position.y = -0.14;
      sleeve.castShadow = true;

      const sleeveRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.05, 10), shirtMat);
      sleeveRoll.position.y = -0.24;

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.16, 6, 10), skinMat);
      forearm.position.y = -0.36;
      forearm.castShadow = true;

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), skinMat);
      hand.position.y = -0.49;

      pivot.add(sleeve, sleeveRoll, forearm, hand);
      this.bodyGroup.add(pivot);
    };
    buildArm(this.leftArmPivot, -0.28);
    buildArm(this.rightArmPivot, 0.28);

    // --- SIGNATURE SELFIE STICK + PHONE + GLOWING RING LIGHT IN RIGHT HAND ---
    this.selfieStickGroup.position.set(0, -0.49, 0.05);
    this.selfieStickGroup.rotation.x = Math.PI / 2 - 0.18;

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.34, 8), darkMat);
    handle.position.y = 0.14;
    const phone = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.025), darkMat);
    phone.position.y = 0.34;
    const phoneScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.125, 0.068),
      new THREE.MeshStandardMaterial({ color: 0xfbf5e8, emissive: 0xffecc9, emissiveIntensity: 0.7 }),
    );
    phoneScreen.position.set(0, 0.34, -0.014);
    phoneScreen.rotation.y = Math.PI;

    const ringLight = new THREE.Mesh(
      new THREE.TorusGeometry(0.058, 0.014, 8, 18),
      new THREE.MeshStandardMaterial({
        color: 0xfff8e2,
        emissive: 0xffdf94,
        emissiveIntensity: 1.5,
      }),
    );
    ringLight.position.set(0, 0.45, 0);

    this.selfieStickGroup.add(handle, phone, phoneScreen, ringLight);
    this.rightArmPivot.add(this.selfieStickGroup);
  }

  public setHoldingBox(holding: boolean) {
    this.holdingBox = holding;
    this.selfieStickGroup.visible = !holding;
  }

  public play(clipName: string, _fade = 0.18, timeScale = 1) {
    if (clipName === "sprint") this.animMode = "sprint";
    else if (clipName === "jog") this.animMode = "jog";
    else if (clipName === "walk") this.animMode = "walk";
    else this.animMode = "idle";
    this.animSpeed = timeScale;
  }

  /**
   * Four locomotion tiers: idle → walk → jog → sprint. `walkThreshold` comes
   * from the movement config so the animation always matches the real speed.
   */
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
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, this.holdingBox ? -0.95 : -0.45, Math.min(1, dt * 10));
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
      this.leftArmPivot.rotation.x = -0.95;
      this.rightArmPivot.rotation.x = -0.95;
    } else {
      const armSwing = sprinting ? 1.15 : jogging ? 1.0 : 0.85;
      this.leftArmPivot.rotation.x = -swing * armSwing;
      this.rightArmPivot.rotation.x = -0.42 + swing * (armSwing * 0.55);
    }

    const bob = sprinting ? 0.06 : jogging ? 0.045 : 0.03;
    this.bodyGroup.position.y = Math.abs(Math.cos(this.animPhase)) * bob;
    this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, 0, Math.min(1, dt * 8));
  }
}
