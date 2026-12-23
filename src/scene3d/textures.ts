import * as THREE from 'three';
import {
  GREEN_ZONES,
  NORTH_GATE,
  PARKING_ZONES,
  ROW_LANE_Z,
  SPATIAL_BUILDINGS,
  WORLD_DEPTH,
  WORLD_WIDTH,
} from '../data/spatialLayout';

/**
 * Deterministic PRNG (Mulberry32) so all procedural textures, foliage,
 * solar panels, and dusk room lights remain consistent across reloads.
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TextureBundle {
  /** Neutral-light roof tile albedo (tinted per instance for grey tile / crimson tile / white model / planning color) */
  tileNeutralColor: THREE.CanvasTexture;
  /** High-relief Jiangnan roof tile bump map (vertical ribs + horizontal overlapping courses) */
  tileBump: THREE.CanvasTexture;
  /** Dedicated dark Jiangnan small grey-tile albedo (for guardhouse, awnings & custom landmarks) */
  greyTileColor: THREE.CanvasTexture;
  /** Dedicated Jiangnan muted crimson clay-tile albedo (for 320 Service Center landmark) */
  redTileColor: THREE.CanvasTexture;
  /** Warm museum white-model tile albedo (for 320 landmark when dimmed) */
  whiteModelTileColor: THREE.CanvasTexture;
  /** Warm Jiangnan stucco / stone-paint wall albedo with subtle plinth & floor bands */
  wallNeutralColor: THREE.CanvasTexture;
  /** Fine plaster stucco bump map */
  wallBump: THREE.CanvasTexture;
  /** Crisp warm ivory architectural white-model wall albedo */
  whiteModelWallColor: THREE.CanvasTexture;
  /** Daytime sky-reflective residential window pane texture */
  windowDayColor: THREE.CanvasTexture;
  /** Dusk warm domestic interior lit window texture */
  windowDuskColor: THREE.CanvasTexture;
  /** Yangzhong Road ground-floor neighborhood shopfront albedo */
  shopfrontColor: THREE.CanvasTexture;
  /** Yangzhong Road ground-floor shopfront dusk emissive map */
  shopfrontEmissive: THREE.CanvasTexture;
  /** 4096x2128 realistic ground base map covering roads, lanes, yards, parking, furrows, embankments */
  groundMap: THREE.CanvasTexture;
  /** Subtle ground surface roughness/grain bump map */
  groundBump: THREE.CanvasTexture;
  /** North Gate Community Service Station horizontal Su-style civic plaque */
  serviceCenterHorizontalSign: THREE.CanvasTexture;
  /** North Gate Community Service Station vertical side plaque */
  serviceCenterVerticalSign: THREE.CanvasTexture;
  /** North Gate Community Service Station secondary vertical plaque (新时代文明实践点) */
  serviceCenterPracticeSign: THREE.CanvasTexture;
  /** Community governance bulletin board texture */
  bulletinBoardTexture: THREE.CanvasTexture;
  /** Ludang Rd bus stop shelter sign texture */
  busStopSignTexture: THREE.CanvasTexture;
  /** North Gate Jiangnan feature wall calligraphy texture */
  northGateWallTexture: THREE.CanvasTexture;
  /** Soft warm radial glow sprite for dusk streetlamps */
  lampGlowTexture: THREE.CanvasTexture;
  /** Soft ground pool glow for dusk streetlamps */
  lampPoolTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for procedural texture.');
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
    wrapClamp?: boolean;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  const wrap = options.wrapClamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  if (options.repeatX !== undefined || options.repeatY !== undefined) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = options.anisotropy ?? 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates paired Jiangnan pitched roof tile textures:
 * - Neutral light tile albedo (ideal for InstancedMesh instanceColor multiplication)
 * - Dedicated grey-tile & crimson-tile & white-model albedos
 * - Deep-relief height bump map with vertical ribs (瓦垄) & stepped horizontal tile courses
 */
function createRoofTileTextures(anisotropy: number): {
  tileNeutralColor: THREE.CanvasTexture;
  tileBump: THREE.CanvasTexture;
  greyTileColor: THREE.CanvasTexture;
  redTileColor: THREE.CanvasTexture;
  whiteModelTileColor: THREE.CanvasTexture;
} {
  const size = 512;
  const cols = 20;
  const rows = 14;
  const cellW = size / cols;
  const cellH = size / rows;

  const drawTileSet = (
    baseRgb: [number, number, number],
    ribShadow: number,
    courseShadow: number,
    variance: number,
    seed: number,
  ): HTMLCanvasElement => {
    const { canvas, ctx } = makeCanvas(size, size);
    const rng = createRng(seed);
    ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
    ctx.fillRect(0, 0, size, size);

    for (let r = 0; r < rows; r++) {
      const y = r * cellH;
      for (let c = 0; c < cols; c++) {
        const x = c * cellW;
        const delta = (rng() - 0.5) * variance;
        const cr = Math.max(0, Math.min(255, Math.round(baseRgb[0] + delta)));
        const cg = Math.max(0, Math.min(255, Math.round(baseRgb[1] + delta * 0.92)));
        const cb = Math.max(0, Math.min(255, Math.round(baseRgb[2] + delta * 0.88)));

        // Cylindrical tile cross-section shading (concave valley + raised cap rib)
        const gradX = ctx.createLinearGradient(x, 0, x + cellW, 0);
        gradX.addColorStop(0.0, `rgba(18, 18, 22, ${ribShadow})`);
        gradX.addColorStop(0.18, `rgb(${Math.min(255, cr + 14)},${Math.min(255, cg + 14)},${Math.min(255, cb + 14)})`);
        gradX.addColorStop(0.32, `rgb(${cr},${cg},${cb})`);
        gradX.addColorStop(0.74, `rgb(${Math.max(0, cr - 10)},${Math.max(0, cg - 10)},${Math.max(0, cb - 9)})`);
        gradX.addColorStop(0.92, `rgb(${Math.min(255, cr + 16)},${Math.min(255, cg + 15)},${Math.min(255, cb + 15)})`);
        gradX.addColorStop(1.0, `rgba(12, 12, 16, ${ribShadow * 0.95})`);

        ctx.fillStyle = gradX;
        ctx.fillRect(x, y, cellW + 0.5, cellH + 0.5);

        // Subtle weathering speck inside tile
        if (rng() > 0.6) {
          ctx.fillStyle = `rgba(255,250,242,${0.03 + rng() * 0.04})`;
          ctx.fillRect(x + cellW * 0.25, y + cellH * 0.2, cellW * 0.5, cellH * 0.45);
        }
      }

      // Horizontal overlapping tile course lip + drop shadow
      const gradY = ctx.createLinearGradient(0, y, 0, y + cellH);
      gradY.addColorStop(0.0, `rgba(12, 14, 18, ${courseShadow})`);
      gradY.addColorStop(0.16, 'rgba(0, 0, 0, 0)');
      gradY.addColorStop(0.84, 'rgba(255, 252, 245, 0.05)');
      gradY.addColorStop(0.95, `rgba(255, 255, 255, ${courseShadow * 0.3})`);
      gradY.addColorStop(1.0, `rgba(10, 12, 16, ${courseShadow * 0.85})`);
      ctx.fillStyle = gradY;
      ctx.fillRect(0, y, size, cellH);
    }

    return canvas;
  };

  // Bump map (grayscale heightfield)
  const { canvas: bumpCanvas, ctx: bctx } = makeCanvas(size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const gx = bctx.createLinearGradient(x, 0, x + cellW, 0);
      gx.addColorStop(0.0, '#2a2a2a');
      gx.addColorStop(0.16, '#e6e6e6');
      gx.addColorStop(0.32, '#9a9a9a');
      gx.addColorStop(0.55, '#686868');
      gx.addColorStop(0.84, '#d8d8d8');
      gx.addColorStop(1.0, '#2a2a2a');
      bctx.fillStyle = gx;
      bctx.fillRect(x, y, cellW + 0.5, cellH + 0.5);
    }
    const gy = bctx.createLinearGradient(0, y, 0, y + cellH);
    gy.addColorStop(0.0, 'rgba(10,10,10,0.72)');
    gy.addColorStop(0.18, 'rgba(128,128,128,0)');
    gy.addColorStop(0.85, 'rgba(255,255,255,0.28)');
    gy.addColorStop(1.0, 'rgba(0,0,0,0.65)');
    bctx.fillStyle = gy;
    bctx.fillRect(0, y, size, cellH);
  }

  const neutralCanvas = drawTileSet([226, 224, 220], 0.34, 0.28, 22, 101);
  const greyCanvas = drawTileSet([78, 84, 92], 0.44, 0.36, 18, 202);
  const redCanvas = drawTileSet([136, 74, 72], 0.42, 0.34, 22, 303);
  const whiteCanvas = drawTileSet([225, 220, 210], 0.16, 0.15, 8, 404);

  return {
    tileNeutralColor: finalizeTexture(neutralCanvas, { srgb: true, anisotropy }),
    tileBump: finalizeTexture(bumpCanvas, { srgb: false, anisotropy }),
    greyTileColor: finalizeTexture(greyCanvas, { srgb: true, anisotropy }),
    redTileColor: finalizeTexture(redCanvas, { srgb: true, anisotropy }),
    whiteModelTileColor: finalizeTexture(whiteCanvas, { srgb: true, anisotropy }),
  };
}

