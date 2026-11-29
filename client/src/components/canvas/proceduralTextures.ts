import * as THREE from 'three';
import { BOARD_TILES, COLOR_GROUP_HEX } from '../../network/types';
import {
  BOARD_HALF,
  BOARD_SIZE,
  COLOR_BAND_DEPTH,
  CORNER_SIZE,
  TILE_TRANSFORMS,
} from './boardGeometry';

export interface PBRMaterialMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export interface BoardTextureBundle {
  board: PBRMaterialMaps;
  mahogany: PBRMaterialMaps;
  brushedMetal: { roughnessMap: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  diceFaces: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }[];
  chanceCardBack: THREE.CanvasTexture;
  chestCardBack: THREE.CanvasTexture;
}

let cachedBundle: BoardTextureBundle | null = null;

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Converts a grayscale height canvas into a tangent-space normal map via Sobel filtering.
 */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.0): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = createCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

function makeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const isCoarse =
    typeof window !== 'undefined' &&
    (window.innerWidth < 768 || window.matchMedia('(pointer: coarse)').matches);
  tex.anisotropy = isCoarse ? 4 : 8;
  if (repeat > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1. Rich Dark Mahogany Wood PBR textures (albedo, satin roughness, Sobel wood grain normal)
 */
function buildMahoganyPBR(): PBRMaterialMaps {
  const size = 512;
  const [albedoC, aCtx] = createCanvas(size, size);
  const [heightC, hCtx] = createCanvas(size, size);
  const [roughC, rCtx] = createCanvas(size, size);

  aCtx.fillStyle = '#31150c';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5c5c5c'; // ~0.36 satin lacquer roughness
  rCtx.fillRect(0, 0, size, size);

  // Layered wood grain bands
  for (let y = 0; y < size; y++) {
    const wave =
      Math.sin(y * 0.065) * 0.45 +
      Math.sin(y * 0.19 + 1.3) * 0.3 +
      Math.sin(y * 0.53) * 0.15;
    const tone = (wave + 1) * 0.5;
    const r = Math.round(36 + tone * 42);
    const g = Math.round(14 + tone * 20);
    const b = Math.round(8 + tone * 11);
    aCtx.fillStyle = `rgb(${r},${g},${b})`;
    aCtx.fillRect(0, y, size, 1);

    const hVal = Math.round(115 + tone * 34);
    hCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
    hCtx.fillRect(0, y, size, 1);

    const rVal = Math.round(78 + (1 - tone) * 32);
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(0, y, size, 1);
  }

  // Fine organic wood pores & subtle grain streaks
  for (let i = 0; i < 650; i++) {
    const px = ((i * 73) % size);
    const py = ((i * 197) % size);
    const len = 35 + ((i * 29) % 130);
    const dark = i % 3 === 0;
    aCtx.fillStyle = dark ? 'rgba(18, 6, 3, 0.34)' : 'rgba(104, 48, 26, 0.18)';
    aCtx.fillRect(px, py, len, 1.5);
    hCtx.fillStyle = dark ? 'rgba(65,65,65,0.45)' : 'rgba(175,175,175,0.22)';
    hCtx.fillRect(px, py, len, 1.5);
  }

  const normalC = heightToNormalCanvas(heightC, 1.6);
  return {
    map: makeTexture(albedoC, true, 2),
    roughnessMap: makeTexture(roughC, false, 2),
    normalMap: makeTexture(normalC, false, 2),
  };
}

/**
 * 2. Brushed Metallic Micro-Scratch Roughness & Normal Maps (for brass inlays and die-cast tokens)
 */
function buildBrushedMetalMaps(): {
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [heightC, hCtx] = createCanvas(size, size);
  const [roughC, rCtx] = createCanvas(size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#404040';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const v = 112 + ((y * 37) % 32);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(0, y, size, 1);

    const rv = 48 + ((y * 53) % 36);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 1);
  }

  for (let i = 0; i < 420; i++) {
    const x = (i * 41) % size;
    const y = (i * 89) % size;
    const w = 24 + ((i * 17) % 90);
    hCtx.fillStyle = i % 2 === 0 ? 'rgba(205,205,205,0.28)' : 'rgba(70,70,70,0.28)';
    hCtx.fillRect(x, y, w, 1);
  }

  const normalC = heightToNormalCanvas(heightC, 1.1);
  return {
    roughnessMap: makeTexture(roughC, false, 2),
    normalMap: makeTexture(normalC, false, 2),
  };
}

