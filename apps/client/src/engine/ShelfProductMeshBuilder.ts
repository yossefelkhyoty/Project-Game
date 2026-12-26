import * as THREE from "three";
import { MARKET_PRODUCT_MAP } from "@mashro3/shared";
import { productSpriteUrl } from "../assets/supermarketSprites";

export type ProductShapeKind =
  | "soda_bottle"
  | "soda_can"
  | "cleaning_jug"
  | "chips_pouch"
  | "choc_bar"
  | "fresh_fruit"
  | "pantry_jar"
  | "carton_box";

const SODA_BOTTLE_IDS = new Set([
  "sting",
  "sting_energy",
  "pepsi_bottle",
  "water",
  "aquafina_water",
  "spiro_spathis",
  "spiro_grape",
  "white_vinegar",
  "heinz_mayo",
  "gardino_ketchup",
]);

const SODA_CAN_IDS = new Set([
  "soda",
  "pepsi_can",
  "cocacola",
  "cocacola_can",
  "7up",
  "sevenup_can",
  "mirinda",
  "mirinda_orange",
  "redbull",
  "redbull_can",
  "rani_float",
  "rani_juice",
]);

const CLEANING_JUG_IDS = new Set([
  "cleaning",
  "ariel",
  "ariel_gel",
  "dettol",
  "dettol_liquid",
  "persil",
  "pril",
  "fairy_dish",
  "clorox",
  "clorox_colors",
  "downy_softener",
]);

const CHIPS_POUCH_IDS = new Set([
  "chips",
  "chipsy",
  "chipsy_bag",
  "chipsy_cheese",
  "chipsy_chili",
  "windows",
  "windows_snacks",
  "molto",
  "molto_croissant",
  "tiger",
  "tiger_chips",
  "lays_classic",
  "big_chips",
  "bread",
  "croissant_fresh",
  "snacks",
]);

const CHOC_BAR_IDS = new Set([
  "galaxy",
  "galaxy_choc",
  "cadbury",
  "cadbury_chocolate",
  "dairymilk_choc",
  "moro_bar",
  "flake_choc",
  "todo_brownie",
  "bimbo_biscuit",
  "lotus_biscuit",
  "oreo",
  "oreo_pack",
  "biskrem",
  "biskrem_biscuit",
  "biskrem_pack",
  "chupa_chups",
]);

const FRESH_FRUIT_IDS = new Set([
  "tomato",
  "tomato_fresh",
  "fruits",
  "apple",
  "apple_fresh",
  "banana",
  "banana_fresh",
  "orange",
  "orange_fresh",
  "watermelon",
  "cucumber",
]);

const PANTRY_JAR_IDS = new Set(["nescafe_jar", "nescafe_classic", "el_rashidi_tahini", "espresso_cup", "ice_cream_cup"]);

export function classifyProductShape(productId: string): ProductShapeKind {
  if (SODA_BOTTLE_IDS.has(productId)) return "soda_bottle";
  if (SODA_CAN_IDS.has(productId)) return "soda_can";
  if (CLEANING_JUG_IDS.has(productId)) return "cleaning_jug";
  if (CHIPS_POUCH_IDS.has(productId)) return "chips_pouch";
  if (CHOC_BAR_IDS.has(productId)) return "choc_bar";
  if (FRESH_FRUIT_IDS.has(productId)) return "fresh_fruit";
  if (PANTRY_JAR_IDS.has(productId)) return "pantry_jar";
  return "carton_box";
}

function adjustHexColor(hexStr: string, shadeFactor: number): number {
  const col = new THREE.Color(hexStr || "#e8b04b");
  col.multiplyScalar(shadeFactor);
  return col.getHex();
}