/**
 * Generates Jiangnan warm white plaster / fine stone-paint wall textures.
 */
function createWallTextures(anisotropy: number): {
  wallNeutralColor: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  whiteModelWallColor: THREE.CanvasTexture;
} {
  const size = 512;
  const rng = createRng(505);

  const { canvas: wallCanvas, ctx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bctx } = makeCanvas(size, size);

  // Subtle vertical weathering gradient (brighter upper floors, gently grounded lower floor)
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0.0, '#fbfaf6');
  bg.addColorStop(0.65, '#f4f1e9');
  bg.addColorStop(0.91, '#ebe7dc');
  bg.addColorStop(1.0, '#e3dfd3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Fine stone-paint / stucco mineral grain
  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 2.2;
    const light = rng() > 0.5;
    ctx.fillStyle = light ? 'rgba(255,254,250,0.16)' : 'rgba(155,148,136,0.09)';
    ctx.fillRect(x, y, s, s);
    bctx.fillStyle = light ? 'rgba(180,180,180,0.22)' : 'rgba(92,92,92,0.22)';
    bctx.fillRect(x, y, s, s);
  }

  // Subtle ashlar stone-paint panel lines (真石漆分格缝)
  ctx.strokeStyle = 'rgba(145, 140, 130, 0.16)';
  ctx.lineWidth = 1;
  bctx.strokeStyle = 'rgba(55, 55, 55, 0.35)';
  bctx.lineWidth = 1.5;
  for (let y = 32; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(size, y);
    bctx.stroke();
  }

  // Delicate 3-story architectural stringcourse bands (1F/2F and 2F/3F)
  for (const frac of [0.33, 0.66]) {
    const y = Math.round(size * frac);
    ctx.fillStyle = 'rgba(195, 190, 180, 0.42)';
    ctx.fillRect(0, y - 4, size, 8);
    ctx.fillStyle = 'rgba(120, 116, 108, 0.22)';
    ctx.fillRect(0, y + 4, size, 3);
  }

  // Bluestone wainscot / base plinth strip at bottom 7%
  const plinthY = Math.round(size * 0.925);
  ctx.fillStyle = '#9ea2a4';
  ctx.fillRect(0, plinthY, size, size - plinthY);
  ctx.fillStyle = 'rgba(72, 76, 80, 0.32)';
  ctx.fillRect(0, plinthY, size, 3);

  // Subtle architectural white-model wall texture (clean warm ivory maquette)
  const { canvas: whiteCanvas, ctx: wctx } = makeCanvas(256, 256);
  wctx.fillStyle = '#eeeae2';
  wctx.fillRect(0, 0, 256, 256);
  wctx.fillStyle = 'rgba(160, 152, 138, 0.16)';
  wctx.fillRect(0, Math.round(256 * 0.33), 256, 2);
  wctx.fillRect(0, Math.round(256 * 0.66), 256, 2);
  wctx.fillStyle = '#dfd9cd';
  wctx.fillRect(0, Math.round(256 * 0.93), 256, 18);

  return {
    wallNeutralColor: finalizeTexture(wallCanvas, { srgb: true, anisotropy }),
    wallBump: finalizeTexture(bumpCanvas, { srgb: false, anisotropy }),
    whiteModelWallColor: finalizeTexture(whiteCanvas, { srgb: true, anisotropy }),
  };
}

/**
 * Generates residential window textures (daytime sky-reflective panes & dusk warm interior glow).
 */
