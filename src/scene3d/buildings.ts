import * as THREE from 'three';
import { hasActiveContrastFilter, isHouseholdHighlighted } from '../data/analytics';
import { PIONEER_GRIDS, SPECIAL_TAGS, VERIFIED_STREET_SHOPS, VILLAGES } from '../data/metadata';
import { SPATIAL_BUILDINGS, SPATIAL_BY_ID } from '../data/spatialLayout';
import type { DashboardFilterState, HouseholdRecord, SpatialBuilding, SpecialTag } from '../data/types';
import { createCustomShopfrontTextures, createRng, type TextureBundle } from './textures';

/** Shared architectural constants (2 world units ≈ 1 meter) */
export const HOUSE_DEPTH = 15.8;
export const HOUSE_Z_OFFSET = -1.0; // Main house sits slightly north within parcel, courtyard to the south
export const PLINTH_HEIGHT = 0.95;
export const BASE_WALL_HEIGHT = 15.25;
export const RIDGE_RISE = 4.75;

const WHITE_MODEL_WALL = new THREE.Color('#edeae2');
const WHITE_MODEL_ROOF = new THREE.Color('#dad5ca');
const WHITE_MODEL_TRIM = new THREE.Color('#ded9ce');
const WHITE_MODEL_PLINTH = new THREE.Color('#d2cdc2');

const REALISTIC_PLINTH = new THREE.Color('#7a7e82');
const REALISTIC_TRIM = new THREE.Color('#dedad0');
const REALISTIC_RIDGE = new THREE.Color('#3b4147');
const REALISTIC_RIDGE_RED = new THREE.Color('#5a3535');

const CARE_TAG_PRIORITY: SpecialTag[] = ['pioneer', 'child', 'disabled', 'party', 'courier'];

/**
 * Creates a solid, overhanging dual-pitched Jiangnan roof slab geometry
 * centered in X/Z with base eave at y = 0 and ridge apex at y = 1.
 * Scaled per instance by (width, ridgeRise, depth).
 */
function createPitchedRoofGeometry(): THREE.BufferGeometry {
  const halfW = 0.54; // slight E/W gable overhang
  const halfD = 0.575; // generous N/S Jiangnan eave overhang
  const ridgeY = 1.0;
  const eaveDrop = -0.11; // overhanging eave dips slightly below wall top
  const thick = 0.085; // realistic roof slab thickness

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    uScale: number,
    vScale: number,
  ) => {
    // Two triangles: a-b-c and a-c-d (CCW outward)
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    uvs.push(0, 0, uScale, 0, uScale, vScale, 0, 0, uScale, vScale, 0, vScale);
  };

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c);
    uvs.push(0, 0, 1, 0, 0.5, 1);
  };

  // Top South slope (facing +Z, +Y): CCW a(SW)->b(SE)->c(E ridge)->d(W ridge)
  // U runs west->east, V runs eave(0)->ridge(2.2) so CanvasTexture (flipY=true) tile lips cascade down-slope
  positions.push(
    -halfW, eaveDrop, halfD,
    halfW, eaveDrop, halfD,
    halfW, ridgeY, 0,
    -halfW, eaveDrop, halfD,
    halfW, ridgeY, 0,
    -halfW, ridgeY, 0,
  );
  uvs.push(0, 0, 3.6, 0, 3.6, 2.2, 0, 0, 3.6, 2.2, 0, 2.2);

  // Top North slope (facing -Z, +Y): CCW a(NE)->b(NW)->c(W ridge)->d(E ridge)
  positions.push(
    halfW, eaveDrop, -halfD,
    -halfW, eaveDrop, -halfD,
    -halfW, ridgeY, 0,
    halfW, eaveDrop, -halfD,
    -halfW, ridgeY, 0,
    halfW, ridgeY, 0,
  );
  uvs.push(0, 0, 3.6, 0, 3.6, 2.2, 0, 0, 3.6, 2.2, 0, 2.2);

  // Underside South soffit (facing -Y, -Z)
  pushQuad(
    [-halfW, ridgeY - thick, 0],
    [halfW, ridgeY - thick, 0],
    [halfW, eaveDrop - thick, halfD],
    [-halfW, eaveDrop - thick, halfD],
    1,
    1,
  );

  // Underside North soffit (facing -Y, +Z)
  pushQuad(
    [halfW, ridgeY - thick, 0],
    [-halfW, ridgeY - thick, 0],
    [-halfW, eaveDrop - thick, -halfD],
    [halfW, eaveDrop - thick, -halfD],
    1,
    1,
  );

  // South eave fascia vertical lip (facing +Z)
  pushQuad(
    [-halfW, eaveDrop - thick, halfD],
    [halfW, eaveDrop - thick, halfD],
    [halfW, eaveDrop, halfD],
    [-halfW, eaveDrop, halfD],
    3.6,
    0.2,
  );

  // North eave fascia vertical lip (facing -Z)
  pushQuad(
    [halfW, eaveDrop - thick, -halfD],
    [-halfW, eaveDrop - thick, -halfD],
    [-halfW, eaveDrop, -halfD],
    [halfW, eaveDrop, -halfD],
    3.6,
    0.2,
  );

  // East gable edge thickness (facing +X)
  pushQuad(
    [halfW, eaveDrop - thick, halfD],
    [halfW, ridgeY - thick, 0],
    [halfW, ridgeY, 0],
    [halfW, eaveDrop, halfD],
    0.2,
    2.2,
  );
  pushQuad(
    [halfW, ridgeY - thick, 0],
    [halfW, eaveDrop - thick, -halfD],
    [halfW, eaveDrop, -halfD],
    [halfW, ridgeY, 0],
    0.2,
    2.2,
  );

  // West gable edge thickness (facing -X)
  pushQuad(
    [-halfW, ridgeY - thick, 0],
    [-halfW, eaveDrop - thick, halfD],
    [-halfW, eaveDrop, halfD],
    [-halfW, ridgeY, 0],
    0.2,
    2.2,
  );
  pushQuad(
    [-halfW, eaveDrop - thick, -halfD],
    [-halfW, ridgeY - thick, 0],
    [-halfW, ridgeY, 0],
    [-halfW, eaveDrop, -halfD],
    0.2,
    2.2,
  );

  // Tiny ridge cap triangles to seal apex edges cleanly
  pushTri([halfW, ridgeY, 0], [halfW, ridgeY - thick, -0.001], [halfW, ridgeY - thick, 0.001]);
  pushTri([-halfW, ridgeY, 0], [-halfW, ridgeY - thick, 0.001], [-halfW, ridgeY - thick, -0.001]);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a closed triangular gable prism centered in X/Z, base at y=0, apex at y=1.
 * Scaled per instance by (width, ridgeRise, depth).
 */
function createGablePrismGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0, 1);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1.0,
    bevelEnabled: false,
    steps: 1,
  });
  // Extrude is in XY along +Z; rotate so triangle sits in YZ (span along Z) and extrudes along X
  extrude.translate(0, 0, -0.5);
  extrude.rotateY(Math.PI / 2);
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Creates a crisp bevel-edged rectangular architectural ground border frame
 * (open hollow rectangle of thickness `band`, height `h`) centered at origin.
 */
