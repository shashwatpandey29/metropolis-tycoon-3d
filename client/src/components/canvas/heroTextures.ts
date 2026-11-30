import * as THREE from 'three';

export interface HeroTexturePack {
  spiderMask: THREE.CanvasTexture;
  ironMask: THREE.CanvasTexture;
  batmanCowl: THREE.CanvasTexture;
  capShield: THREE.CanvasTexture;
  thorHammer: THREE.CanvasTexture;
  hulkFace: THREE.CanvasTexture;
  pantherMask: THREE.CanvasTexture;
  wonderShield: THREE.CanvasTexture;
}

let cachedHeroTextures: HeroTexturePack | null = null;

function makeCanvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * 1. Spider-Man Mask (Equirectangular sphere map: front face centered at u=0.5, v=0.5)
 */
function buildSpiderMaskTexture(): THREE.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#ff3333');
    grad.addColorStop(0.55, '#dc2626');
    grad.addColorStop(1, '#991b1b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Crisp black radial & concentric spider web centered on the nose bridge (256, 134)
    const cx = 256;
    const cy = 134;
    ctx.strokeStyle = '#111113';
    ctx.lineWidth = 3.2;

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 320, cy + Math.sin(a) * 200);
      ctx.stroke();
    }

    for (const r of [34, 68, 108, 154, 206]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.28, r * 0.85, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Iconic large curved black-rimmed expressive white Spider-Man eye lenses
    const drawLens = (side: -1 | 1) => {
      ctx.save();
      ctx.translate(cx + side * 44, 114);
      ctx.scale(side, 1);
      ctx.beginPath();
      ctx.moveTo(-26, 20);
      ctx.quadraticCurveTo(-8, -22, 42, -26);
      ctx.quadraticCurveTo(46, 18, -4, 30);
      ctx.closePath();
      ctx.fillStyle = '#09090b';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(-16, 14);
      ctx.quadraticCurveTo(-2, -13, 31, -16);
      ctx.quadraticCurveTo(33, 12, -2, 21);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    };
    drawLens(-1);
    drawLens(1);
  });
}

/**
 * 2. Iron Man Mark 85 Helmet Texture (Crimson armor + sculpted brushed-gold faceplate + cyan eyes)
 */
function buildIronMaskTexture(): THREE.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx) => {
    // Crimson metallic helmet shell
    const redG = ctx.createLinearGradient(0, 0, 0, 256);
    redG.addColorStop(0, '#ef4444');
    redG.addColorStop(0.5, '#b91c1c');
    redG.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = redG;
    ctx.fillRect(0, 0, 512, 256);

    // Subtle armor panel lines on sides/back
    ctx.strokeStyle = 'rgba(40, 8, 8, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(40, 48, 120, 150);
    ctx.strokeRect(352, 48, 120, 150);

    // Iconic Sculpted Brushed-Gold Faceplate centered at x=256
    const goldG = ctx.createLinearGradient(180, 40, 330, 220);
    goldG.addColorStop(0, '#fef08a');
    goldG.addColorStop(0.45, '#f59e0b');
    goldG.addColorStop(1, '#b45309');

    ctx.fillStyle = goldG;
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(192, 44);
    ctx.lineTo(234, 44);
    ctx.lineTo(244, 72);
    ctx.lineTo(268, 72);
    ctx.lineTo(278, 44);
    ctx.lineTo(320, 44);
    ctx.lineTo(342, 118);
    ctx.lineTo(318, 198);
    ctx.lineTo(294, 226);
    ctx.lineTo(218, 226);
    ctx.lineTo(194, 198);
    ctx.lineTo(170, 118);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crimson cheek indent plates
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.moveTo(174, 138);
    ctx.lineTo(210, 154);
    ctx.lineTo(205, 196);
    ctx.lineTo(182, 178);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(338, 138);
    ctx.lineTo(302, 154);
    ctx.lineTo(307, 196);
    ctx.lineTo(330, 178);
    ctx.closePath();
    ctx.fill();

    // Jaw slit line
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(222, 188);
    ctx.lineTo(290, 188);
    ctx.stroke();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(232, 194, 48, 12);

    // Glowing Electric-Cyan Eye Slits
    ctx.fillStyle = '#e0f2fe';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(190, 114);
    ctx.lineTo(244, 122);
    ctx.lineTo(240, 136);
    ctx.lineTo(196, 132);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(322, 114);
    ctx.lineTo(268, 122);
    ctx.lineTo(272, 136);
    ctx.lineTo(316, 132);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  });
}

