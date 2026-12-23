import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { PARKING_ZONES } from '../data/spatialLayout';
import { createRng } from './textures';

type CarArchetypeId = 'sedan' | 'suv' | 'hatchback' | 'minivan';

type MaterialRole =
  | 'paint'
  | 'glass'
  | 'chrome'
  | 'alloy'
  | 'tire'
  | 'trim'
  | 'headlight'
  | 'taillight';

interface ArchetypeConfig {
  id: CarArchetypeId;
  file: string;
  targetLength: number;
  /** Front headlight split threshold for models whose lamp_housing covers front+rear */
  frontHousingZFrac?: number;
}

const ARCHETYPE_CONFIGS: readonly ArchetypeConfig[] = [
  {
    id: 'sedan',
    file: 'models/cars/family-sedan-lod2.glb',
    targetLength: 8.5,
    frontHousingZFrac: 0.34,
  },
  {
    id: 'suv',
    file: 'models/cars/suv-lod2.glb',
    targetLength: 8.35,
  },
  {
    id: 'hatchback',
    file: 'models/cars/hatchback-lod2.glb',
    targetLength: 7.45,
  },
  {
    id: 'minivan',
    file: 'models/cars/family-minivan-lod2.glb',
    targetLength: 8.85,
  },
] as const;

/** Authentic Chinese neighborhood car paint distribution (whites, silvers, greys, navies, occasional accents) */
const REALISTIC_PAINT_PALETTE = [
  '#f0f1ee', // pearl white
  '#e6e9eb', // glacier white
  '#f3f2ed', // ivory white
  '#c4cbd1', // metallic silver
  '#aeb6be', // titanium silver
  '#69727b', // gunmetal grey
  '#454c54', // charcoal grey
  '#272c32', // obsidian black
  '#30465f', // midnight navy
  '#4e657a', // slate steel blue
  '#d2c8b8', // warm champagne
  '#7b8a84', // sage silver
  '#963632', // metallic crimson
] as const;

interface BakedArchetype {
  id: CarArchetypeId;
  geometries: Partial<Record<MaterialRole, THREE.BufferGeometry>>;
}

interface ParkedCarSpec {
  archetype: CarArchetypeId;
  x: number;
  z: number;
  yaw: number;
  color: THREE.Color;
}

interface MovingCarSpec {
  archetype: CarArchetypeId;
  axis: 'x' | 'z';
  fixedCoord: number;
  pos: number;
  min: number;
  max: number;
  speed: number;
  dir: 1 | -1;
  color: THREE.Color;
}

interface MovingCarBinding {
  spec: MovingCarSpec;
  instanceIndex: number;
  meshes: THREE.InstancedMesh[];
}

function classifyMaterial(matNameRaw: string): MaterialRole | 'housing_split' {
  const n = matNameRaw.toLowerCase();
  if (n === 'paint' || n.startsWith('paint_') || n.startsWith('paint.')) return 'paint';
  if (n.includes('mirror_glass') || n.includes('chrome') || n.includes('rim_machined') || n.includes('plate_blank') || n.includes('reflector')) {
    return 'chrome';
  }
  if (n.includes('rim_paint')) return 'alloy';
  if (n.includes('glass') || n.includes('backlight')) return 'glass';
  if (n.includes('light_front') || n.includes('lens_clear')) return 'headlight';
  if (n.includes('light_rear') || n.includes('lamp_red') || n.includes('lens_red')) return 'taillight';
  if (n.includes('tire') || n.includes('rubber')) return 'tire';
  if (n.includes('lamp_housing')) return 'housing_split';
  return 'trim';
}