function createWindowTextures(anisotropy: number): {
  windowDayColor: THREE.CanvasTexture;
  windowDuskColor: THREE.CanvasTexture;
} {
  const size = 256;

  // Daytime window pane (dark bronze/grey frame + multi-pane sky-reflective glass + subtle curtain)
  const { canvas: dayCanvas, ctx: dctx } = makeCanvas(size, size);
  dctx.fillStyle = '#3a4249';
  dctx.fillRect(0, 0, size, size);

  const pad = 14;
  const gx = dctx.createLinearGradient(pad, pad, size - pad, size - pad);
  gx.addColorStop(0.0, '#7c9db5');
  gx.addColorStop(0.38, '#5b7c95');
  gx.addColorStop(0.72, '#3d586e');
  gx.addColorStop(1.0, '#2e4557');
  dctx.fillStyle = gx;
  dctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Subtle diagonal sky reflection highlight
  dctx.fillStyle = 'rgba(232, 244, 252, 0.24)';
  dctx.beginPath();
  dctx.moveTo(pad + 10, pad);
  dctx.lineTo(pad + 88, pad);
  dctx.lineTo(pad + 22, size - pad);
  dctx.lineTo(pad, size - pad);
  dctx.closePath();
  dctx.fill();

  // Subtle warm interior sheer curtain along edges
  dctx.fillStyle = 'rgba(232, 224, 210, 0.16)';
  dctx.fillRect(pad, pad, 26, size - pad * 2);
  dctx.fillRect(size - pad - 24, pad, 24, size - pad * 2);

  // Mullions (window sash dividers)
  dctx.fillStyle = '#384047';
  dctx.fillRect(size / 2 - 5, pad, 10, size - pad * 2);
  dctx.fillRect(pad, size * 0.34, size - pad * 2, 8);

  // Inner bright highlight rim
  dctx.strokeStyle = 'rgba(215, 225, 232, 0.32)';
  dctx.lineWidth = 2;
  dctx.strokeRect(pad + 2, pad + 2, size - pad * 2 - 4, size - pad * 2 - 4);

  // Dusk lit window pane (warm inviting domestic interior glow with curtain silhouette)
  const { canvas: duskCanvas, ctx: nctx } = makeCanvas(size, size);
  nctx.fillStyle = '#2d2926';
  nctx.fillRect(0, 0, size, size);

  const ng = nctx.createRadialGradient(
    size * 0.5,
    size * 0.44,
    12,
    size * 0.5,
    size * 0.5,
    size * 0.62,
  );
  ng.addColorStop(0.0, '#fff2cc');
  ng.addColorStop(0.42, '#ffd480');
  ng.addColorStop(0.82, '#e69f48');
  ng.addColorStop(1.0, '#b56e2b');
  nctx.fillStyle = ng;
  nctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Soft warm curtain folds on sides
  nctx.fillStyle = 'rgba(130, 74, 34, 0.25)';
  nctx.fillRect(pad, pad, 30, size - pad * 2);
  nctx.fillRect(size - pad - 28, pad, 28, size - pad * 2);

  // Dark mullions over lit interior
  nctx.fillStyle = '#342c28';
  nctx.fillRect(size / 2 - 5, pad, 10, size - pad * 2);
  nctx.fillRect(pad, size * 0.34, size - pad * 2, 8);

  return {
    windowDayColor: finalizeTexture(dayCanvas, { srgb: true, anisotropy, wrapClamp: true }),
    windowDuskColor: finalizeTexture(duskCanvas, { srgb: true, anisotropy, wrapClamp: true }),
  };
}

/**
 * Generates bespoke ground-floor shopfront textures for multi-map verified commercial buildings.
 * Supports 1, 2, or 3 distinct shops sharing the same ground-floor facade (合栋多铺),
 * each with its own colored fascia signboard, masonry dividing pier, glass windows & entry door.
 */
