import * as THREE from "three";

export type SkyPresetName = "morning" | "noon" | "golden" | "dusk" | "night";

interface SkyPresetSpec {
  zenith: THREE.Color;
  horizon: THREE.Color;
  ground: THREE.Color;
  fog: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
}

const SKY_PRESETS: Record<SkyPresetName, SkyPresetSpec> = {
  morning: {
    zenith: new THREE.Color(0x6ec3e8),
    horizon: new THREE.Color(0xffe6c7),
    ground: new THREE.Color(0xf2dec2),
    fog: new THREE.Color(0xf9e5cb),
    fogDensity: 0.0036,
    sunColor: new THREE.Color(0xffe9c2),
    sunIntensity: 2.35,
    sunPos: new THREE.Vector3(34, 44, 30),
    hemiSky: new THREE.Color(0xfff1d6),
    hemiGround: new THREE.Color(0xc98b63),
    hemiIntensity: 0.96,
  },
  noon: {
    zenith: new THREE.Color(0x4ba9de),
    horizon: new THREE.Color(0xdcf1fb),
    ground: new THREE.Color(0xf2e3cc),
    fog: new THREE.Color(0xe6f2f6),
    fogDensity: 0.0028,
    sunColor: new THREE.Color(0xfff6e5),
    sunIntensity: 2.65,
    sunPos: new THREE.Vector3(16, 62, 18),
    hemiSky: new THREE.Color(0xf5fbff),
    hemiGround: new THREE.Color(0xcfa17b),
    hemiIntensity: 1.05,
  },
  golden: {
    zenith: new THREE.Color(0x5282c2),
    horizon: new THREE.Color(0xffbd7c),
    ground: new THREE.Color(0xe2b184),
    fog: new THREE.Color(0xf4c496),
    fogDensity: 0.0044,
    sunColor: new THREE.Color(0xffbb6e),
    sunIntensity: 2.25,
    sunPos: new THREE.Vector3(-42, 26, 26),
    hemiSky: new THREE.Color(0xffd7ad),
    hemiGround: new THREE.Color(0xa66549),
    hemiIntensity: 0.88,
  },
  dusk: {
    zenith: new THREE.Color(0x283566),
    horizon: new THREE.Color(0xe87b64),
    ground: new THREE.Color(0x8c594f),
    fog: new THREE.Color(0xba7b76),
    fogDensity: 0.0052,
    sunColor: new THREE.Color(0xff8e5c),
    sunIntensity: 1.45,
    sunPos: new THREE.Vector3(-50, 14, 22),
    hemiSky: new THREE.Color(0xd1948b),
    hemiGround: new THREE.Color(0x5a3e46),
    hemiIntensity: 0.7,
  },
  night: {
    zenith: new THREE.Color(0x0d1730),
    horizon: new THREE.Color(0x233857),
    ground: new THREE.Color(0x1f2633),
    fog: new THREE.Color(0x1e2e45),
    fogDensity: 0.0058,
    sunColor: new THREE.Color(0xa7c9f5),
    sunIntensity: 0.82,
    sunPos: new THREE.Vector3(24, 46, -24),
    hemiSky: new THREE.Color(0x5e78a6),
    hemiGround: new THREE.Color(0x272a33),
    hemiIntensity: 0.54,
  },
};

