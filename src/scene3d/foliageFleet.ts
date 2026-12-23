import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { COMMUNITY_SERVICE_STATION, GREEN_ZONES } from '../data/spatialLayout';
import { createRng } from './textures';

type FoliageArchetypeId =
  | 'camphor-broad'
  | 'camphor-tall'
  | 'willow-ash'
  | 'courtyard-tree'
  | 'bush-lush';

type LeafTexKey = 'oak' | 'ash';

interface FoliageArchetypeConfig {
  id: FoliageArchetypeId;
  file: string;
  leafTex: LeafTexKey;
  castLeafShadow: boolean;
}

const ARCHETYPES: readonly FoliageArchetypeConfig[] = [
  { id: 'camphor-broad', file: 'models/trees/camphor-broad.glb', leafTex: 'oak', castLeafShadow: true },
  { id: 'camphor-tall', file: 'models/trees/camphor-tall.glb', leafTex: 'oak', castLeafShadow: true },
  { id: 'willow-ash', file: 'models/trees/willow-ash.glb', leafTex: 'ash', castLeafShadow: true },
  { id: 'courtyard-tree', file: 'models/trees/courtyard-tree.glb', leafTex: 'oak', castLeafShadow: true },
  { id: 'bush-lush', file: 'models/trees/bush-lush.glb', leafTex: 'oak', castLeafShadow: false },
] as const;

interface FoliageInstanceSpec {
  archetype: FoliageArchetypeId;
  x: number;
  z: number;
  height: number;
  widthMult: number;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  leafTint: THREE.Color;
}

/** Authentic year-round Suzhou mature old-camphor, osmanthus & willow evergreen foliage tints */
const EVERGREEN_LEAF_TINTS = [
  '#dcead2', // fresh sunlit mature camphor
  '#cde0c1', // rich Jiangnan evergreen
  '#bcd3b0', // lush deep old-tree canopy
  '#d5e4c7', // subtle warm olive-green highlight
  '#b1ca9f', // shaded century-old camphor core
  '#c5dab7', // natural mature park green
] as const;

/** Vibrant tender-to-deep green tints for lush shrubbery & terraced vegetable beds */
const SHRUB_LEAF_TINTS = [
  '#d8eac8',
  '#c9dfb9',
  '#bad4aa',
  '#e0eed0',
] as const;

interface WindUniformRef {
  value: number;
}

/**
 * Expands every 4-vertex leaf quad around its local centroid and gently fans out upper
 * canopy leaf clusters so each tree reads as a full, broad, shady mature old tree ("老树")
 * from both aerial overview and street level — with zero extra triangles or draw calls.
 */
function enhanceOldTreeLeafGeometry(geom: THREE.BufferGeometry, archId: FoliageArchetypeId): void {
  const pos = geom.getAttribute('position');
  if (!pos || pos.count < 4) return;

  const isBush = archId === 'bush-lush';
  const isCompact = archId === 'courtyard-tree';
  const quadScale = isBush ? 1.42 : isCompact ? 1.32 : 1.38;
  const umbrellaSpread = isBush ? 1.15 : isCompact ? 1.14 : 1.18;

  const quadCount = Math.floor(pos.count / 4);
  for (let q = 0; q < quadCount; q++) {
    const i0 = q * 4;
    const cx = (pos.getX(i0) + pos.getX(i0 + 1) + pos.getX(i0 + 2) + pos.getX(i0 + 3)) * 0.25;
    const cy = (pos.getY(i0) + pos.getY(i0 + 1) + pos.getY(i0 + 2) + pos.getY(i0 + 3)) * 0.25;
    const cz = (pos.getZ(i0) + pos.getZ(i0 + 1) + pos.getZ(i0 + 2) + pos.getZ(i0 + 3)) * 0.25;

    // Mature old-tree umbrella crown widening on mid-to-upper canopy foliage
    const crownT = isBush
      ? 1.0
      : Math.max(0, Math.min(1, (cy - 0.25) / 0.55));
    const spread = 1.0 + (umbrellaSpread - 1.0) * crownT;
    const ncx = cx * spread;
    const ncz = cz * spread;

    for (let k = 0; k < 4; k++) {
      const idx = i0 + k;
      const dx = pos.getX(idx) - cx;
      const dy = pos.getY(idx) - cy;
      const dz = pos.getZ(idx) - cz;
      pos.setXYZ(idx, ncx + dx * quadScale, cy + dy * quadScale, ncz + dz * quadScale);
    }
  }

  pos.needsUpdate = true;
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
}