function buildRoleGeometry(positions: number[], normals: number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Extracts and bakes all child meshes of a loaded GLTF vehicle into normalized (+Z forward,
 * tires grounded at y = 0, centered on X/Z, uniform scaled to targetLength) Float32 role buckets.
 * Safely de-quantizes KHR_mesh_quantization Int16/Int8 buffers and preserves triangle winding.
 */
function bakeGltfVehicle(root: THREE.Object3D, cfg: ArchetypeConfig): BakedArchetype {
  root.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(root);
  const size = rawBox.getSize(new THREE.Vector3());
  const center = rawBox.getCenter(new THREE.Vector3());

  const zSpan = Math.max(0.001, size.z);
  const scale = cfg.targetLength / zSpan;

  const translateMat = new THREE.Matrix4().makeTranslation(-center.x, -rawBox.min.y, -center.z);
  const scaleMat = new THREE.Matrix4().makeScale(scale, scale, scale);
  const normalizeMat = scaleMat.multiply(translateMat);

  const buckets: Record<MaterialRole, { pos: number[]; norm: number[] }> = {
    paint: { pos: [], norm: [] },
    glass: { pos: [], norm: [] },
    chrome: { pos: [], norm: [] },
    alloy: { pos: [], norm: [] },
    tire: { pos: [], norm: [] },
    trim: { pos: [], norm: [] },
    headlight: { pos: [], norm: [] },
    taillight: { pos: [], norm: [] },
  };

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();
  const combinedMat = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();

  const frontZCut = cfg.frontHousingZFrac ? cfg.targetLength * cfg.frontHousingZFrac : Infinity;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    const geom = mesh.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr) return;
    const normAttr = geom.getAttribute('normal');
    const indexAttr = geom.getIndex();

    combinedMat.copy(normalizeMat).multiply(mesh.matrixWorld);
    normalMat.getNormalMatrix(combinedMat);
    const flipWinding = combinedMat.determinant() < 0;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups =
      geom.groups && geom.groups.length > 0
        ? geom.groups
        : [{ start: 0, count: indexAttr ? indexAttr.count : posAttr.count, materialIndex: 0 }];

    for (const grp of groups) {
      const mat = mats[grp.materialIndex ?? 0];
      const matName = mat && typeof mat.name === 'string' ? mat.name : '';
      const roleOrSplit = classifyMaterial(matName);

      const start = grp.start;
      const end = Math.min(start + grp.count, indexAttr ? indexAttr.count : posAttr.count);

      for (let i = start; i + 2 < end; i += 3) {
        const idx0 = indexAttr ? indexAttr.getX(i) : i;
        const idx1 = indexAttr ? indexAttr.getX(flipWinding ? i + 2 : i + 1) : flipWinding ? i + 2 : i + 1;
        const idx2 = indexAttr ? indexAttr.getX(flipWinding ? i + 1 : i + 2) : flipWinding ? i + 1 : i + 2;

        v0.set(posAttr.getX(idx0), posAttr.getY(idx0), posAttr.getZ(idx0)).applyMatrix4(combinedMat);
        v1.set(posAttr.getX(idx1), posAttr.getY(idx1), posAttr.getZ(idx1)).applyMatrix4(combinedMat);
        v2.set(posAttr.getX(idx2), posAttr.getY(idx2), posAttr.getZ(idx2)).applyMatrix4(combinedMat);

        if (normAttr) {
          n0.set(normAttr.getX(idx0), normAttr.getY(idx0), normAttr.getZ(idx0)).applyMatrix3(normalMat).normalize();
          n1.set(normAttr.getX(idx1), normAttr.getY(idx1), normAttr.getZ(idx1)).applyMatrix3(normalMat).normalize();
          n2.set(normAttr.getX(idx2), normAttr.getY(idx2), normAttr.getZ(idx2)).applyMatrix3(normalMat).normalize();
        } else {
          e1.subVectors(v1, v0);
          e2.subVectors(v2, v0);
          faceN.crossVectors(e1, e2).normalize();
          n0.copy(faceN);
          n1.copy(faceN);
          n2.copy(faceN);
        }

        let role: MaterialRole;
        if (roleOrSplit === 'housing_split') {
          const cz = (v0.z + v1.z + v2.z) / 3;
          role = cz > frontZCut ? 'headlight' : 'trim';
        } else {
          role = roleOrSplit;
        }

        const b = buckets[role];
        b.pos.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z);
        b.norm.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
      }
    }
  });

  const geometries: Partial<Record<MaterialRole, THREE.BufferGeometry>> = {};
  (Object.keys(buckets) as MaterialRole[]).forEach((role) => {
    const b = buckets[role];
    if (b.pos.length >= 9) {
      geometries[role] = buildRoleGeometry(b.pos, b.norm);
    }
  });

  return { id: cfg.id, geometries };
}

