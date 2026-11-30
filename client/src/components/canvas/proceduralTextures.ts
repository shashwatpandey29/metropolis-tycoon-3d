import * as THREE from 'three';
import {
  getClientTheme,
  getThemedTile,
  type ClientWorldMapTheme,
} from '../../network/mapThemes';
import { COLOR_GROUP_HEX, type MapThemeId } from '../../network/types';
import {
  BOARD_HALF,
  BOARD_SIZE,
  COLOR_BAND_DEPTH,
  CORNER_SIZE,
  TILE_TRANSFORMS,
} from './boardGeometry';

export interface PBRMaterialMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture | null;
  normalMap: THREE.CanvasTexture | null;
}

export interface BoardTextureBundle {
  themeId: MapThemeId;
  isMobile: boolean;
  board: PBRMaterialMaps;
  mahogany: PBRMaterialMaps;
  parlorWalnut: THREE.CanvasTexture;
  brushedMetal: { roughnessMap: THREE.CanvasTexture; normalMap: THREE.CanvasTexture };
  diceFaces: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }[];
  speedDiceFaces: THREE.CanvasTexture[];
  chanceCardBack: THREE.CanvasTexture;
  chestCardBack: THREE.CanvasTexture;
}

let cachedBundle: BoardTextureBundle | null = null;
let runtimeMaxTextureSize = 2048;
let runtimeMaxAnisotropy = 4;

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const hasMultiTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return isMobileUA || window.innerWidth < 900 || coarsePointer || hasMultiTouch;
}

/**
 * Configures GPU capability ceilings from the active WebGLRenderer before textures are created.
 */
export function configureTextureCapabilities(maxTextureSize: number, maxAnisotropy: number) {
  runtimeMaxTextureSize = Math.max(1024, maxTextureSize || 2048);
  runtimeMaxAnisotropy = Math.max(1, maxAnisotropy || 1);
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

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
  repeat = 1,
  mobile = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  // Full GPU-supported anisotropy (up to 16×) keeps tilted overview tiles razor-sharp on phones too
  tex.anisotropy = Math.min(runtimeMaxAnisotropy, mobile ? 16 : 16);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (repeat > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  tex.needsUpdate = true;
  return tex;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * 1. Themed Frame Rail PBR textures (Mahogany / Obsidian Carbon / Teak / Marble Slate)
 */
function buildMahoganyPBR(mobile: boolean, theme: ClientWorldMapTheme): PBRMaterialMaps {
  const size = mobile ? 256 : 512;
  const [albedoC, aCtx] = createCanvas(size, size);
  const [heightC, hCtx] = createCanvas(size, size);
  const [roughC, rCtx] = createCanvas(size, size);
  const [br, bg, bb] = hexToRgb(theme.palette.frameBase);
  const [hr, hg, hb] = hexToRgb(theme.palette.frameHighlight);

  aCtx.fillStyle = theme.palette.frameBase;
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#585858';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const wave =
      Math.sin(y * 0.065) * 0.45 +
      Math.sin(y * 0.19 + 1.3) * 0.3 +
      Math.sin(y * 0.53) * 0.15;
    const tone = (wave + 1) * 0.5;
    const r = Math.round(br + (hr - br) * tone);
    const g = Math.round(bg + (hg - bg) * tone);
    const b = Math.round(bb + (hb - bb) * tone);
    aCtx.fillStyle = `rgb(${r},${g},${b})`;
    aCtx.fillRect(0, y, size, 1);

    const hVal = Math.round(115 + tone * 34);
    hCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
    hCtx.fillRect(0, y, size, 1);

    const rVal = Math.round(74 + (1 - tone) * 32);
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(0, y, size, 1);
  }

  const grainCount = mobile ? 260 : 650;
  for (let i = 0; i < grainCount; i++) {
    const px = (i * 73) % size;
    const py = (i * 197) % size;
    const len = 25 + ((i * 29) % (mobile ? 70 : 130));
    const dark = i % 3 === 0;
    aCtx.fillStyle = dark
      ? 'rgba(10, 6, 8, 0.32)'
      : `rgba(${hr}, ${hg}, ${hb}, 0.24)`;
    aCtx.fillRect(px, py, len, 1.5);
    if (!mobile) {
      hCtx.fillStyle = dark ? 'rgba(65,65,65,0.45)' : 'rgba(175,175,175,0.22)';
      hCtx.fillRect(px, py, len, 1.5);
    }
  }

  if (mobile) {
    return {
      map: makeTexture(albedoC, true, 2, true),
      roughnessMap: null,
      normalMap: null,
    };
  }

  const normalC = heightToNormalCanvas(heightC, 1.6);
  return {
    map: makeTexture(albedoC, true, 2, false),
    roughnessMap: makeTexture(roughC, false, 2, false),
    normalMap: makeTexture(normalC, false, 2, false),
  };
}

/**
 * Themed surrounding tabletop texture (Walnut / Carbon Grid / Sandstone Teak / Marble)
 */
function buildParlorWalnutTexture(
  mobile: boolean,
  theme: ClientWorldMapTheme
): THREE.CanvasTexture {
  const size = mobile ? 256 : 512;
  const [c, ctx] = createCanvas(size, size);
  const [br, bg, bb] = hexToRgb(theme.palette.tableBase);
  const [ar, ag, ab] = hexToRgb(theme.palette.tableAccent);

  ctx.fillStyle = theme.palette.tableBase;
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const wave = Math.sin(y * 0.05) * 0.5 + Math.sin(y * 0.14 + 0.8) * 0.35;
    const t = (wave + 1) * 0.5;
    const r = Math.round(br + (ar - br) * t * 0.55);
    const g = Math.round(bg + (ag - bg) * t * 0.55);
    const b = Math.round(bb + (ab - bb) * t * 0.55);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 1);
  }

  // Plank/panel seams for architectural tabletop definition
  ctx.fillStyle =
    theme.id === 'neon_tokyo' ? 'rgba(34, 211, 238, 0.16)' : 'rgba(8, 4, 2, 0.55)';
  const seamStep = size / 4;
  for (let p = 0; p < size; p += seamStep) {
    ctx.fillRect(0, p, size, 2);
    if (theme.id === 'neon_tokyo' || theme.id === 'monte_carlo') {
      ctx.fillRect(p, 0, 2, size);
    }
  }

  const streaks = mobile ? 160 : 400;
  for (let i = 0; i < streaks; i++) {
    const px = (i * 97) % size;
    const py = (i * 151) % size;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(10, 6, 8, 0.24)' : `rgba(${ar}, ${ag}, ${ab}, 0.18)`;
    ctx.fillRect(px, py, 40 + ((i * 23) % 80), 1.5);
  }

  return makeTexture(c, true, 3, mobile);
}