/**
 * 3. Batman Cowl Texture (Sleek dark armor cowl + jaw cutout + fierce glowing white eyes)
 */
function buildBatmanCowlTexture(): THREE.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx) => {
    const cowlG = ctx.createLinearGradient(0, 0, 0, 256);
    cowlG.addColorStop(0, '#334155');
    cowlG.addColorStop(0.5, '#111827');
    cowlG.addColorStop(1, '#09090b');
    ctx.fillStyle = cowlG;
    ctx.fillRect(0, 0, 512, 256);

    // Brow contour lines
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(186, 102);
    ctx.lineTo(256, 124);
    ctx.lineTo(326, 102);
    ctx.stroke();

    // Sculpted Jaw / Mouth Cutout
    ctx.fillStyle = '#f2c7a0';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(206, 162);
    ctx.lineTo(234, 152);
    ctx.lineTo(256, 160);
    ctx.lineTo(278, 152);
    ctx.lineTo(306, 162);
    ctx.lineTo(294, 224);
    ctx.quadraticCurveTo(256, 238, 218, 224);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Resolute grim mouth
    ctx.strokeStyle = '#7c4a2d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(230, 190);
    ctx.lineTo(282, 190);
    ctx.stroke();

    // Fierce glowing angled white Batman eye lenses
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#e2e8f0';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(192, 114);
    ctx.lineTo(244, 126);
    ctx.lineTo(236, 140);
    ctx.lineTo(198, 132);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(320, 114);
    ctx.lineTo(268, 126);
    ctx.lineTo(276, 140);
    ctx.lineTo(314, 132);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  });
}

/**
 * 4. Captain America Brushed-Metal Vibranium Shield (512x512 crisp concentric rings + 5-pointed star)
 */
function buildCapShieldTexture(): THREE.CanvasTexture {
  return makeCanvasTex(512, 512, (ctx) => {
    const cx = 256;
    const cy = 256;

    // Outer Red
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, 512, 512);

    // White Ring
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(cx, cy, 202, 0, Math.PI * 2);
    ctx.fill();

    // Inner Red Ring
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(cx, cy, 150, 0, Math.PI * 2);
    ctx.fill();

    // Royal Blue Center Disc
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(cx, cy, 98, 0, Math.PI * 2);
    ctx.fill();

    // Crisp Concentric Ring Seams & Brushed Metallic Sheen
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.lineWidth = 3;
    for (const r of [250, 202, 150, 98]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp 5-Pointed Silver-White Star
    drawFivePointStar(ctx, cx, cy, 88, 35);
    const starG = ctx.createLinearGradient(cx - 70, cy - 70, cx + 70, cy + 70);
    starG.addColorStop(0, '#ffffff');
    starG.addColorStop(0.55, '#e2e8f0');
    starG.addColorStop(1, '#94a3b8');
    ctx.fillStyle = starG;
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Subtle radial spun-metal sheen
    const sheen = ctx.createRadialGradient(cx - 75, cy - 75, 10, cx, cy, 260);
    sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
    sheen.addColorStop(0.6, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 512);
  });
}

/**
 * 5. Thor Mjölnir Uru Metal Rune & Lightning Crack Texture
 */
function buildThorHammerTexture(): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#e2e8f0');
    g.addColorStop(0.5, '#94a3b8');
    g.addColorStop(1, '#475569');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Nordic hammered border frame
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 28, 200, 200);

    // Glowing Asgardian storm rune & electric cracks
    ctx.strokeStyle = '#38bdf8';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(128, 52);
    ctx.lineTo(96, 128);
    ctx.lineTo(136, 128);
    ctx.lineTo(110, 204);
    ctx.lineTo(166, 112);
    ctx.lineTo(128, 112);
    ctx.closePath();
    ctx.fillStyle = '#bae6fd';
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
  });
}

/**
 * 6. Roaring Hulk Face Texture (Vivid Gamma Green + Furrowed Brow + Gritted White Teeth)
 */
function buildHulkFaceTexture(): THREE.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#4ade80');
    g.addColorStop(0.55, '#22c55e');
    g.addColorStop(1, '#15803d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    // Wild spiky black hair cap across top
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(512, 0);
    ctx.lineTo(512, 86);
    for (let x = 512; x >= 0; x -= 32) {
      ctx.lineTo(x - 16, x % 64 === 0 ? 54 : 96);
    }
    ctx.closePath();
    ctx.fill();

    // Heavy angry furrowed brow
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(190, 108);
    ctx.lineTo(246, 126);
    ctx.moveTo(322, 108);
    ctx.lineTo(266, 126);
    ctx.stroke();

    // Intense glowing eyes
    for (const ex of [220, 292]) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ex - 18, 124, 36, 16);
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(ex, 132, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wide roaring mouth with gritted white teeth
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(204, 174, 104, 38, 10);
    ctx.fill();
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(204, 193);
    ctx.lineTo(308, 193);
    for (const tx of [224, 244, 268, 288]) {
      ctx.moveTo(tx, 174);
      ctx.lineTo(tx, 212);
    }
    ctx.stroke();
  });
}

