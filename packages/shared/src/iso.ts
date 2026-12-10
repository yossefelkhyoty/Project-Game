export const TILE_W = 64;
export const TILE_H = 32;

export interface IsoPoint {
  x: number;
  y: number;
}

/** شبكة أيزومترك -> إحداثيات الشاشة */
export function isoToScreen(tx: number, ty: number, tileW = TILE_W, tileH = TILE_H): IsoPoint {
  return {
    x: (tx - ty) * (tileW / 2),
    y: (tx + ty) * (tileH / 2),
  };
}

/** إحداثيات الشاشة -> شبكة أيزومترك */
export function screenToIso(sx: number, sy: number, tileW = TILE_W, tileH = TILE_H): IsoPoint {
  const a = sx / (tileW / 2);
  const b = sy / (tileH / 2);
  const x = Math.round((a + b) / 2);
  const y = Math.round((b - a) / 2);
  return {
    x: Object.is(x, -0) ? 0 : x,
    y: Object.is(y, -0) ? 0 : y,
  };
}

/** تحويل إحداثيات الشاشة مع إزاحة الكاميرا والزوم -> شبكة أيزومترك */
export function worldToTile(
  pointerX: number,
  pointerY: number,
  cameraScrollX: number,
  cameraScrollY: number,
  cameraZoom: number,
  viewportW = 0,
  viewportH = 0,
): IsoPoint {
  const safeZoom = cameraZoom > 0 ? cameraZoom : 1;
  const worldX = cameraScrollX + (pointerX - viewportW / 2) / safeZoom + viewportW / 2;
  const worldY = cameraScrollY + (pointerY - viewportH / 2) / safeZoom + viewportH / 2;
  // Adjust by -TILE_H / 2 because tile (tx, ty) has top vertex at isoToScreen(tx, ty).y
  return screenToIso(worldX, worldY - TILE_H / 2);
}

/** ترتيب الرسم: اللي تحت وقدام يترسم فوق */
export function depthOf(tx: number, ty: number, layerOffset = 0): number {
  return tx + ty + layerOffset;
}

/** تقييد القيمة داخل حدود الشبكة */
export function clampToGrid(tx: number, ty: number, cols: number, rows: number): IsoPoint {
  return {
    x: Math.max(0, Math.min(cols - 1, Math.round(tx))),
    y: Math.max(0, Math.min(rows - 1, Math.round(ty))),
  };
}