/**
 * 2. Brushed Metallic Micro-Scratch Maps
 */
function buildBrushedMetalMaps(mobile: boolean): {
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = mobile ? 128 : 256;
  const [heightC, hCtx] = createCanvas(size, size);
  const [roughC, rCtx] = createCanvas(size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#383838';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const v = 114 + ((y * 37) % 28);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(0, y, size, 1);

    const rv = 44 + ((y * 53) % 34);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 1);
  }

  const scratches = mobile ? 140 : 380;
  for (let i = 0; i < scratches; i++) {
    const x = (i * 41) % size;
    const y = (i * 89) % size;
    const w = 16 + ((i * 17) % (mobile ? 48 : 90));
    hCtx.fillStyle = i % 2 === 0 ? 'rgba(205,205,205,0.26)' : 'rgba(70,70,70,0.26)';
    hCtx.fillRect(x, y, w, 1);
  }

  const normalC = heightToNormalCanvas(heightC, 1.0);
  return {
    roughnessMap: makeTexture(roughC, false, 2, mobile),
    normalMap: makeTexture(normalC, false, 2, mobile),
  };
}

/**
 * 3. Ultra-Crisp High-Contrast Board Print Surface (up to 4096px GPU-clamped on both Desktop & Mobile)
 */
function buildBoardPBR(mobile: boolean, theme: ClientWorldMapTheme): PBRMaterialMaps {
  const desired = 4096;
  const W = Math.min(desired, runtimeMaxTextureSize);
  const H = W;
  const S = W / 2048; // Scale factor relative to 2048 reference coordinates
  const [canvas, ctx] = createCanvas(W, H);
  const cur = theme.currencySymbol;

  ctx.save();
  ctx.scale(S, S);

  const REF = 2048;
  const toPxX = (wx: number) => ((wx + BOARD_HALF) / BOARD_SIZE) * REF;
  const toPxZ = (wz: number) => ((wz + BOARD_HALF) / BOARD_SIZE) * REF;
  const scalePx = (worldLen: number) => (worldLen / BOARD_SIZE) * REF;

  // Themed crisp card base
  ctx.fillStyle = theme.palette.tileFill;
  ctx.fillRect(0, 0, REF, REF);

  // Themed Center Court
  const innerOffset = scalePx(CORNER_SIZE);
  const innerSize = REF - innerOffset * 2;

  const grad = ctx.createRadialGradient(
    REF / 2,
    REF / 2,
    innerSize * 0.08,
    REF / 2,
    REF / 2,
    innerSize * 0.74
  );
  grad.addColorStop(0, theme.palette.centerStops[0]);
  grad.addColorStop(0.65, theme.palette.centerStops[1]);
  grad.addColorStop(1, theme.palette.centerStops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(innerOffset, innerOffset, innerSize, innerSize);

  ctx.save();
  ctx.beginPath();
  ctx.rect(innerOffset, innerOffset, innerSize, innerSize);
  ctx.clip();

  // Subtle woven linen / cyber grid grain
  ctx.strokeStyle =
    theme.id === 'neon_tokyo' ? 'rgba(56, 189, 248, 0.08)' : 'rgba(255, 248, 224, 0.036)';
  ctx.lineWidth = 1.5;
  const grainStep = theme.id === 'neon_tokyo' ? 36 : 10;
  for (let p = innerOffset; p < innerOffset + innerSize; p += grainStep) {
    ctx.beginPath();
    ctx.moveTo(p, innerOffset);
    ctx.lineTo(p, innerOffset + innerSize);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(innerOffset, p);
    ctx.lineTo(innerOffset + innerSize, p);
    ctx.stroke();
  }

  // Bold double accent border inside center court
  ctx.strokeStyle = theme.palette.centerAccent;
  ctx.lineWidth = 8;
  ctx.strokeRect(innerOffset + 20, innerOffset + 20, innerSize - 40, innerSize - 40);
  ctx.strokeStyle = 'rgba(223, 181, 92, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(innerOffset + 36, innerOffset + 36, innerSize - 72, innerSize - 72);

  // Subtle compass emblem behind banner
  ctx.save();
  ctx.translate(REF / 2, REF / 2);
  ctx.strokeStyle = 'rgba(223, 181, 92, 0.16)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 305, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 255, 0, Math.PI * 2);
  ctx.stroke();
  for (let a = 0; a < 16; a++) {
    const rad = (a / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(rad) * 145, Math.sin(rad) * 145);
    ctx.lineTo(Math.cos(rad) * 305, Math.sin(rad) * 305);
    ctx.stroke();
  }
  ctx.restore();

  // Diagonal Center Luxury Title Banner
  ctx.save();
  ctx.translate(REF / 2, REF / 2);
  ctx.rotate(-Math.PI / 4);

  ctx.fillStyle = theme.palette.centerBannerBg;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 24;
  ctx.fillRect(-390, -96, 780, 192);
  ctx.shadowBlur = 0;

  ctx.strokeStyle = theme.palette.centerAccent;
  ctx.lineWidth = 7;
  ctx.strokeRect(-382, -88, 764, 176);
  ctx.strokeStyle = 'rgba(229, 190, 103, 0.5)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-368, -74, 736, 148);

  ctx.fillStyle = '#fdf4d7';
  ctx.font = '800 72px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(theme.centerTitle, 0, -18, 710);

  ctx.fillStyle = theme.palette.centerAccent;
  ctx.font = '700 32px Georgia, "Times New Roman", serif';
  ctx.fillText(theme.centerSubtitle, 0, 44, 680);
  ctx.restore();

  // Recessed Deck Outlines
  const drawDeckOutline = (cx: number, cy: number, title: string, accent: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = 'rgba(6, 18, 15, 0.58)';
    ctx.fillRect(-155, -100, 310, 200);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.setLineDash([14, 8]);
    ctx.strokeRect(-146, -91, 292, 182);
    ctx.setLineDash([]);
    ctx.fillStyle = accent;
    ctx.font = '800 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 0, 0);
    ctx.restore();
  };

  drawDeckOutline(innerOffset + 320, innerOffset + 320, 'COMMUNITY CHEST', '#67e0ad');
  drawDeckOutline(REF - innerOffset - 320, REF - innerOffset - 320, 'CHANCE', '#f5c259');
  ctx.restore();

  // --- Draw All 40 Perimeter Tiles with Ultra-Legible High-Contrast Ink ---
  for (const tf of TILE_TRANSFORMS) {
    const tile = getThemedTile(tf.id, theme.id);
    const cx = toPxX(tf.x);
    const cz = toPxZ(tf.z);
    const wPx = scalePx(tf.width);
    const dPx = scalePx(tf.depth);

    ctx.save();
    ctx.translate(cx, cz);

    let rot2D = 0;
    if (tf.id >= 11 && tf.id <= 19) rot2D = Math.PI / 2;
    else if (tf.id >= 21 && tf.id <= 29) rot2D = Math.PI;
    else if (tf.id >= 31 && tf.id <= 39) rot2D = -Math.PI / 2;
    ctx.rotate(rot2D);

    // High-contrast crisp card fill
    ctx.fillStyle = tf.isCorner ? theme.palette.cornerFill : theme.palette.tileFill;
    ctx.fillRect(-wPx / 2, -dPx / 2, wPx, dPx);

    if (tf.isCorner) {
      drawCornerArt(ctx, tile.id, wPx, dPx, cur);
    } else {
      const bandH = scalePx(COLOR_BAND_DEPTH + 0.06);
      if (tile.type === 'property' && tile.colorGroup) {
        ctx.fillStyle = COLOR_GROUP_HEX[tile.colorGroup];
        ctx.fillRect(-wPx / 2 + 3, -dPx / 2 + 3, wPx - 6, bandH);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(-wPx / 2 + 3, -dPx / 2 + 3, wPx - 6, 10);
        ctx.fillStyle = theme.palette.tileBorder;
        ctx.fillRect(-wPx / 2, -dPx / 2 + bandH, wPx, 6);
      }

      // Bold high-contrast street / tile title (sized for crisp mobile overview readability)
      ctx.fillStyle = theme.palette.tileInk;
      ctx.font = '900 29px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const displayTitle = tile.shortName.toUpperCase();
      const lines = wrapText(displayTitle, 9);
      const textStartY =
        tile.type === 'property' ? -dPx / 2 + bandH + 40 : -dPx / 2 + 36;
      lines.forEach((line, idx) => {
        ctx.fillText(line, 0, textStartY + idx * 31, wPx - 10);
      });

      // Bold, oversized, high-contrast center icons
      if (tile.type === 'chance') {
        ctx.fillStyle = '#c96c0e';
        ctx.strokeStyle = '#1b1109';
        ctx.lineWidth = 4;
        ctx.font = '900 116px Georgia, serif';
        ctx.strokeText('?', 0, 32);
        ctx.fillText('?', 0, 32);
      } else if (tile.type === 'community_chest') {
        drawMiniChest(ctx, 0, 34);
      } else if (tile.type === 'railroad') {
        drawMiniTrain(ctx, 0, 26);
      } else if (tile.type === 'utility') {
        drawMiniUtility(ctx, 0, 26, tile.id === 12);
      } else if (tile.type === 'tax') {
        drawMiniTax(ctx, 0, 26);
      }

      // High-contrast tinted footer price band
      if (tile.price) {
        ctx.fillStyle = 'rgba(28, 20, 13, 0.11)';
        ctx.fillRect(-wPx / 2 + 4, dPx / 2 - 50, wPx - 8, 46);
        ctx.fillStyle = theme.palette.tileInk;
        ctx.font = '900 33px system-ui, -apple-system, "Segoe UI", sans-serif';
        ctx.fillText(`${cur}${tile.price}`, 0, dPx / 2 - 26, wPx - 10);
      } else if (tile.taxAmount) {
        ctx.fillStyle = 'rgba(153, 27, 27, 0.16)';
        ctx.fillRect(-wPx / 2 + 4, dPx / 2 - 50, wPx - 8, 46);
        ctx.fillStyle = '#991b1b';
        ctx.font = '900 28px system-ui, -apple-system, "Segoe UI", sans-serif';
        ctx.fillText(`PAY ${cur}${tile.taxAmount}`, 0, dPx / 2 - 26, wPx - 10);
      }
    }

    // Thick, crisp dark ink cell border for unmistakable tile grid definition
    ctx.strokeStyle = theme.palette.tileBorder;
    ctx.lineWidth = 8;
    ctx.strokeRect(-wPx / 2, -dPx / 2, wPx, dPx);

    ctx.restore();
  }

  // Heavy outer perimeter border + inner court divider frame
  ctx.strokeStyle = theme.palette.tileBorder;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, REF - 10, REF - 10);
  ctx.lineWidth = 8;
  ctx.strokeRect(innerOffset, innerOffset, innerSize, innerSize);

  ctx.restore();

  // On mobile, skip extra normalMap/roughnessMap on the board plane to cut VRAM & avoid mediump tangent issues
  if (mobile) {
    return {
      map: makeTexture(canvas, true, 1, true),
      roughnessMap: null,
      normalMap: null,
    };
  }

  // Matte linen bump/roughness maps (512px tiled, desktop only)
  const lSize = 512;
  const [linenH, lhCtx] = createCanvas(lSize, lSize);
  const [linenR, lrCtx] = createCanvas(lSize, lSize);
  lhCtx.fillStyle = '#808080';
  lhCtx.fillRect(0, 0, lSize, lSize);
  lrCtx.fillStyle = '#e0e0e0'; // High matte ~0.88 roughness so lights never wash out ink
  lrCtx.fillRect(0, 0, lSize, lSize);

  for (let y = 0; y < lSize; y += 4) {
    for (let x = 0; x < lSize; x += 4) {
      const even = ((x + y) / 4) % 2 === 0;
      const v = even ? 138 : 116;
      lhCtx.fillStyle = `rgb(${v},${v},${v})`;
      lhCtx.fillRect(x, y, 4, 4);
      const rv = even ? 218 : 236;
      lrCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      lrCtx.fillRect(x, y, 4, 4);
    }
  }
  const linenNormal = heightToNormalCanvas(linenH, 0.55);

  return {
    map: makeTexture(canvas, true, 1, false),
    roughnessMap: makeTexture(linenR, false, 6, false),
    normalMap: makeTexture(linenNormal, false, 6, false),
  };
}