const VERT_SHADER = `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG_SHADER = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vWorldPos;
void main() {
  vec3 dir = normalize(vWorldPos);
  float h = dir.y;
  vec3 skyCol = h >= 0.0
    ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.58))
    : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.72));
  float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
  float disc = smoothstep(0.9972, 0.9994, sunAmt);
  float halo = pow(sunAmt, 28.0) * 0.42;
  vec3 col = skyCol + uSunColor * (disc * 1.15 + halo);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Lightweight gradient sky dome shader + sun disc + horizon-matched FogExp2
 * supporting smooth lerp transitions across 5 times of day.
 */
export class SkySystem {
  public currentPreset: SkyPresetName = "morning";
  private dome: THREE.Mesh;
  private uniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };
  private current: SkyPresetSpec;
  private target: SkyPresetSpec;
  private fog: THREE.FogExp2;
  private indoors = false;

  constructor(private readonly scene: THREE.Scene) {
    const start = SKY_PRESETS.morning;
    this.current = {
      zenith: start.zenith.clone(),
      horizon: start.horizon.clone(),
      ground: start.ground.clone(),
      fog: start.fog.clone(),
      fogDensity: start.fogDensity,
      sunColor: start.sunColor.clone(),
      sunIntensity: start.sunIntensity,
      sunPos: start.sunPos.clone(),
      hemiSky: start.hemiSky.clone(),
      hemiGround: start.hemiGround.clone(),
      hemiIntensity: start.hemiIntensity,
    };
    this.target = start;

    this.uniforms = {
      uZenith: { value: this.current.zenith.clone() },
      uHorizon: { value: this.current.horizon.clone() },
      uGround: { value: this.current.ground.clone() },
      uSunDir: { value: this.current.sunPos.clone().normalize() },
      uSunColor: { value: this.current.sunColor.clone() },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT_SHADER,
      fragmentShader: FRAG_SHADER,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(175, 24, 16), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    this.scene.add(this.dome);

    this.fog = new THREE.FogExp2(start.fog.getHex(), start.fogDensity);
    this.scene.fog = this.fog;
    this.scene.background = this.current.horizon.clone();
  }

  public setPreset(name: SkyPresetName) {
    if (this.currentPreset === name) return;
    this.currentPreset = name;
    this.target = SKY_PRESETS[name];
  }

  public setIndoors(indoors: boolean) {
    if (this.indoors === indoors) return;
    this.indoors = indoors;
    this.dome.visible = !indoors;
    this.scene.fog = indoors ? null : this.fog;
  }

  public syncFromClockMinutes(minutes: number) {
    if (minutes >= 1170) this.setPreset("night");
    else if (minutes >= 1065) this.setPreset("dusk");
    else if (minutes >= 930) this.setPreset("golden");
    else if (minutes >= 690) this.setPreset("noon");
    else this.setPreset("morning");
  }

  public update(
    dt: number,
    cameraPos: THREE.Vector3,
    sunLight?: THREE.DirectionalLight,
    hemiLight?: THREE.HemisphereLight,
  ) {
    this.dome.position.copy(cameraPos);

    const t = Math.min(1, 1 - Math.exp(-dt * 1.1));
    this.current.zenith.lerp(this.target.zenith, t);
    this.current.horizon.lerp(this.target.horizon, t);
    this.current.ground.lerp(this.target.ground, t);
    this.current.fog.lerp(this.target.fog, t);
    this.current.fogDensity = THREE.MathUtils.lerp(this.current.fogDensity, this.target.fogDensity, t);
    this.current.sunColor.lerp(this.target.sunColor, t);
    this.current.sunIntensity = THREE.MathUtils.lerp(this.current.sunIntensity, this.target.sunIntensity, t);
    this.current.sunPos.lerp(this.target.sunPos, t);
    this.current.hemiSky.lerp(this.target.hemiSky, t);
    this.current.hemiGround.lerp(this.current.hemiGround, t);
    this.current.hemiIntensity = THREE.MathUtils.lerp(this.current.hemiIntensity, this.target.hemiIntensity, t);

    this.uniforms.uZenith.value.copy(this.current.zenith);
    this.uniforms.uHorizon.value.copy(this.current.horizon);
    this.uniforms.uGround.value.copy(this.current.ground);
    this.uniforms.uSunColor.value.copy(this.current.sunColor);
    this.uniforms.uSunDir.value.copy(this.current.sunPos).normalize();

    this.fog.color.copy(this.current.fog);
    this.fog.density = this.indoors ? 0 : this.current.fogDensity;
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.current.horizon);
    }

    if (sunLight) {
      sunLight.color.copy(this.current.sunColor);
      sunLight.intensity = this.current.sunIntensity;
      sunLight.position.copy(this.current.sunPos);
    }
    if (hemiLight) {
      hemiLight.color.copy(this.current.hemiSky);
      hemiLight.groundColor.copy(this.current.hemiGround);
      hemiLight.intensity = this.current.hemiIntensity;
    }
  }
}