function disposeGltfScene(root: THREE.Object3D): void {
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m || seenMats.has(m)) continue;
      seenMats.add(m);
      const rec = m as unknown as Record<string, unknown>;
      for (const val of Object.values(rec)) {
        if (val && typeof val === 'object' && 'isTexture' in val && (val as THREE.Texture).isTexture) {
          seenTex.add(val as THREE.Texture);
        }
      }
      m.dispose();
    }
  });
  for (const t of seenTex) {
    t.dispose();
  }
}

/**
 * Loads 4 CC0 realistic modern 3D car GLBs (sedan, SUV, hatchback, minivan) and renders all
 * parked neighborhood vehicles and moving arterial road traffic via batched InstancedMeshes.
 */
export class CarFleetSystem {
  public readonly group = new THREE.Group();
  private readonly parkedSpecs: ParkedCarSpec[] = [];
  private readonly movingSpecs: MovingCarSpec[] = [];
  private readonly movingBindings: MovingCarBinding[] = [];

  // Shared PBR materials tuned for warm Jiangnan sunlight & dusk twilight
  private readonly paintMat: THREE.MeshStandardMaterial;
  private readonly glassMat: THREE.MeshStandardMaterial;
  private readonly chromeMat: THREE.MeshStandardMaterial;
  private readonly alloyMat: THREE.MeshStandardMaterial;
  private readonly tireMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly parkedHeadlightMat: THREE.MeshStandardMaterial;
  private readonly parkedTaillightMat: THREE.MeshStandardMaterial;
  private readonly movingHeadlightMat: THREE.MeshStandardMaterial;
  private readonly movingTaillightMat: THREE.MeshStandardMaterial;

  private readonly scratchDummy = new THREE.Object3D();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private disposed = false;
  private duskFactor = 0;

