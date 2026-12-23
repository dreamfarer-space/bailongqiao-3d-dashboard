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

type LeafTexKey = 'oak' | 'ash' | 'aspen';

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
  { id: 'courtyard-tree', file: 'models/trees/courtyard-tree.glb', leafTex: 'aspen', castLeafShadow: true },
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

/** Subtle sunlit tint multipliers applied over real photographed green leaf textures */
const GREEN_LEAF_TINTS = [
  '#f2f7ec', // fresh sunlit camphor
  '#e3eed8', // vibrant summer green
  '#d3e4c9', // lush deep jade green
  '#ebf2dc', // warm olive-green highlight
  '#c8ddc0', // shaded mature green
  '#dcead1', // natural Jiangnan foliage
] as const;

/** Warm golden-olive tints for occasional osmanthus/ginkgo courtyard accents */
const ACCENT_LEAF_TINTS = [
  '#d8e5a6', // sunlit olive-gold
  '#e8dfa6', // soft warm golden osmanthus
  '#cbe09e', // fresh spring-olive
] as const;

interface WindUniformRef {
  value: number;
}

/**
 * Loads 5 lightweight pre-baked botanical tree & bush GLBs (multi-level gnarled branching trunks
 * + real photographed alpha-cutout leaf cards with spherical normal shading, dappled leafy
 * shadow maps, and subtle GPU wind sway) and renders all neighborhood greenery via InstancedMesh.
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

    const pickGreenTint = () =>
      new THREE.Color(GREEN_LEAF_TINTS[Math.floor(rng() * GREEN_LEAF_TINTS.length)]);
    const pickAccentTint = () =>
      new THREE.Color(ACCENT_LEAF_TINTS[Math.floor(rng() * ACCENT_LEAF_TINTS.length)]);

    const pickTreeArchetype = (preferWillow: boolean, allowAccent: boolean): FoliageArchetypeId => {
      const r = rng();
      if (preferWillow) {
        if (r < 0.52) return 'willow-ash';
        if (r < 0.8) return 'camphor-tall';
        return 'camphor-broad';
      }
      if (allowAccent && r > 0.86) return 'courtyard-tree';
      if (r < 0.44) return 'camphor-broad';
      if (r < 0.74) return 'camphor-tall';
      return 'willow-ash';
    };

    const addTree = (
      x: number,
      z: number,
      hMin: number,
      hMax: number,
      preferWillow = false,
      allowAccent = true,
    ) => {
      if (this.isNearObstacle(x, z)) return;
      const arch = pickTreeArchetype(preferWillow, allowAccent);
      const height = hMin + rng() * (hMax - hMin);
      this.instances.push({
        archetype: arch,
        x,
        z,
        height,
        widthMult: 0.9 + rng() * 0.24,
        yaw: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.06,
        tiltZ: (rng() - 0.5) * 0.06,
        leafTint: arch === 'courtyard-tree' ? pickAccentTint() : pickGreenTint(),
      });
    };

    const addBush = (x: number, z: number, hMin = 2.6, hMax = 4.4, widthMult = 1.25) => {
      if (this.isNearObstacle(x, z)) return;
      this.instances.push({
        archetype: 'bush-lush',
        x,
        z,
        height: hMin + rng() * (hMax - hMin),
        widthMult: widthMult * (0.88 + rng() * 0.28),
        yaw: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.05,
        tiltZ: (rng() - 0.5) * 0.05,
        leafTint: pickGreenTint(),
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
      preferWillow = false,
      allowAccent = true,
    ) => {
      const cols = Math.max(1, Math.floor(w / spacing));
      const rows = Math.max(1, Math.floor(d / spacing));
      const stepX = w / cols;
      const stepZ = d / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() > density) continue;
          const tx = x + (c + 0.22 + rng() * 0.56) * stepX;
          const tz = z + (r + 0.22 + rng() * 0.56) * stepZ;
          addTree(tx, tz, hMin, hMax, preferWillow, allowAccent);
        }
      }
    };

    // Vegetable plot indices in GREEN_ZONES (keep open for green crop furrows, add low bushes + corner fruit tree)
    const veggieIndices = new Set([13, 14, 15]);

    GREEN_ZONES.forEach(([gx, gz, gw, gd], idx) => {
      if (veggieIndices.has(idx)) {
        for (let sx = gx + 4.5; sx < gx + gw - 3.5; sx += 11) {
          addBush(sx + (rng() - 0.5) * 2.2, gz + 2.4, 2.2, 3.4, 1.35);
        }
        addTree(gx + 4.0, gz + gd - 4.5, 9.5, 11.8, false, true);
        return;
      }

      if (idx === 12) {
        // [986, 323, 77, 37] Dense mature community camphor grove
        fillTreeZone(gx + 3, gz + 3, gw - 6, gd - 6, 15.0, 14.5, 18.5, 0.94, false, true);
        for (let s = 0; s < 8; s++) {
          addBush(gx + 4 + rng() * (gw - 8), gz + 4 + rng() * (gd - 8), 3.0, 4.5, 1.3);
        }
        return;
      }

      if (idx <= 7) {
        // Major perimeter green belts (North, West, East riverside, South inner & outer)
        const isRiverside = idx === 3;
        fillTreeZone(gx + 2, gz + 2, gw - 4, gd - 4, 18.0, 12.8, 17.5, 0.9, isRiverside, idx !== 3);
        // Understory ornamental shrubs for lush layered roadside landscaping
        const bushCount = Math.min(18, Math.max(4, Math.floor(Math.max(gw, gd) / 34)));
        for (let s = 0; s < bushCount; s++) {
          addBush(gx + 3 + rng() * Math.max(2, gw - 6), gz + 3 + rng() * Math.max(2, gd - 6), 2.5, 4.2, 1.3);
        }
      } else {
        // Internal pocket green belts & vacant courtyard gardens
        fillTreeZone(gx + 2.5, gz + 2.5, Math.max(4, gw - 5), Math.max(4, gd - 5), 17.5, 10.5, 14.8, 0.84, false, true);
        const shrubCount = Math.min(10, Math.max(2, Math.floor((gw + gd) / 24)));
        for (let s = 0; s < shrubCount; s++) {
          addBush(gx + 2 + rng() * Math.max(1, gw - 4), gz + 2 + rng() * Math.max(1, gd - 4), 2.4, 3.9, 1.25);
        }
      }
    });

    // Far-west avenue tree belt (west of 花园路 x: 3..13)
    fillTreeZone(3, 76, 10, 535, 19.5, 13.0, 17.8, 0.9, true, false);
    // East bank riverside willow/camphor strip (east of 牌楼港 x: 1267..1278)
    fillTreeZone(1267, 74, 11, 540, 22.0, 12.8, 17.2, 0.86, true, false);
    // North Arterial Road (芦荡路) north sidewalk avenue trees
    for (let x = 85; x < 1190; x += 40) {
      if (x > 685 && x < 758) continue;
      addTree(x + (rng() - 0.5) * 4, 6.2, 11.5, 14.8, false, false);
    }
    // Ornamental bushes flanking North Gate feature wall
    addBush(681, 76.5, 2.8, 3.6, 1.45);
    addBush(676, 76.5, 2.5, 3.3, 1.35);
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
      const [barkColor, barkNormal, leafOak, leafAsh, leafAspen, loadedGlbs] = await Promise.all([
        loadTex('textures/foliage/bark_color.jpg', true, true),
        loadTex('textures/foliage/bark_normal.jpg', false, true),
        loadTex('textures/foliage/leaf_oak.webp', true, false),
        loadTex('textures/foliage/leaf_ash.webp', true, false),
        loadTex('textures/foliage/leaf_aspen.webp', true, false),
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
        leafAspen.dispose();
        return;
      }

      this.disposables.push(barkColor, barkNormal, leafOak, leafAsh, leafAspen);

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
        aspen: leafAspen,
      };
      const leafMats: Record<LeafTexKey, THREE.MeshStandardMaterial> = {} as Record<
        LeafTexKey,
        THREE.MeshStandardMaterial
      >;
      const leafDepthMats: Record<LeafTexKey, THREE.MeshDepthMaterial> = {} as Record<
        LeafTexKey,
        THREE.MeshDepthMaterial
      >;

      (['oak', 'ash', 'aspen'] as LeafTexKey[]).forEach((k) => {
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

      // Group instances by archetype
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
