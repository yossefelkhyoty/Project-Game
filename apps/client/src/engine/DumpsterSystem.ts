import * as THREE from "three";
import type { SupermarketLotId } from "@mashro3/shared";

interface RegisteredDumpster {
  lid: THREE.Group;
  targetObj: THREE.Object3D;
  timer: number;
}

interface PuffParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

/**
 * Manages outdoor cardboard trash dumpsters (`"صندوق الكراتين"`) across ALL 4
 * supermarket plots (`lot_A`..`lot_D`), including lid swing animations and
 * cardboard-crunch puff particles.
 */
export class DumpsterSystem {
  private readonly root: THREE.Group;
  private readonly dumpsters = new Map<SupermarketLotId, RegisteredDumpster>();
  private readonly particles: PuffParticle[] = [];
  private readonly puffGeo = new THREE.SphereGeometry(0.14, 7, 7);

  constructor(parent: THREE.Group) {
    this.root = new THREE.Group();
    parent.add(this.root);
  }

  public registerLot(lotId: SupermarketLotId, lid: THREE.Group, targetObj: THREE.Object3D) {
    this.dumpsters.set(lotId, { lid, targetObj, timer: 0 });
  }

  public animateDispose(lotId: SupermarketLotId) {
    const entry = this.dumpsters.get(lotId) || this.dumpsters.get("lot_A");
    if (!entry) return;
    entry.timer = 1.15;

    const wp = new THREE.Vector3();
    entry.targetObj.getWorldPosition(wp);
    this.spawnPuffBurst(wp.x, wp.y + 0.85, wp.z);
  }

  private spawnPuffBurst(x: number, y: number, z: number) {
    const palette = [0xf2e4cb, 0xd8a873, 0x7fbfb0];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 0.75 + Math.random() * 0.85;
      mesh.position.set(x + Math.cos(ang) * 0.15, y, z + Math.sin(ang) * 0.15);
      mesh.scale.setScalar(0.85 + Math.random() * 0.55);
      this.root.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 1.55 + Math.random() * 0.9,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: 0.58 + Math.random() * 0.25,
      });
    }
  }

  public update(dt: number) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt));
    for (const d of this.dumpsters.values()) {
      if (d.timer > 0) {
        d.timer = Math.max(0, d.timer - safeDt);
        d.lid.rotation.x = THREE.MathUtils.lerp(d.lid.rotation.x, -1.08, Math.min(1, safeDt * 12));
      } else {
        d.lid.rotation.x = THREE.MathUtils.lerp(d.lid.rotation.x, -0.22, Math.min(1, safeDt * 8));
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += safeDt;
      if (p.age >= p.maxAge) {
        this.root.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const ratio = p.age / p.maxAge;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;
      p.vy -= 2.4 * safeDt;
      p.mesh.scale.setScalar(1 + ratio * 0.9);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 * (1 - ratio));
    }
  }
}