/**
 * Loads 5 lightweight pre-baked botanical tree & bush GLBs (multi-level gnarled branching trunks
 * + real photographed alpha-cutout leaf cards with spherical normal shading, dappled leafy
 * shadow maps, and subtle GPU wind sway) calibrated zone-by-zone with broad mature old-tree crowns.
 */
export class FoliageFleetSystem {
  public readonly group = new THREE.Group();

  private readonly instances: FoliageInstanceSpec[] = [];
  private readonly windTimeUniform: WindUniformRef = { value: 0 };
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private disposed = false;

  constructor(maxAnisotropy = 4) {
    this.group.name = 'RealisticFoliageFleet';
    this.generateBotanicalLayout();
    void this.loadAssetsAndPopulate(Math.min(6, Math.max(1, maxAnisotropy)));
  }

  private isNearObstacle(x: number, z: number): boolean {
    // Keep broad old-tree canopies clear of North Gate Community Service Station, plaque & flagpole plaza
    const sx = COMMUNITY_SERVICE_STATION.x;
    const sz = COMMUNITY_SERVICE_STATION.z;
    if (x > sx - 16 && x < sx + 22 && z > sz - 15 && z < sz + 15) return true;
    // Keep clear of North Gate feature wall & Yangzhong intersection
    if (x > 680 && x < 766 && z > 64 && z < 95) return true;
    // Keep clear of Ludang Rd Bus Stop Shelter (642, 64.2)
    if (Math.abs(x - 642) < 15 && Math.abs(z - 64.2) < 7) return true;
    return false;
  }

