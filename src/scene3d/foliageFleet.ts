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

/** Authentic year-round Suzhou evergreen camphor, osmanthus & willow foliage tints */
const EVERGREEN_LEAF_TINTS = [
  '#edf5e6', // fresh sunlit camphor
  '#dfebd4', // vibrant Jiangnan green
  '#cedfc2', // lush deep evergreen
  '#e6efda', // subtle warm olive-green highlight
  '#c4d9ba', // shaded mature camphor
  '#d7e6cb', // natural park green
] as const;

/** Slightly brighter tender-green tints for low shrubs & vegetable border hedgerows */
const SHRUB_LEAF_TINTS = [
  '#e8f3dc',
  '#dcedcf',
  '#cfe3c4',
  '#eef5df',
] as const;

interface WindUniformRef {
  value: number;
}

/**
 * Loads 5 lightweight pre-baked botanical tree & bush GLBs (multi-level gnarled branching trunks
 * + real photographed alpha-cutout leaf cards with spherical normal shading, dappled leafy
 * shadow maps, and subtle GPU wind sway) calibrated zone-by-zone to the community's actual layout.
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
    // Keep clear of North Gate Community Service Station & East bulletin/flagpole plaza
    const sx = COMMUNITY_SERVICE_STATION.x;
    const sz = COMMUNITY_SERVICE_STATION.z;
    if (x > sx - 10 && x < sx + 16 && z > sz - 10 && z < sz + 11) return true;
    // Keep clear of North Gate feature wall & Yangzhong intersection
    if (x > 684 && x < 756 && z > 66 && z < 92) return true;
    // Keep clear of Ludang Rd Bus Stop Shelter (642, 64.2)
    if (Math.abs(x - 642) < 12 && Math.abs(z - 64.2) < 6) return true;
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
        if (r < 0.55) return 'courtyard-tree';
        if (r < 0.8) return 'willow-ash';
        return 'camphor-broad';
      }
      if (preferWillow) {
        if (r < 0.55) return 'willow-ash';
        if (r < 0.82) return 'camphor-tall';
        return 'camphor-broad';
      }
      if (r < 0.48) return 'camphor-broad';
      if (r < 0.78) return 'camphor-tall';
      if (r < 0.92) return 'willow-ash';
      return 'courtyard-tree';
    };

    const addTree = (
      x: number,
      z: number,
      hMin: number,
      hMax: number,
      widthMin = 0.98,
      widthMax = 1.2,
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
        tiltX: (rng() - 0.5) * 0.05,
        tiltZ: (rng() - 0.5) * 0.05,
        leafTint: pickTreeTint(),
      });
    };

    const addBush = (x: number, z: number, hMin = 2.4, hMax = 4.0, widthMult = 1.3) => {
      if (this.isNearObstacle(x, z)) return;
      this.instances.push({
        archetype: 'bush-lush',
        x,
        z,
        height: hMin + rng() * (hMax - hMin),
        widthMult: widthMult * (0.9 + rng() * 0.25),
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
      widthMin = 1.0,
      widthMax = 1.22,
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
          const tx = x + (c + 0.2 + rng() * 0.6) * stepX;
          const tz = z + (r + 0.2 + rng() * 0.6) * stepZ;
          addTree(tx, tz, hMin, hMax, widthMin, widthMax, preferWillow, compact);
        }
      }
    };

    GREEN_ZONES.forEach(([gx, gz, gw, gd], idx) => {
      // 1. North Perimeter Green Belts (idx 0, 1): dense continuous evergreen camphor wall
      if (idx === 0 || idx === 1) {
        fillTreeZone(gx + 2, gz + 2, gw - 4, gd - 4, 12.2, 14.5, 18.5, 0.98, 1.08, 1.26, false, false);
        for (let sx = gx + 8; sx < gx + gw - 8; sx += 24) {
          addBush(sx + (rng() - 0.5) * 6, gz + 4 + rng() * (gd - 8), 2.5, 3.9, 1.35);
        }
        return;
      }

      // 2. West Perimeter Green Belt along 花园路 (idx 2): thick double-staggered mature evergreen belt
      if (idx === 2) {
        fillTreeZone(gx + 2, gz + 2, gw - 4, gd - 4, 13.0, 15.0, 19.5, 0.98, 1.08, 1.28, false, false);
        for (let sz = gz + 10; sz < gz + gd - 10; sz += 26) {
          addBush(gx + 5 + rng() * (gw - 10), sz + (rng() - 0.5) * 6, 2.6, 4.1, 1.35);
        }
        return;
      }

      // 3. East Canal West Bank along 牌楼港 (idx 3): dense NE & SE ends, open sparse middle embankment!
      if (idx === 3) {
        // NE dense grove (z = 76..182)
        fillTreeZone(gx + 2, 78, gw - 4, 102, 13.5, 13.5, 17.8, 0.94, 1.04, 1.22, true, false);
        // Middle open riverside embankment (z = 185..432): sparse small trees + low bank shrubs so canal reads openly
        fillTreeZone(gx + 3, 190, gw - 6, 238, 36.0, 8.5, 12.2, 0.72, 0.95, 1.12, true, true);
        for (let sz = 188; sz <= 430; sz += 22) {
          if (rng() < 0.75) {
            addBush(gx + 4 + rng() * (gw - 8), sz + (rng() - 0.5) * 5, 2.0, 3.4, 1.3);
          }
        }
        // SE dense riverside tree belt returning thickly (z = 436..614)
        fillTreeZone(gx + 2, 438, gw - 4, 174, 13.5, 13.5, 18.0, 0.95, 1.04, 1.24, true, false);
        return;
      }

      // 4. South Perimeter Green Belts north of 益和路 (idx 4, 5): continuous full-canopy tree row
      if (idx === 4 || idx === 5) {
        fillTreeZone(gx + 2, gz + 2, gw - 4, gd - 4, 13.0, 13.8, 17.8, 0.98, 1.06, 1.24, false, false);
        for (let sx = gx + 10; sx < gx + gw - 10; sx += 28) {
          addBush(sx + (rng() - 0.5) * 6, gz + 3 + rng() * (gd - 6), 2.4, 3.8, 1.35);
        }
        return;
      }

      // 5. South-of-益和路 Street Tree Belt (idx 6, 7)
      if (idx === 6 || idx === 7) {
        fillTreeZone(gx + 3, gz + 2, gw - 6, gd - 4, 16.5, 11.5, 15.2, 0.92, 1.02, 1.2, false, false);
        for (let sx = gx + 12; sx < gx + gw - 12; sx += 30) {
          addBush(sx + (rng() - 0.5) * 6, gz + gd * 0.5, 2.2, 3.5, 1.3);
        }
        return;
      }

      // 6. East Zone Vacant Vertical Column Rows 11-8 (idx 8, 9, 10, 11): lush low-medium shrubbery & garden beds
      if (idx >= 8 && idx <= 11) {
        const bCols = Math.max(2, Math.floor(gw / 9.5));
        const bRows = Math.max(3, Math.floor(gd / 9.5));
        for (let r = 0; r < bRows; r++) {
          for (let c = 0; c < bCols; c++) {
            addBush(
              gx + (c + 0.25 + rng() * 0.5) * (gw / bCols),
              gz + (r + 0.25 + rng() * 0.5) * (gd / bRows),
              2.6,
              4.3,
              1.4,
            );
          }
        }
        // Widest top plot (idx 8) has 2 compact courtyard trees
        if (idx === 8) {
          addTree(gx + gw * 0.35, gz + gd * 0.4, 8.2, 10.2, 0.95, 1.1, false, true);
          addTree(gx + gw * 0.72, gz + gd * 0.65, 7.8, 9.6, 0.95, 1.1, false, true);
        }
        return;
      }

      // 7. East Zone Row 6 Signature Dense Mature Community Grove (idx 12: [986, 323, 77, 37])
      if (idx === 12) {
        fillTreeZone(gx + 3, gz + 3, gw - 6, gd - 6, 11.5, 15.0, 18.5, 0.98, 1.12, 1.28, false, false);
        for (let s = 0; s < 10; s++) {
          addBush(gx + 4 + rng() * (gw - 8), gz + 4 + rng() * (gd - 8), 2.8, 4.4, 1.35);
        }
        return;
      }

      // 8. East Zone Rows 4, 3, 2 Open Flat Vegetable Gardens (idx 13, 14, 15): low crop hedges only, ZERO tall trees!
      if (idx === 13 || idx === 14 || idx === 15) {
        for (let rz = gz + 5; rz < gz + gd - 3; rz += 9.5) {
          for (let rx = gx + 5; rx < gx + gw - 4; rx += 10.5) {
            if (rng() < 0.82) {
              addBush(rx + (rng() - 0.5) * 2.4, rz + (rng() - 0.5) * 1.4, 1.4, 2.2, 1.45);
            }
          }
        }
        return;
      }

      // 9. West Zone Long Green Belt Between Parking Lots (idx 16: [133, 424, 275, 20]): dense continuous lush hedge & trees
      if (idx === 16) {
        fillTreeZone(gx + 3, gz + 2, gw - 6, gd - 4, 12.2, 10.5, 14.0, 0.98, 1.06, 1.24, false, false);
        for (let sx = gx + 6; sx < gx + gw - 6; sx += 14) {
          addBush(sx + (rng() - 0.5) * 3, gz + 4 + rng() * (gd - 8), 2.5, 3.9, 1.4);
        }
        return;
      }

      // 10. Middle Zone Pocket Beside Parking Lot (idx 17: [491, 411, 40, 33]): compact 3-tree lush evergreen cluster
      if (idx === 17) {
        addTree(gx + 14, gz + 15, 11.8, 14.2, 1.05, 1.22, false, false);
        addTree(gx + 28, gz + 13, 12.2, 14.8, 1.05, 1.22, false, false);
        addTree(gx + 22, gz + 25, 10.5, 13.0, 1.0, 1.18, false, false);
        for (let s = 0; s < 4; s++) {
          addBush(gx + 6 + rng() * (gw - 12), gz + 6 + rng() * (gd - 12), 2.4, 3.7, 1.3);
        }
        return;
      }

      // 11. West Zone Row 3 Open Unpaved Strip South of Belt (idx 18, 19): scattered low scrub bushes only, ZERO tall trees
      if (idx === 18 || idx === 19) {
        for (let sx = gx + 6; sx < gx + gw - 5; sx += 16) {
          if (rng() < 0.62) {
            addBush(sx + (rng() - 0.5) * 5, gz + 3 + rng() * (gd - 6), 1.7, 3.0, 1.25);
          }
        }
        return;
      }

      // 12. East Zone Row 7/6 Patchy Strip North of Parking Lot (idx 20: [916, 281, 170, 15]): sparse small trees + bushes
      if (idx === 20) {
        fillTreeZone(gx + 8, gz + 2, gw - 16, gd - 4, 36.0, 6.8, 9.2, 0.78, 0.95, 1.1, false, true);
        for (let sx = gx + 6; sx < gx + gw - 6; sx += 13) {
          if (rng() < 0.72) {
            addBush(sx + (rng() - 0.5) * 4, gz + 3 + rng() * (gd - 6), 2.0, 3.5, 1.3);
          }
        }
        return;
      }

      // 13. Small Single-Lot Courtyard Pockets (idx 21, 22, 23, 24)
      addTree(gx + gw * 0.5, gz + gd * 0.48, 9.5, 12.5, 0.98, 1.16, false, true);
      if (gw > 22 || gd > 28) {
        addTree(gx + gw * 0.32, gz + gd * 0.68, 8.2, 10.6, 0.95, 1.12, false, true);
      }
      for (let s = 0; s < 3; s++) {
        addBush(gx + 3 + rng() * Math.max(2, gw - 6), gz + 3 + rng() * Math.max(2, gd - 6), 2.2, 3.4, 1.25);
      }
    });

    // Far-west avenue tree belt (west of 花园路 x: 3..14)
    fillTreeZone(3, 76, 11, 535, 14.5, 14.5, 18.5, 0.96, 1.06, 1.24, true, false);
    // East bank riverside brush & sparse trees (east of 牌楼港 x: 1266..1278)
    fillTreeZone(1266, 74, 11, 540, 38.0, 8.5, 13.0, 0.72, 0.95, 1.12, true, true);
    for (let sz = 86; sz <= 605; sz += 28) {
      if (rng() < 0.7) {
        addBush(1268 + rng() * 7, sz + (rng() - 0.5) * 6, 2.0, 3.4, 1.3);
      }
    }

    // 芦荡路 North Sidewalk Avenue Trees (z = 5.5) & South Carriageway-to-Bikelane Median Trees (z = 59.5)
    for (let x = 95; x <= 1185; x += 24) {
      if (x > 672 && x < 766) continue; // Keep North Gate intersection clear
      addTree(x + (rng() - 0.5) * 2.5, 5.5, 8.5, 11.2, 0.9, 1.08, false, true);
      if (Math.abs(x - 642) >= 14) {
        addTree(x + (rng() - 0.5) * 2.2, 59.5, 6.5, 8.6, 0.88, 1.04, false, true);
        if (rng() < 0.7) {
          addBush(x + 12, 59.5, 1.6, 2.4, 1.25);
        }
      }
    }

    // Ornamental bushes flanking North Gate feature wall
    addBush(681, 76.5, 2.6, 3.5, 1.45);
    addBush(676, 76.5, 2.4, 3.2, 1.35);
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
          alphaTest: 0.34,
          side: THREE.DoubleSide,
          roughness: 0.8,
          metalness: 0.0,
        });
        this.applyWindSwayShader(lm);
        const dm = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
          map: leafTextures[k],
          alphaTest: 0.42,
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

        if (branchGeom) {
          const bg = branchGeom as THREE.BufferGeometry;
          this.disposables.push(bg);
          const bInst = new THREE.InstancedMesh(bg, barkMat, list.length);
          bInst.castShadow = cfg.castLeafShadow;
          bInst.receiveShadow = true;
          list.forEach((item, idx) => {
            dummy.position.set(item.x, -0.08, item.z);
            dummy.rotation.set(item.tiltX, item.yaw, item.tiltZ);
            dummy.scale.set(item.height * item.widthMult, item.height, item.height * item.widthMult);
            dummy.updateMatrix();
            bInst.setMatrixAt(idx, dummy.matrix);
          });
          bInst.instanceMatrix.needsUpdate = true;
          this.group.add(bInst);
          this.disposables.push(bInst);
        }

        if (leafGeom) {
          const lg = leafGeom as THREE.BufferGeometry;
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