function makeSolidFaceCanvasTexture(
  productId: string,
  bgHex: string,
  backRow: boolean,
  aspectLabel: "box" | "cylinder_wrap",
): THREE.CanvasTexture {
  const W = aspectLabel === "cylinder_wrap" ? 512 : 256;
  const H = 256;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const fillBg = () => {
    const col = new THREE.Color(bgHex || "#f4ead5");
    if (backRow) col.multiplyScalar(0.86);
    ctx.fillStyle = `#${col.getHexString()}`;
    ctx.fillRect(0, 0, W, H);

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "rgba(255,255,255,0.22)");
    g.addColorStop(0.55, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(0,0,0,0.14)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    if (aspectLabel === "box") {
      ctx.fillStyle = backRow ? "rgba(240, 234, 222, 0.9)" : "rgba(255, 250, 240, 0.94)";
      ctx.beginPath();
      ctx.roundRect(14, 14, W - 28, H - 28, 18);
      ctx.fill();
    } else {
      for (const cx of [W * 0.25, W * 0.75]) {
        ctx.fillStyle = backRow ? "rgba(240, 234, 222, 0.88)" : "rgba(255, 250, 240, 0.92)";
        ctx.beginPath();
        ctx.roundRect(cx - 72, 20, 144, H - 40, 16);
        ctx.fill();
      }
    }
  };

  fillBg();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const url = productSpriteUrl(productId);
  const prodDef = MARKET_PRODUCT_MAP[productId];
  const drawFallbackBranding = () => {
    const label = prodDef?.labelAr || productId;
    const drawBadge = (cx: number, cy: number, maxW: number) => {
      ctx.fillStyle = prodDef?.colorHex || "#1F4B4F";
      ctx.beginPath();
      ctx.roundRect(cx - maxW * 0.44, cy - 34, maxW * 0.88, 68, 12);
      ctx.fill();
      ctx.fillStyle = "#FFF8EB";
      ctx.font = "bold 20px Cairo, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label.slice(0, 14), cx, cy);
    };
    if (aspectLabel === "box") {
      drawBadge(W * 0.5, H * 0.5, W - 40);
    } else {
      drawBadge(W * 0.25, H * 0.5, 132);
      drawBadge(W * 0.75, H * 0.5, 132);
    }
  };
  drawFallbackBranding();

  if (url) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      fillBg();
      if (backRow) ctx.filter = "brightness(0.88)";
      if (aspectLabel === "box") {
        ctx.drawImage(img, 20, 20, W - 40, H - 40);
      } else {
        ctx.drawImage(img, W * 0.25 - 66, 26, 132, H - 52);
        ctx.drawImage(img, W * 0.75 - 66, 26, 132, H - 52);
      }
      ctx.filter = "none";
      tex.needsUpdate = true;
    };
    img.src = url;
  }

  return tex;
}