  private generateBotanicalLayout(): void {
    const rng = createRng(9090);

    const pickTreeTint = () =>
      new THREE.Color(EVERGREEN_LEAF_TINTS[Math.floor(rng() * EVERGREEN_LEAF_TINTS.length)]);
    const pickShrubTint = () =>
      new THREE.Color(SHRUB_LEAF_TINTS[Math.floor(rng() * SHRUB_LEAF_TINTS.length)]);

    const pickTreeArchetype = (preferWillow: boolean, compact = false): FoliageArchetypeId => {
      const r = rng();
      if (compact) {
        if (r < 0.35) return 'camphor-broad';
        if (r < 0.65) return 'willow-ash';
        return 'courtyard-tree';
      }
      if (preferWillow) {
        if (r < 0.56) return 'willow-ash';
        if (r < 0.86) return 'camphor-broad';
        return 'camphor-tall';
      }
      if (r < 0.58) return 'camphor-broad';
      if (r < 0.84) return 'camphor-tall';
      return 'willow-ash';
    };

    const addTree = (
      x: number,
      z: number,
      hMin: number,
      hMax: number,
      widthMin = 1.28,
      widthMax = 1.54,
      preferWillow = false,
      compact = false,
    ) => {
      if (this.isNearObstacle(x, z)) return;
      const arch = pickTreeArchetype(preferWillow, compact);
      const height = hMin + rng() * (hMax - hMin);
      this.instances.push({
        archetype: arch,
        x,
        z,
        height,
        widthMult: widthMin + rng() * (widthMax - widthMin),
        yaw: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.045,
        tiltZ: (rng() - 0.5) * 0.045,
        leafTint: pickTreeTint(),
      });
    };

    const addBush = (x: number, z: number, hMin = 3.0, hMax = 4.8, widthMult = 1.65) => {
      if (this.isNearObstacle(x, z)) return;
      this.instances.push({
        archetype: 'bush-lush',
        x,
        z,
        height: hMin + rng() * (hMax - hMin),
        widthMult: widthMult * (0.92 + rng() * 0.22),
        yaw: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.04,
        tiltZ: (rng() - 0.5) * 0.04,
        leafTint: pickShrubTint(),
      });
    };

    const fillTreeZone = (
      x: number,
      z: number,
      w: number,
      d: number,
      spacing: number,
      hMin: number,
      hMax: number,
      density: number,
      widthMin = 1.3,
      widthMax = 1.56,
      preferWillow = false,
      compact = false,
    ) => {
      const cols = Math.max(1, Math.floor(w / spacing));
      const rows = Math.max(1, Math.floor(d / spacing));
      const stepX = w / cols;
      const stepZ = d / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() > density) continue;
          const tx = x + (c + 0.18 + rng() * 0.64) * stepX;
          const tz = z + (r + 0.18 + rng() * 0.64) * stepZ;
          addTree(tx, tz, hMin, hMax, widthMin, widthMax, preferWillow, compact);
        }
      }
    };

    GREEN_ZONES.forEach(([gx, gz, gw, gd], idx) => {
      // 1. North Perimeter Green Belts (idx 0, 1): grand broad-crowned old camphors (each ~28-33u wide, clear of Row 11 walls)
      if (idx === 0 || idx === 1) {
        fillTreeZone(gx + 4, gz + 4, gw - 8, gd - 11, 15.2, 17.5, 22.8, 0.99, 1.42, 1.66, false, false);
        for (let sx = gx + 12; sx < gx + gw - 12; sx += 30) {
          addBush(sx + (rng() - 0.5) * 6, gz + 4 + rng() * (gd - 8), 3.4, 5.0, 2.1);
        }
        return;
      }

      // 2. West Perimeter Green Belt along 花园路 (idx 2): continuous old-tree forest canopy (clear of West walls at x≈95)
      if (idx === 2) {
        fillTreeZone(gx + 4, gz + 4, 15, gd - 8, 15.2, 18.0, 23.5, 0.99, 1.44, 1.68, false, false);
        for (let sz = gz + 12; sz < gz + gd - 12; sz += 28) {
          addBush(gx + 5 + rng() * (gw - 11), sz + (rng() - 0.5) * 6, 3.6, 5.4, 2.15);
        }
        return;
      }

      // 3. East Canal West Bank along 牌楼港 (idx 3): grand overhanging NE & SE old trees, open breathable middle embankment
      if (idx === 3) {
        // NE dense old-tree riverside grove (z = 78..185), biased slightly east toward canal edge
        fillTreeZone(gx + 8, 78, gw - 10, 105, 14.8, 17.5, 23.0, 0.98, 1.42, 1.66, true, false);
        for (let sz = 86; sz <= 180; sz += 28) {
          addBush(gx + 7 + rng() * (gw - 10), sz + (rng() - 0.5) * 5, 3.2, 4.8, 2.0);
        }
        // Middle open riverside embankment (z = 190..432): sparse mature waterside trees + lush bank shrubs
        fillTreeZone(gx + 8, 190, gw - 10, 238, 38.0, 12.0, 16.0, 0.78, 1.3, 1.48, true, true);
        for (let sz = 192; sz <= 428; sz += 24) {
          if (rng() < 0.8) {
            addBush(gx + 6 + rng() * (gw - 9), sz + (rng() - 0.5) * 5, 3.0, 4.6, 1.95);
          }
        }
        // SE dense overhanging old-tree belt returning thickly (z = 436..616)
        fillTreeZone(gx + 8, 438, gw - 10, 174, 14.8, 17.5, 23.0, 0.98, 1.42, 1.66, true, false);
        for (let sz = 446; sz <= 610; sz += 28) {
          addBush(gx + 7 + rng() * (gw - 10), sz + (rng() - 0.5) * 5, 3.2, 4.8, 2.0);
        }
        return;
      }

      // 4. South Perimeter Green Belts north of 益和路 (idx 4, 5): unbroken broad-crowned old camphor wall
      if (idx === 4 || idx === 5) {
        const zOff = idx === 4 ? 8 : 4;
        const zSpan = idx === 4 ? gd - 14 : gd - 8;
        fillTreeZone(gx + 4, gz + zOff, gw - 8, zSpan, 15.2, 17.0, 22.2, 0.99, 1.42, 1.66, false, false);
        for (let sx = gx + 12; sx < gx + gw - 12; sx += 30) {
          addBush(sx + (rng() - 0.5) * 6, gz + 5 + rng() * (gd - 9), 3.4, 5.0, 2.1);
        }
        return;
      }

      // 5. South-of-益和路 Street Tree Belt (idx 6, 7): mature broad boulevard old trees
      if (idx === 6 || idx === 7) {
        fillTreeZone(gx + 4, gz + 2, gw - 8, gd - 4, 16.5, 15.5, 20.5, 0.97, 1.4, 1.64, false, false);
        for (let sx = gx + 14; sx < gx + gw - 14; sx += 32) {
          addBush(sx + (rng() - 0.5) * 6, gz + gd * 0.5, 3.2, 4.6, 2.0);
        }
        return;
      }

      // 6. East Zone Vacant Vertical Column Rows 11-8 (idx 8, 9, 10, 11): dense packed foliage blocks matching aerial canopy
      if (idx >= 8 && idx <= 11) {
        const bCols = idx === 8 ? 3 : 2;
        const bRows = 3;
        for (let r = 0; r < bRows; r++) {
          for (let c = 0; c < bCols; c++) {
            addBush(
              gx + (c + 0.25 + rng() * 0.5) * (gw / bCols),
              gz + (r + 0.25 + rng() * 0.5) * (gd / bRows),
              4.4,
              6.2,
              2.25,
            );
          }
        }
        if (idx === 8) {
          // Widest top plot (46x38): 4 interlocking broad mature trees
          addTree(gx + 13, gz + 12, 13.5, 17.0, 1.38, 1.56, false, false);
          addTree(gx + 33, gz + 12, 13.5, 17.0, 1.38, 1.56, false, false);
          addTree(gx + 15, gz + 27, 13.0, 16.5, 1.36, 1.54, false, false);
          addTree(gx + 34, gz + 27, 13.0, 16.5, 1.36, 1.54, false, false);
        } else {
          // Narrower plots (24x36): 2 broad dense trees down the centerline, clear of flanking gables
          addTree(gx + gw * 0.5 + (rng() - 0.5) * 2.5, gz + 10.5, 12.2, 15.5, 1.24, 1.4, false, false);
          addTree(gx + gw * 0.5 + (rng() - 0.5) * 2.5, gz + 25.5, 12.0, 15.2, 1.24, 1.4, false, false);
        }
        return;
      }

      // 7. East Zone Row 6 Signature Dense Old-Tree Grove (idx 12: [986, 323, 77, 37]): 8 massive interlocking old camphors
      if (idx === 12) {
        fillTreeZone(gx + 6, gz + 6, gw - 12, gd - 12, 14.5, 18.0, 23.0, 0.99, 1.46, 1.7, false, false);
        for (let s = 0; s < 8; s++) {
          addBush(gx + 6 + rng() * (gw - 12), gz + 6 + rng() * (gd - 12), 4.0, 5.8, 2.2);
        }
        return;
      }

      // 8. East Zone Rows 4, 3, 2 Lush Terraced Vegetable Gardens (idx 13, 14, 15): wide low crop mounds, ZERO tall trees
      if (idx === 13 || idx === 14 || idx === 15) {
        for (let rz = gz + 5; rz < gz + gd - 3; rz += 8.6) {
          for (let rx = gx + 6; rx < gx + gw - 4; rx += 10.2) {
            if (rng() < 0.96) {
              addBush(rx + (rng() - 0.5) * 2.0, rz + (rng() - 0.5) * 1.2, 2.6, 3.8, 2.75);
            }
          }
        }
        return;
      }

      // 9. West Zone Long Green Belt Between Parking Lots (idx 16: [133, 424, 275, 20]): broad interlocking old-tree ribbon
      if (idx === 16) {
        fillTreeZone(gx + 6, gz + 4, gw - 12, gd - 8, 14.5, 14.5, 19.2, 0.99, 1.42, 1.66, false, false);
        for (let sx = gx + 10; sx < gx + gw - 10; sx += 19) {
          addBush(sx + (rng() - 0.5) * 4, gz + 4 + rng() * (gd - 8), 3.8, 5.4, 2.2);
        }
        return;
      }

      // 10. Middle Zone Pocket Beside Parking Lot (idx 17: [491, 411, 40, 33]): lush 3-tree old-camphor pocket grove
      if (idx === 17) {
        addTree(gx + 13, gz + 13, 15.5, 19.2, 1.42, 1.62, false, false);
        addTree(gx + 28, gz + 13, 15.8, 19.6, 1.42, 1.64, false, false);
        addTree(gx + 20, gz + 24, 14.5, 18.2, 1.38, 1.58, false, false);
        for (let s = 0; s < 4; s++) {
          addBush(gx + 6 + rng() * (gw - 12), gz + 6 + rng() * (gd - 12), 3.6, 5.2, 2.1);
        }
        return;
      }

      // 11. West Zone Row 3 Open Unpaved Strip South of Belt (idx 18, 19): lighter scrub & low greenery, ZERO tall trees
      if (idx === 18 || idx === 19) {
        for (let sx = gx + 8; sx < gx + gw - 6; sx += 18) {
          if (rng() < 0.72) {
            addBush(sx + (rng() - 0.5) * 5, gz + 3 + rng() * (gd - 6), 2.4, 3.8, 2.0);
          }
        }
        return;
      }

      // 12. East Zone Row 7/6 Patchy Strip North of Parking Lot (idx 20: [916, 281, 170, 15]): scattered mature trees + shrubs
      if (idx === 20) {
        fillTreeZone(gx + 10, gz + 2, gw - 20, gd - 4, 36.0, 10.5, 14.0, 0.85, 1.32, 1.5, false, true);
        for (let sx = gx + 10; sx < gx + gw - 10; sx += 20) {
          if (rng() < 0.78) {
            addBush(sx + (rng() - 0.5) * 4, gz + 3 + rng() * (gd - 6), 3.0, 4.4, 2.0);
          }
        }
        return;
      }

      // 13. Small Single-Lot Courtyard Pockets (idx 21, 22, 23, 24)
      addTree(gx + gw * 0.5, gz + gd * 0.48, 13.5, 17.2, 1.34, 1.52, false, false);
      for (let s = 0; s < 2; s++) {
        addBush(gx + 4 + rng() * Math.max(2, gw - 8), gz + 4 + rng() * Math.max(2, gd - 8), 3.4, 4.8, 2.0);
      }
    });

    // Far-west avenue old-tree belt (west of 花园路 x: 2..14)
    fillTreeZone(2, 74, 12, 540, 15.2, 18.0, 23.5, 0.99, 1.44, 1.68, true, false);
    for (let sz = 86; sz <= 604; sz += 34) {
      addBush(3 + rng() * 10, sz + (rng() - 0.5) * 6, 3.4, 5.0, 2.05);
    }

    // East bank riverside brush & mature waterside trees (east of 牌楼港 x: 1266..1278)
    fillTreeZone(1266, 74, 11, 540, 40.0, 13.0, 18.0, 0.78, 1.32, 1.52, true, true);
    for (let sz = 88; sz <= 604; sz += 32) {
      if (rng() < 0.75) {
        addBush(1268 + rng() * 7, sz + (rng() - 0.5) * 6, 3.0, 4.6, 2.0);
      }
    }

    // 芦荡路 North Sidewalk Avenue Trees (z = 5.5) & South Carriageway-to-Bikelane Median Trees (z = 59.5)
    for (let x = 94; x <= 1186; x += 24) {
      if (x > 670 && x < 768) continue; // Keep North Gate intersection clear
      addTree(x + (rng() - 0.5) * 2.5, 5.5, 12.5, 16.2, 1.32, 1.54, false, false);
      if (Math.abs(x - 642) >= 16) {
        addTree(x + (rng() - 0.5) * 2.2, 59.5, 10.0, 13.5, 1.28, 1.48, false, true);
        addBush(x + 12, 59.5, 2.6, 3.8, 2.2);
      }
    }

    // Ornamental bushes flanking North Gate feature wall
    addBush(678, 76.5, 3.2, 4.4, 1.9);
    addBush(670, 76.5, 3.0, 4.2, 1.85);
  }

  private applyWindSwayShader(mat: THREE.MeshStandardMaterial): void {
    const windUniform = this.windTimeUniform;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;`,
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float wPhase = instanceMatrix[3][0] * 0.07 + instanceMatrix[3][2] * 0.055;
        #else
          float wPhase = 0.0;
        #endif
        float wHeight = smoothstep(0.22, 1.0, position.y);
        float swayX = sin(uWindTime * 1.45 + wPhase + position.y * 2.8) * 0.016 * wHeight;
        float swayZ = cos(uWindTime * 1.15 + wPhase * 1.3 + position.x * 2.4) * 0.013 * wHeight;
        transformed.x += swayX;
        transformed.z += swayZ;`,
      );
    };
    mat.customProgramCacheKey = () => 'blq-foliage-wind-v1';
  }

  private async loadAssetsAndPopulate(anisotropy: number): Promise<void> {
    const baseUri = typeof document !== 'undefined' ? document.baseURI : window.location.href;
    const texLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();

    const loadTex = async (relPath: string, srgb: boolean, repeat: boolean): Promise<THREE.Texture> => {
      const url = new URL(relPath, baseUri).href;
      const tex = await texLoader.loadAsync(url);
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = anisotropy;
      if (repeat) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(1, 3);
      } else {
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
      }
      tex.needsUpdate = true;
      return tex;
    };

    try {
      const [barkColor, barkNormal, leafOak, leafAsh, loadedGlbs] = await Promise.all([
        loadTex('textures/foliage/bark_color.jpg', true, true),
        loadTex('textures/foliage/bark_normal.jpg', false, true),
        loadTex('textures/foliage/leaf_oak.webp', true, false),
        loadTex('textures/foliage/leaf_ash.webp', true, false),
        Promise.all(
          ARCHETYPES.map(async (cfg) => {
            const url = new URL(cfg.file, baseUri).href;
            const gltf = await gltfLoader.loadAsync(url);
            return { cfg, gltf };
          }),
        ),
      ]);

      if (this.disposed) {
        barkColor.dispose();
        barkNormal.dispose();
        leafOak.dispose();
        leafAsh.dispose();
        return;
      }

      this.disposables.push(barkColor, barkNormal, leafOak, leafAsh);

      const barkMat = new THREE.MeshStandardMaterial({
        map: barkColor,
        normalMap: barkNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: '#c9b7a2',
        roughness: 0.94,
        metalness: 0.0,
      });
      this.disposables.push(barkMat);

      const leafTextures: Record<LeafTexKey, THREE.Texture> = {
        oak: leafOak,
        ash: leafAsh,
      };
      const leafMats: Record<LeafTexKey, THREE.MeshStandardMaterial> = {} as Record<
        LeafTexKey,
        THREE.MeshStandardMaterial
      >;
      const leafDepthMats: Record<LeafTexKey, THREE.MeshDepthMaterial> = {} as Record<
        LeafTexKey,
        THREE.MeshDepthMaterial
      >;

      (['oak', 'ash'] as LeafTexKey[]).forEach((k) => {
        const lm = new THREE.MeshStandardMaterial({
          map: leafTextures[k],
          color: '#ffffff',
          alphaTest: 0.25,
          side: THREE.DoubleSide,
          roughness: 0.82,
          metalness: 0.0,
        });
        this.applyWindSwayShader(lm);
        const dm = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
          map: leafTextures[k],
          alphaTest: 0.34,
        });
        leafMats[k] = lm;
        leafDepthMats[k] = dm;
        this.disposables.push(lm, dm);
      });

      const byArch = new Map<FoliageArchetypeId, FoliageInstanceSpec[]>();
      for (const inst of this.instances) {
        const list = byArch.get(inst.archetype) ?? [];
        list.push(inst);
        byArch.set(inst.archetype, list);
      }

      const dummy = new THREE.Object3D();

      for (const { cfg, gltf } of loadedGlbs) {
        const list = byArch.get(cfg.id);
        let branchGeom: THREE.BufferGeometry | null = null;
        let leafGeom: THREE.BufferGeometry | null = null;

        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh || !m.geometry) return;
          const n = m.name.toLowerCase();
          if (n.includes('branch')) {
            branchGeom = m.geometry.clone();
            branchGeom.applyMatrix4(m.matrixWorld);
          } else if (n.includes('leave') || n.includes('leaf')) {
            leafGeom = m.geometry.clone();
            leafGeom.applyMatrix4(m.matrixWorld);
          }
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mm) => mm?.dispose());
        });

        if (!list || list.length === 0) {
          (branchGeom as THREE.BufferGeometry | null)?.dispose();
          (leafGeom as THREE.BufferGeometry | null)?.dispose();
          continue;
        }

        // Bushes render foliage-only (internal twigs are invisible inside dense shrub crowns, saving ~50% bush tris)
        if (branchGeom && cfg.id !== 'bush-lush') {
          const bg = branchGeom as THREE.BufferGeometry;
          this.disposables.push(bg);
          const bInst = new THREE.InstancedMesh(bg, barkMat, list.length);
          bInst.castShadow = cfg.castLeafShadow;
          bInst.receiveShadow = true;
          list.forEach((item, idx) => {
            // Keep mature old-tree trunks sturdy & wide-limbed without looking horizontally stretched
            const trunkSpread = 1.0 + (item.widthMult - 1.0) * 0.56;
            dummy.position.set(item.x, -0.08, item.z);
            dummy.rotation.set(item.tiltX, item.yaw, item.tiltZ);
            dummy.scale.set(item.height * trunkSpread, item.height, item.height * trunkSpread);
            dummy.updateMatrix();
            bInst.setMatrixAt(idx, dummy.matrix);
          });
          bInst.instanceMatrix.needsUpdate = true;
          this.group.add(bInst);
          this.disposables.push(bInst);
        } else if (branchGeom) {
          (branchGeom as THREE.BufferGeometry).dispose();
        }

        if (leafGeom) {
          const lg = leafGeom as THREE.BufferGeometry;
          enhanceOldTreeLeafGeometry(lg, cfg.id);
          this.disposables.push(lg);
          const lInst = new THREE.InstancedMesh(lg, leafMats[cfg.leafTex], list.length);
          lInst.castShadow = cfg.castLeafShadow;
          lInst.receiveShadow = true;
          if (cfg.castLeafShadow) {
            lInst.customDepthMaterial = leafDepthMats[cfg.leafTex];
          }
          list.forEach((item, idx) => {
            dummy.position.set(item.x, -0.08, item.z);
            dummy.rotation.set(item.tiltX, item.yaw, item.tiltZ);
            dummy.scale.set(item.height * item.widthMult, item.height, item.height * item.widthMult);
            dummy.updateMatrix();
            lInst.setMatrixAt(idx, dummy.matrix);
            lInst.setColorAt(idx, item.leafTint);
          });
          lInst.instanceMatrix.needsUpdate = true;
          if (lInst.instanceColor) lInst.instanceColor.needsUpdate = true;
          this.group.add(lInst);
          this.disposables.push(lInst);
        }
      }
    } catch (err) {
      console.warn('[FoliageFleetSystem] Failed to load realistic botanical models:', err);
    }
  }

  public update(elapsedSec: number): void {
    this.windTimeUniform.value = elapsedSec;
  }

  public dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
