import * as THREE from "three";
import { storeLocalToWorld, type SupermarketLotDef } from "@mashro3/shared";
import type { SupermarketBuilder } from "./SupermarketBuilder";
import { audioManager } from "../audio/AudioManager";

interface KeyframePose {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

/**
 * 3-Angle Grand Opening Showcase triggered on brand-new project start,
 * transformed cleanly into whichever city plot (`lot_A`..`lot_D`) the player owns!
 */
export class GrandOpeningCinematic {
  public active = false;
  private elapsed = 0;
  private duration = 7.2;
  private burstMarks = [false, false, false];
  private onComplete?: () => void;
  private playerCenter = new THREE.Vector3(0, 1.35, -9.8);
  private activeLot: Pick<SupermarketLotDef, "originX" | "originZ" | "rotY"> = {
    originX: 0,
    originZ: 0,
    rotY: 0,
  };

  private readonly localSegments: Array<{ start: number; end: number; from: KeyframePose; to: KeyframePose }> = [
    {
      start: 0,
      end: 2.5,
      from: { pos: new THREE.Vector3(-4.8, 3.15, -6.0), look: new THREE.Vector3(2.8, 1.05, -13.0) },
      to: { pos: new THREE.Vector3(4.2, 2.75, -7.6), look: new THREE.Vector3(-1.8, 1.1, -12.0) },
    },
    {
      start: 2.5,
      end: 4.9,
      from: { pos: new THREE.Vector3(-1.4, 2.25, -6.9), look: new THREE.Vector3(-4.8, 0.95, -10.6) },
      to: { pos: new THREE.Vector3(-3.1, 2.3, -10.2), look: new THREE.Vector3(-5.9, 1.05, -12.8) },
    },
    {
      start: 4.9,
      end: 7.2,
      from: { pos: new THREE.Vector3(1.8, 2.6, -12.3), look: new THREE.Vector3(0, 1.35, -9.8) },
      to: { pos: new THREE.Vector3(0, 3.05, -5.7), look: new THREE.Vector3(0, 1.35, -9.8) },
    },
  ];

  private toWorld(local: THREE.Vector3): THREE.Vector3 {
    const w = storeLocalToWorld(local.x, local.z, this.activeLot);
    return new THREE.Vector3(w.x, local.y, w.z);
  }

  public start(
    playerPos: THREE.Vector3,
    onComplete?: () => void,
    lot?: Pick<SupermarketLotDef, "originX" | "originZ" | "rotY">,
  ) {
    this.active = true;
    this.elapsed = 0;
    this.burstMarks = [false, false, false];
    this.onComplete = onComplete;
    this.activeLot = lot || { originX: 0, originZ: 0, rotY: 0 };
    this.playerCenter.set(playerPos.x, 1.35, playerPos.z);
    audioManager.playFanfare();
    audioManager.playFirework();
  }

  public skip() {
    if (!this.active) return;
    this.active = false;
    const cb = this.onComplete;
    this.onComplete = undefined;
    cb?.();
  }

  public update(dt: number, camera: THREE.PerspectiveCamera, shop: SupermarketBuilder): boolean {
    if (!this.active) return false;
    this.elapsed += Math.min(dt, 0.08);

    // Fire festive 3D confetti & firework bursts in store-local space
    if (!this.burstMarks[0] && this.elapsed >= 0.25) {
      this.burstMarks[0] = true;
      shop.spawnFireworksBurst(new THREE.Vector3(0, 2.85, -7.0), 28);
      audioManager.playFirework();
    }
    if (!this.burstMarks[1] && this.elapsed >= 2.2) {
      this.burstMarks[1] = true;
      shop.spawnFireworksBurst(new THREE.Vector3(-3.4, 2.75, -10.0), 26);
      audioManager.playFirework();
    }
    if (!this.burstMarks[2] && this.elapsed >= 4.4) {
      this.burstMarks[2] = true;
      shop.spawnFireworksBurst(new THREE.Vector3(3.1, 2.95, -9.8), 32);
      audioManager.playFirework();
    }

    const seg =
      this.localSegments.find((s) => this.elapsed >= s.start && this.elapsed <= s.end) ??
      this.localSegments[this.localSegments.length - 1];
    const span = Math.max(0.01, seg.end - seg.start);
    const t = THREE.MathUtils.clamp((this.elapsed - seg.start) / span, 0, 1);
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    const fromPos = this.toWorld(seg.from.pos);
    const toPos = this.toWorld(seg.to.pos);
    const isFinal = seg === this.localSegments[this.localSegments.length - 1];
    const fromLook = isFinal ? this.playerCenter : this.toWorld(seg.from.look);
    const toLook = isFinal ? this.playerCenter : this.toWorld(seg.to.look);

    camera.position.lerpVectors(fromPos, toPos, ease);
    const look = new THREE.Vector3().lerpVectors(fromLook, toLook, ease);
    camera.lookAt(look);

    if (this.elapsed >= this.duration) {
      this.skip();
      return false;
    }
    return true;
  }
}