function makeWatermelonTexture(backRow: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = backRow ? "#2c6b3a" : "#3a8749";
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = backRow ? "#173c20" : "#1e4e2a";
  for (let x = 8; x < 256; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 8, 42, x - 6, 86, x + 2, 128);
    ctx.lineTo(x + 12, 128);
    ctx.bezierCurveTo(x + 4, 86, x + 18, 42, x + 10, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Cached Category-Specific 3D Product Mesh Factory.
 * Every returned Object3D has its bottom pivot at local `y = 0` and faces `+Z`.
 */
export class Product3DMeshFactory {
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materialCache = new Map<string, THREE.Material[]>();
  private fruitClusterIdx = 0;

  private getCartonGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
    const key = `box_${w}_${h}_${d}`;
    let g = this.geometries.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      g.translate(0, h * 0.5, 0);
      this.geometries.set(key, g);
    }
    return g;
  }

  private getChocBarGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
    const key = `bar_${w}_${h}_${d}`;
    let g = this.geometries.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const edgeX = Math.abs(vx) / (w * 0.5 || 1);
        const edgeY = Math.abs(vy) / (h * 0.5 || 1);
        // Chamfered sleek chocolate/biscuit wrapper silhouette
        if (edgeX > 0.85 || edgeY > 0.85) {
          pos.setZ(i, vz * 0.72);
        }
      }
      g.computeVertexNormals();
      g.translate(0, h * 0.5, 0);
      this.geometries.set(key, g);
    }
    return g;
  }

  private getChipsPouchGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
    const key = `bag_${w}_${h}_${d}`;
    let g = this.geometries.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d, 4, 6, 3);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const nx = Math.abs(vx) / (w * 0.5 || 1);
        const ny = Math.abs(vy) / (h * 0.5 || 1);
        // Tightly crimped flat top/bottom seals + pillow-puffed center belly
        const sealFactor = ny > 0.84 ? 0.14 : Math.cos((ny / 0.84) * Math.PI * 0.45);
        const widthFactor = Math.max(0.45, 1.0 - nx * 0.38);
        const puffScaleZ = Math.max(0.14, sealFactor * widthFactor * 1.28);
        pos.setZ(i, vz * puffScaleZ);
      }
      g.computeVertexNormals();
      g.translate(0, h * 0.5, 0);
      this.geometries.set(key, g);
    }
    return g;
  }

  private getBottleLatheGeometry(r: number, h: number): { body: THREE.BufferGeometry; label: THREE.BufferGeometry; cap: THREE.BufferGeometry } {
    const key = `bottle_${r}_${h}`;
    let body = this.geometries.get(`${key}_body`);
    let label = this.geometries.get(`${key}_label`);
    let cap = this.geometries.get(`${key}_cap`);

    if (!body || !label || !cap) {
      // Multi-section LatheGeometry contoured bottle profile (rounded base -> waist -> shoulder -> neck)
      const pts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(r * 0.88, 0.0),
        new THREE.Vector2(r * 1.04, h * 0.06),
        new THREE.Vector2(r * 1.02, h * 0.28),
        new THREE.Vector2(r * 0.90, h * 0.44), // tapered waist
        new THREE.Vector2(r * 1.00, h * 0.62),
        new THREE.Vector2(r * 0.92, h * 0.72), // shoulder start
        new THREE.Vector2(r * 0.46, h * 0.86), // contoured neck
        new THREE.Vector2(r * 0.44, h * 0.95),
        new THREE.Vector2(r * 0.48, h * 0.96), // collar lip
        new THREE.Vector2(0.0, h * 0.96),
      ];
      body = new THREE.LatheGeometry(pts, 18);
      body.computeVertexNormals();

      // Middle wrap sleeve for crisp brand label facing +Z
      label = new THREE.CylinderGeometry(r * 1.025, r * 1.015, h * 0.42, 18, 1, true);
      label.rotateY(-Math.PI / 2);
      label.translate(0, h * 0.41, 0);

      // Threaded colored plastic cap
      cap = new THREE.CylinderGeometry(r * 0.46, r * 0.48, h * 0.12, 14);
      cap.translate(0, h * 1.0, 0);

      this.geometries.set(`${key}_body`, body);
      this.geometries.set(`${key}_label`, label);
      this.geometries.set(`${key}_cap`, cap);
    }

    return { body, label, cap };
  }

  private getSodaCanGeometries(r: number, h: number): { body: THREE.BufferGeometry; rims: THREE.BufferGeometry } {
    const key = `can_${r}_${h}`;
    let body = this.geometries.get(`${key}_body`);
    let rims = this.geometries.get(`${key}_rims`);

    if (!body || !rims) {
      // Main labeled barrel
      body = new THREE.CylinderGeometry(r, r, h * 0.86, 18);
      body.rotateY(-Math.PI / 2);
      body.translate(0, h * 0.5, 0);

      // Metallic silver top shoulder + bottom base rim combined
      const topPts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(r * 0.84, 0.0),
        new THREE.Vector2(r * 0.99, h * 0.07),
        new THREE.Vector2(r * 0.99, h * 0.08),
        new THREE.Vector2(0.0, h * 0.08),
      ];
      const topCap = new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.0, h * 0.92),
          new THREE.Vector2(r * 0.99, h * 0.92),
          new THREE.Vector2(r * 0.86, h * 0.99),
          new THREE.Vector2(r * 0.80, h * 1.0),
          new THREE.Vector2(0.0, h * 0.985),
        ],
        18,
      );
      const botCap = new THREE.LatheGeometry(topPts, 18);
      // Merge via simple group-like buffer attributes or use BufferGeometryUtils?
      // Let's keep them clean by using topCap + separate bottom ring or simple merged attributes:
      const bPos = botCap.attributes.position.array as Float32Array;
      const tPos = topCap.attributes.position.array as Float32Array;
      const bNrm = botCap.attributes.normal.array as Float32Array;
      const tNrm = topCap.attributes.normal.array as Float32Array;
      const bIdx = botCap.index ? Array.from(botCap.index.array) : [];
      const tIdx = topCap.index ? Array.from(topCap.index.array) : [];
      const vOff = bPos.length / 3;
      const mergedPos = new Float32Array(bPos.length + tPos.length);
      mergedPos.set(bPos, 0);
      mergedPos.set(tPos, bPos.length);
      const mergedNrm = new Float32Array(bNrm.length + tNrm.length);
      mergedNrm.set(bNrm, 0);
      mergedNrm.set(tNrm, bNrm.length);
      const mergedIdx = [...bIdx, ...tIdx.map((i) => i + vOff)];
      rims = new THREE.BufferGeometry();
      rims.setAttribute("position", new THREE.BufferAttribute(mergedPos, 3));
      rims.setAttribute("normal", new THREE.BufferAttribute(mergedNrm, 3));
      rims.setIndex(mergedIdx);

      this.geometries.set(`${key}_body`, body);
      this.geometries.set(`${key}_rims`, rims);
    }

    return { body, rims };
  }

  private getCleaningJugGeometries(): {
    body: THREE.BufferGeometry;
    handleA: THREE.BufferGeometry;
    handleB: THREE.BufferGeometry;
    cap: THREE.BufferGeometry;
  } {
    const key = "detergent_jug";
    let body = this.geometries.get(`${key}_body`);
    let handleA = this.geometries.get(`${key}_hA`);
    let handleB = this.geometries.get(`${key}_hB`);
    let cap = this.geometries.get(`${key}_cap`);

    if (!body || !handleA || !handleB || !cap) {
      // Ergonomic sculpted detergent jug body with tapered shoulder
      body = new THREE.BoxGeometry(0.135, 0.225, 0.092, 2, 4, 2);
      const pos = body.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        if (vy > 0.055) {
          // Angle shoulder cleanly toward spout on +X side
          const t = (vy - 0.055) / 0.06;
          pos.setX(i, vx * (1.0 - 0.35 * t) + 0.015 * t);
          pos.setZ(i, vz * (1.0 - 0.25 * t));
        }
      }
      body.computeVertexNormals();
      body.translate(0, 0.1125, 0);

      // Molded C-handle grip loop on -X side (creates authentic cutout gap!)
      handleA = new THREE.BoxGeometry(0.036, 0.105, 0.026);
      handleA.translate(-0.082, 0.125, 0);
      handleB = new THREE.BoxGeometry(0.034, 0.024, 0.026);
      handleB.translate(-0.068, 0.172, 0);

      // Threaded measuring cap on spout (+X side of top shoulder)
      cap = new THREE.CylinderGeometry(0.022, 0.025, 0.042, 12);
      cap.translate(0.018, 0.244, 0);

      this.geometries.set(`${key}_body`, body);
      this.geometries.set(`${key}_hA`, handleA);
      this.geometries.set(`${key}_hB`, handleB);
      this.geometries.set(`${key}_cap`, cap);
    }

    return { body, handleA, handleB, cap };
  }

  private getOrganicSphereGeometry(keySuffix: string, r: number, sx: number, sy: number, sz: number, bumps = 0.05): THREE.BufferGeometry {
    const key = `fruit_${keySuffix}`;
    let g = this.geometries.get(key);
    if (!g) {
      g = new THREE.SphereGeometry(r, 12, 10);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const wave = 1.0 + bumps * Math.sin(vx * 26 + vy * 18) * Math.cos(vz * 24);
        pos.setXYZ(i, vx * sx * wave, vy * sy * wave, vz * sz * wave);
      }
      g.computeVertexNormals();
      g.translate(0, r * sy, 0);
      this.geometries.set(key, g);
    }
    return g;
  }

  private getBananaGeometry(): THREE.BufferGeometry {
    const key = "fruit_banana_tube";
    let g = this.geometries.get(key);
    if (!g) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.065, 0.042, 0),
        new THREE.Vector3(-0.02, 0.014, 0.012),
        new THREE.Vector3(0.025, 0.014, 0.012),
        new THREE.Vector3(0.068, 0.048, 0),
      ]);
      g = new THREE.TubeGeometry(curve, 12, 0.018, 8, false);
      this.geometries.set(key, g);
    }
    return g;
  }

  private getMaterials(productId: string, shape: ProductShapeKind, backRow: boolean): THREE.Material[] {
    const key = `${productId}_${shape}_${backRow ? "back" : "front"}`;
    const cached = this.materialCache.get(key);
    if (cached) return cached;

    const def = MARKET_PRODUCT_MAP[productId];
    const baseHex = def?.colorHex || "#e8b04b";
    const tintMul = backRow ? 0.85 : 1.0;

    if (shape === "soda_bottle" || shape === "pantry_jar") {
      const wrapTex = makeSolidFaceCanvasTexture(productId, baseHex, backRow, "cylinder_wrap");
      const bodyTint =
        productId === "aquafina_water" || productId === "white_vinegar"
          ? adjustHexColor("#bfe6f7", tintMul)
          : adjustHexColor(baseHex, 0.94 * tintMul);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: bodyTint,
        roughness: 0.18,
        metalness: 0.05,
        transparent: productId === "aquafina_water" || productId === "white_vinegar",
        opacity: productId === "aquafina_water" || productId === "white_vinegar" ? 0.84 : 1.0,
      });
      const labelMat = new THREE.MeshStandardMaterial({
        map: wrapTex,
        roughness: 0.34,
        metalness: 0.05,
      });
      const capHex =
        productId === "aquafina_water"
          ? "#1e74c9"
          : productId === "nescafe_classic" || productId === "nescafe_jar"
            ? "#d62b30"
            : productId === "sting_energy" || productId === "sting"
              ? "#b51828"
              : productId === "spiro_grape" || productId === "spiro_spathis"
                ? "#5e2a78"
                : baseHex;
      const capMat = new THREE.MeshStandardMaterial({
        color: adjustHexColor(capHex, 0.96 * tintMul),
        roughness: 0.38,
      });
      const mats = [bodyMat, labelMat, capMat];
      this.materialCache.set(key, mats);
      return mats;
    }

    if (shape === "soda_can") {
      const wrapTex = makeSolidFaceCanvasTexture(productId, baseHex, backRow, "cylinder_wrap");
      const wrapMat = new THREE.MeshStandardMaterial({
        map: wrapTex,
        roughness: 0.24,
        metalness: 0.32,
      });
      const silverMat = new THREE.MeshStandardMaterial({
        color: backRow ? 0xb4bcc4 : 0xdbe2e8,
        roughness: 0.24,
        metalness: 0.72,
      });
      const mats = [wrapMat, silverMat, silverMat];
      this.materialCache.set(key, mats);
      return mats;
    }

    const faceTex = makeSolidFaceCanvasTexture(productId, baseHex, backRow, "box");
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: shape === "chips_pouch" ? 0.34 : 0.45,
      metalness: shape === "chips_pouch" ? 0.06 : 0.03,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: adjustHexColor(baseHex, 0.92 * tintMul),
      roughness: 0.48,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: adjustHexColor(baseHex, 0.82 * tintMul),
      roughness: 0.52,
    });
    const mats = [sideMat, sideMat, edgeMat, edgeMat, faceMat, faceMat];
    this.materialCache.set(key, mats);
    return mats;
  }

  private buildFreshFruitMesh(productId: string, backRow: boolean, renderOrd: number): THREE.Object3D {
    const group = new THREE.Group();
    let kind = productId.replace(/_fresh$/, "");
    if (productId === "fruits") {
      const cycle = ["apple", "orange", "banana", "watermelon"];
      kind = cycle[this.fruitClusterIdx % cycle.length];
      this.fruitClusterIdx += 1;
    }
    const mul = backRow ? 0.86 : 1.0;

    if (kind === "banana") {
      const mat = new THREE.MeshStandardMaterial({ color: adjustHexColor("#f2cc3d", mul), roughness: 0.56 });
      const b1 = new THREE.Mesh(this.getBananaGeometry(), mat);
      const b2 = new THREE.Mesh(this.getBananaGeometry(), mat);
      b2.position.set(0, 0.012, -0.025);
      b2.rotation.y = 0.22;
      group.add(b1, b2);
    } else if (kind === "watermelon") {
      const wTex = makeWatermelonTexture(backRow);
      const mat = new THREE.MeshStandardMaterial({ map: wTex, roughness: 0.45 });
      const wm = new THREE.Mesh(this.getOrganicSphereGeometry("melon", 0.088, 1.18, 0.92, 0.95, 0.02), mat);
      group.add(wm);
    } else if (kind === "cucumber") {
      const mat = new THREE.MeshStandardMaterial({ color: adjustHexColor("#3a7c3e", mul), roughness: 0.52 });
      const c1 = new THREE.Mesh(this.getOrganicSphereGeometry("cuke", 0.042, 1.85, 0.62, 0.65, 0.06), mat);
      group.add(c1);
    } else {
      // Apple, Orange, Tomato: organic perturbed clay fruit + stem & green leaf
      const hex = kind === "orange" ? "#f28c28" : kind === "tomato" ? "#e53b2c" : "#d92f34";
      const fMat = new THREE.MeshStandardMaterial({ color: adjustHexColor(hex, mul), roughness: 0.42 });
      const leafMat = new THREE.MeshStandardMaterial({ color: adjustHexColor("#458a3e", mul), roughness: 0.58 });
      const stemMat = new THREE.MeshStandardMaterial({ color: adjustHexColor("#5c3a22", mul), roughness: 0.72 });

      const fruit = new THREE.Mesh(this.getOrganicSphereGeometry("apple", 0.064, 1.04, 0.94, 1.04, 0.05), fMat);
      const stem = new THREE.Mesh(this.getCartonGeometry(0.012, 0.028, 0.012), stemMat);
      stem.position.set(0, 0.114, 0);
      const leaf = new THREE.Mesh(this.getOrganicSphereGeometry("leaf", 0.024, 1.4, 0.35, 0.85, 0.02), leafMat);
      leaf.position.set(0.02, 0.125, 0);
      leaf.rotation.z = -0.45;
      group.add(fruit, stem, leaf);
    }

    group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.renderOrder = renderOrd;
      }
    });
    return group;
  }

  private buildEgyptianSpecialtyMesh(
    productId: string,
    backRow: boolean,
    renderOrd: number,
  ): THREE.Object3D | null {
    const mul = backRow ? 0.86 : 1.0;
    const grp = new THREE.Group();

    if (productId === "kimo_kono") {
      // Wrapped dark blue & red waffle cone + swirled vanilla/chocolate top & nut chips
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.052, 0.14, 14),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#1d4587", mul), roughness: 0.45 }),
      );
      cone.rotation.x = Math.PI;
      cone.position.y = 0.07;
      const redBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.054, 0.036, 0.04, 14),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#d6322f", mul), roughness: 0.42 }),
      );
      redBand.position.y = 0.12;
      const swirl = new THREE.Mesh(
        new THREE.SphereGeometry(0.05, 12, 10),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#fff4dd", mul), roughness: 0.55 }),
      );
      swirl.scale.set(1, 1.25, 1);
      swirl.position.y = 0.165;
      const drizzle = new THREE.Mesh(
        new THREE.SphereGeometry(0.025, 10, 8),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#4f2918", mul), roughness: 0.35 }),
      );
      drizzle.position.set(0.01, 0.2, 0.015);
      grp.add(cone, redBand, swirl, drizzle);
    } else if (productId === "mega_icecream" || productId === "dolphin_mango") {
      // Foil ice-cream bar on protruding wooden stick
      const isMega = productId === "mega_icecream";
      const stick = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.07, 0.008),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#d9af77", mul), roughness: 0.72 }),
      );
      stick.position.y = 0.035;
      const bar = new THREE.Mesh(
        this.getChocBarGeometry(0.095, 0.155, 0.038),
        new THREE.MeshStandardMaterial({
          color: adjustHexColor(isMega ? "#6b3b22" : "#f59e1d", mul),
          roughness: 0.32,
          metalness: isMega ? 0.22 : 0.06,
        }),
      );
      bar.position.y = 0.06;
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(0.098, 0.045, 0.042),
        new THREE.MeshStandardMaterial({
          color: adjustHexColor(isMega ? "#e8b04b" : "#40a998", mul),
          roughness: 0.3,
          metalness: isMega ? 0.4 : 0.08,
        }),
      );
      accent.position.y = 0.155;
      grp.add(stick, bar, accent);
    } else if (productId === "nestle_family_tub") {
      // Rounded plastic tub with signature red Nestlé lid
      const tub = new THREE.Mesh(
        new THREE.BoxGeometry(0.17, 0.095, 0.12),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#fff8ee", mul), roughness: 0.38 }),
      );
      tub.position.y = 0.048;
      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.022, 0.13),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#d62b30", mul), roughness: 0.3 }),
      );
      lid.position.y = 0.105;
      const label = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.055, 0.125),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#e33b42", mul), roughness: 0.35 }),
      );
      label.position.y = 0.052;
      grp.add(tub, lid, label);
    } else if (productId === "baladi_bread") {
      // Bran-dusted stacked puffy pita loaves in kraft paper sleeve
      const loafMat = new THREE.MeshStandardMaterial({ color: adjustHexColor("#ddb076", mul), roughness: 0.78 });
      for (let i = 0; i < 4; i += 1) {
        const pita = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.028, 14), loafMat);
        pita.position.y = 0.016 + i * 0.029;
        grp.add(pita);
      }
      const sleeve = new THREE.Mesh(
        new THREE.BoxGeometry(0.052, 0.122, 0.152),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#b68452", mul), roughness: 0.8 }),
      );
      sleeve.position.y = 0.062;
      grp.add(sleeve);
    } else if (productId === "fino_bread") {
      // Clear-wrapped plump bag of golden soft rolls with teal/yellow label ribbon
      const bag = new THREE.Mesh(
        this.getChipsPouchGeometry(0.14, 0.21, 0.1),
        new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.34, roughness: 0.15 }),
      );
      const rollMat = new THREE.MeshStandardMaterial({ color: adjustHexColor("#e5ac55", mul), roughness: 0.68 });
      for (const rx of [-0.035, 0, 0.035]) {
        const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.11, 6, 8), rollMat);
        roll.position.set(rx, 0.095, 0);
        grp.add(roll);
      }
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.142, 0.045, 0.095),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#2e8ba8", mul), roughness: 0.45 }),
      );
      band.position.y = 0.088;
      grp.add(bag, band);
    } else if (productId === "richbake_sesame") {
      // Clear-packaged golden sesame Boqsomat / Simit sticks tray
      const tray = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.075, 0.115),
        new THREE.MeshPhysicalMaterial({ color: 0xfffaf0, transparent: true, opacity: 0.42, roughness: 0.2 }),
      );
      tray.position.y = 0.04;
      const stickMat = new THREE.MeshStandardMaterial({ color: adjustHexColor("#c9883e", mul), roughness: 0.7 });
      for (let i = -2; i <= 2; i += 1) {
        const bs = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.14, 8), stickMat);
        bs.rotation.z = Math.PI / 2;
        bs.position.set(0, 0.042 + (Math.abs(i) % 2) * 0.018, i * 0.018);
        grp.add(bs);
      }
      const logo = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.012, 0.055),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#3a8a3e", mul), roughness: 0.4 }),
      );
      logo.position.y = 0.082;
      grp.add(tray, logo);
    } else if (productId === "takeaway_cup") {
      // Tapered cream cup + deep teal ribbed sleeve + domed cream sipper lid
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.036, 0.155, 16),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#f5ecdb", mul), roughness: 0.55 }),
      );
      cup.position.y = 0.078;
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.042, 0.07, 16),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#1f4b4f", mul), roughness: 0.65 }),
      );
      sleeve.position.y = 0.08;
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.055, 0.028, 16),
        new THREE.MeshStandardMaterial({ color: adjustHexColor("#fff8eb", mul), roughness: 0.4 }),
      );
      lid.position.y = 0.165;
      grp.add(cup, sleeve, lid);
    } else {
      return null;
    }

    grp.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.renderOrder = renderOrd;
      }
    });
    return grp;
  }

  /**
   * Builds a solid category-specific volumetric 3D product Object3D anchored
   * strictly at local `y = 0` and facing outward along `+Z`.
   */
  public createProductMesh(
    productId: string,
    options?: { scale?: number; backRow?: boolean; renderOrder?: number },
  ): THREE.Object3D {
    const scale = options?.scale ?? 1.0;
    const backRow = Boolean(options?.backRow);
    const renderOrd = options?.renderOrder ?? 4;

    const specialtyMesh = this.buildEgyptianSpecialtyMesh(productId, backRow, renderOrd);
    if (specialtyMesh) {
      if (scale !== 1) specialtyMesh.scale.setScalar(scale);
      return specialtyMesh;
    }

    const shape = classifyProductShape(productId);

    if (shape === "fresh_fruit") {
      const fruitObj = this.buildFreshFruitMesh(productId, backRow, renderOrd);
      if (scale !== 1) fruitObj.scale.setScalar(scale);
      return fruitObj;
    }

    const mats = this.getMaterials(productId, shape, backRow);

    if (shape === "soda_bottle" || shape === "pantry_jar") {
      const isJar = shape === "pantry_jar";
      const r = isJar ? 0.062 : 0.048;
      const h = isJar ? 0.175 : 0.225;
      const { body, label, cap } = this.getBottleLatheGeometry(r, h);
      const grp = new THREE.Group();
      const mBody = new THREE.Mesh(body, mats[0]);
      const mLabel = new THREE.Mesh(label, mats[1]);
      const mCap = new THREE.Mesh(cap, mats[2]);
      grp.add(mBody, mLabel, mCap);
      grp.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.renderOrder = renderOrd;
        }
      });
      if (scale !== 1) grp.scale.setScalar(scale);
      return grp;
    }

    if (shape === "soda_can") {
      const r = 0.046;
      const h = 0.165;
      const { body, rims } = this.getSodaCanGeometries(r, h);
      const grp = new THREE.Group();
      const mBody = new THREE.Mesh(body, mats);
      const mRims = new THREE.Mesh(rims, mats[1]);
      grp.add(mBody, mRims);
      grp.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.renderOrder = renderOrd;
        }
      });
      if (scale !== 1) grp.scale.setScalar(scale);
      return grp;
    }

    if (shape === "cleaning_jug") {
      const { body, handleA, handleB, cap } = this.getCleaningJugGeometries();
      const grp = new THREE.Group();
      const mBody = new THREE.Mesh(body, mats);
      const mHandleA = new THREE.Mesh(handleA, mats[0]);
      const mHandleB = new THREE.Mesh(handleB, mats[0]);
      const mCap = new THREE.Mesh(cap, mats[2]);
      grp.add(mBody, mHandleA, mHandleB, mCap);
      grp.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
          o.renderOrder = renderOrd;
        }
      });
      if (scale !== 1) grp.scale.setScalar(scale);
      return grp;
    }

    if (shape === "chips_pouch") {
      const w = 0.15;
      const h = 0.22;
      const d = 0.088;
      const mesh = new THREE.Mesh(this.getChipsPouchGeometry(w, h, d), mats);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = renderOrd;
      if (scale !== 1) mesh.scale.setScalar(scale);
      return mesh;
    }

    if (shape === "choc_bar") {
      const w = 0.135;
      const h = 0.185;
      const d = 0.036;
      const mesh = new THREE.Mesh(this.getChocBarGeometry(w, h, d), mats);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = renderOrd;
      if (scale !== 1) mesh.scale.setScalar(scale);
      return mesh;
    }

    // Carton / Box (milk, juice, rice, tea, coffee, cheese, butter)
    const isLargeBox = productId === "rice" || productId === "lamar_juice";
    const w = isLargeBox ? 0.165 : 0.145;
    const h = isLargeBox ? 0.235 : 0.215;
    const d = isLargeBox ? 0.115 : 0.105;
    const mesh = new THREE.Mesh(this.getCartonGeometry(w, h, d), mats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = renderOrd;
    if (scale !== 1) mesh.scale.setScalar(scale);
    return mesh;
  }
}
