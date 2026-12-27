import * as THREE from "three";
import { resolveLotDef, storeLocalToWorld, type SupermarketLotId } from "@mashro3/shared";
import { audioManager } from "../audio/AudioManager";
import { createArabicLabelSprite } from "./FloatingLabelFactory";
import { buildClayDeliveryVan, type DeliveryVanRig } from "./DeliveryVanMesh";

type VanPhase = "approaching" | "parked" | "departing";

interface ActiveDeliveryVan {
  id: string;
  lotId: SupermarketLotId;
  van: DeliveryVanRig;
  label: THREE.Sprite;
  phase: VanPhase;
  waypoints: THREE.Vector3[];
  wpIdx: number;
  departWaypoints: THREE.Vector3[];
  departIdx: number;
  parkTimer: number;
  speed: number;
  yaw: number;
  boxCount: number;
  onCurbArrived?: () => void;
  arrivedFired: boolean;
}

/**
 * Manages animated 3D clay delivery vans arriving at each supermarket's curb (`lot_A`..`lot_D`),
 * sounding a soft horn chime, opening the rear cargo door as boxes drop onto the sidewalk,
 * and driving smoothly off the map after unloading.
 */
export class DeliverySystem {
  public readonly group = new THREE.Group();
  private activeVans = new Map<string, ActiveDeliveryVan>();
  private seq = 0;

  public dispatchForLot(
    lotId: SupermarketLotId,
    boxCount = 1,
    onCurbArrived?: () => void,
  ) {
    // Coalesce if a van for this lot is currently approaching or parked
    const existing = Array.from(this.activeVans.values()).find(
      (v) => v.lotId === lotId && v.phase !== "departing",
    );
    if (existing) {
      existing.boxCount = Math.max(existing.boxCount, boxCount);
      existing.van.setCargoCount(existing.boxCount);
      if (existing.phase === "parked") {
        existing.parkTimer = Math.max(existing.parkTimer, 4.4);
      }
      return;
    }

    const lot = resolveLotDef(lotId);
    // Compute road approach, curb pull-up, and departure waypoints in world space
    const isSouthFlipped = Math.abs(lot.rotY) > 1.0;
    const roadZ = isSouthFlipped ? 28.05 : -1.65;
    const curbZ = isSouthFlipped ? 28.85 : -2.55;
    const entryX = isSouthFlipped ? 68 : -68;
    const exitX = isSouthFlipped ? -68 : 68;
    const curbX = lot.deliveryX;
    // Face rear cargo door toward the sidewalk delivery zone (`rotY = 0` puts rear at -Z; for north-curb pull-in facing +X, use +PI/2 or angled curb pull-up)
    const approachStart = new THREE.Vector3(entryX, 0.06, roadZ);
    const roadTurn = new THREE.Vector3(curbX + (isSouthFlipped ? 5.5 : -5.5), 0.06, roadZ);
    const curbStop = new THREE.Vector3(curbX, 0.06, curbZ);
    const departTurn = new THREE.Vector3(curbX + (isSouthFlipped ? -5.5 : 5.5), 0.06, roadZ);
    const departEnd = new THREE.Vector3(exitX, 0.06, roadZ);

    const van = buildClayDeliveryVan();
    van.setCargoCount(Math.min(4, Math.max(1, boxCount)));
    van.root.position.copy(approachStart);
    const initYaw = Math.atan2(roadTurn.x - approachStart.x, roadTurn.z - approachStart.z);
    van.root.rotation.y = initYaw;

    const label = createArabicLabelSprite({
      text: `توصيل بضاعة (${boxCount})`,
      icon: "🚚",
      bgHex: "#1F4B4F",
      fgHex: "#FFF6DF",
      worldHeight: 0.34,
      alwaysOnTop: true,
      maxDistanceFade: { fadeStart: 18, fadeEnd: 46 },
    });
    label.position.set(0, 2.55, 0);
    van.root.add(label);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.18, 2.8, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beacon.position.set(0, 2.3, 0);
    van.root.add(beacon);

    this.group.add(van.root);
    this.seq += 1;
    const id = `van_${lotId}_${this.seq}`;
    this.activeVans.set(id, {
      id,
      lotId,
      van,
      label,
      phase: "approaching",
      waypoints: [roadTurn, curbStop],
      wpIdx: 0,
      departWaypoints: [departTurn, departEnd],
      departIdx: 0,
      parkTimer: 4.5,
      speed: 9.5,
      yaw: initYaw,
      boxCount,
      onCurbArrived,
      arrivedFired: false,
    });
  }