/**
 * 3. Master 2048x2048 Collector's Board Albedo + Linen Weave Normal/Roughness Maps
 */
function buildBoardPBR(): PBRMaterialMaps {
  const W = 2048;
  const H = 2048;
  const [canvas, ctx] = createCanvas(W, H);

  const toPxX = (wx: number) => ((wx + BOARD_HALF) / BOARD_SIZE) * W;
  const toPxZ = (wz: number) => ((wz + BOARD_HALF) / BOARD_SIZE) * H;
  const scalePx = (worldLen: number) => (worldLen / BOARD_SIZE) * W;

  // --- Base Warm Parchment Background ---
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(0, 0, W, H);

  // Subtle parchment fibers
  for (let i = 0; i < 1800; i++) {
    const x = (i * 173) % W;
    const y = (i * 317) % H;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(140, 120, 90, 0.04)' : 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(x, y, 22, 2);
  }

  // --- Matte Emerald/Slate Linen Center Court ---
  const innerOffset = scalePx(CORNER_SIZE);
  const innerSize = W - innerOffset * 2;

  const grad = ctx.createRadialGradient(W / 2, H / 2, innerSize * 0.08, W / 2, H / 2, innerSize * 0.72);
  grad.addColorStop(0, '#1d443a');
  grad.addColorStop(0.65, '#14312a');
  grad.addColorStop(1, '#0e241f');
  ctx.fillStyle = grad;
  ctx.fillRect(innerOffset, innerOffset, innerSize, innerSize);

  // Woven linen crosshatch pattern in center court
  ctx.save();
  ctx.beginPath();
  ctx.rect(innerOffset, innerOffset, innerSize, innerSize);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 245, 220, 0.032)';
  ctx.lineWidth = 1.5;
  for (let p = innerOffset; p < innerOffset + innerSize; p += 10) {
    ctx.beginPath();
    ctx.moveTo(p, innerOffset);
    ctx.lineTo(p, innerOffset + innerSize);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(innerOffset, p);
    ctx.lineTo(innerOffset + innerSize, p);
    ctx.stroke();
  }

  // Art Deco double brass border inside the linen center
  ctx.strokeStyle = '#cfa454';
  ctx.lineWidth = 6;
  ctx.strokeRect(innerOffset + 22, innerOffset + 22, innerSize - 44, innerSize - 44);
  ctx.strokeStyle = 'rgba(207, 164, 84, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(innerOffset + 36, innerOffset + 36, innerSize - 72, innerSize - 72);

  // Subtle compass/sunburst filigree behind center banner
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.strokeStyle = 'rgba(207, 164, 84, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 290, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 245, 0, Math.PI * 2);
  ctx.stroke();
  for (let a = 0; a < 16; a++) {
    const rad = (a / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(rad) * 140, Math.sin(rad) * 140);
    ctx.lineTo(Math.cos(rad) * 290, Math.sin(rad) * 290);
    ctx.stroke();
  }
  ctx.restore();

  // Diagonal Center Luxury Title Banner ("METROPOLIS TYCOON")
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 4);

  // Dark mahogany/obsidian plaque with double gold trim
  ctx.fillStyle = '#1b100b';
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 24;
  ctx.fillRect(-380, -92, 760, 184);
  ctx.shadowBlur = 0;

  ctx.strokeStyle = '#d9b15f';
  ctx.lineWidth = 6;
  ctx.strokeRect(-372, -84, 744, 168);
  ctx.strokeStyle = 'rgba(217, 177, 95, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-360, -72, 720, 144);

  ctx.fillStyle = '#f5dc9b';
  ctx.font = '800 72px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('METROPOLIS', 0, -18);

  ctx.fillStyle = '#d4a64e';
  ctx.font = '700 32px Georgia, "Times New Roman", serif';
  ctx.fillText('T Y C O O N   3 D', 0, 42);
  ctx.restore();

  // Diagonal Recessed Deck Outlines (Community Chest top-left, Chance bottom-right)
  const drawDeckOutline = (cx: number, cy: number, title: string, accent: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = 'rgba(8, 22, 18, 0.52)';
    ctx.fillRect(-150, -96, 300, 192);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(-142, -88, 284, 176);
    ctx.setLineDash([]);
    ctx.fillStyle = accent;
    ctx.font = '700 22px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 0, 0);
    ctx.restore();
  };

  drawDeckOutline(innerOffset + 320, innerOffset + 320, 'COMMUNITY CHEST', '#5ed3a2');
  drawDeckOutline(W - innerOffset - 320, H - innerOffset - 320, 'CHANCE', '#eab854');
  ctx.restore();

  // --- Draw All 40 Perimeter Tiles ---
  for (const tf of TILE_TRANSFORMS) {
    const tile = BOARD_TILES[tf.id];
    const cx = toPxX(tf.x);
    const cz = toPxZ(tf.z);
    const wPx = scalePx(tf.width);
    const dPx = scalePx(tf.depth);

    ctx.save();
    ctx.translate(cx, cz);

    // Rotate tile local frame so tile's top (-Y in canvas) faces inward toward board center
    // For bottom (0): 0, left (11..19): +90deg, top (21..29): 180deg, right (31..39): -90deg
    let rot2D = 0;
    if (tf.id >= 11 && tf.id <= 19) rot2D = Math.PI / 2;
    else if (tf.id >= 21 && tf.id <= 29) rot2D = Math.PI;
    else if (tf.id >= 31 && tf.id <= 39) rot2D = -Math.PI / 2;
    ctx.rotate(rot2D);

    // Tile background fill
    ctx.fillStyle = tf.isCorner ? '#f5eedc' : '#f2ead6';
    ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);

    // Crisp dark espresso ink tile border
    ctx.strokeStyle = '#251a12';
    ctx.lineWidth = 4;
    ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);

    if (tf.isCorner) {
      drawCornerArt(ctx, tile.id, wPx, dPx);
    } else {
      const bandH = scalePx(COLOR_BAND_DEPTH);
      if (tile.type === 'property' && tile.colorGroup) {
        ctx.fillStyle = COLOR_GROUP_HEX[tile.colorGroup];
        ctx.fillRect(-wPx / 2 + 2, -dPx / 2 + 2, wPx - 4, bandH);
        // Thin dark & gold separator under color strip
        ctx.fillStyle = '#241810';
        ctx.fillRect(-wPx / 2, -dPx / 2 + bandH, wPx, 4);
      }

      // Property / Special Title
      ctx.fillStyle = '#1b140e';
      ctx.font = '700 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const textStartY = tile.type === 'property' ? -dPx / 2 + bandH + 34 : -dPx / 2 + 34;
      const lines = wrapText(tile.name.toUpperCase(), 11);
      lines.forEach((line, idx) => {
        ctx.fillText(line, 0, textStartY + idx * 24, wPx - 14);
      });

      // Center Icon for non-street tiles
      if (tile.type === 'chance') {
        ctx.fillStyle = '#d4821c';
        ctx.font = '900 94px Georgia, serif';
        ctx.fillText('?', 0, 26);
      } else if (tile.type === 'community_chest') {
        drawMiniChest(ctx, 0, 26);
      } else if (tile.type === 'railroad') {
        drawMiniTrain(ctx, 0, 22);
      } else if (tile.type === 'utility') {
        drawMiniUtility(ctx, 0, 22, tile.id === 12);
      } else if (tile.type === 'tax') {
        drawMiniTax(ctx, 0, 20);
      }

      // Price / Tax label along outer edge
      if (tile.price) {
        ctx.fillStyle = '#2c221a';
        ctx.font = '800 23px system-ui, -apple-system, sans-serif';
        ctx.fillText(`$${tile.price}`, 0, dPx / 2 - 26);
      } else if (tile.taxAmount) {
        ctx.fillStyle = '#9b2226';
        ctx.font = '800 22px system-ui, -apple-system, sans-serif';
        ctx.fillText(`PAY $${tile.taxAmount}`, 0, dPx / 2 - 26);
      }
    }

    ctx.restore();
  }

  // Outer Perimeter Ink Border
  ctx.strokeStyle = '#1e120a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  // --- Linen Weave Height + Roughness Maps (512x512 tiled) ---
  const lSize = 512;
  const [linenH, lhCtx] = createCanvas(lSize, lSize);
  const [linenR, lrCtx] = createCanvas(lSize, lSize);
  lhCtx.fillStyle = '#808080';
  lhCtx.fillRect(0, 0, lSize, lSize);
  lrCtx.fillStyle = '#c8c8c8'; // Matte ~0.78 roughness
  lrCtx.fillRect(0, 0, lSize, lSize);

  for (let y = 0; y < lSize; y += 4) {
    for (let x = 0; x < lSize; x += 4) {
      const even = ((x + y) / 4) % 2 === 0;
      const v = even ? 142 : 112;
      lhCtx.fillStyle = `rgb(${v},${v},${v})`;
      lhCtx.fillRect(x, y, 4, 4);
      const rv = even ? 196 : 216;
      lrCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      lrCtx.fillRect(x, y, 4, 4);
    }
  }
  const linenNormal = heightToNormalCanvas(linenH, 0.85);

  return {
    map: makeTexture(canvas, true, 1),
    roughnessMap: makeTexture(linenR, false, 6),
    normalMap: makeTexture(linenNormal, false, 6),
  };
}