function createGroundFrameGeometry(w: number, d: number, band = 0.85, h = 0.34): THREE.BufferGeometry {
  const outer = new THREE.Shape();
  const hw = w / 2;
  const hd = d / 2;
  outer.moveTo(-hw, -hd);
  outer.lineTo(hw, -hd);
  outer.lineTo(hw, hd);
  outer.lineTo(-hw, hd);
  outer.closePath();

  const hole = new THREE.Path();
  const ihw = hw - band;
  const ihd = hd - band;
  hole.moveTo(-ihw, -ihd);
  hole.lineTo(ihw, -ihd);
  hole.lineTo(ihw, ihd);
  hole.lineTo(-ihw, ihd);
  hole.closePath();
  outer.holes.push(hole);

  const geom = new THREE.ExtrudeGeometry(outer, {
    depth: h,
    bevelEnabled: false,
  });
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

interface BuildingMeta {
  spatial: SpatialBuilding;
  bodyW: number;
  bodyD: number;
  bodyZ: number;
  wallH: number;
  ridgeY: number;
  /** Index in standard instanced meshes (-1 for bespoke 320 Service Center) */
  stdIndex: number;
  /** Index in hitMesh (0..355, includes 320) */
  hitIndex: number;
  realisticRoofColor: THREE.Color;
  realisticWallColor: THREE.Color;
  realisticRidgeColor: THREE.Color;
  /** Indices in sub-component instanced meshes linked to this building for smooth color updates */
  trimIndices: number[];
  courtyardWallIndices: number[];
  awningIndices: number[];
  shopAwningIndex: number;
}

export interface BuildingBounds {
  id: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  ridgeY: number;
}

export class BuildingsSystem {
  public readonly group = new THREE.Group();
  public readonly hitMesh: THREE.InstancedMesh;
  public readonly boundsList: BuildingBounds[] = [];

  private readonly metas: BuildingMeta[] = [];
  private readonly metaById = new Map<number, BuildingMeta>();
  private readonly hitIdByIndex: number[] = [];

  // Core residential instanced meshes (355 standard buildings)
  private readonly wallMesh: THREE.InstancedMesh;
  private readonly gableMesh: THREE.InstancedMesh;
  private readonly plinthMesh: THREE.InstancedMesh;
  private readonly roofMesh: THREE.InstancedMesh;
  private readonly dormerRoofMesh: THREE.InstancedMesh;
  private readonly dormerGableMesh: THREE.InstancedMesh;
  private readonly ridgeMesh: THREE.InstancedMesh;
  private readonly copingMesh: THREE.InstancedMesh;
  private readonly trimMesh: THREE.InstancedMesh;
  private readonly courtyardWallMesh: THREE.InstancedMesh;
  private readonly awningMesh: THREE.InstancedMesh;

  // Windows & Dusk illumination
  private readonly litWindowMesh: THREE.InstancedMesh;
  private readonly litWindowMat: THREE.MeshStandardMaterial;
  private readonly unlitWindowMat: THREE.MeshStandardMaterial;
  private readonly customShopMats: THREE.MeshStandardMaterial[] = [];
  private readonly shopAwningMesh: THREE.InstancedMesh;
  private readonly shopAwningOrigColors: THREE.Color[] = [];

  // Bespoke 320号 Service Center landmark
  private readonly serviceCenterGroup = new THREE.Group();
  private readonly serviceRoofMat: THREE.MeshStandardMaterial;
  private readonly serviceWallMat: THREE.MeshStandardMaterial;
  private readonly serviceGlassMat: THREE.MeshStandardMaterial;
  private serviceFlagMesh: THREE.Mesh | null = null;
  private readonly serviceTargetRoofColor = new THREE.Color('#ffffff');
  private readonly serviceTargetWallColor = new THREE.Color('#f7f4ec');
  private serviceUseWhiteTileTex = false;

  // Selection, hover & physical architectural pins (NO laser beams!)
  private readonly selectionFrame: THREE.Mesh;
  private readonly selectionPinGroup = new THREE.Group();
  private readonly hoverFrame: THREE.Mesh;
  private readonly themePinStemMesh: THREE.InstancedMesh;
  private readonly themePinHeadMesh: THREE.InstancedMesh;
  private readonly maxThemePins = 80;
  private activeThemePinCount = 0;
  private readonly themePinBases: Array<{ x: number; y: number; z: number; phase: number }> = [];

  // Smooth color transition targets for the 355 standard houses
  private readonly stdCount: number;
  private readonly currentRoofColors: THREE.Color[] = [];
  private readonly targetRoofColors: THREE.Color[] = [];
  private readonly currentWallColors: THREE.Color[] = [];
  private readonly targetWallColors: THREE.Color[] = [];
  private readonly currentPlinthColors: THREE.Color[] = [];
  private readonly targetPlinthColors: THREE.Color[] = [];
  private readonly currentRidgeColors: THREE.Color[] = [];
  private readonly targetRidgeColors: THREE.Color[] = [];
  private colorTransitionDirty = false;
  private isWhiteModelMode = false;

  // Selection/hover state for animation
  private selectedHouseId: number | null = null;
  private hoveredHouseId: number | null = null;
  private currentDusk = 0;

  private readonly scratchObj = new THREE.Object3D();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly textures: TextureBundle;

  constructor(textures: TextureBundle) {
    this.textures = textures;
    this.group.name = 'BailongqiaoBuildings';

    const rng = createRng(20260320);
    const stdBuildings = SPATIAL_BUILDINGS.filter((b) => !b.isServiceCenter);
    this.stdCount = stdBuildings.length;

    // 1. Pre-compute metadata & realistic tonal variations for all 356 houses
    let stdCursor = 0;
    SPATIAL_BUILDINGS.forEach((b, hitIdx) => {
      const bodyW = Math.max(17.2, b.alleyWidth - 1.55);
      const bodyD = HOUSE_DEPTH;
      const bodyZ = b.z + HOUSE_Z_OFFSET;
      const hJitter = b.isServiceCenter ? 1.35 : (rng() - 0.5) * 0.55;
      const wallH = BASE_WALL_HEIGHT + hJitter;
      const ridgeY = PLINTH_HEIGHT + wallH + (b.isServiceCenter ? 5.15 : RIDGE_RISE);

      // Authentic Jiangnan tonal diversity across roofs & plaster walls
      const roofCol = new THREE.Color();
      if (b.redRoof) {
        // Muted aged terracotta / crimson clay roof tiles (matches aerial photo)
        const h = 0.005 + (rng() - 0.5) * 0.025;
        const s = 0.32 + rng() * 0.14;
        const l = 0.39 + rng() * 0.09;
        roofCol.setHSL((h + 1) % 1, s, l);
      } else {
        // Jiangnan charcoal / blue-slate small tiles
        const h = 0.57 + (rng() - 0.5) * 0.06;
        const s = 0.06 + rng() * 0.07;
        const l = 0.28 + rng() * 0.11;
        roofCol.setHSL(h, s, l);
      }

      // Warm Jiangnan plaster facade subtle shifts (cream white, alabaster, pale linen)
      const wallCol = new THREE.Color();
      wallCol.setHSL(0.1 + (rng() - 0.5) * 0.03, 0.14 + rng() * 0.09, 0.91 + rng() * 0.05);

      const meta: BuildingMeta = {
        spatial: b,
        bodyW,
        bodyD,
        bodyZ,
        wallH,
        ridgeY,
        stdIndex: b.isServiceCenter ? -1 : stdCursor++,
        hitIndex: hitIdx,
        realisticRoofColor: roofCol,
        realisticWallColor: wallCol,
        realisticRidgeColor: b.redRoof ? REALISTIC_RIDGE_RED.clone() : REALISTIC_RIDGE.clone(),
        trimIndices: [],
        courtyardWallIndices: [],
        awningIndices: [],
        shopAwningIndex: -1,
      };
      this.metas.push(meta);
      this.metaById.set(b.id, meta);
      this.hitIdByIndex.push(b.id);

      this.boundsList.push({
        id: b.id,
        minX: b.adjustedX - bodyW / 2,
        maxX: b.adjustedX + bodyW / 2,
        minZ: bodyZ - bodyD / 2,
        maxZ: bodyZ + bodyD / 2 + 5.6, // includes front courtyard enclosure
        centerX: b.adjustedX,
        centerZ: b.z,
        ridgeY,
      });
    });

    // 2. Materials for core architectural assemblies
    const wallMat = new THREE.MeshStandardMaterial({
      map: textures.wallNeutralColor,
      bumpMap: textures.wallBump,
      bumpScale: 0.16,
      roughness: 0.86,
      metalness: 0.02,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0.04,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: textures.tileNeutralColor,
      bumpMap: textures.tileBump,
      bumpScale: 0.62,
      roughness: 0.72,
      metalness: 0.06,
    });
    const ridgeMat = new THREE.MeshStandardMaterial({
      roughness: 0.68,
      metalness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      roughness: 0.82,
      metalness: 0.03,
    });
    const courtyardWallMat = new THREE.MeshStandardMaterial({
      roughness: 0.88,
      metalness: 0.02,
    });
    const awningMat = new THREE.MeshStandardMaterial({
      map: textures.greyTileColor,
      roughness: 0.72,
      metalness: 0.06,
    });

    this.litWindowMat = new THREE.MeshStandardMaterial({
      map: textures.windowDayColor,
      emissiveMap: textures.windowDuskColor,
      emissive: new THREE.Color('#ffcb77'),
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.28,
    });
    this.unlitWindowMat = new THREE.MeshStandardMaterial({
      map: textures.windowDayColor,
      roughness: 0.18,
      metalness: 0.3,
    });

    const shopAwningMat = new THREE.MeshStandardMaterial({
      roughness: 0.76,
      metalness: 0.04,
    });

    const solarPanelMat = new THREE.MeshStandardMaterial({
      color: '#1b2633',
      roughness: 0.16,
      metalness: 0.52,
    });
    const solarTankMat = new THREE.MeshStandardMaterial({
      color: '#e5e9ed',
      roughness: 0.26,
      metalness: 0.58,
    });
    const acUnitMat = new THREE.MeshStandardMaterial({
      color: '#e7e4dc',
      roughness: 0.68,
      metalness: 0.18,
    });
    const railingMat = new THREE.MeshStandardMaterial({
      color: '#343b42',
      roughness: 0.42,
      metalness: 0.58,
    });

    this.disposables.push(
      wallMat,
      plinthMat,
      roofMat,
      ridgeMat,
      trimMat,
      courtyardWallMat,
      awningMat,
      this.litWindowMat,
      this.unlitWindowMat,
      shopAwningMat,
      solarPanelMat,
      solarTankMat,
      acUnitMat,
      railingMat,
    );

    // 3. Geometries
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const roofGeom = createPitchedRoofGeometry();
    const gableGeom = createGablePrismGeometry();
    const tankGeom = new THREE.CylinderGeometry(0.68, 0.68, 3.7, 12);
    tankGeom.rotateZ(Math.PI / 2);
    this.disposables.push(unitBox, roofGeom, gableGeom, tankGeom);

    // 4. Create core InstancedMeshes
    this.wallMesh = this.makeInstanced(unitBox, wallMat, this.stdCount, true, true);
    this.gableMesh = this.makeInstanced(gableGeom, wallMat, this.stdCount, true, true);
    this.plinthMesh = this.makeInstanced(unitBox, plinthMat, this.stdCount, true, true);
    this.roofMesh = this.makeInstanced(roofGeom, roofMat, this.stdCount, true, true);
    this.dormerRoofMesh = this.makeInstanced(roofGeom, roofMat, this.stdCount, true, true);
    this.dormerGableMesh = this.makeInstanced(gableGeom, wallMat, this.stdCount, true, true);
    this.ridgeMesh = this.makeInstanced(unitBox, ridgeMat, this.stdCount, true, true);
    this.copingMesh = this.makeInstanced(unitBox, ridgeMat, this.stdCount * 4, false, true);

    // Count sub-components precisely before allocating InstancedMeshes
    const trimMatrices: THREE.Matrix4[] = [];
    const trimMetaLinks: BuildingMeta[] = [];
    const yardWallMatrices: THREE.Matrix4[] = [];
    const yardWallLinks: BuildingMeta[] = [];
    const awningMatrices: THREE.Matrix4[] = [];
    const awningLinks: BuildingMeta[] = [];
    const railingMatrices: THREE.Matrix4[] = [];
    const litWinMatrices: THREE.Matrix4[] = [];
    const litWinColors: THREE.Color[] = [];
    const unlitWinMatrices: THREE.Matrix4[] = [];
    const shopAwningMatrices: THREE.Matrix4[] = [];
    const shopAwningLinks: BuildingMeta[] = [];
    const solarPanelMatrices: THREE.Matrix4[] = [];
    const solarTankMatrices: THREE.Matrix4[] = [];
    const acMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();
    const duskWindowTints = [
      new THREE.Color('#fff2cc'),
      new THREE.Color('#ffd894'),
      new THREE.Color('#ffca78'),
      new THREE.Color('#ffe5b0'),
    ];

    // Invisible raycast hit proxy (all 356 houses including 320)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(hitMat);
    this.hitMesh = new THREE.InstancedMesh(unitBox, hitMat, this.metas.length);
    this.hitMesh.name = 'BuildingsHitProxy';

    // Populate transforms for every building
    for (const meta of this.metas) {
      const { spatial: b, bodyW, bodyD, bodyZ, wallH, ridgeY, stdIndex, hitIndex } = meta;
      const cx = b.adjustedX;

      // Hit proxy covers plinth + wall + roof volume generously
      dummy.position.set(cx, ridgeY * 0.5, bodyZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bodyW + 1.2, ridgeY + 0.5, bodyD + 2.4);
      dummy.updateMatrix();
      this.hitMesh.setMatrixAt(hitIndex, dummy.matrix);

      if (b.isServiceCenter || stdIndex < 0) {
        continue;
      }

      // Plinth
      dummy.position.set(cx, PLINTH_HEIGHT * 0.5, bodyZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bodyW + 0.55, PLINTH_HEIGHT, bodyD + 0.55);
      dummy.updateMatrix();
      this.plinthMesh.setMatrixAt(stdIndex, dummy.matrix);

      // Main wall body
      dummy.position.set(cx, PLINTH_HEIGHT + wallH * 0.5, bodyZ);
      dummy.scale.set(bodyW, wallH, bodyD);
      dummy.updateMatrix();
      this.wallMesh.setMatrixAt(stdIndex, dummy.matrix);

      // Gable triangle prism
      dummy.position.set(cx, PLINTH_HEIGHT + wallH, bodyZ);
      dummy.scale.set(bodyW - 0.08, RIDGE_RISE, bodyD - 0.08);
      dummy.updateMatrix();
      this.gableMesh.setMatrixAt(stdIndex, dummy.matrix);

      // Dual-pitched tiled roof
      dummy.position.set(cx, PLINTH_HEIGHT + wallH, bodyZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bodyW, RIDGE_RISE, bodyD);
      dummy.updateMatrix();
      this.roofMesh.setMatrixAt(stdIndex, dummy.matrix);

      // Signature Suzhou Resettlement Villa South Cross-Gable Dormer (坡顶老虎窗阁楼, matches real aerial photo!)
      const dormerSide = stdIndex % 2 === 0 ? 1 : -1;
      const dormerX = cx + dormerSide * (bodyW * 0.17);
      const dormerW = bodyW * 0.42;
      const dormerD = bodyD * 0.50;
      const dormerZ = bodyZ + bodyD * 0.25;
      const dormerBaseY = PLINTH_HEIGHT + wallH + RIDGE_RISE * 0.22;
      const dormerRise = RIDGE_RISE * 0.72;

      dummy.position.set(dormerX, dormerBaseY, dormerZ);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(dormerD, dormerRise, dormerW);
      dummy.updateMatrix();
      this.dormerRoofMesh.setMatrixAt(stdIndex, dummy.matrix);

      dummy.scale.set(dormerD - 0.14, dormerRise - 0.06, dormerW - 0.14);
      dummy.updateMatrix();
      this.dormerGableMesh.setMatrixAt(stdIndex, dummy.matrix);

      // Dormer vertical front box supporting gable above south eave + attic loft window
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(dormerX, PLINTH_HEIGHT + wallH + RIDGE_RISE * 0.10, bodyZ + bodyD * 0.34);
      dummy.scale.set(dormerW - 0.18, RIDGE_RISE * 0.26, bodyD * 0.32);
      dummy.updateMatrix();
      meta.courtyardWallIndices.push(yardWallMatrices.length);
      yardWallMatrices.push(dummy.matrix.clone());
      yardWallLinks.push(meta);

      // Small attic dormer window on south gable face
      dummy.position.set(dormerX, dormerBaseY + dormerRise * 0.28, bodyZ + bodyD * 0.50 + 0.06);
      dummy.scale.set(2.35, 1.55, 0.14);
      dummy.updateMatrix();
      if (rng() < 0.38) {
        litWinMatrices.push(dummy.matrix.clone());
        litWinColors.push(duskWindowTints[Math.floor(rng() * duskWindowTints.length)]);
      } else {
        unlitWinMatrices.push(dummy.matrix.clone());
      }

      // Ridge cap beam along apex
      dummy.position.set(cx, ridgeY + 0.18, bodyZ);
      dummy.scale.set(bodyW * 1.08, 0.52, 0.62);
      dummy.updateMatrix();
      this.ridgeMesh.setMatrixAt(stdIndex, dummy.matrix);

      // 4 Sloped Gable Coping Strips (Jiangnan 封火山墙压顶)
      const halfSpanZ = bodyD * 0.575;
      const slopeLen = Math.hypot(halfSpanZ, RIDGE_RISE + 0.5);
      const slopeAngle = Math.atan2(RIDGE_RISE + 0.5, halfSpanZ);
      let copingSlot = stdIndex * 4;
      for (const sideX of [-1, 1]) {
        for (const sideZ of [-1, 1]) {
          dummy.position.set(
            cx + sideX * (bodyW * 0.535),
            PLINTH_HEIGHT + wallH + RIDGE_RISE * 0.48,
            bodyZ + sideZ * (halfSpanZ * 0.5),
          );
          dummy.rotation.set(sideZ * slopeAngle, 0, 0);
          dummy.scale.set(0.55, 0.36, slopeLen);
          dummy.updateMatrix();
          this.copingMesh.setMatrixAt(copingSlot++, dummy.matrix);
        }
      }

      // 3 Architectural horizontal stringcourse / eave trim bands
      dummy.rotation.set(0, 0, 0);
      const floorH = wallH / 3;
      for (const yBand of [PLINTH_HEIGHT + floorH, PLINTH_HEIGHT + floorH * 2, PLINTH_HEIGHT + wallH - 0.22]) {
        dummy.position.set(cx, yBand, bodyZ);
        dummy.scale.set(bodyW + 0.45, 0.34, bodyD + 0.45);
        dummy.updateMatrix();
        meta.trimIndices.push(trimMatrices.length);
        trimMatrices.push(dummy.matrix.clone());
        trimMetaLinks.push(meta);
      }

      // South 2F & 3F balconies (slab + parapet wall)
      const balcW = bodyW * 0.44;
      const balcD = 1.95;
      const balcX = cx + (stdIndex % 2 === 0 ? -bodyW * 0.16 : bodyW * 0.16);
      for (const fl of [1, 2]) {
        const floorY = PLINTH_HEIGHT + floorH * fl;
        // Slab
        dummy.position.set(balcX, floorY + 0.15, bodyZ + bodyD / 2 + balcD * 0.45);
        dummy.scale.set(balcW, 0.36, balcD);
        dummy.updateMatrix();
        meta.trimIndices.push(trimMatrices.length);
        trimMatrices.push(dummy.matrix.clone());
        trimMetaLinks.push(meta);

        // Parapet front wall
        dummy.position.set(balcX, floorY + 1.05, bodyZ + bodyD / 2 + balcD - 0.15);
        dummy.scale.set(balcW, 1.45, 0.26);
        dummy.updateMatrix();
        meta.courtyardWallIndices.push(yardWallMatrices.length);
        yardWallMatrices.push(dummy.matrix.clone());
        yardWallLinks.push(meta);

        // Sleek dark metallic balcony top handrail above parapet
        dummy.position.set(balcX, floorY + 1.92, bodyZ + bodyD / 2 + balcD - 0.15);
        dummy.scale.set(balcW + 0.08, 0.14, 0.14);
        dummy.updateMatrix();
        railingMatrices.push(dummy.matrix.clone());

        // Parapet side rails
        for (const sx of [-1, 1]) {
          dummy.position.set(balcX + sx * (balcW * 0.5 - 0.13), floorY + 1.05, bodyZ + bodyD / 2 + balcD * 0.45);
          dummy.scale.set(0.24, 1.45, balcD);
          dummy.updateMatrix();
          meta.courtyardWallIndices.push(yardWallMatrices.length);
          yardWallMatrices.push(dummy.matrix.clone());
          yardWallLinks.push(meta);
        }
      }

      const verifiedShop = VERIFIED_STREET_SHOPS[b.id];
      const hasSouthShop = verifiedShop?.face === 'south';

      if (!hasSouthShop) {
        // 1F Protruding Courtyard Utility/Garage Wing (南院一楼附房平顶, iconic stepped silhouette in aerial photo!)
        const annexSide = stdIndex % 2 === 0 ? -1 : 1;
        const annexW = bodyW * 0.42;
        const annexD = 4.6;
        const annexX = cx + annexSide * (bodyW * 0.26);
        const annexZ = bodyZ + bodyD / 2 + annexD * 0.5;
        const annexH = PLINTH_HEIGHT + floorH * 0.78;
        dummy.position.set(annexX, annexH * 0.5, annexZ);
        dummy.scale.set(annexW, annexH, annexD);
        dummy.updateMatrix();
        meta.courtyardWallIndices.push(yardWallMatrices.length);
        yardWallMatrices.push(dummy.matrix.clone());
        yardWallLinks.push(meta);

        // Crisp flat concrete parapet slab crowning 1F annex roof
        dummy.position.set(annexX, annexH + 0.16, annexZ);
        dummy.scale.set(annexW + 0.42, 0.34, annexD + 0.42);
        dummy.updateMatrix();
        meta.trimIndices.push(trimMatrices.length);
        trimMatrices.push(dummy.matrix.clone());
        trimMetaLinks.push(meta);

        // Wrought-iron courtyard gate crossbars between entrance piers
        dummy.position.set(cx, 1.55, bodyZ + bodyD / 2 + 5.6);
        dummy.scale.set(5.8, 0.14, 0.14);
        dummy.updateMatrix();
        railingMatrices.push(dummy.matrix.clone());
        dummy.position.set(cx, 0.72, bodyZ + bodyD / 2 + 5.6);
        dummy.scale.set(5.8, 0.14, 0.14);
        dummy.updateMatrix();
        railingMatrices.push(dummy.matrix.clone());

        // Front Courtyard Enclosure (side walls, front piers & entry awning)
        const yardFrontZ = bodyZ + bodyD / 2 + 5.6;
        const yardMidZ = bodyZ + bodyD / 2 + 2.8;
        // Left & right low courtyard side walls
        for (const sx of [-1, 1]) {
          dummy.position.set(cx + sx * (bodyW * 0.48), 1.15, yardMidZ);
          dummy.scale.set(0.36, 2.3, 5.5);
          dummy.updateMatrix();
          meta.courtyardWallIndices.push(yardWallMatrices.length);
          yardWallMatrices.push(dummy.matrix.clone());
          yardWallLinks.push(meta);
        }
        // Front courtyard wall segments (leaving central 6.4-unit entrance opening)
        const frontSegW = Math.max(2.2, (bodyW - 6.4) * 0.5);
        for (const sx of [-1, 1]) {
          dummy.position.set(cx + sx * (bodyW * 0.48 - frontSegW * 0.5), 1.05, yardFrontZ);
          dummy.scale.set(frontSegW, 2.1, 0.36);
          dummy.updateMatrix();
          meta.courtyardWallIndices.push(yardWallMatrices.length);
          yardWallMatrices.push(dummy.matrix.clone());
          yardWallLinks.push(meta);

          // Gate pier flanking opening
          dummy.position.set(cx + sx * 3.2, 1.55, yardFrontZ);
          dummy.scale.set(0.72, 3.1, 0.72);
          dummy.updateMatrix();
          meta.trimIndices.push(trimMatrices.length);
          trimMatrices.push(dummy.matrix.clone());
          trimMetaLinks.push(meta);
        }

        // Ground-floor sloped tiled entry awning over front door
        const doorX = cx - (stdIndex % 2 === 0 ? -bodyW * 0.16 : bodyW * 0.16);
        dummy.position.set(doorX, PLINTH_HEIGHT + 4.2, bodyZ + bodyD / 2 + 1.0);
        dummy.rotation.set(0.28, 0, 0);
        dummy.scale.set(5.4, 0.24, 2.2);
        dummy.updateMatrix();
        meta.awningIndices.push(awningMatrices.length);
        awningMatrices.push(dummy.matrix.clone());
        awningLinks.push(meta);
        dummy.rotation.set(0, 0, 0);
      }

      // Windows on South & North Facades (3 floors x 2-3 bays)
      const southBays = bodyW >= 22.8 ? [-0.31, 0, 0.31] : [-0.25, 0.25];
      const northBays = [-0.26, 0.26];
      const winW = bodyW >= 22.8 ? 3.2 : 3.6;
      const winH = 2.65;

      for (let fl = 0; fl < 3; fl++) {
        const wy = PLINTH_HEIGHT + floorH * (fl + 0.54);

        // South windows + projecting stone sills (skip 1F when a ground-floor south shopfront occupies the bay)
        if (!(hasSouthShop && fl === 0)) {
          for (const frac of southBays) {
            const wx = cx + frac * bodyW;
            dummy.position.set(wx, wy, bodyZ + bodyD / 2 + 0.08);
            dummy.scale.set(winW, winH, 0.14);
            dummy.updateMatrix();
            if (rng() < 0.58) {
              litWinMatrices.push(dummy.matrix.clone());
              litWinColors.push(duskWindowTints[Math.floor(rng() * duskWindowTints.length)]);
            } else {
              unlitWinMatrices.push(dummy.matrix.clone());
            }

            // Projecting stone sill
            dummy.position.set(wx, wy - winH * 0.52, bodyZ + bodyD / 2 + 0.22);
            dummy.scale.set(winW + 0.45, 0.2, 0.44);
            dummy.updateMatrix();
            meta.trimIndices.push(trimMatrices.length);
            trimMatrices.push(dummy.matrix.clone());
            trimMetaLinks.push(meta);
          }
        }

        // North windows
        for (const frac of northBays) {
          const wx = cx + frac * bodyW;
          dummy.position.set(wx, wy, bodyZ - bodyD / 2 - 0.08);
          dummy.scale.set(winW * 0.92, winH * 0.9, 0.14);
          dummy.updateMatrix();
          if (rng() < 0.46) {
            litWinMatrices.push(dummy.matrix.clone());
            litWinColors.push(duskWindowTints[Math.floor(rng() * duskWindowTints.length)]);
          } else {
            unlitWinMatrices.push(dummy.matrix.clone());
          }
        }
      }

      // Rooftop Solar Water Heater (~72% of houses, placed on opposite slope half from cross-gable dormer -> ZERO clipping!)
      if (rng() < 0.72) {
        const solarX = cx - dormerSide * (bodyW * (0.21 + rng() * 0.08));
        const solarZ = bodyZ + bodyD * 0.22;
        const slopeBaseY = PLINTH_HEIGHT + wallH + RIDGE_RISE * 0.55;

        // Tilted dark evacuated-tube collector
        dummy.position.set(solarX, slopeBaseY + 0.65, solarZ + 0.6);
        dummy.rotation.set(0.62, 0, 0);
        dummy.scale.set(3.5, 0.18, 2.7);
        dummy.updateMatrix();
        solarPanelMatrices.push(dummy.matrix.clone());

        // Silver-white horizontal insulated water tank at upper edge
        dummy.position.set(solarX, slopeBaseY + 1.85, solarZ - 0.45);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        solarTankMatrices.push(dummy.matrix.clone());
      }

      // Exterior AC Outdoor Units (~74% of houses, neatly beside 2F/3F balconies)
      if (rng() < 0.74) {
        const acSide = stdIndex % 2 === 0 ? 1 : -1;
        const acX = cx + acSide * (bodyW * 0.39);
        for (const fl of rng() > 0.4 ? [1, 2] : [1]) {
          const acY = PLINTH_HEIGHT + floorH * fl + 1.0;
          dummy.position.set(acX, acY, bodyZ + bodyD / 2 + 0.42);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1.55, 1.05, 0.68);
          dummy.updateMatrix();
          acMatrices.push(dummy.matrix.clone());
        }
      }

      // Render bespoke single or split multi-shop storefronts ONLY on multi-map 2026 verified commercial buildings!
      if (verifiedShop && verifiedShop.units.length > 0) {
        const customTex = createCustomShopfrontTextures(
          verifiedShop.units.map((u) => ({ signText: u.signText, fasciaHex: u.color })),
          Math.max(4, textures.wallNeutralColor.anisotropy || 4),
        );
        const customMat = new THREE.MeshStandardMaterial({
          map: customTex.shopfrontColor,
          emissiveMap: customTex.shopfrontEmissive,
          emissive: new THREE.Color('#ffd38c'),
          emissiveIntensity: 0,
          roughness: 0.45,
          metalness: 0.14,
        });
        this.customShopMats.push(customMat);
        this.disposables.push(customTex.shopfrontColor, customTex.shopfrontEmissive, customMat);

        const shopMesh = new THREE.Mesh(unitBox, customMat);
        shopMesh.receiveShadow = true;

        if (verifiedShop.face === 'west' || verifiedShop.face === 'east') {
          const side = verifiedShop.face === 'east' ? 1 : -1;
          const spanD = verifiedShop.units.length >= 2 ? bodyD * 0.94 : bodyD * 0.88;
          shopMesh.position.set(cx + side * (bodyW * 0.5 + 0.22), PLINTH_HEIGHT + floorH * 0.5, bodyZ);
          shopMesh.rotation.set(0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
          shopMesh.scale.set(spanD, floorH * 0.94, 0.34);
          this.group.add(shopMesh);

          // Projecting retractable rain awning tucked cleanly BELOW the signboard & ABOVE the display windows
          const canopyDepth = verifiedShop.wideCanopy ? 2.65 : 1.35;
          const canopyOut = verifiedShop.wideCanopy ? 1.55 : 0.88;
          dummy.position.set(cx + side * (bodyW * 0.5 + canopyOut), PLINTH_HEIGHT + floorH * 0.65, bodyZ);
          dummy.rotation.set(0, 0, side > 0 ? -0.18 : 0.18);
          dummy.scale.set(canopyDepth, 0.18, spanD * 0.98);
          dummy.updateMatrix();
          meta.shopAwningIndex = shopAwningMatrices.length;
          shopAwningMatrices.push(dummy.matrix.clone());
          shopAwningLinks.push(meta);
          this.shopAwningOrigColors.push(new THREE.Color(verifiedShop.awningColor));
          dummy.rotation.set(0, 0, 0);
        } else {
          // Ground-floor embedded shop on south front facade opening cleanly onto the lane
          const spanW = verifiedShop.units.length >= 2 ? bodyW * 0.92 : bodyW * 0.86;
          shopMesh.position.set(cx, PLINTH_HEIGHT + floorH * 0.5, bodyZ + bodyD * 0.5 + 0.22);
          shopMesh.scale.set(spanW, floorH * 0.92, 0.34);
          this.group.add(shopMesh);

          dummy.position.set(cx, PLINTH_HEIGHT + floorH * 0.64, bodyZ + bodyD * 0.5 + 0.84);
          dummy.rotation.set(0.20, 0, 0);
          dummy.scale.set(spanW * 0.98, 0.16, 1.32);
          dummy.updateMatrix();
          meta.shopAwningIndex = shopAwningMatrices.length;
          shopAwningMatrices.push(dummy.matrix.clone());
          shopAwningLinks.push(meta);
          this.shopAwningOrigColors.push(new THREE.Color(verifiedShop.awningColor));
          dummy.rotation.set(0, 0, 0);
        }
      }
    }

    this.hitMesh.instanceMatrix.needsUpdate = true;

    // 5. Finalize sub-component InstancedMeshes
    this.trimMesh = this.buildFromMatrices(unitBox, trimMat, trimMatrices, false, true);
    this.courtyardWallMesh = this.buildFromMatrices(unitBox, courtyardWallMat, yardWallMatrices, true, true);
    this.awningMesh = this.buildFromMatrices(unitBox, awningMat, awningMatrices, true, true);
    this.buildFromMatrices(unitBox, railingMat, railingMatrices, false, false);
    this.litWindowMesh = this.buildFromMatrices(unitBox, this.litWindowMat, litWinMatrices, false, false);
    this.buildFromMatrices(unitBox, this.unlitWindowMat, unlitWinMatrices, false, false);
    this.shopAwningMesh = this.buildFromMatrices(unitBox, shopAwningMat, shopAwningMatrices, true, true);
    this.buildFromMatrices(unitBox, solarPanelMat, solarPanelMatrices, true, true);
    this.buildFromMatrices(tankGeom, solarTankMat, solarTankMatrices, true, true);
    this.buildFromMatrices(unitBox, acUnitMat, acMatrices, false, true);

    // Initialize instance colors for every mesh that uses per-instance coloring
    litWinColors.forEach((c, idx) => this.litWindowMesh.setColorAt(idx, c));
    if (this.litWindowMesh.instanceColor) this.litWindowMesh.instanceColor.needsUpdate = true;

    this.shopAwningOrigColors.forEach((c, idx) => this.shopAwningMesh.setColorAt(idx, c));
    if (this.shopAwningMesh.instanceColor) this.shopAwningMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < trimMatrices.length; i++) {
      this.trimMesh.setColorAt(i, REALISTIC_TRIM);
    }
    if (this.trimMesh.instanceColor) this.trimMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < yardWallMatrices.length; i++) {
      this.courtyardWallMesh.setColorAt(i, yardWallLinks[i].realisticWallColor);
    }
    if (this.courtyardWallMesh.instanceColor) this.courtyardWallMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < awningMatrices.length; i++) {
      this.awningMesh.setColorAt(i, new THREE.Color('#ffffff'));
    }
    if (this.awningMesh.instanceColor) this.awningMesh.instanceColor.needsUpdate = true;

    // Initialize standard house colors arrays (current & target)
    for (const meta of this.metas) {
      if (meta.stdIndex < 0) continue;
      const i = meta.stdIndex;
      this.currentRoofColors[i] = meta.realisticRoofColor.clone();
      this.targetRoofColors[i] = meta.realisticRoofColor.clone();
      this.currentWallColors[i] = meta.realisticWallColor.clone();
      this.targetWallColors[i] = meta.realisticWallColor.clone();
      this.currentPlinthColors[i] = REALISTIC_PLINTH.clone();
      this.targetPlinthColors[i] = REALISTIC_PLINTH.clone();
      this.currentRidgeColors[i] = meta.realisticRidgeColor.clone();
      this.targetRidgeColors[i] = meta.realisticRidgeColor.clone();

      this.roofMesh.setColorAt(i, this.currentRoofColors[i]);
      this.dormerRoofMesh.setColorAt(i, this.currentRoofColors[i]);
      this.wallMesh.setColorAt(i, this.currentWallColors[i]);
      this.gableMesh.setColorAt(i, this.currentWallColors[i]);
      this.dormerGableMesh.setColorAt(i, this.currentWallColors[i]);
      this.plinthMesh.setColorAt(i, this.currentPlinthColors[i]);
      this.ridgeMesh.setColorAt(i, this.currentRidgeColors[i]);
      for (let k = 0; k < 4; k++) {
        this.copingMesh.setColorAt(i * 4 + k, this.currentRidgeColors[i]);
      }
    }
    this.flagCoreInstanceColorsUpdate();

    // 6. Build bespoke 320号「白龙桥社区党群服务中心」civic landmark
    this.serviceRoofMat = new THREE.MeshStandardMaterial({
      map: textures.redTileColor,
      bumpMap: textures.tileBump,
      bumpScale: 0.65,
      roughness: 0.68,
      metalness: 0.06,
    });
    this.serviceWallMat = new THREE.MeshStandardMaterial({
      map: textures.wallNeutralColor,
      bumpMap: textures.wallBump,
      bumpScale: 0.14,
      color: '#f7f4ec',
      roughness: 0.84,
      metalness: 0.02,
    });
    this.serviceGlassMat = new THREE.MeshStandardMaterial({
      map: textures.windowDayColor,
      emissiveMap: textures.windowDuskColor,
      emissive: new THREE.Color('#ffd084'),
      emissiveIntensity: 0.05,
      roughness: 0.14,
      metalness: 0.32,
    });
    this.disposables.push(this.serviceRoofMat, this.serviceWallMat, this.serviceGlassMat);
    this.buildServiceCenter320(roofGeom, gableGeom);
    this.group.add(this.serviceCenterGroup);

    // 7. Selection & Hover Physical Ground Frames + Roof Stand-Pin (NO sci-fi lasers!)
    const selFrameGeom = createGroundFrameGeometry(1, 1, 0.032, 0.42);
    const selFrameMat = new THREE.MeshStandardMaterial({
      color: '#C84B31',
      roughness: 0.42,
      metalness: 0.08,
      emissive: new THREE.Color('#8a2b19'),
      emissiveIntensity: 0.22,
    });
    this.selectionFrame = new THREE.Mesh(selFrameGeom, selFrameMat);
    this.selectionFrame.visible = false;
    this.selectionFrame.position.y = 0.24;
    this.group.add(this.selectionFrame);

    const hovFrameGeom = createGroundFrameGeometry(1, 1, 0.025, 0.3);
    const hovFrameMat = new THREE.MeshStandardMaterial({
      color: '#1F5E52',
      roughness: 0.5,
      metalness: 0.06,
      emissive: new THREE.Color('#133d35'),
      emissiveIntensity: 0.14,
    });
    this.hoverFrame = new THREE.Mesh(hovFrameGeom, hovFrameMat);
    this.hoverFrame.visible = false;
    this.hoverFrame.position.y = 0.20;
    this.group.add(this.hoverFrame);

    this.disposables.push(selFrameGeom, selFrameMat, hovFrameGeom, hovFrameMat);

    // Physical miniature stand-pin above selected house (bronze stem + crimson enamel diamond medallion)
    this.buildSelectionPin();
    this.group.add(this.selectionPinGroup);

    // Thematic miniature architectural roof pins (care / safety / focused filter subsets)
    const pinStemGeom = new THREE.CylinderGeometry(0.16, 0.16, 5.2, 8);
    const pinHeadGeom = new THREE.OctahedronGeometry(1.45, 0);
    const pinStemMat = new THREE.MeshStandardMaterial({
      color: '#3f3b36',
      roughness: 0.42,
      metalness: 0.58,
    });
    const pinHeadMat = new THREE.MeshStandardMaterial({
      roughness: 0.35,
      metalness: 0.14,
    });
    this.disposables.push(pinStemGeom, pinHeadGeom, pinStemMat, pinHeadMat);

    this.themePinStemMesh = this.makeInstanced(pinStemGeom, pinStemMat, this.maxThemePins, false, false);
    this.themePinHeadMesh = this.makeInstanced(pinHeadGeom, pinHeadMat, this.maxThemePins, true, false);
    this.themePinStemMesh.count = 0;
    this.themePinHeadMesh.count = 0;
    for (let i = 0; i < this.maxThemePins; i++) {
      this.themePinHeadMesh.setColorAt(i, new THREE.Color('#C84B31'));
    }
    if (this.themePinHeadMesh.instanceColor) this.themePinHeadMesh.instanceColor.needsUpdate = true;
  }

  private makeInstanced(
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    castShadow: boolean,
    receiveShadow: boolean,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geom, mat, Math.max(1, count));
    mesh.count = count;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.disposables.push(mesh);
    return mesh;
  }

  private buildFromMatrices(
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: THREE.Matrix4[],
    castShadow: boolean,
    receiveShadow: boolean,
  ): THREE.InstancedMesh {
    const mesh = this.makeInstanced(geom, mat, matrices.length, castShadow, receiveShadow);
    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }

  private buildSelectionPin(): void {
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: '#4a433b',
      roughness: 0.38,
      metalness: 0.65,
    });
    const brassRingMat = new THREE.MeshStandardMaterial({
      color: '#dfbc74',
      roughness: 0.3,
      metalness: 0.68,
    });
    const enamelMat = new THREE.MeshStandardMaterial({
      color: '#C84B31',
      roughness: 0.32,
      metalness: 0.1,
      emissive: new THREE.Color('#6b1f12'),
      emissiveIntensity: 0.22,
    });

    const baseDiscGeom = new THREE.CylinderGeometry(1.1, 1.3, 0.35, 16);
    const stemGeom = new THREE.CylinderGeometry(0.18, 0.24, 6.2, 10);
    const ringGeom = new THREE.TorusGeometry(1.85, 0.26, 10, 24);
    const gemGeom = new THREE.OctahedronGeometry(1.35, 0);
    this.disposables.push(bronzeMat, brassRingMat, enamelMat, baseDiscGeom, stemGeom, ringGeom, gemGeom);

    const baseDisc = new THREE.Mesh(baseDiscGeom, bronzeMat);
    baseDisc.position.y = 0.2;

    const stem = new THREE.Mesh(stemGeom, bronzeMat);
    stem.position.y = 3.2;

    const headGroup = new THREE.Group();
    headGroup.name = 'PinHead';
    headGroup.position.y = 7.4;

    const ring = new THREE.Mesh(ringGeom, brassRingMat);
    const gem = new THREE.Mesh(gemGeom, enamelMat);
    gem.scale.set(0.95, 1.28, 0.95);
    headGroup.add(ring, gem);

    this.selectionPinGroup.add(baseDisc, stem, headGroup);
    this.selectionPinGroup.visible = false;
  }

  /**
   * Builds the bespoke Su-style civic landmark for 320号「白龙桥社区党群服务中心」.
   */
  private buildServiceCenter320(
    roofGeom: THREE.BufferGeometry,
    gableGeom: THREE.BufferGeometry,
  ): void {
    const meta = this.metaById.get(320);
    if (!meta) return;

    const { spatial: b, bodyW, bodyD, bodyZ, wallH } = meta;
    const g = this.serviceCenterGroup;
    g.position.set(b.adjustedX, 0, bodyZ);

    const graniteMat = new THREE.MeshStandardMaterial({
      color: '#9c9a94',
      roughness: 0.85,
      metalness: 0.04,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: '#464a4f',
      roughness: 0.65,
      metalness: 0.12,
    });
    const stoneTrimMat = new THREE.MeshStandardMaterial({
      color: '#e5e0d5',
      roughness: 0.78,
      metalness: 0.04,
    });
    const hSignMat = new THREE.MeshStandardMaterial({
      map: this.textures.serviceCenterHorizontalSign,
      roughness: 0.45,
      metalness: 0.08,
    });
    const vSignMat = new THREE.MeshStandardMaterial({
      map: this.textures.serviceCenterVerticalSign,
      roughness: 0.5,
      metalness: 0.05,
    });
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#cfd4d8',
      roughness: 0.28,
      metalness: 0.78,
    });
    const flagMat = new THREE.MeshStandardMaterial({
      color: '#c93326',
      roughness: 0.65,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    this.disposables.push(graniteMat, darkTrimMat, stoneTrimMat, hSignMat, vSignMat, poleMat, flagMat);

    const addBox = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      cast = true,
    ) => {
      const geom = new THREE.BoxGeometry(w, h, d);
      this.disposables.push(geom);
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    // Wide civic granite podium & 3-step entrance stair facing south
    addBox(bodyW + 1.4, 1.15, bodyD + 3.2, 0, 0.575, 0.8, graniteMat);
    addBox(bodyW * 0.62, 0.76, 1.4, 0, 0.38, bodyD / 2 + 2.9, graniteMat, false);
    addBox(bodyW * 0.66, 0.38, 1.1, 0, 0.19, bodyD / 2 + 3.9, graniteMat, false);

    // Main civic plaster massing
    addBox(bodyW + 0.4, wallH, bodyD, 0, 1.15 + wallH * 0.5, 0, this.serviceWallMat);

    // Horizontal cornices & parapet trim
    const flH = wallH / 3;
    addBox(bodyW + 1.0, 0.42, bodyD + 0.8, 0, 1.15 + flH, 0, stoneTrimMat);
    addBox(bodyW + 1.0, 0.42, bodyD + 0.8, 0, 1.15 + flH * 2, 0, stoneTrimMat);
    addBox(bodyW + 1.2, 0.55, bodyD + 1.0, 0, 1.15 + wallH - 0.15, 0, darkTrimMat);

    // Roof parapet pediment on south facade (苏式女儿墙)
    addBox(bodyW * 0.56, 2.2, 0.55, 0, 1.15 + wallH + 0.9, bodyD / 2 + 0.18, this.serviceWallMat);
    addBox(bodyW * 0.6, 0.34, 0.85, 0, 1.15 + wallH + 2.1, bodyD / 2 + 0.18, darkTrimMat);

    // Gable & Overhanging Crimson Clay-Tile Su-Style Roof
    const gable = new THREE.Mesh(gableGeom, this.serviceWallMat);
    gable.position.set(0, 1.15 + wallH, 0);
    gable.scale.set(bodyW + 0.3, 5.15, bodyD - 0.1);
    gable.castShadow = true;
    gable.receiveShadow = true;
    g.add(gable);

    const roof = new THREE.Mesh(roofGeom, this.serviceRoofMat);
    roof.position.set(0, 1.15 + wallH, 0);
    roof.scale.set(bodyW + 0.8, 5.15, bodyD + 0.6);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Prominent ridge beam with upturned Jiangnan end ornaments
    addBox(bodyW + 2.2, 0.68, 0.74, 0, 1.15 + wallH + 5.25, 0, darkTrimMat);
    addBox(0.7, 1.15, 0.82, -(bodyW + 1.8) * 0.5, 1.15 + wallH + 5.45, 0, darkTrimMat);
    addBox(0.7, 1.15, 0.82, (bodyW + 1.8) * 0.5, 1.15 + wallH + 5.45, 0, darkTrimMat);

    // Grand South Portico (4 stone columns + cantilevered canopy + grand glass lobby)
    const porticoZ = bodyD / 2 + 2.1;
    const colXs = [-bodyW * 0.34, -bodyW * 0.14, bodyW * 0.14, bodyW * 0.34];
    for (const cx of colXs) {
      addBox(0.95, flH + 0.4, 0.95, cx, 1.15 + (flH + 0.4) * 0.5, porticoZ, stoneTrimMat);
      addBox(1.2, 0.45, 1.2, cx, 1.35, porticoZ, graniteMat, false);
      addBox(1.22, 0.38, 1.22, cx, 1.15 + flH + 0.3, porticoZ, darkTrimMat, false);
    }

    // Portico roof canopy
    addBox(bodyW * 0.84, 0.62, 3.0, 0, 1.15 + flH + 0.72, bodyD / 2 + 1.35, darkTrimMat);
    addBox(bodyW * 0.88, 0.28, 3.4, 0, 1.15 + flH + 1.05, bodyD / 2 + 1.4, this.serviceRoofMat);

    // Horizontal plaque: 「白龙桥社区党群服务中心」
    const hPlaqueGeom = new THREE.PlaneGeometry(bodyW * 0.76, 1.72);
    this.disposables.push(hPlaqueGeom);
    const hPlaque = new THREE.Mesh(hPlaqueGeom, hSignMat);
    hPlaque.position.set(0, 1.15 + flH + 1.95, bodyD / 2 + 2.86);
    g.add(hPlaque);
    // Backing board for horizontal plaque
    addBox(bodyW * 0.78, 1.88, 0.28, 0, 1.15 + flH + 1.95, bodyD / 2 + 2.7, darkTrimMat);

    // Vertical plaques mounted symmetrically on right & left front pillars
    const vPlaqueGeom = new THREE.PlaneGeometry(0.86, 3.5);
    const pSignMat = new THREE.MeshStandardMaterial({
      map: this.textures.serviceCenterPracticeSign,
      roughness: 0.5,
      metalness: 0.05,
    });
    const bulletinMat = new THREE.MeshStandardMaterial({
      map: this.textures.bulletinBoardTexture,
      roughness: 0.45,
      metalness: 0.08,
    });
    const planterGreenMat = new THREE.MeshStandardMaterial({
      color: '#4f7a49',
      roughness: 0.88,
      metalness: 0.02,
    });
    this.disposables.push(vPlaqueGeom, pSignMat, bulletinMat, planterGreenMat);

    const vPlaque = new THREE.Mesh(vPlaqueGeom, vSignMat);
    vPlaque.position.set(bodyW * 0.34, 1.15 + 2.6, porticoZ + 0.5);
    g.add(vPlaque);

    const pPlaque = new THREE.Mesh(vPlaqueGeom, pSignMat);
    pPlaque.position.set(-bodyW * 0.34, 1.15 + 2.6, porticoZ + 0.5);
    g.add(pPlaque);

    // Accessible barrier-free ramp & flanking granite boxwood planters
    addBox(3.4, 0.55, 4.4, -bodyW * 0.42, 0.28, bodyD / 2 + 3.2, graniteMat, false);
    for (const px of [-bodyW * 0.44, bodyW * 0.44]) {
      addBox(2.2, 0.72, 1.35, px, 1.15 + 0.36, porticoZ + 1.1, graniteMat, false);
      addBox(1.85, 0.65, 1.0, px, 1.15 + 0.92, porticoZ + 1.1, planterGreenMat, false);
    }

    // Covered Community Governance Bulletin Showcase Board (白龙桥社区共治公示栏) on West forecourt
    const bullX = -bodyW * 0.42;
    const bullZ = bodyD / 2 + 5.6;
    addBox(0.24, 3.6, 0.24, bullX - 2.3, 1.8, bullZ, darkTrimMat);
    addBox(0.24, 3.6, 0.24, bullX + 2.3, 1.8, bullZ, darkTrimMat);
    addBox(4.8, 2.3, 0.26, bullX, 2.35, bullZ, darkTrimMat);
    addBox(5.4, 0.28, 1.1, bullX, 3.62, bullZ, this.serviceRoofMat);
    const bullGeom = new THREE.PlaneGeometry(4.45, 2.05);
    this.disposables.push(bullGeom);
    const bullFace = new THREE.Mesh(bullGeom, bulletinMat);
    bullFace.position.set(bullX, 2.35, bullZ + 0.15);
    g.add(bullFace);

    // Tall grand lobby glass entrance & upper civic windows
    addBox(bodyW * 0.56, flH * 0.86, 0.24, 0, 1.15 + flH * 0.45, bodyD / 2 + 0.08, this.serviceGlassMat, false);
    for (const fl of [1, 2]) {
      const wy = 1.15 + flH * (fl + 0.54);
      for (const frac of [-0.32, -0.11, 0.11, 0.32]) {
        addBox(3.1, 2.85, 0.18, frac * bodyW, wy, bodyD / 2 + 0.1, this.serviceGlassMat, false);
      }
      for (const frac of [-0.28, 0, 0.28]) {
        addBox(3.4, 2.7, 0.18, frac * bodyW, wy, -bodyD / 2 - 0.1, this.serviceGlassMat, false);
      }
    }

    // Forecourt Flagpole + gently animated red flag on SE forecourt
    const poleX = bodyW * 0.46;
    const poleZ = bodyD / 2 + 4.4;
    const poleGeom = new THREE.CylinderGeometry(0.11, 0.16, 13.5, 10);
    const finialGeom = new THREE.SphereGeometry(0.24, 10, 10);
    const flagGeom = new THREE.PlaneGeometry(3.2, 2.1, 8, 4);
    this.disposables.push(poleGeom, finialGeom, flagGeom);

    const poleBase = addBox(1.2, 0.6, 1.2, poleX, 0.3, poleZ, graniteMat);
    poleBase.castShadow = false;
    const pole = new THREE.Mesh(poleGeom, poleMat);
    pole.position.set(poleX, 7.05, poleZ);
    pole.castShadow = true;
    g.add(pole);

    const finial = new THREE.Mesh(finialGeom, poleMat);
    finial.position.set(poleX, 13.9, poleZ);
    g.add(finial);

    const flag = new THREE.Mesh(flagGeom, flagMat);
    flag.position.set(poleX + 1.65, 12.6, poleZ);
    flag.castShadow = true;
    this.serviceFlagMesh = flag;
    g.add(flag);
  }

  private flagCoreInstanceColorsUpdate(): void {
    if (this.roofMesh.instanceColor) this.roofMesh.instanceColor.needsUpdate = true;
    if (this.dormerRoofMesh.instanceColor) this.dormerRoofMesh.instanceColor.needsUpdate = true;
    if (this.wallMesh.instanceColor) this.wallMesh.instanceColor.needsUpdate = true;
    if (this.gableMesh.instanceColor) this.gableMesh.instanceColor.needsUpdate = true;
    if (this.dormerGableMesh.instanceColor) this.dormerGableMesh.instanceColor.needsUpdate = true;
    if (this.plinthMesh.instanceColor) this.plinthMesh.instanceColor.needsUpdate = true;
    if (this.ridgeMesh.instanceColor) this.ridgeMesh.instanceColor.needsUpdate = true;
    if (this.copingMesh.instanceColor) this.copingMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Computes thematic color for a highlighted household under the current theme mode.
   */
  private resolveThemeAccentColor(h: HouseholdRecord, state: DashboardFilterState): THREE.Color | null {
    if (state.theme === 'village') {
      if (h.village && VILLAGES[h.village]) {
        return new THREE.Color(VILLAGES[h.village].color);
      }
      return new THREE.Color('#8c9690');
    }

    if (state.theme === 'grid') {
      const grid = PIONEER_GRIDS.find((g) => g.id === h.gridId);
      return new THREE.Color(grid ? grid.color : '#4E8FA8');
    }

    if (state.theme === 'care') {
      // If user explicitly picked specific tags, prioritize the first matched selected tag
      if (state.selectedTags.length > 0) {
        const matched = state.selectedTags.find((t) => h.tags.includes(t));
        if (matched) return new THREE.Color(SPECIAL_TAGS[matched].color);
      }
      for (const t of CARE_TAG_PRIORITY) {
        if (h.tags.includes(t)) {
          return new THREE.Color(SPECIAL_TAGS[t].color);
        }
      }
      return new THREE.Color('#2E7D8C');
    }

    if (state.theme === 'safety') {
      if (h.isServiceCenter) return new THREE.Color('#1F5E52');
      if (h.workshop) return new THREE.Color('#D07830');
      if (VERIFIED_STREET_SHOPS[h.id]) return new THREE.Color('#4A8996');
      return new THREE.Color('#C86D5C');
    }

    // Overview mode with an active filter: keep vivid authentic roof or subtle village accent
    if (state.selectedVillage && VILLAGES[state.selectedVillage]) {
      return new THREE.Color(VILLAGES[state.selectedVillage].color);
    }
    if (state.selectedGridId !== null) {
      const grid = PIONEER_GRIDS.find((g) => g.id === state.selectedGridId);
      if (grid) return new THREE.Color(grid.color);
    }
    if (state.onlyWorkshops && h.workshop) {
      return new THREE.Color('#D07830');
    }
    if (state.selectedTags.length > 0) {
      const matched = state.selectedTags.find((t) => h.tags.includes(t));
      if (matched) return new THREE.Color(SPECIAL_TAGS[matched].color);
    }

    return null;
  }

  /**
   * Applies the Planning Museum White-Model Contrast visual state across all 356 houses,
   * selection/hover frames, and roof stand-pins.
   */
  public applyVisualState(households: HouseholdRecord[], state: DashboardFilterState): void {
    const byId = new Map<number, HouseholdRecord>();
    for (const h of households) {
      byId.set(h.id, h);
    }

    const contrastActive = hasActiveContrastFilter(state);
    const thematicActive = state.theme !== 'overview' || contrastActive;
    this.isWhiteModelMode = contrastActive;

    this.selectedHouseId = state.selectedHouseId;
    this.hoveredHouseId = state.hoveredHouseId;

    const highlightedList: Array<{ meta: BuildingMeta; h: HouseholdRecord; color: THREE.Color }> = [];
    const wallWarmLift = new THREE.Color('#f7f4ec');

    for (const meta of this.metas) {
      const id = meta.spatial.id;
      const h = byId.get(id);
      const isSelected = id === state.selectedHouseId;
      const isHovered = id === state.hoveredHouseId;
      const isMatched = h ? isHouseholdHighlighted(h, state) : false;

      let targetRoof: THREE.Color;
      let targetWall: THREE.Color;
      let targetPlinth: THREE.Color;
      let targetRidge: THREE.Color;
      let dimmedToWhiteModel = false;

      if (!thematicActive) {
        // Pure realistic Jiangnan neighborhood mode
        targetRoof = meta.realisticRoofColor.clone();
        targetWall = meta.realisticWallColor.clone();
        targetPlinth = REALISTIC_PLINTH.clone();
        targetRidge = meta.realisticRidgeColor.clone();
      } else if (isMatched || isSelected) {
        // Highlighted target house in thematic/filtered view
        const accent = h ? this.resolveThemeAccentColor(h, state) : null;
        if (accent) {
          targetRoof = accent.clone();
          // Subtle 10% warm tint on wall keeps architectural legibility while echoing roof hue
          targetWall = wallWarmLift.clone().lerp(accent, 0.1);
          targetPlinth = REALISTIC_PLINTH.clone().lerp(WHITE_MODEL_PLINTH, 0.35);
          targetRidge = accent.clone().multiplyScalar(0.62);
          if (h) highlightedList.push({ meta, h, color: accent });
        } else {
          // Matched in overview zone-filter: show authentic crisp roof & warm wall
          targetRoof = meta.realisticRoofColor.clone();
          targetWall = meta.realisticWallColor.clone();
          targetPlinth = REALISTIC_PLINTH.clone();
          targetRidge = meta.realisticRidgeColor.clone();
          if (h) highlightedList.push({ meta, h, color: new THREE.Color('#1F5E52') });
        }
      } else {
        // Non-target building -> Planning Museum Ivory White Model!
        dimmedToWhiteModel = true;
        targetRoof = WHITE_MODEL_ROOF.clone();
        targetWall = WHITE_MODEL_WALL.clone();
        targetPlinth = WHITE_MODEL_PLINTH.clone();
        targetRidge = WHITE_MODEL_TRIM.clone();
      }

      // Gentle luminance boost when selected or hovered
      if (isSelected) {
        targetRoof.lerp(new THREE.Color('#D95B3E'), 0.25);
        targetWall.lerp(new THREE.Color('#fffaf2'), 0.3);
      } else if (isHovered) {
        targetRoof.lerp(new THREE.Color('#ffffff'), 0.14);
        targetWall.lerp(new THREE.Color('#ffffff'), 0.12);
      }

      if (meta.stdIndex >= 0) {
        const i = meta.stdIndex;
        this.targetRoofColors[i].copy(targetRoof);
        this.targetWallColors[i].copy(targetWall);
        this.targetPlinthColors[i].copy(targetPlinth);
        this.targetRidgeColors[i].copy(targetRidge);

        // Immediately sync lightweight trim / courtyard wall / shop awning states
        const trimCol = dimmedToWhiteModel ? WHITE_MODEL_TRIM : REALISTIC_TRIM;
        for (const ti of meta.trimIndices) {
          this.trimMesh.setColorAt(ti, trimCol);
        }
        for (const yi of meta.courtyardWallIndices) {
          this.courtyardWallMesh.setColorAt(yi, targetWall);
        }
        const awningCol = dimmedToWhiteModel ? WHITE_MODEL_ROOF : new THREE.Color('#ffffff');
        for (const ai of meta.awningIndices) {
          this.awningMesh.setColorAt(ai, awningCol);
        }
        if (meta.shopAwningIndex >= 0) {
          const saCol = dimmedToWhiteModel
            ? WHITE_MODEL_TRIM
            : this.shopAwningOrigColors[meta.shopAwningIndex];
          this.shopAwningMesh.setColorAt(meta.shopAwningIndex, saCol);
        }
      } else {
        // 320号 Bespoke Civic Landmark
        this.serviceUseWhiteTileTex = dimmedToWhiteModel;
        this.serviceRoofMat.map = dimmedToWhiteModel
          ? this.textures.whiteModelTileColor
          : thematicActive && (isMatched || isSelected)
            ? this.textures.tileNeutralColor
            : this.textures.redTileColor;
        this.serviceRoofMat.needsUpdate = true;

        if (dimmedToWhiteModel) {
          this.serviceTargetRoofColor.set('#ffffff');
          this.serviceTargetWallColor.copy(WHITE_MODEL_WALL);
        } else if (thematicActive && (isMatched || isSelected)) {
          this.serviceTargetRoofColor.copy(targetRoof);
          this.serviceTargetWallColor.copy(targetWall);
        } else {
          this.serviceTargetRoofColor.set('#ffffff');
          this.serviceTargetWallColor.set('#f7f4ec');
        }
      }
    }

    if (this.trimMesh.instanceColor) this.trimMesh.instanceColor.needsUpdate = true;
    if (this.courtyardWallMesh.instanceColor) this.courtyardWallMesh.instanceColor.needsUpdate = true;
    if (this.awningMesh.instanceColor) this.awningMesh.instanceColor.needsUpdate = true;
    if (this.shopAwningMesh.instanceColor) this.shopAwningMesh.instanceColor.needsUpdate = true;

    this.colorTransitionDirty = true;

    // Update Selection Frame & Stand-Pin
    const selMeta = state.selectedHouseId !== null ? this.metaById.get(state.selectedHouseId) : undefined;
    if (selMeta) {
      this.selectionFrame.visible = true;
      this.selectionFrame.position.set(selMeta.spatial.adjustedX, 0.24, selMeta.bodyZ + 2.4);
      this.selectionFrame.scale.set(selMeta.bodyW + 2.2, 1, selMeta.bodyD + 8.0);

      this.selectionPinGroup.visible = true;
      this.selectionPinGroup.position.set(selMeta.spatial.adjustedX, selMeta.ridgeY + 0.5, selMeta.bodyZ);
    } else {
      this.selectionFrame.visible = false;
      this.selectionPinGroup.visible = false;
    }

    // Update Hover Frame
    const hovMeta =
      state.hoveredHouseId !== null && state.hoveredHouseId !== state.selectedHouseId
        ? this.metaById.get(state.hoveredHouseId)
        : undefined;
    if (hovMeta) {
      this.hoverFrame.visible = true;
      this.hoverFrame.position.set(hovMeta.spatial.adjustedX, 0.20, hovMeta.bodyZ + 2.4);
      this.hoverFrame.scale.set(hovMeta.bodyW + 1.8, 1, hovMeta.bodyD + 7.4);
    } else {
      this.hoverFrame.visible = false;
    }

    // Update Thematic Architectural Roof Stand-Pins (shown in care / safety or small focused subsets)
    this.themePinBases.length = 0;
    const showPins =
      state.theme === 'care' ||
      state.theme === 'safety' ||
      (contrastActive && highlightedList.length <= this.maxThemePins);

    if (showPins && highlightedList.length > 0) {
      // Prioritize key care/workshop households if exceeding maxThemePins
      const ordered = highlightedList
        .filter((item) => item.meta.spatial.id !== state.selectedHouseId)
        .sort((a, b) => {
          const score = (h: HouseholdRecord) =>
            (h.isServiceCenter ? 6 : 0) +
            (h.workshop ? 5 : 0) +
            (h.tags.includes('pioneer') ? 4 : 0) +
            (h.tags.includes('child') ? 4 : 0) +
            (h.tags.includes('disabled') ? 3 : 0) +
            (h.tags.includes('party') ? 2 : 0) +
            (h.tags.includes('courier') ? 1 : 0);
          return score(b.h) - score(a.h);
        })
        .slice(0, this.maxThemePins);

      const dummy = new THREE.Object3D();
      ordered.forEach((item, idx) => {
        const x = item.meta.spatial.adjustedX;
        const y = item.meta.ridgeY + 0.4;
        const z = item.meta.bodyZ;

        dummy.position.set(x, y + 2.5, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.themePinStemMesh.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x, y + 5.5, z);
        dummy.scale.set(0.95, 1.25, 0.95);
        dummy.updateMatrix();
        this.themePinHeadMesh.setMatrixAt(idx, dummy.matrix);
        this.themePinHeadMesh.setColorAt(idx, item.color);

        this.themePinBases.push({ x, y: y + 5.5, z, phase: idx * 0.45 });
      });

      this.activeThemePinCount = ordered.length;
      this.themePinStemMesh.count = ordered.length;
      this.themePinHeadMesh.count = ordered.length;
      this.themePinStemMesh.instanceMatrix.needsUpdate = true;
      this.themePinHeadMesh.instanceMatrix.needsUpdate = true;
      if (this.themePinHeadMesh.instanceColor) this.themePinHeadMesh.instanceColor.needsUpdate = true;
    } else {
      this.activeThemePinCount = 0;
      this.themePinStemMesh.count = 0;
      this.themePinHeadMesh.count = 0;
    }

    // Re-sync dusk window intensity in case white-model contrast state changed
    this.setDuskFactor(this.currentDusk);
  }

  /**
   * Adjusts warm residential window & shopfront illumination smoothly for day / dusk lighting.
   */
  public setDuskFactor(dusk: number): void {
    this.currentDusk = dusk;
    // Attenuate window lights slightly in white-model contrast mode so architecture remains clear
    const whiteAtten = this.isWhiteModelMode ? 0.55 : 1.0;
    this.litWindowMat.emissiveIntensity = dusk * 1.18 * whiteAtten;
    for (const sm of this.customShopMats) {
      sm.emissiveIntensity = dusk * 1.12 * whiteAtten;
    }
    this.serviceGlassMat.emissiveIntensity = 0.04 + dusk * 1.22;

    // Unlit glass deepens gracefully at dusk
    const unlitCol = new THREE.Color('#ffffff').lerp(new THREE.Color('#5a6b80'), dusk * 0.65);
    this.unlitWindowMat.color.copy(unlitCol);
  }

  /**
   * Per-frame animation: smooth color blending, subtle flag flutter, calm pin bobbing.
   */
  public update(dt: number, elapsed: number): void {
    // 1. Smoothly lerp instance colors toward thematic targets
    if (this.colorTransitionDirty) {
      const alpha = Math.min(1, dt * 8.5);
      let stillMoving = false;
      for (let i = 0; i < this.stdCount; i++) {
        const cr = this.currentRoofColors[i];
        const tr = this.targetRoofColors[i];
        const cw = this.currentWallColors[i];
        const tw = this.targetWallColors[i];
        const cp = this.currentPlinthColors[i];
        const tp = this.targetPlinthColors[i];
        const cg = this.currentRidgeColors[i];
        const tg = this.targetRidgeColors[i];

        const diff =
          Math.abs(cr.r - tr.r) +
          Math.abs(cr.g - tr.g) +
          Math.abs(cr.b - tr.b) +
          Math.abs(cw.r - tw.r) +
          Math.abs(cw.g - tw.g) +
          Math.abs(cw.b - tw.b);

        if (diff > 0.0025) {
          stillMoving = true;
          cr.lerp(tr, alpha);
          cw.lerp(tw, alpha);
          cp.lerp(tp, alpha);
          cg.lerp(tg, alpha);
        } else {
          cr.copy(tr);
          cw.copy(tw);
          cp.copy(tp);
          cg.copy(tg);
        }

        this.roofMesh.setColorAt(i, cr);
        this.dormerRoofMesh.setColorAt(i, cr);
        this.wallMesh.setColorAt(i, cw);
        this.gableMesh.setColorAt(i, cw);
        this.dormerGableMesh.setColorAt(i, cw);
        this.plinthMesh.setColorAt(i, cp);
        this.ridgeMesh.setColorAt(i, cg);
        for (let k = 0; k < 4; k++) {
          this.copingMesh.setColorAt(i * 4 + k, cg);
        }
      }

      // Lerp 320 Service Center materials too
      this.serviceRoofMat.color.lerp(this.serviceTargetRoofColor, alpha);
      this.serviceWallMat.color.lerp(this.serviceTargetWallColor, alpha);

      this.flagCoreInstanceColorsUpdate();
      this.colorTransitionDirty = stillMoving;
    }

    // 2. Subtle calm motion on selected house stand-pin head
    if (this.selectionPinGroup.visible) {
      const head = this.selectionPinGroup.getObjectByName('PinHead');
      if (head) {
        head.position.y = 7.4 + Math.sin(elapsed * 2.4) * 0.45;
        head.rotation.y = elapsed * 0.85;
      }
    }

    // 3. Calm micro-rotation on thematic architectural roof pins
    if (this.activeThemePinCount > 0) {
      const dummy = this.scratchObj;
      for (let i = 0; i < this.activeThemePinCount; i++) {
        const b = this.themePinBases[i];
        dummy.position.set(b.x, b.y + Math.sin(elapsed * 1.8 + b.phase) * 0.22, b.z);
        dummy.rotation.set(0, elapsed * 0.6 + b.phase, 0);
        dummy.scale.set(0.95, 1.25, 0.95);
        dummy.updateMatrix();
        this.themePinHeadMesh.setMatrixAt(i, dummy.matrix);
      }
      this.themePinHeadMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Gentle breeze ripple on 320 Service Center community flag
    if (this.serviceFlagMesh) {
      const pos = this.serviceFlagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i); // -1.6 (attached to pole) .. +1.6 (free tip)
        const distFromPole = (x + 1.6) / 3.2;
        const wave = Math.sin(elapsed * 3.2 - distFromPole * 4.5) * 0.22 * distFromPole;
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    }
  }

  /**
   * Raycasts against the invisible full-volume house hit proxy and returns the house ID or null.
   */
  public pickHouse(raycaster: THREE.Raycaster): number | null {
    this.hitMesh.updateMatrixWorld();
    const hits = raycaster.intersectObject(this.hitMesh, false);
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      return this.hitIdByIndex[hits[0].instanceId] ?? null;
    }
    return null;
  }

  public getBuildingInfo(id: number): { x: number; z: number; ridgeY: number; spatial: SpatialBuilding } | null {
    const meta = this.metaById.get(id);
    if (!meta) return null;
    return {
      x: meta.spatial.adjustedX,
      z: meta.bodyZ,
      ridgeY: meta.ridgeY,
      spatial: meta.spatial,
    };
  }

  public getSelectedHouseId(): number | null {
    return this.selectedHouseId;
  }

  public getHoveredHouseId(): number | null {
    return this.hoveredHouseId;
  }

  public getServiceCenterUseWhiteTile(): boolean {
    return this.serviceUseWhiteTileTex;
  }

  public getDuskFactor(): number {
    return this.currentDusk;
  }

  public dispose(): void {
    this.hitMesh.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

export function getSpatialBuildingOrThrow(id: number): SpatialBuilding | undefined {
  return SPATIAL_BY_ID.get(id);
}