export function createCustomShopfrontTextures(
  units: Array<{ signText: string; fasciaHex: string }>,
  anisotropy: number,
): {
  shopfrontColor: THREE.CanvasTexture;
  shopfrontEmissive: THREE.CanvasTexture;
} {
  const safeUnits = units.length > 0 ? units.slice(0, 3) : [{ signText: '', fasciaHex: '#3c544e' }];
  const count = safeUnits.length;
  const w = count === 3 ? 960 : count === 2 ? 768 : 640;
  const h = 256;
  const { canvas: c, ctx } = makeCanvas(w, h);
  const { canvas: ec, ctx: ectx } = makeCanvas(w, h);

  // Base cream masonry piers & lintels
  ctx.fillStyle = '#e8e3d8';
  ctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const dividerW = count > 1 ? 14 : 0;
  const bayW = (w - dividerW * (count - 1)) / count;

  safeUnits.forEach((unit, idx) => {
    const bx = Math.round(idx * (bayW + dividerW));
    const bw = Math.round(bayW);

    // 1. Authentic signboard fascia band (sits cleanly ABOVE the projecting rain awning)
    ctx.fillStyle = unit.fasciaHex || '#3c544e';
    ctx.fillRect(bx, 0, bw, 76);
    ctx.fillStyle = '#e5dcc7';
    ctx.fillRect(bx, 74, bw, 4);

    // Subtle Jiangnan architectural trim border
    ctx.strokeStyle = 'rgba(255, 252, 245, 0.44)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx + 10, 10, bw - 20, 54);

    const trimmed = unit.signText.trim();
    if (trimmed.length > 0) {
      let fontSize = 34;
      if (count === 3) {
        fontSize = trimmed.length >= 6 ? 24 : 28;
      } else if (count === 2) {
        fontSize = trimmed.length >= 7 ? 24 : trimmed.length >= 5 ? 28 : 32;
      } else {
        fontSize = trimmed.length >= 11 ? 25 : trimmed.length >= 8 ? 29 : 34;
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${fontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(trimmed, bx + bw / 2, 38, bw - 28);

      // Soft warm signboard glow at dusk
      ectx.fillStyle = 'rgba(255, 224, 168, 0.48)';
      ectx.fillRect(bx + 14, 12, bw - 28, 50);
    } else {
      ctx.fillStyle = 'rgba(252, 248, 242, 0.88)';
      ctx.fillRect(bx + 14, 22, bw - 28, 14);
      ctx.fillStyle = 'rgba(252, 248, 242, 0.38)';
      ctx.fillRect(bx + 14, 44, bw - 28, 10);
      ectx.fillStyle = 'rgba(255, 214, 150, 0.28)';
      ectx.fillRect(bx + 14, 14, bw - 28, 46);
    }

    // 2. Shopfront display windows & entry door inside this bay
    const padX = count === 3 ? 12 : 18;
    const innerW = bw - padX * 2;
    const openings: Array<[number, number, number, number]> =
      count === 1
        ? [
            [bx + 24, 94, 192, 144],
            [bx + 234, 94, 172, 162],
            [bx + 424, 94, 192, 144],
          ]
        : [
            [bx + padX, 94, Math.round(innerW * 0.46), 146],
            [bx + padX + Math.round(innerW * 0.52), 94, Math.round(innerW * 0.48), 162],
          ];

    for (const [ox, oy, ow, oh] of openings) {
      ctx.fillStyle = '#3d454c';
      ctx.fillRect(ox - 4, oy - 4, ow + 8, oh + 6);

      const g = ctx.createLinearGradient(ox, oy, ox, oy + oh);
      g.addColorStop(0.0, '#6a8698');
      g.addColorStop(0.55, '#4c6576');
      g.addColorStop(1.0, '#3a4f5e');
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy, ow, oh);

      // Subtle interior warm merchandise silhouettes
      ctx.fillStyle = 'rgba(240, 226, 198, 0.16)';
      ctx.fillRect(ox + 8, oy + oh * 0.52, Math.max(8, ow - 16), oh * 0.36);

      // Glass highlight streak
      ctx.fillStyle = 'rgba(235, 245, 250, 0.2)';
      ctx.beginPath();
      ctx.moveTo(ox + 10, oy);
      ctx.lineTo(ox + Math.min(ow, 52), oy);
      ctx.lineTo(ox + 16, oy + oh);
      ctx.lineTo(ox, oy + oh);
      ctx.closePath();
      ctx.fill();

      // Warm golden shopfront dusk glow
      const eg = ectx.createLinearGradient(ox, oy, ox, oy + oh);
      eg.addColorStop(0.0, '#ffdf9e');
      eg.addColorStop(0.65, '#f2b15c');
      eg.addColorStop(1.0, '#c77f38');
      ectx.fillStyle = eg;
      ectx.fillRect(ox, oy, ow, oh);
    }

    // Glass door center split mullion
    const doorSplitX =
      count === 1
        ? bx + 317
        : bx + padX + Math.round(innerW * 0.76) - 2;
    ctx.fillStyle = '#363d42';
    ctx.fillRect(doorSplitX, 94, 5, 162);
    ectx.fillStyle = '#181410';
    ectx.fillRect(doorSplitX, 94, 5, 162);

    // Masonry dividing pier between adjacent shops in the same building
    if (idx < count - 1) {
      const px = bx + bw;
      ctx.fillStyle = '#dfd9cc';
      ctx.fillRect(px, 0, dividerW, h);
      ctx.fillStyle = 'rgba(72, 68, 60, 0.22)';
      ctx.fillRect(px, 0, 2, h);
      ctx.fillRect(px + dividerW - 2, 0, 2, h);
    }
  });

  return {
    shopfrontColor: finalizeTexture(c, { srgb: true, anisotropy, wrapClamp: true }),
    shopfrontEmissive: finalizeTexture(ec, { srgb: true, anisotropy, wrapClamp: true }),
  };
}

/**
 * Default neutral shopfront texture kept in TextureBundle for compatibility.
 */
function createShopfrontTextures(anisotropy: number): {
  shopfrontColor: THREE.CanvasTexture;
  shopfrontEmissive: THREE.CanvasTexture;
} {
  return createCustomShopfrontTextures([{ signText: '', fasciaHex: '#3c544e' }], anisotropy);
}

/**
 * Draws the 4096x2128 realistic ground plane texture directly calibrated to
 * `spatialLayout.ts` (1280 x 665 world units) and the real aerial photograph.
 */
function createGroundTextures(anisotropy: number): {
  groundMap: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
} {
  const scale = 3.2; // 1280 * 3.2 = 4096, 665 * 3.2 = 2128
  const cw = Math.round(WORLD_WIDTH * scale);
  const ch = Math.round(WORLD_DEPTH * scale);
  const { canvas, ctx } = makeCanvas(cw, ch);
  const rng = createRng(707);

  const sx = (x: number) => x * scale;
  const sz = (z: number) => z * scale;

  // 1. Base warm Jiangnan community hardscape / light concrete ground
  ctx.fillStyle = '#d9d5cb';
  ctx.fillRect(0, 0, cw, ch);

  // Subtle large-scale soil/concrete mottling for natural realism
  for (let i = 0; i < 420; i++) {
    const x = rng() * cw;
    const y = rng() * ch;
    const r = (18 + rng() * 68) * scale;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(246, 243, 236, 0.14)' : 'rgba(176, 170, 158, 0.12)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Outer perimeter grass strips (far west x: 0..17, far east x: 1260..1280)
  ctx.fillStyle = '#8fa478';
  ctx.fillRect(0, 0, sx(18), ch);
  ctx.fillRect(sx(1260), 0, sx(20), ch);

  // 3. Community internal paving blocks & 10 E-W concrete lanes
  ctx.fillStyle = '#d3cfc5';
  ctx.fillRect(sx(92), sz(90), sx(1088), sz(505));

  for (const laneZ of ROW_LANE_Z) {
    // Lane roadway
    ctx.fillStyle = '#c4c1b8';
    ctx.fillRect(sx(94), sz(laneZ - 6.2), sx(1084), sz(12.4));
    // Subtle curb edges
    ctx.fillStyle = '#e2dfd7';
    ctx.fillRect(sx(94), sz(laneZ - 6.8), sx(1084), sz(0.9));
    ctx.fillRect(sx(94), sz(laneZ + 5.9), sx(1084), sz(0.9));
    // Concrete expansion joints
    ctx.strokeStyle = 'rgba(130, 126, 118, 0.24)';
    ctx.lineWidth = 1.2;
    for (let x = 110; x < 1170; x += 26) {
      ctx.beginPath();
      ctx.moveTo(sx(x), sz(laneZ - 5.8));
      ctx.lineTo(sx(x), sz(laneZ + 5.8));
      ctx.stroke();
    }
  }

  // Subtle North back service lane (Row 11 north) & South inner perimeter lane
  ctx.fillStyle = '#c7c4bb';
  ctx.fillRect(sx(94), sz(91), sx(1084), sz(12));
  ctx.fillRect(sx(94), sz(579), sx(1084), sz(12));

  // 4. Community Auxiliary Road (社区辅路 between Zone 2 West & Zone 1 Middle)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sx(452), sz(90));
  ctx.lineTo(sx(465), sz(90));
  ctx.lineTo(sx(456), sz(594));
  ctx.lineTo(sx(442), sz(594));
  ctx.closePath();
  ctx.fillStyle = '#bab8b0';
  ctx.fill();
  ctx.strokeStyle = '#dfdcd3';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();

  // 5. Individual house courtyard pads (warm pale concrete/stone pavers)
  for (const b of SPATIAL_BUILDINGS) {
    const bw = b.alleyWidth + 0.8;
    const x0 = b.adjustedX - bw / 2;
    const z0 = b.z - 9.2;
    ctx.fillStyle = b.isTeaHouse ? '#e3dccd' : '#e0ddd4';
    ctx.fillRect(sx(x0), sz(z0), sx(bw), sz(24.0));
    ctx.strokeStyle = 'rgba(155, 150, 140, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sx(x0), sz(z0), sx(bw), sz(24.0));
  }

  // 6. 25 Green Zones (turf + landscaped beds + East vegetable garden furrows!)
  const veggieIndices = new Set([13, 14, 15]); // [1050,414,61,35], [1050,459,77,35], [1048,505,90,35]
  GREEN_ZONES.forEach(([gx, gz, gw, gd], idx) => {
    // Stone planter curb around green zone
    ctx.fillStyle = '#c9c5ba';
    ctx.fillRect(sx(gx - 0.8), sz(gz - 0.8), sx(gw + 1.6), sz(gd + 1.6));

    if (veggieIndices.has(idx)) {
      // Authentic Jiangnan vegetable plot with loamy earth & neat green crop rows (菜地垄沟)
      ctx.fillStyle = '#6f6553';
      ctx.fillRect(sx(gx), sz(gz), sx(gw), sz(gd));
      const stripeCount = Math.max(5, Math.floor(gd / 4.2));
      const stripeH = gd / stripeCount;
      for (let s = 0; s < stripeCount; s++) {
        const sy = gz + s * stripeH;
        // Crop ridge
        ctx.fillStyle = s % 2 === 0 ? '#6d9152' : '#7ea05e';
        ctx.fillRect(sx(gx + 1.2), sz(sy + 0.7), sx(gw - 2.4), sz(stripeH * 0.62));
        // Subtle crop tufts along ridge
        for (let tx = gx + 3; tx < gx + gw - 3; tx += 4.2) {
          ctx.fillStyle = rng() > 0.45 ? '#5b8244' : '#89ab66';
          ctx.beginPath();
          ctx.ellipse(sx(tx), sz(sy + stripeH * 0.38), sx(1.6), sz(1.1), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Narrow dirt footpath dividing plots
      ctx.fillStyle = '#a49984';
      ctx.fillRect(sx(gx + gw * 0.48), sz(gz), sx(2.2), sz(gd));
    } else {
      // Natural Jiangnan meadow / turf lawn with organic variation
      const grad = ctx.createLinearGradient(sx(gx), sz(gz), sx(gx + gw), sz(gz + gd));
      grad.addColorStop(0.0, '#7c9a66');
      grad.addColorStop(0.5, '#89a570');
      grad.addColorStop(1.0, '#73915e');
      ctx.fillStyle = grad;
      ctx.fillRect(sx(gx), sz(gz), sx(gw), sz(gd));

      // Organic lawn mottling
      const patches = Math.min(40, Math.max(6, Math.round((gw * gd) / 280)));
      for (let p = 0; p < patches; p++) {
        const px = gx + rng() * gw;
        const py = gz + rng() * gd;
        const pr = 2.5 + rng() * 6;
        ctx.fillStyle = rng() > 0.5 ? 'rgba(92, 124, 70, 0.32)' : 'rgba(162, 186, 126, 0.25)';
        ctx.beginPath();
        ctx.arc(sx(px), sz(py), sx(pr), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  // 7. 7 Centralized Parking Zones with crisp stall markings
  for (const [px, pz, pw, pd] of PARKING_ZONES) {
    ctx.fillStyle = '#9ea2a6';
    ctx.fillRect(sx(px), sz(pz), sx(pw), sz(pd));
    ctx.strokeStyle = '#d8dad9';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(sx(px), sz(pz), sx(pw), sz(pd));

    // White parking bay lines (each stall ~7.5 units wide)
    const stallW = 7.4;
    const count = Math.floor(pw / stallW);
    const padX = (pw - count * stallW) * 0.5;
    ctx.strokeStyle = 'rgba(248, 246, 240, 0.85)';
    ctx.lineWidth = 1.6;
    for (let i = 1; i < count; i++) {
      const lx = px + padX + i * stallW;
      ctx.beginPath();
      ctx.moveTo(sx(lx), sz(pz + 1.0));
      ctx.lineTo(sx(lx), sz(pz + pd - 1.0));
      ctx.stroke();
    }
    // Subtle wheel stops
    ctx.fillStyle = '#6d7276';
    for (let i = 0; i < count; i++) {
      const lx = px + padX + i * stallW + 1.5;
      ctx.fillRect(sx(lx), sz(pz + 1.8), sx(stallW - 3.0), sz(0.9));
    }
  }

  // 8. Major Municipal Asphalt Roads: North Arterial, West Road, South Road, Yangzhong Road
  const drawAsphaltRect = (x: number, z: number, w: number, d: number, base = '#7c8187') => {
    ctx.fillStyle = base;
    ctx.fillRect(sx(x), sz(z), sx(w), sz(d));
    // Subtle road tire-wear brightness streaks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(sx(x), sz(z + d * 0.22), sx(w), sz(d * 0.14));
    ctx.fillRect(sx(x), sz(z + d * 0.64), sx(w), sz(d * 0.14));
  };

  // Stone sidewalks along main roads
  ctx.fillStyle = '#cdc8bc';
  ctx.fillRect(0, sz(4), cw, sz(65)); // North road sidewalk corridor
  ctx.fillRect(sx(12), sz(62), sx(49), sz(588)); // West road sidewalk corridor
  ctx.fillRect(0, sz(612), cw, sz(38)); // South road sidewalk corridor
  ctx.fillRect(sx(696), sz(64), sx(48), sz(552)); // Yangzhong road wide commercial/parking setback corridor

  // Terracotta red-brick pedestrian & bike greenway along South edge of 芦荡路 (exact match to aerial photo!)
  ctx.fillStyle = '#be8d7b';
  ctx.fillRect(sx(58), sz(64.5), sx(638), sz(5.2));
  ctx.fillRect(sx(744), sz(64.5), sx(460), sz(5.2));
  ctx.strokeStyle = 'rgba(245, 232, 224, 0.28)';
  ctx.lineWidth = 1.2;
  for (let gx = 68; gx < 1196; gx += 12) {
    if (gx > 694 && gx < 746) continue;
    ctx.beginPath();
    ctx.moveTo(sx(gx), sz(64.6));
    ctx.lineTo(sx(gx), sz(69.6));
    ctx.stroke();
  }

  // Yangzhong Road perpendicular setback parking bays (visible on both sides in aerial photo!)
  ctx.strokeStyle = 'rgba(246, 244, 238, 0.72)';
  ctx.lineWidth = 1.4;
  for (let py = 108; py <= 568; py += 16) {
    // East setback stalls (x = 736..743)
    ctx.strokeRect(sx(736.5), sz(py), sx(7.0), sz(7.2));
    // West setback stalls (x = 696.5..703.5)
    ctx.strokeRect(sx(696.5), sz(py), sx(7.0), sz(7.2));
  }

  // North Arterial Road (z = 11..62)
  drawAsphaltRect(0, 11, WORLD_WIDTH, 51, '#797f86');
  // West Road (x = 18..54)
  drawAsphaltRect(18, 0, 36, WORLD_DEPTH, '#7c8289');
  // South Road (z = 617..645)
  drawAsphaltRect(0, 617, WORLD_WIDTH, 28, '#81878e');
  // Yangzhong Road (x = 704..736, slightly lighter community asphalt/concrete spine)
  drawAsphaltRect(704, 60, 32, 605, '#9b9e9c');

  // Asphalt fine mineral grain across main roads
  for (let i = 0; i < 4500; i++) {
    const rx = rng() * WORLD_WIDTH;
    const rz = rng() < 0.55 ? 11 + rng() * 51 : rng() < 0.78 ? 617 + rng() * 28 : rng() * WORLD_DEPTH;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(24,28,32,0.07)';
    ctx.fillRect(sx(rx), sz(rz), 2.5, 2.5);
  }

  // North Road Double Yellow Median & Lane Markings (broken at West x=16..58 & Yangzhong x=698..744)
  const northSegments: Array<[number, number]> = [
    [64, 692],
    [750, 1278],
  ];
  for (const [x1, x2] of northSegments) {
    // Double yellow center line (z = 35.8 & 37.2)
    ctx.fillStyle = '#dfb54b';
    ctx.fillRect(sx(x1), sz(35.4), sx(x2 - x1), sz(1.1));
    ctx.fillRect(sx(x1), sz(37.4), sx(x2 - x1), sz(1.1));

    // White edge lines
    ctx.fillStyle = 'rgba(248, 248, 245, 0.82)';
    ctx.fillRect(sx(x1), sz(13.2), sx(x2 - x1), sz(0.9));
    ctx.fillRect(sx(x1), sz(59.6), sx(x2 - x1), sz(0.9));

    // Dashed lane dividers (3 lanes each direction on 6-lane 芦荡路!)
    ctx.strokeStyle = 'rgba(248, 248, 245, 0.85)';
    ctx.lineWidth = 2.0;
    ctx.setLineDash([sx(10), sx(11)]);
    for (const ly of [20.5, 28.0, 44.8, 52.4]) {
      ctx.beginPath();
      ctx.moveTo(sx(x1 + 8), sz(ly));
      ctx.lineTo(sx(x2 - 8), sz(ly));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Crisp white traffic directional arrows on 芦荡路 approaching 花园路 & 杨中路 intersections
  const drawRoadArrowX = (x: number, z: number, dir: 1 | -1) => {
    ctx.fillStyle = 'rgba(250, 250, 246, 0.82)';
    ctx.fillRect(sx(x - 4.5), sz(z - 0.55), sx(9.0), sz(1.1));
    ctx.beginPath();
    ctx.moveTo(sx(x + dir * 7.2), sz(z));
    ctx.lineTo(sx(x + dir * 3.0), sz(z - 2.1));
    ctx.lineTo(sx(x + dir * 3.0), sz(z + 2.1));
    ctx.closePath();
    ctx.fill();
  };
  for (const ax of [96, 165, 632, 668, 785, 845, 1140]) {
    for (const lz of [16.8, 24.2, 31.8]) drawRoadArrowX(ax, lz, -1);
    for (const lz of [41.2, 48.6, 56.0]) drawRoadArrowX(ax, lz, 1);
  }

  // West Road yellow centerline & dashed edges
  ctx.fillStyle = '#dfb54b';
  ctx.fillRect(sx(35.5), sz(70), sx(1.2), sz(540));
  ctx.fillStyle = 'rgba(248, 248, 245, 0.78)';
  ctx.fillRect(sx(20.5), sz(70), sx(0.8), sz(540));
  ctx.fillRect(sx(51.2), sz(70), sx(0.8), sz(540));

  // South Road yellow centerline & edge lines
  for (const [x1, x2] of [
    [62, 694],
    [746, 1278],
  ] as Array<[number, number]>) {
    ctx.fillStyle = '#dfb54b';
    ctx.fillRect(sx(x1), sz(630.5), sx(x2 - x1), sz(1.1));
    ctx.fillStyle = 'rgba(248, 248, 245, 0.72)';
    ctx.fillRect(sx(x1), sz(619), sx(x2 - x1), sz(0.8));
    ctx.fillRect(sx(x1), sz(642.5), sx(x2 - x1), sz(0.8));
  }

  // Yangzhong Road dashed center line & neat curb strips
  ctx.strokeStyle = 'rgba(245, 244, 238, 0.78)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([sx(9), sx(10)]);
  ctx.beginPath();
  ctx.moveTo(sx(720), sz(86));
  ctx.lineTo(sx(720), sz(610));
  ctx.stroke();
  ctx.setLineDash([]);

  // Yangzhong Road stone sidewalk curbs
  ctx.fillStyle = '#dbd7cc';
  ctx.fillRect(sx(702), sz(70), sx(2.2), sz(545));
  ctx.fillRect(sx(735.8), sz(70), sx(2.2), sz(545));

  // Zebra Crosswalks (人行横道斑马线)
  const drawZebraHorizontal = (x: number, z: number, w: number, d: number, stripes: number) => {
    ctx.fillStyle = 'rgba(250, 249, 244, 0.88)';
    const step = d / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillRect(sx(x), sz(z + i * step + step * 0.2), sx(w), sz(step * 0.52));
    }
  };
  const drawZebraVertical = (x: number, z: number, w: number, d: number, stripes: number) => {
    ctx.fillStyle = 'rgba(250, 249, 244, 0.88)';
    const step = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillRect(sx(x + i * step + step * 0.2), sz(z), sx(step * 0.52), sz(d));
    }
  };

  // North x West intersection crosswalks
  drawZebraHorizontal(56, 14, 7, 45, 9);
  drawZebraHorizontal(9, 14, 7, 45, 9);
  drawZebraVertical(21, 63, 30, 6.5, 6);
  // North x Yangzhong intersection crosswalks
  drawZebraHorizontal(692, 14, 7, 45, 9);
  drawZebraHorizontal(743, 14, 7, 45, 9);
  drawZebraVertical(706, 62, 28, 6, 6);
  // North Gate threshold crossing
  drawZebraVertical(707, NORTH_GATE.z - 2, 26, 4.5, 6);
  // South x Yangzhong crosswalks
  drawZebraHorizontal(694, 620, 6, 22, 5);
  drawZebraHorizontal(741, 620, 6, 22, 5);
  drawZebraVertical(706, 608, 28, 5.5, 6);

  // 9. East River Bed & Stone Embankment Edges (x = 1205..1263, z = 64..617)
  // Draw slightly darkened canal channel bed under the 3D animated water shader
  const riverGrad = ctx.createLinearGradient(sx(1205), 0, sx(1263), 0);
  riverGrad.addColorStop(0.0, '#466156');
  riverGrad.addColorStop(0.18, '#547366');
  riverGrad.addColorStop(0.5, '#5d7d6f');
  riverGrad.addColorStop(0.82, '#527064');
  riverGrad.addColorStop(1.0, '#445e53');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(sx(1206), sz(65), sx(56), sz(551));

  // Stone embankment coping strips
  ctx.fillStyle = '#c8c5bc';
  ctx.fillRect(sx(1203.5), sz(64), sx(3.2), sz(553));
  ctx.fillRect(sx(1261.5), sz(64), sx(3.2), sz(553));

  // 10. Ground micro-bump map (tiled fine grain)
  const { canvas: gbCanvas, ctx: gbCtx } = makeCanvas(256, 256);
  gbCtx.fillStyle = '#808080';
  gbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    gbCtx.fillStyle = rng() > 0.5 ? 'rgba(170,170,170,0.28)' : 'rgba(92,92,92,0.28)';
    gbCtx.fillRect(x, y, 2, 2);
  }

  return {
    groundMap: finalizeTexture(canvas, { srgb: true, anisotropy, wrapClamp: true }),
    groundBump: finalizeTexture(gbCanvas, {
      srgb: false,
      anisotropy,
      repeatX: 40,
      repeatY: 22,
    }),
  };
}

/**
 * Generates high-clarity architectural plaques for 320 Service Center and North Gate feature wall.
 */
function createSignageTextures(anisotropy: number): {
  serviceCenterHorizontalSign: THREE.CanvasTexture;
  serviceCenterVerticalSign: THREE.CanvasTexture;
  serviceCenterPracticeSign: THREE.CanvasTexture;
  bulletinBoardTexture: THREE.CanvasTexture;
  busStopSignTexture: THREE.CanvasTexture;
  northGateWallTexture: THREE.CanvasTexture;
} {
  // 1. North Gate Community Service Station Horizontal Civic Plaque (红底金边苏式横匾)
  const { canvas: hCanvas, ctx: hctx } = makeCanvas(1024, 192);
  const hg = hctx.createLinearGradient(0, 0, 0, 192);
  hg.addColorStop(0.0, '#a63128');
  hg.addColorStop(0.5, '#96271f');
  hg.addColorStop(1.0, '#7d1e18');
  hctx.fillStyle = hg;
  hctx.fillRect(0, 0, 1024, 192);

  // Double gold architectural border
  hctx.strokeStyle = '#e7cc8c';
  hctx.lineWidth = 6;
  hctx.strokeRect(10, 10, 1004, 172);
  hctx.strokeStyle = 'rgba(231, 204, 140, 0.55)';
  hctx.lineWidth = 2;
  hctx.strokeRect(20, 20, 984, 152);

  hctx.fillStyle = '#f2da9d';
  hctx.font = '700 66px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", serif';
  hctx.textAlign = 'center';
  hctx.textBaseline = 'middle';
  hctx.fillText('白龙桥社区服务站', 512, 98);

  // 2. Community Service Station Vertical Side Plaque (米白红字苏式竖匾)
  const { canvas: vCanvas, ctx: vctx } = makeCanvas(160, 640);
  vctx.fillStyle = '#f7f3e8';
  vctx.fillRect(0, 0, 160, 640);
  vctx.strokeStyle = '#9a2c24';
  vctx.lineWidth = 6;
  vctx.strokeRect(8, 8, 144, 624);
  vctx.strokeStyle = 'rgba(154, 44, 36, 0.4)';
  vctx.lineWidth = 2;
  vctx.strokeRect(16, 16, 128, 608);

  const chars = '白龙桥社区服务站'.split('');
  vctx.fillStyle = '#9a2c24';
  vctx.font = '700 44px "STKaiti", "KaiTi", "Microsoft YaHei", serif';
  vctx.textAlign = 'center';
  vctx.textBaseline = 'middle';
  const startY = 76;
  const stepY = 488 / (chars.length - 1);
  chars.forEach((ch, idx) => {
    vctx.fillText(ch, 80, startY + idx * stepY);
  });

  // 3. North Gate Feature Wall Texture (北门苏式景墙石刻)
  const { canvas: gCanvas, ctx: gctx } = makeCanvas(1024, 320);
  const gg = gctx.createLinearGradient(0, 0, 0, 320);
  gg.addColorStop(0.0, '#f4f0e6');
  gg.addColorStop(1.0, '#e6e0d2');
  gctx.fillStyle = gg;
  gctx.fillRect(0, 0, 1024, 320);

  // Dark bluestone wainscot base & upper Dai-green accent band
  gctx.fillStyle = '#6f7478';
  gctx.fillRect(0, 272, 1024, 48);
  gctx.fillStyle = '#1f5e52';
  gctx.fillRect(36, 26, 952, 8);

  // Delicate corner fretwork frames (苏式回纹角饰)
  gctx.strokeStyle = 'rgba(31, 94, 82, 0.45)';
  gctx.lineWidth = 3;
  gctx.strokeRect(36, 46, 952, 206);

  // Calligraphy title
  gctx.fillStyle = '#1d4d43';
  gctx.font = '700 84px "STKaiti", "KaiTi", "Songti SC", "Microsoft YaHei", serif';
  gctx.textAlign = 'center';
  gctx.textBaseline = 'middle';
  gctx.fillText('白 龙 桥 社 区', 512, 124);

  // Warm vermilion seal stamp next to title
  gctx.fillStyle = '#b0352a';
  gctx.fillRect(838, 92, 46, 46);
  gctx.strokeStyle = '#f4f0e6';
  gctx.lineWidth = 2;
  gctx.strokeRect(842, 96, 38, 38);
  gctx.fillStyle = '#f4f0e6';
  gctx.font = '700 18px "STKaiti", "KaiTi", serif';
  gctx.fillText('吴江', 861, 116);

  // Subtitle
  gctx.fillStyle = '#4f5d58';
  gctx.font = '600 32px "Microsoft YaHei", "PingFang SC", sans-serif';
  gctx.fillText('城南花苑南区 · 江南水韵共治家园', 512, 212);

  // 4. 320号 Secondary Vertical Plaque (新时代文明实践站)
  const { canvas: pCanvas, ctx: pctx } = makeCanvas(160, 640);
  pctx.fillStyle = '#f7f3e8';
  pctx.fillRect(0, 0, 160, 640);
  pctx.strokeStyle = '#1f5e52';
  pctx.lineWidth = 6;
  pctx.strokeRect(8, 8, 144, 624);
  pctx.strokeStyle = 'rgba(31, 94, 82, 0.38)';
  pctx.lineWidth = 2;
  pctx.strokeRect(16, 16, 128, 608);
  const pChars = '新时代文明实践站'.split('');
  pctx.fillStyle = '#1f5e52';
  pctx.font = '700 44px "STKaiti", "KaiTi", "Microsoft YaHei", serif';
  pctx.textAlign = 'center';
  pctx.textBaseline = 'middle';
  const pStartY = 76;
  const pStepY = 488 / (pChars.length - 1);
  pChars.forEach((ch, idx) => {
    pctx.fillText(ch, 80, pStartY + idx * pStepY);
  });

  // 5. Community Governance Bulletin Showcase Board (白龙桥社区共治公示栏)
  const { canvas: bCanvas, ctx: bctx } = makeCanvas(512, 256);
  bctx.fillStyle = '#f8f5ec';
  bctx.fillRect(0, 0, 512, 256);
  bctx.fillStyle = '#1f5e52';
  bctx.fillRect(0, 0, 512, 54);
  bctx.fillStyle = '#f9f3e2';
  bctx.font = '700 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  bctx.fillText('白龙桥社区 · 海棠先锋共治公示栏', 256, 28);
  // 3 neat posted paper sheets inside glass display case
  for (let i = 0; i < 3; i++) {
    const px = 22 + i * 162;
    bctx.fillStyle = '#ffffff';
    bctx.fillRect(px, 72, 144, 162);
    bctx.strokeStyle = 'rgba(31, 94, 82, 0.25)';
    bctx.lineWidth = 2;
    bctx.strokeRect(px, 72, 144, 162);
    bctx.fillStyle = i === 0 ? '#c84b31' : '#1f5e52';
    bctx.fillRect(px + 12, 86, 120, 14);
    bctx.fillStyle = '#c4ccc6';
    for (let r = 0; r < 6; r++) {
      bctx.fillRect(px + 12, 112 + r * 18, 92 + ((r * 17 + i * 11) % 30), 6);
    }
  }

  // 6. Bus Stop Signboard (芦荡路 · 城南花苑南区公交站)
  const { canvas: busCanvas, ctx: busCtx } = makeCanvas(512, 192);
  busCtx.fillStyle = '#fcfaf4';
  busCtx.fillRect(0, 0, 512, 192);
  busCtx.fillStyle = '#1f5e52';
  busCtx.fillRect(0, 0, 512, 68);
  busCtx.fillStyle = '#ffffff';
  busCtx.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
  busCtx.textAlign = 'center';
  busCtx.textBaseline = 'middle';
  busCtx.fillText('城南花苑南区（芦荡路）', 256, 36);
  busCtx.fillStyle = '#2d4740';
  busCtx.font = '600 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  busCtx.fillText('吴江公交站台 · 111路 / 701路', 256, 118);
  busCtx.fillStyle = '#1f5e52';
  busCtx.fillRect(42, 154, 428, 8);

  return {
    serviceCenterHorizontalSign: finalizeTexture(hCanvas, { srgb: true, anisotropy, wrapClamp: true }),
    serviceCenterVerticalSign: finalizeTexture(vCanvas, { srgb: true, anisotropy, wrapClamp: true }),
    serviceCenterPracticeSign: finalizeTexture(pCanvas, { srgb: true, anisotropy, wrapClamp: true }),
    bulletinBoardTexture: finalizeTexture(bCanvas, { srgb: true, anisotropy, wrapClamp: true }),
    busStopSignTexture: finalizeTexture(busCanvas, { srgb: true, anisotropy, wrapClamp: true }),
    northGateWallTexture: finalizeTexture(gCanvas, { srgb: true, anisotropy, wrapClamp: true }),
  };
}

/**
 * Generates gentle warm radial glow textures for dusk streetlamps (atmospheric, never neon).
 */
function createLampGlowTextures(): {
  lampGlowTexture: THREE.CanvasTexture;
  lampPoolTexture: THREE.CanvasTexture;
} {
  const { canvas: c1, ctx: ctx1 } = makeCanvas(128, 128);
  const g1 = ctx1.createRadialGradient(64, 64, 2, 64, 64, 62);
  g1.addColorStop(0.0, 'rgba(255, 245, 212, 0.95)');
  g1.addColorStop(0.22, 'rgba(255, 212, 138, 0.62)');
  g1.addColorStop(0.58, 'rgba(240, 168, 86, 0.18)');
  g1.addColorStop(1.0, 'rgba(240, 168, 86, 0.0)');
  ctx1.fillStyle = g1;
  ctx1.fillRect(0, 0, 128, 128);

  const { canvas: c2, ctx: ctx2 } = makeCanvas(128, 128);
  const g2 = ctx2.createRadialGradient(64, 64, 4, 64, 64, 62);
  g2.addColorStop(0.0, 'rgba(255, 214, 145, 0.34)');
  g2.addColorStop(0.55, 'rgba(245, 180, 98, 0.14)');
  g2.addColorStop(1.0, 'rgba(245, 180, 98, 0.0)');
  ctx2.fillStyle = g2;
  ctx2.fillRect(0, 0, 128, 128);

  return {
    lampGlowTexture: finalizeTexture(c1, { srgb: true, anisotropy: 1, wrapClamp: true }),
    lampPoolTexture: finalizeTexture(c2, { srgb: true, anisotropy: 1, wrapClamp: true }),
  };
}

export function createTextureBundle(maxAnisotropy: number): TextureBundle {
  const anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  const tiles = createRoofTileTextures(anisotropy);
  const walls = createWallTextures(anisotropy);
  const windows = createWindowTextures(anisotropy);
  const shops = createShopfrontTextures(anisotropy);
  const ground = createGroundTextures(anisotropy);
  const signs = createSignageTextures(anisotropy);
  const lamps = createLampGlowTextures();

  const all: THREE.Texture[] = [
    tiles.tileNeutralColor,
    tiles.tileBump,
    tiles.greyTileColor,
    tiles.redTileColor,
    tiles.whiteModelTileColor,
    walls.wallNeutralColor,
    walls.wallBump,
    walls.whiteModelWallColor,
    windows.windowDayColor,
    windows.windowDuskColor,
    shops.shopfrontColor,
    shops.shopfrontEmissive,
    ground.groundMap,
    ground.groundBump,
    signs.serviceCenterHorizontalSign,
    signs.serviceCenterVerticalSign,
    signs.serviceCenterPracticeSign,
    signs.bulletinBoardTexture,
    signs.busStopSignTexture,
    signs.northGateWallTexture,
    lamps.lampGlowTexture,
    lamps.lampPoolTexture,
  ];

  return {
    ...tiles,
    ...walls,
    ...windows,
    ...shops,
    ...ground,
    ...signs,
    ...lamps,
    dispose: () => {
      for (const tex of all) {
        tex.dispose();
      }
    },
  };
}