  /**
   * Builds a lightweight procedural Jiangnan sky-to-ground environment map so metallic
   * car paint, tinted glass, and machined alloy rims reflect crisp daylight sky & warm ground.
   */
  private createAutomotiveEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0.0, '#6aa3cf');  // zenith Jiangnan sky
    grad.addColorStop(0.32, '#b9d8ea'); // mid sky
    grad.addColorStop(0.49, '#f4f6f2'); // bright horizon highlight
    grad.addColorStop(0.53, '#c8c4b8'); // warm masonry ground horizon
    grad.addColorStop(0.75, '#7c7e76'); // asphalt / pavement bounce
    grad.addColorStop(1.0, '#4a4e4b');  // dark road underside
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 64);

    // Subtle warm sun reflection streak in upper-south sky
    const sunGrad = ctx.createRadialGradient(96, 16, 2, 96, 16, 20);
    sunGrad.addColorStop(0, 'rgba(255, 250, 232, 0.95)');
    sunGrad.addColorStop(1, 'rgba(255, 250, 232, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(72, 0, 48, 38);

    const srcTex = new THREE.CanvasTexture(canvas);
    srcTex.colorSpace = THREE.SRGBColorSpace;
    srcTex.mapping = THREE.EquirectangularReflectionMapping;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(srcTex);
    srcTex.dispose();
    pmrem.dispose();
    this.disposables.push(envRT);
    return envRT.texture;
  }

  constructor(renderer?: THREE.WebGLRenderer) {
    this.group.name = 'RealisticCarFleet';

    const autoEnv = renderer ? this.createAutomotiveEnvMap(renderer) : null;

    this.paintMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.24,
      metalness: 0.34,
      envMap: autoEnv,
      envMapIntensity: 0.65,
    });
    this.glassMat = new THREE.MeshStandardMaterial({
      color: '#253746',
      roughness: 0.1,
      metalness: 0.42,
      envMap: autoEnv,
      envMapIntensity: 0.95,
    });
    this.chromeMat = new THREE.MeshStandardMaterial({
      color: '#d8dfe4',
      roughness: 0.2,
      metalness: 0.62,
      envMap: autoEnv,
      envMapIntensity: 0.9,
    });
    this.alloyMat = new THREE.MeshStandardMaterial({
      color: '#6b747e',
      roughness: 0.28,
      metalness: 0.52,
      envMap: autoEnv,
      envMapIntensity: 0.75,
    });
    this.tireMat = new THREE.MeshStandardMaterial({
      color: '#212428',
      roughness: 0.9,
      metalness: 0.04,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: '#2e3338',
      roughness: 0.72,
      metalness: 0.12,
    });
    this.parkedHeadlightMat = new THREE.MeshStandardMaterial({
      color: '#eef1f4',
      roughness: 0.16,
      metalness: 0.22,
    });
    this.parkedTaillightMat = new THREE.MeshStandardMaterial({
      color: '#9c241e',
      roughness: 0.2,
      metalness: 0.14,
    });
    this.movingHeadlightMat = new THREE.MeshStandardMaterial({
      color: '#f8f6ee',
      emissive: new THREE.Color('#ffebb5'),
      emissiveIntensity: 0,
      roughness: 0.16,
    });
    this.movingTaillightMat = new THREE.MeshStandardMaterial({
      color: '#a8241c',
      emissive: new THREE.Color('#ff3e2e'),
      emissiveIntensity: 0,
      roughness: 0.2,
    });

    this.disposables.push(
      this.paintMat,
      this.glassMat,
      this.chromeMat,
      this.alloyMat,
      this.tireMat,
      this.trimMat,
      this.parkedHeadlightMat,
      this.parkedTaillightMat,
      this.movingHeadlightMat,
      this.movingTaillightMat,
    );

    this.generateFleetLayout();
    void this.loadModelsAndPopulate(renderer);
  }

  private pickArchetype(r: number): CarArchetypeId {
    if (r < 0.42) return 'sedan';
    if (r < 0.72) return 'suv';
    if (r < 0.9) return 'hatchback';
    return 'minivan';
  }

  private generateFleetLayout(): void {
    const rng = createRng(4411);
    const pickColor = () =>
      new THREE.Color(REALISTIC_PAINT_PALETTE[Math.floor(rng() * REALISTIC_PAINT_PALETTE.length)]);

    // 1. 7 Centralized Community Parking Lots
    for (const [px, pz, pw, pd] of PARKING_ZONES) {
      const stallW = 7.4;
      const count = Math.floor(pw / stallW);
      const padX = (pw - count * stallW) * 0.5;
      for (let i = 0; i < count; i++) {
        if (rng() > 0.66) continue;
        const cx = px + padX + (i + 0.5) * stallW + (rng() - 0.5) * 0.45;
        const cz = pz + pd * 0.5 + (rng() - 0.5) * 0.6;
        this.parkedSpecs.push({
          archetype: this.pickArchetype(rng()),
          x: cx,
          z: cz,
          yaw: (rng() > 0.5 ? 0 : Math.PI) + (rng() - 0.5) * 0.06,
          color: pickColor(),
        });
      }
    }

    // 2. Yangzhong Road Curbside Parallel Parking Bays (cleanly aligned outside streetlamps & awnings)
    const curbsideSpots: Array<[number, number, number, CarArchetypeId]> = [
      // West curb (x = 705.5, neatly inside west parking strip, clear of shops & lamps at 702.6)
      [705.5, 146, 0, 'sedan'],
      [705.5, 224, Math.PI, 'suv'],
      [705.5, 274, 0, 'hatchback'],
      [705.5, 366, 0, 'sedan'],
      [705.5, 456, Math.PI, 'minivan'],
      [705.5, 514, 0, 'suv'],
      // East curb (x = 734.5, clear of east lamps at 737.4 & shop canopies)
      [734.5, 132, Math.PI, 'suv'],
      [734.5, 232, 0, 'sedan'],
      [734.5, 290, Math.PI, 'hatchback'],
      [734.5, 384, Math.PI, 'sedan'],
      [734.5, 466, 0, 'suv'],
      [734.5, 534, Math.PI, 'minivan'],
    ];
    for (const [cx, cz, yaw, archetype] of curbsideSpots) {
      this.parkedSpecs.push({
        archetype,
        x: cx,
        z: cz,
        yaw: yaw + (rng() - 0.5) * 0.03,
        color: pickColor(),
      });
    }

    // 3. Calm Moving Traffic on Outer Municipal Roads (芦荡路 6 lanes, 花园路, 益和路)
    const movingRaw: Array<Omit<MovingCarSpec, 'color'> & { hex: string }> = [
      // 芦荡路 Westbound (upper lanes z = 19.5, 29.0)
      { archetype: 'sedan', axis: 'x', fixedCoord: 19.5, pos: 240, min: -120, max: 1400, speed: 24, dir: -1, hex: '#f0f1ee' },
      { archetype: 'suv', axis: 'x', fixedCoord: 19.5, pos: 880, min: -120, max: 1400, speed: 24, dir: -1, hex: '#30465f' },
      { archetype: 'hatchback', axis: 'x', fixedCoord: 29.0, pos: 540, min: -120, max: 1400, speed: 20, dir: -1, hex: '#c4cbd1' },
      { archetype: 'minivan', axis: 'x', fixedCoord: 29.0, pos: 1140, min: -120, max: 1400, speed: 20, dir: -1, hex: '#272c32' },
      // 芦荡路 Eastbound (lower lanes z = 43.8, 53.5)
      { archetype: 'suv', axis: 'x', fixedCoord: 43.8, pos: 360, min: -120, max: 1400, speed: 23, dir: 1, hex: '#e6e9eb' },
      { archetype: 'sedan', axis: 'x', fixedCoord: 43.8, pos: 990, min: -120, max: 1400, speed: 23, dir: 1, hex: '#69727b' },
      { archetype: 'sedan', axis: 'x', fixedCoord: 53.5, pos: 180, min: -120, max: 1400, speed: 19, dir: 1, hex: '#963632' },
      { archetype: 'hatchback', axis: 'x', fixedCoord: 53.5, pos: 790, min: -120, max: 1400, speed: 19, dir: 1, hex: '#d2c8b8' },
      // 花园路 (West arterial road: Southbound x = 27.5, Northbound x = 44.5)
      { archetype: 'sedan', axis: 'z', fixedCoord: 27.5, pos: 170, min: -80, max: 740, speed: 17, dir: 1, hex: '#d2c8b8' },
      { archetype: 'suv', axis: 'z', fixedCoord: 27.5, pos: 520, min: -80, max: 740, speed: 17, dir: 1, hex: '#454c54' },
      { archetype: 'minivan', axis: 'z', fixedCoord: 44.5, pos: 290, min: -80, max: 740, speed: 18, dir: -1, hex: '#f0f1ee' },
      { archetype: 'hatchback', axis: 'z', fixedCoord: 44.5, pos: 610, min: -80, max: 740, speed: 18, dir: -1, hex: '#4e657a' },
      // 益和路 (South road: Westbound z = 624.5, Eastbound z = 637.5)
      { archetype: 'suv', axis: 'x', fixedCoord: 624.5, pos: 840, min: -100, max: 1380, speed: 15, dir: -1, hex: '#7b8a84' },
      { archetype: 'sedan', axis: 'x', fixedCoord: 637.5, pos: 310, min: -100, max: 1380, speed: 16, dir: 1, hex: '#c4cbd1' },
    ];
    for (const s of movingRaw) {
      this.movingSpecs.push({
        archetype: s.archetype,
        axis: s.axis,
        fixedCoord: s.fixedCoord,
        pos: s.pos,
        min: s.min,
        max: s.max,
        speed: s.speed,
        dir: s.dir,
        color: new THREE.Color(s.hex),
      });
    }
  }

  private getMaterialForRole(role: MaterialRole, isMoving: boolean): THREE.MeshStandardMaterial {
    switch (role) {
      case 'paint':
        return this.paintMat;
      case 'glass':
        return this.glassMat;
      case 'chrome':
        return this.chromeMat;
      case 'alloy':
        return this.alloyMat;
      case 'tire':
        return this.tireMat;
      case 'trim':
        return this.trimMat;
      case 'headlight':
        return isMoving ? this.movingHeadlightMat : this.parkedHeadlightMat;
      case 'taillight':
        return isMoving ? this.movingTaillightMat : this.parkedTaillightMat;
    }
  }

  private async loadModelsAndPopulate(renderer?: THREE.WebGLRenderer): Promise<void> {
    const baseUri = typeof document !== 'undefined' ? document.baseURI : window.location.href;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    let ktx2Loader: KTX2Loader | null = null;
    if (renderer) {
      ktx2Loader = new KTX2Loader();
      ktx2Loader.setTranscoderPath(new URL('basis/', baseUri).href);
      ktx2Loader.detectSupport(renderer);
      loader.setKTX2Loader(ktx2Loader);
    }

    try {
      const bakedList = await Promise.all(
        ARCHETYPE_CONFIGS.map(async (cfg) => {
          const url = new URL(cfg.file, baseUri).href;
          const gltf = await loader.loadAsync(url);
          const baked = bakeGltfVehicle(gltf.scene, cfg);
          disposeGltfScene(gltf.scene);
          return baked;
        }),
      );

      if (this.disposed) {
        for (const baked of bakedList) {
          Object.values(baked.geometries).forEach((g) => g?.dispose());
        }
        return;
      }

      const byId = new Map<CarArchetypeId, BakedArchetype>(bakedList.map((b) => [b.id, b]));
      for (const baked of bakedList) {
        Object.values(baked.geometries).forEach((g) => {
          if (g) this.disposables.push(g);
        });
      }

      this.buildParkedInstancedFleet(byId);
      this.buildMovingInstancedFleet(byId);
      this.syncMovingTransforms();
      this.setDuskFactor(this.duskFactor);
    } catch (err) {
      console.warn('[CarFleetSystem] Failed to load realistic GLB cars, falling back to procedural fleet:', err);
      if (!this.disposed) {
        this.buildFallbackProceduralFleet();
      }
    } finally {
      ktx2Loader?.dispose();
    }
  }

  private buildParkedInstancedFleet(byId: Map<CarArchetypeId, BakedArchetype>): void {
    const grouped = new Map<CarArchetypeId, ParkedCarSpec[]>();
    for (const c of this.parkedSpecs) {
      const list = grouped.get(c.archetype) ?? [];
      list.push(c);
      grouped.set(c.archetype, list);
    }

    const dummy = this.scratchDummy;
    for (const [archId, cars] of grouped.entries()) {
      const baked = byId.get(archId);
      if (!baked || cars.length === 0) continue;

      const roles = Object.keys(baked.geometries) as MaterialRole[];
      for (const role of roles) {
        const geom = baked.geometries[role];
        if (!geom) continue;
        const mat = this.getMaterialForRole(role, false);
        const im = new THREE.InstancedMesh(geom, mat, cars.length);
        im.castShadow = role === 'paint' || role === 'tire';
        im.receiveShadow = role !== 'headlight' && role !== 'taillight';

        cars.forEach((c, idx) => {
          dummy.position.set(c.x, 0.02, c.z);
          dummy.rotation.set(0, c.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          im.setMatrixAt(idx, dummy.matrix);
          if (role === 'paint') {
            im.setColorAt(idx, c.color);
          }
        });

        im.instanceMatrix.needsUpdate = true;
        if (role === 'paint' && im.instanceColor) {
          im.instanceColor.needsUpdate = true;
        }
        this.group.add(im);
        this.disposables.push(im);
      }
    }
  }

  private buildMovingInstancedFleet(byId: Map<CarArchetypeId, BakedArchetype>): void {
    const grouped = new Map<CarArchetypeId, MovingCarSpec[]>();
    for (const c of this.movingSpecs) {
      const list = grouped.get(c.archetype) ?? [];
      list.push(c);
      grouped.set(c.archetype, list);
    }

    for (const [archId, cars] of grouped.entries()) {
      const baked = byId.get(archId);
      if (!baked || cars.length === 0) continue;

      const roleMeshes: THREE.InstancedMesh[] = [];
      const roles = Object.keys(baked.geometries) as MaterialRole[];
      for (const role of roles) {
        const geom = baked.geometries[role];
        if (!geom) continue;
        const mat = this.getMaterialForRole(role, true);
        const im = new THREE.InstancedMesh(geom, mat, cars.length);
        im.castShadow = role === 'paint' || role === 'tire';
        im.receiveShadow = role !== 'headlight' && role !== 'taillight';
        im.frustumCulled = false;

        if (role === 'paint') {
          cars.forEach((c, idx) => im.setColorAt(idx, c.color));
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
        }

        this.group.add(im);
        this.disposables.push(im);
        roleMeshes.push(im);
      }

      cars.forEach((spec, idx) => {
        this.movingBindings.push({
          spec,
          instanceIndex: idx,
          meshes: roleMeshes,
        });
      });
    }
  }

  /** Minimal safety fallback only if network/WASM fails */
  private buildFallbackProceduralFleet(): void {
    const bodyGeom = new THREE.BoxGeometry(3.6, 1.4, 8.2);
    bodyGeom.translate(0, 1.18, 0);
    const cabinGeom = new THREE.BoxGeometry(3.15, 1.1, 4.3);
    cabinGeom.translate(0, 2.25, -0.4);
    this.disposables.push(bodyGeom, cabinGeom);

    const parkedBody = new THREE.InstancedMesh(bodyGeom, this.paintMat, this.parkedSpecs.length);
    const parkedCabin = new THREE.InstancedMesh(cabinGeom, this.glassMat, this.parkedSpecs.length);
    const d = this.scratchDummy;
    this.parkedSpecs.forEach((c, i) => {
      d.position.set(c.x, 0.02, c.z);
      d.rotation.set(0, c.yaw, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      parkedBody.setMatrixAt(i, d.matrix);
      parkedBody.setColorAt(i, c.color);
      parkedCabin.setMatrixAt(i, d.matrix);
    });
    parkedBody.instanceMatrix.needsUpdate = true;
    if (parkedBody.instanceColor) parkedBody.instanceColor.needsUpdate = true;
    parkedCabin.instanceMatrix.needsUpdate = true;
    this.group.add(parkedBody, parkedCabin);
    this.disposables.push(parkedBody, parkedCabin);

    const movBody = new THREE.InstancedMesh(bodyGeom, this.paintMat, this.movingSpecs.length);
    const movCabin = new THREE.InstancedMesh(cabinGeom, this.glassMat, this.movingSpecs.length);
    movBody.frustumCulled = false;
    movCabin.frustumCulled = false;
    this.movingSpecs.forEach((spec, idx) => {
      movBody.setColorAt(idx, spec.color);
      this.movingBindings.push({ spec, instanceIndex: idx, meshes: [movBody, movCabin] });
    });
    if (movBody.instanceColor) movBody.instanceColor.needsUpdate = true;
    this.group.add(movBody, movCabin);
    this.disposables.push(movBody, movCabin);
    this.syncMovingTransforms();
  }

  private syncMovingTransforms(): void {
    if (this.movingBindings.length === 0) return;
    const d = this.scratchDummy;
    const dirtyMeshes = new Set<THREE.InstancedMesh>();

    for (const b of this.movingBindings) {
      const c = b.spec;
      const x = c.axis === 'x' ? c.pos : c.fixedCoord;
      const z = c.axis === 'z' ? c.pos : c.fixedCoord;
      // Models face +Z forward: map +Z to travel direction
      const yaw =
        c.axis === 'x'
          ? c.dir > 0
            ? Math.PI / 2
            : -Math.PI / 2
          : c.dir > 0
            ? 0
            : Math.PI;

      d.position.set(x, 0.04, z);
      d.rotation.set(0, yaw, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();

      for (const m of b.meshes) {
        m.setMatrixAt(b.instanceIndex, d.matrix);
        dirtyMeshes.add(m);
      }
    }

    for (const m of dirtyMeshes) {
      m.instanceMatrix.needsUpdate = true;
    }
  }

  public setDuskFactor(dusk: number): void {
    this.duskFactor = dusk;
    this.movingHeadlightMat.emissiveIntensity = dusk * 2.4;
    this.movingTaillightMat.emissiveIntensity = dusk * 2.1;
  }

  public update(dt: number): void {
    for (const c of this.movingSpecs) {
      c.pos += c.dir * c.speed * dt;
      if (c.dir > 0 && c.pos > c.max) c.pos = c.min;
      if (c.dir < 0 && c.pos < c.min) c.pos = c.max;
    }
    this.syncMovingTransforms();
  }

  public dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