/**
 * 7. Black Panther Wakandan Vibranium Helmet Texture (Obsidian weave + glowing purple tribal lines)
 */
function buildPantherMaskTexture(): THREE.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx) => {
    ctx.fillStyle = '#141418';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle hexagonal/diagonal carbon vibranium weave
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 2;
    for (let x = -256; x < 768; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 256, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 256, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }

    // Glowing Royal-Purple Vibranium Kinetic Tribal Lines
    ctx.strokeStyle = '#c084fc';
    ctx.shadowColor = '#a855f7';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(256, 48);
    ctx.lineTo(256, 114);
    ctx.moveTo(222, 74);
    ctx.lineTo(246, 102);
    ctx.moveTo(290, 74);
    ctx.lineTo(266, 102);
    ctx.moveTo(186, 154);
    ctx.lineTo(232, 174);
    ctx.moveTo(326, 154);
    ctx.lineTo(280, 174);
    ctx.moveTo(224, 200);
    ctx.lineTo(256, 214);
    ctx.lineTo(288, 200);
    ctx.stroke();

    // Fierce Silver-Violet Panther Eye Slits
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(192, 112);
    ctx.lineTo(244, 126);
    ctx.lineTo(236, 140);
    ctx.lineTo(196, 128);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(320, 112);
    ctx.lineTo(268, 126);
    ctx.lineTo(276, 140);
    ctx.lineTo(316, 128);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  });
}

/**
 * 8. Wonder Woman Amazonian Shield Texture (Crimson & Royal Blue + Golden Tiara Star + Winged WW Emblem)
 */
function buildWonderShieldTexture(): THREE.CanvasTexture {
  return makeCanvasTex(512, 512, (ctx) => {
    const cx = 256;
    const cy = 256;

    // Gold outer rim
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, 512, 512);

    // Crimson top half + Royal Blue bottom half
    ctx.fillStyle = '#be123c';
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI);
    ctx.fill();

    // Decorative gold inner ring
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 210, 0, Math.PI * 2);
    ctx.stroke();

    // Golden V-Tiara + Bright Red 5-Pointed Star
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(116, 198);
    ctx.lineTo(256, 108);
    ctx.lineTo(396, 198);
    ctx.lineTo(364, 232);
    ctx.lineTo(256, 166);
    ctx.lineTo(148, 232);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    drawFivePointStar(ctx, cx, 162, 34, 14);
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    // Iconic Stacked Golden Winged WW Eagle Crest
    const drawW = (yTop: number, scaleX: number) => {
      ctx.save();
      ctx.translate(cx, yTop);
      ctx.scale(scaleX, 1);
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-155, 0);
      ctx.lineTo(-84, 78);
      ctx.lineTo(-34, 30);
      ctx.lineTo(0, 76);
      ctx.lineTo(34, 30);
      ctx.lineTo(84, 78);
      ctx.lineTo(155, 0);
      ctx.lineTo(106, 0);
      ctx.lineTo(74, 38);
      ctx.lineTo(34, -6);
      ctx.lineTo(0, 36);
      ctx.lineTo(-34, -6);
      ctx.lineTo(-74, 38);
      ctx.lineTo(-106, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    drawW(268, 1);
    drawW(340, 0.84);
  });
}

export function resetHeroTexturePack() {
  if (!cachedHeroTextures) return;
  for (const tex of Object.values(cachedHeroTextures)) {
    tex.dispose();
  }
  cachedHeroTextures = null;
}

export function getHeroTexturePack(): HeroTexturePack {
  if (cachedHeroTextures) return cachedHeroTextures;
  cachedHeroTextures = {
    spiderMask: buildSpiderMaskTexture(),
    ironMask: buildIronMaskTexture(),
    batmanCowl: buildBatmanCowlTexture(),
    capShield: buildCapShieldTexture(),
    thorHammer: buildThorHammerTexture(),
    hulkFace: buildHulkFaceTexture(),
    pantherMask: buildPantherMaskTexture(),
    wonderShield: buildWonderShieldTexture(),
  };
  return cachedHeroTextures;
}