function drawCornerArt(
  ctx: CanvasRenderingContext2D,
  tileId: number,
  w: number,
  h: number,
  cur = '$'
) {
  ctx.save();
  if (tileId === 0) {
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#b91c1c';
    ctx.strokeStyle = '#180d08';
    ctx.lineWidth = 4;
    ctx.font = '900 88px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText('GO', 0, -24);
    ctx.fillText('GO', 0, -24);

    ctx.fillStyle = '#110c08';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillText(`COLLECT ${cur}200`, 0, 34);

    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(-72, 74);
    ctx.lineTo(-30, 52);
    ctx.lineTo(-30, 65);
    ctx.lineTo(68, 65);
    ctx.lineTo(68, 83);
    ctx.lineTo(-30, 83);
    ctx.lineTo(-30, 96);
    ctx.closePath();
    ctx.fill();
  } else if (tileId === 10) {
    const box = w * 0.63;
    ctx.fillStyle = '#df6f1a';
    ctx.fillRect(w / 2 - box, -h / 2, box, box);
    ctx.strokeStyle = '#140d08';
    ctx.lineWidth = 6;
    ctx.strokeRect(w / 2 - box, -h / 2, box, box);

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 8;
    for (let i = 1; i <= 4; i++) {
      const bx = w / 2 - box + (box / 5) * i;
      ctx.beginPath();
      ctx.moveTo(bx, -h / 2 + 12);
      ctx.lineTo(bx, -h / 2 + box - 12);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#140d08';
    ctx.lineWidth = 5;
    ctx.font = '900 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.strokeText('JAIL', w / 2 - box / 2, -h / 2 + box / 2 + 10);
    ctx.fillText('JAIL', w / 2 - box / 2, -h / 2 + box / 2 + 10);

    ctx.fillStyle = '#110c08';
    ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText('JUST VISITING', 0, h / 2 - 26);
  } else if (tileId === 20) {
    ctx.rotate((3 * Math.PI) / 4);
    ctx.fillStyle = '#14532d';
    ctx.font = '900 36px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('FREE', 0, -44);
    ctx.fillText('PARKING', 0, -4);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 48, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#14532d';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.fillText('★', 0, 56);
  } else if (tileId === 30) {
    ctx.rotate((-3 * Math.PI) / 4);
    ctx.fillStyle = '#991b1b';
    ctx.font = '900 38px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO TO', 0, -40);
    ctx.fillText('JAIL', 0, 2);
    ctx.fillStyle = '#1e3a5f';
    ctx.beginPath();
    ctx.moveTo(0, 24);
    ctx.lineTo(34, 36);
    ctx.lineTo(26, 72);
    ctx.lineTo(0, 86);
    ctx.lineTo(-26, 72);
    ctx.lineTo(-34, 36);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e6be58';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawMiniTrain(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#181e27';
  ctx.fillRect(-40, -18, 80, 34);
  ctx.fillRect(-34, -36, 22, 20);
  ctx.strokeStyle = '#dfb55c';
  ctx.lineWidth = 3;
  ctx.strokeRect(-40, -18, 80, 34);
  ctx.fillStyle = '#dfb55c';
  ctx.beginPath();
  ctx.arc(-22, 20, 11, 0, Math.PI * 2);
  ctx.arc(22, 20, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMiniUtility(ctx: CanvasRenderingContext2D, x: number, y: number, isElectric: boolean) {
  ctx.save();
  ctx.translate(x, y);
  if (isElectric) {
    ctx.fillStyle = '#eab308';
    ctx.strokeStyle = '#181108';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(8, -42);
    ctx.lineTo(-24, 6);
    ctx.lineTo(-3, 6);
    ctx.lineTo(-14, 44);
    ctx.lineTo(26, -6);
    ctx.lineTo(4, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = '#0c1f2e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.bezierCurveTo(32, 4, 30, 38, 0, 38);
    ctx.bezierCurveTo(-30, 38, -32, 4, 0, -40);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawMiniChest(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#166549';
  ctx.fillRect(-38, -24, 76, 50);
  ctx.strokeStyle = '#140d08';
  ctx.lineWidth = 4;
  ctx.strokeRect(-38, -24, 76, 50);
  ctx.strokeStyle = '#e5be62';
  ctx.lineWidth = 4;
  ctx.strokeRect(-32, -18, 64, 38);
  ctx.fillStyle = '#f5d06e';
  ctx.fillRect(-10, -5, 20, 16);
  ctx.restore();
}

function drawMiniTax(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#881337';
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(32, 0);
  ctx.lineTo(0, 34);
  ctx.lineTo(-32, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e5be62';
  ctx.lineWidth = 4;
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
  return lines.slice(0, 2);
}

/**
 * 4. Procedural Ivory & Ebony Dice Face Textures
 */
function buildDiceFaceTextures(
  mobile: boolean
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }[] {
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

  const s = mobile ? 128 : 256;
  const k = s / 256;

  return [1, 2, 3, 4, 5, 6].map((val) => {
    const [mapC, mCtx] = createCanvas(s, s);
    const [bumpC, bCtx] = createCanvas(s, s);

    const bg = mCtx.createRadialGradient(s * 0.45, s * 0.4, s * 0.06, s / 2, s / 2, s * 0.72);
    bg.addColorStop(0, '#fffcf5');
    bg.addColorStop(0.82, '#efe4ce');
    bg.addColorStop(1, '#d4c3a4');
    mCtx.fillStyle = bg;
    mCtx.fillRect(0, 0, s, s);

    mCtx.strokeStyle = 'rgba(182, 146, 82, 0.42)';
    mCtx.lineWidth = 8 * k;
    mCtx.strokeRect(10 * k, 10 * k, s - 20 * k, s - 20 * k);

    bCtx.fillStyle = '#ffffff';
    bCtx.fillRect(0, 0, s, s);

    const radius = (val === 1 ? 32 : 22) * k;
    for (const [px, py] of pipCoords[val]) {
      const cx = px * s;
      const cy = py * s;

      mCtx.beginPath();
      mCtx.arc(cx, cy, radius + 3 * k, 0, Math.PI * 2);
      mCtx.fillStyle = '#c59d4d';
      mCtx.fill();

      mCtx.beginPath();
      mCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      mCtx.fillStyle = val === 1 ? '#b91c1c' : '#110e0b';
      mCtx.fill();

      const bGrad = bCtx.createRadialGradient(cx, cy, 2 * k, cx, cy, radius + 2 * k);
      bGrad.addColorStop(0, '#222222');
      bGrad.addColorStop(0.75, '#444444');
      bGrad.addColorStop(1, '#ffffff');
      bCtx.beginPath();
      bCtx.arc(cx, cy, radius + 2 * k, 0, Math.PI * 2);
      bCtx.fillStyle = bGrad;
      bCtx.fill();
    }

    return {
      map: makeTexture(mapC, true, 1, mobile),
      bumpMap: makeTexture(bumpC, false, 1, mobile),
    };
  });
}

function buildCardBackTexture(
  title: string,
  primary: string,
  accent: string,
  symbol: string,
  mobile: boolean
): THREE.CanvasTexture {
  const w = mobile ? 256 : 512;
  const h = mobile ? 160 : 320;
  const k = w / 512;
  const [c, ctx] = createCanvas(w, h);
  ctx.scale(k, k);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 12;
  ctx.strokeRect(16, 16, 480, 288);
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 30, 452, 260);

  ctx.fillStyle = accent;
  ctx.font = '900 116px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, 256, 130);

  ctx.font = '900 32px Georgia, serif';
  ctx.fillText(title, 256, 242);

  return makeTexture(c, true, 1, mobile);
}

/**
 * Generates a crisp floating pill nameplate texture for a 3D player character.
 */
export function createPlayerBadgeTexture(
  name: string,
  color: string,
  isActive: boolean
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(384, 112);
  ctx.clearRect(0, 0, 384, 112);

  // Pill background
  const r = 34;
  const x = 14;
  const y = 10;
  const w = 356;
  const h = 68;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  // Downward pointer arrow
  ctx.lineTo(192 + 16, y + h);
  ctx.lineTo(192, y + h + 22);
  ctx.lineTo(192 - 16, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = isActive ? 'rgba(20, 36, 30, 0.96)' : 'rgba(10, 17, 15, 0.92)';
  ctx.fill();
  ctx.lineWidth = isActive ? 7 : 5;
  ctx.strokeStyle = isActive ? '#facc15' : color;
  ctx.stroke();

  // Player color dot
  ctx.beginPath();
  ctx.arc(54, y + h / 2, 14, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Crisp bold player name
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const trimmed = name.length > 12 ? name.slice(0, 11) + '…' : name;
  ctx.fillText(trimmed, 82, y + h / 2 + 1, w - 102);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp floating 3D emote speech bubble texture for a character token.
 */
export function createEmoteBubbleTexture(emote: string): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(160, 160);
  ctx.clearRect(0, 0, 160, 160);

  // Soft golden speech bubble circle + pointer tail
  ctx.beginPath();
  ctx.arc(80, 68, 56, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 24, 20, 0.94)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#f5cb6e';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(66, 120);
  ctx.lineTo(80, 146);
  ctx.lineTo(94, 120);
  ctx.closePath();
  ctx.fillStyle = '#f5cb6e';
  ctx.fill();

  ctx.font = '68px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emote, 80, 72);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-contrast floating 3D cash delta banner (+$200 / -$450).
 */
export function createCashPopupTexture(
  text: string,
  positive: boolean,
  subtitle?: string
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(384, 128);
  ctx.clearRect(0, 0, 384, 128);

  const x = 16;
  const y = 16;
  const w = 352;
  const h = 96;
  const r = 32;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = positive ? 'rgba(6, 78, 59, 0.95)' : 'rgba(127, 29, 29, 0.95)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = positive ? '#34d399' : '#fb7185';
  ctx.stroke();

  ctx.fillStyle = positive ? '#ecfdf5' : '#fff1f2';
  ctx.font = subtitle
    ? '900 42px system-ui, -apple-system, "Segoe UI", sans-serif'
    : '900 48px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 192, subtitle ? 52 : 64, w - 28);

  if (subtitle) {
    ctx.fillStyle = positive ? '#a7f3d0' : '#fecdd3';
    ctx.font = '800 22px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillText(subtitle.toUpperCase(), 192, 92, w - 32);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the front face texture for the 3D animated Chance / Community Chest card showcase.
 */
export function createCardFaceTexture(
  deck: 'chance' | 'community_chest',
  title: string,
  description: string
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 320);

  // Warm parchment card face
  const grad = ctx.createLinearGradient(0, 0, 512, 320);
  grad.addColorStop(0, '#fdf6e4');
  grad.addColorStop(1, '#eee0bf');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  const accent = deck === 'chance' ? '#b45309' : '#0f766e';
  const badge = deck === 'chance' ? 'CHANCE' : 'COMMUNITY CHEST';

  // Double gilded ornamental border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 484, 292);
  ctx.strokeStyle = '#c89b3c';
  ctx.lineWidth = 3;
  ctx.strokeRect(26, 26, 460, 268);

  // Header ribbon
  ctx.fillStyle = accent;
  ctx.fillRect(36, 36, 440, 46);
  ctx.fillStyle = '#fffbeb';
  ctx.font = '900 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge, 256, 60);

  // Card Title
  ctx.fillStyle = '#18110b';
  ctx.font = '900 30px Georgia, serif';
  ctx.fillText(title, 256, 124, 430);

  // Wrapped description lines
  ctx.fillStyle = '#33261b';
  ctx.font = '700 22px system-ui, -apple-system, "Segoe UI", sans-serif';
  const words = description.split(' ');
  const lines: string[] = [];
  let curr = '';
  for (const w of words) {
    if ((curr + ' ' + w).trim().length <= 32) {
      curr = (curr + ' ' + w).trim();
    } else {
      if (curr) lines.push(curr);
      curr = w;
    }
  }
  if (curr) lines.push(curr);
  lines.slice(0, 4).forEach((line, i) => {
    ctx.fillText(line, 256, 174 + i * 30, 424);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 5. Procedural Golden Speed Die Face Textures: [1, 2, 3, MR_MONOPOLY, MR_MONOPOLY, BUS]
 */
function buildSpeedDiceTextures(mobile: boolean): THREE.CanvasTexture[] {
  const s = mobile ? 128 : 256;
  const k = s / 256;
  const faces: Array<'1' | '2' | '3' | 'MR' | 'MR2' | 'BUS'> = ['1', '2', '3', 'MR', 'MR2', 'BUS'];

  return faces.map((face) => {
    const [c, ctx] = createCanvas(s, s);
    const grad = ctx.createRadialGradient(s * 0.42, s * 0.38, s * 0.06, s / 2, s / 2, s * 0.72);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.7, '#eab308');
    grad.addColorStop(1, '#a16207');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 10 * k;
    ctx.strokeRect(8 * k, 8 * k, s - 16 * k, s - 16 * k);

    ctx.fillStyle = '#1c1208';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (face === '1' || face === '2' || face === '3') {
      ctx.font = `900 ${Math.round(132 * k)}px Georgia, serif`;
      ctx.fillText(face, s / 2, s / 2 + 4 * k);
    } else if (face === 'BUS') {
      // Bold Express Bus icon + label
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(46 * k, 64 * k, 164 * k, 88 * k);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(62 * k, 78 * k, 56 * k, 36 * k);
      ctx.fillRect(130 * k, 78 * k, 64 * k, 36 * k);
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(82 * k, 158 * k, 18 * k, 0, Math.PI * 2);
      ctx.arc(174 * k, 158 * k, 18 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c1208';
      ctx.font = `900 ${Math.round(34 * k)}px system-ui, sans-serif`;
      ctx.fillText('BUS', s / 2, 212 * k);
    } else {
      // Top Hat Tycoon icon + label
      ctx.fillStyle = '#18181b';
      ctx.fillRect(54 * k, 134 * k, 148 * k, 20 * k);
      ctx.fillRect(82 * k, 58 * k, 92 * k, 78 * k);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(82 * k, 114 * k, 92 * k, 18 * k);
      ctx.fillStyle = '#1c1208';
      ctx.font = `900 ${Math.round(28 * k)}px system-ui, sans-serif`;
      ctx.fillText('TYCOON', s / 2, 204 * k);
    }

    return makeTexture(c, true, 1, mobile);
  });
}

export function resetBoardTextureBundle() {
  if (!cachedBundle) return;
  cachedBundle.board.map.dispose();
  cachedBundle.board.roughnessMap?.dispose();
  cachedBundle.board.normalMap?.dispose();
  cachedBundle.mahogany.map.dispose();
  cachedBundle.mahogany.roughnessMap?.dispose();
  cachedBundle.mahogany.normalMap?.dispose();
  cachedBundle.parlorWalnut.dispose();
  cachedBundle.brushedMetal.roughnessMap.dispose();
  cachedBundle.brushedMetal.normalMap.dispose();
  for (const df of cachedBundle.diceFaces) {
    df.map.dispose();
    df.bumpMap.dispose();
  }
  for (const sf of cachedBundle.speedDiceFaces) {
    sf.dispose();
  }
  cachedBundle.chanceCardBack.dispose();
  cachedBundle.chestCardBack.dispose();
  cachedBundle = null;
}

export function getBoardTextureBundle(themeId: MapThemeId = 'metropolis'): BoardTextureBundle {
  if (cachedBundle && cachedBundle.themeId === themeId) return cachedBundle;
  if (cachedBundle) resetBoardTextureBundle();

  const mobile = detectMobileDevice();
  const theme = getClientTheme(themeId);
  cachedBundle = {
    themeId,
    isMobile: mobile,
    board: buildBoardPBR(mobile, theme),
    mahogany: buildMahoganyPBR(mobile, theme),
    parlorWalnut: buildParlorWalnutTexture(mobile, theme),
    brushedMetal: buildBrushedMetalMaps(mobile),
    diceFaces: buildDiceFaceTextures(mobile),
    speedDiceFaces: buildSpeedDiceTextures(mobile),
    chanceCardBack: buildCardBackTexture('CHANCE', '#9a5412', '#f7d37e', '?', mobile),
    chestCardBack: buildCardBackTexture('COMMUNITY CHEST', '#134e3e', '#d8b464', '❖', mobile),
  };

  return cachedBundle;
}