function drawCornerArt(ctx: CanvasRenderingContext2D, tileId: number, w: number, h: number) {
  ctx.save();
  if (tileId === 0) {
    // GO
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#a8201a';
    ctx.font = '900 72px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GO', 0, -20);
    ctx.fillStyle = '#251a12';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText('COLLECT $200', 0, 34);
    // Bold crimson arrow pointing left
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(-64, 70);
    ctx.lineTo(-28, 52);
    ctx.lineTo(-28, 63);
    ctx.lineTo(60, 63);
    ctx.lineTo(60, 77);
    ctx.lineTo(-28, 77);
    ctx.lineTo(-28, 88);
    ctx.closePath();
    ctx.fill();
  } else if (tileId === 10) {
    // Ironworks Jail (inner top-right box = cell; outer L = Just Visiting)
    const box = w * 0.62;
    ctx.fillStyle = '#d97724';
    ctx.fillRect(w / 2 - box, -h / 2, box, box);
    ctx.strokeStyle = '#241810';
    ctx.lineWidth = 4;
    ctx.strokeRect(w / 2 - box, -h / 2, box, box);

    // Steel bars inside cell
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 6;
    for (let i = 1; i <= 4; i++) {
      const bx = w / 2 - box + (box / 5) * i;
      ctx.beginPath();
      ctx.moveTo(bx, -h / 2 + 12);
      ctx.lineTo(bx, -h / 2 + box - 12);
      ctx.stroke();
    }

    ctx.fillStyle = '#fff8ec';
    ctx.font = '900 28px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('IN JAIL', w / 2 - box / 2, -h / 2 + box / 2 + 8);

    ctx.fillStyle = '#261a11';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText('JUST VISITING', 0, h / 2 - 26);
  } else if (tileId === 20) {
    // Grand Pavilion / Free Parking
    ctx.rotate((3 * Math.PI) / 4);
    ctx.fillStyle = '#166534';
    ctx.font = '900 32px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('GRAND', 0, -40);
    ctx.fillText('PAVILION', 0, -6);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 44, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#251a12';
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('FREE', 0, 50);
  } else if (tileId === 30) {
    // Go To Jail
    ctx.rotate((-3 * Math.PI) / 4);
    ctx.fillStyle = '#991b1b';
    ctx.font = '900 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO TO', 0, -34);
    ctx.fillText('JAIL', 0, 4);
    // Shield badge
    ctx.fillStyle = '#1e3a5f';
    ctx.beginPath();
    ctx.moveTo(0, 24);
    ctx.lineTo(28, 34);
    ctx.lineTo(22, 66);
    ctx.lineTo(0, 78);
    ctx.lineTo(-22, 66);
    ctx.lineTo(-28, 34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e6be58';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}

function drawMiniTrain(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(-32, -14, 64, 28);
  ctx.fillRect(-28, -28, 18, 16);
  ctx.fillStyle = '#d4a64e';
  ctx.beginPath();
  ctx.arc(-18, 16, 9, 0, Math.PI * 2);
  ctx.arc(18, 16, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMiniUtility(ctx: CanvasRenderingContext2D, x: number, y: number, isElectric: boolean) {
  ctx.save();
  ctx.translate(x, y);
  if (isElectric) {
    ctx.fillStyle = '#d99b1e';
    ctx.beginPath();
    ctx.moveTo(6, -32);
    ctx.lineTo(-18, 4);
    ctx.lineTo(-2, 4);
    ctx.lineTo(-10, 34);
    ctx.lineTo(20, -4);
    ctx.lineTo(2, -4);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#1d6fa5';
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.bezierCurveTo(26, 2, 24, 30, 0, 30);
    ctx.bezierCurveTo(-24, 30, -26, 2, 0, -30);
    ctx.fill();
  }
  ctx.restore();
}

function drawMiniChest(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#1e6b52';
  ctx.fillRect(-30, -18, 60, 40);
  ctx.strokeStyle = '#d4a64e';
  ctx.lineWidth = 4;
  ctx.strokeRect(-30, -18, 60, 40);
  ctx.fillStyle = '#e5be62';
  ctx.fillRect(-8, -4, 16, 14);
  ctx.restore();
}

function drawMiniTax(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#7c2d12';
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(24, 0);
  ctx.lineTo(0, 26);
  ctx.lineTo(-24, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d4a64e';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

/**
 * 4. Procedural Ivory & Ebony Dice Face Textures (Faces 1..6)
 */
function buildDiceFaceTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }[] {
  const pipCoords: Record<number, [number, number][]> = {
    1: [[0.5, 0.5]],
    2: [
      [0.27, 0.27],
      [0.73, 0.73],
    ],
    3: [
      [0.27, 0.27],
      [0.5, 0.5],
      [0.73, 0.73],
    ],
    4: [
      [0.27, 0.27],
      [0.73, 0.27],
      [0.27, 0.73],
      [0.73, 0.73],
    ],
    5: [
      [0.27, 0.27],
      [0.73, 0.27],
      [0.5, 0.5],
      [0.27, 0.73],
      [0.73, 0.73],
    ],
    6: [
      [0.28, 0.24],
      [0.72, 0.24],
      [0.28, 0.5],
      [0.72, 0.5],
      [0.28, 0.76],
      [0.72, 0.76],
    ],
  };

  return [1, 2, 3, 4, 5, 6].map((val) => {
    const s = 256;
    const [mapC, mCtx] = createCanvas(s, s);
    const [bumpC, bCtx] = createCanvas(s, s);

    // Warm ivory resin base with soft bevel shading
    const bg = mCtx.createRadialGradient(s * 0.45, s * 0.4, s * 0.06, s / 2, s / 2, s * 0.72);
    bg.addColorStop(0, '#fcf8ee');
    bg.addColorStop(0.82, '#ede2cc');
    bg.addColorStop(1, '#d2c2a3');
    mCtx.fillStyle = bg;
    mCtx.fillRect(0, 0, s, s);

    // Subtle brass bevel border
    mCtx.strokeStyle = 'rgba(182, 146, 82, 0.35)';
    mCtx.lineWidth = 8;
    mCtx.strokeRect(10, 10, s - 20, s - 20);

    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, 0, s, s);

    const radius = val === 1 ? 30 : 21;
    for (const [px, py] of pipCoords[val]) {
      const cx = px * s;
      const cy = py * s;

      // Brass rim around recessed pip
      mCtx.beginPath();
      mCtx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
      mCtx.fillStyle = '#c59d4d';
      mCtx.fill();

      // Crimson pip on 1, deep obsidian on 2..6
      mCtx.beginPath();
      mCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      mCtx.fillStyle = val === 1 ? '#991b1b' : '#181410';
      mCtx.fill();

      // Recessed height in bump map
      const bGrad = bCtx.createRadialGradient(cx, cy, 2, cx, cy, radius + 2);
      bGrad.addColorStop(0, '#222222');
      bGrad.addColorStop(0.75, '#444444');
      bGrad.addColorStop(1, '#ffffff');
      bCtx.beginPath();
      bCtx.arc(cx, cy, radius + 2, 0, Math.PI * 2);
      bCtx.fillStyle = bGrad;
      bCtx.fill();
    }

    return {
      map: makeTexture(mapC, true, 1),
      bumpMap: makeTexture(bumpC, false, 1),
    };
  });
}

function buildCardBackTexture(title: string, primary: string, accent: string, symbol: string): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 320);
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, 480, 288);
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 456, 264);

  ctx.fillStyle = accent;
  ctx.font = '900 108px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 256, 132);

  ctx.font = '800 30px Georgia, serif';
  ctx.fillText(title, 256, 240);

  return makeTexture(c, true, 1);
}

export function getBoardTextureBundle(): BoardTextureBundle {
  if (cachedBundle) return cachedBundle;

  cachedBundle = {
    board: buildBoardPBR(),
    mahogany: buildMahoganyPBR(),
    brushedMetal: buildBrushedMetalMaps(),
    diceFaces: buildDiceFaceTextures(),
    chanceCardBack: buildCardBackTexture('CHANCE', '#9a5412', '#f7d37e', '?'),
    chestCardBack: buildCardBackTexture('COMMUNITY CHEST', '#134e3e', '#d8b464', '❖'),
  };

  return cachedBundle;
}