  public getActiveVanCount(): number {
    return this.activeVans.size;
  }

  public getSidewalkDeliveryWorldPos(lotId: SupermarketLotId): THREE.Vector3 {
    const lot = resolveLotDef(lotId);
    const wp = storeLocalToWorld(4.6, -3.75, lot);
    return new THREE.Vector3(wp.x, 0.12, wp.z);
  }

  public update(dt: number, elapsed: number) {
    const safeDt = Math.min(dt, 0.05);
    for (const [id, entry] of this.activeVans.entries()) {
      const pos = entry.van.root.position;

      if (entry.phase === "approaching") {
        const target = entry.waypoints[entry.wpIdx];
        const dx = target.x - pos.x;
        const dz = target.z - pos.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.45) {
          if (entry.wpIdx < entry.waypoints.length - 1) {
            entry.wpIdx += 1;
          } else {
            // Reached the store curb!
            entry.phase = "parked";
            entry.speed = 0;
            entry.parkTimer = 4.6;
            const lot = resolveLotDef(entry.lotId);
            // Align parallel to sidewalk curb
            entry.yaw = lot.rotY === 0 ? Math.PI / 2 : -Math.PI / 2;
            entry.van.root.rotation.y = entry.yaw;
            if (!entry.arrivedFired) {
              entry.arrivedFired = true;
              audioManager.playDeliveryHorn();
              entry.onCurbArrived?.();
            }
          }
        } else {
          const isFinalStretch = entry.wpIdx === entry.waypoints.length - 1 && dist < 6.5;
          const desiredSpeed = isFinalStretch ? Math.max(2.4, dist * 1.45) : 11.2;
          entry.speed = THREE.MathUtils.lerp(entry.speed, desiredSpeed, Math.min(1, safeDt * 5));
          const step = Math.min(dist, entry.speed * safeDt);
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - entry.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          entry.yaw += diff * Math.min(1, safeDt * 8);
          entry.van.root.rotation.y = entry.yaw;
          entry.van.spinWheels(entry.speed, safeDt);
          entry.van.setBraking(isFinalStretch, safeDt);
        }
        entry.van.setHazards(entry.wpIdx === entry.waypoints.length - 1, elapsed);
        entry.van.setDoorOpen(false, safeDt);
      } else if (entry.phase === "parked") {
        entry.parkTimer -= safeDt;
        entry.van.setHazards(true, elapsed);
        entry.van.setBraking(true, safeDt);
        entry.van.setDoorOpen(entry.parkTimer > 0.65, safeDt);
        entry.van.setCargoCount(entry.parkTimer > 2.8 ? entry.boxCount : 0);
        entry.van.body.position.y = Math.sin(elapsed * 16) * 0.004;

        if (entry.parkTimer <= 0) {
          entry.phase = "departing";
          entry.departIdx = 0;
        }
      } else {
        // Departing off the map smoothly
        const target = entry.departWaypoints[entry.departIdx];
        const dx = target.x - pos.x;
        const dz = target.z - pos.z;
        const dist = Math.hypot(dx, dz);
        entry.speed = THREE.MathUtils.lerp(entry.speed, 11.5, Math.min(1, safeDt * 4));
        const step = Math.min(dist, entry.speed * safeDt);
        if (dist > 0.01) {
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - entry.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          entry.yaw += diff * Math.min(1, safeDt * 7);
          entry.van.root.rotation.y = entry.yaw;
        }
        entry.van.spinWheels(entry.speed, safeDt);
        entry.van.setBraking(false, safeDt);
        entry.van.setHazards(false, elapsed);
        entry.van.setDoorOpen(false, safeDt);

        if (dist < 1.2) {
          if (entry.departIdx < entry.departWaypoints.length - 1) {
            entry.departIdx += 1;
          } else {
            this.group.remove(entry.van.root);
            this.activeVans.delete(id);
          }
        }
      }
    }
  }

  public clear() {
    for (const entry of this.activeVans.values()) {
      this.group.remove(entry.van.root);
    }
    this.activeVans.clear();
  }
}
