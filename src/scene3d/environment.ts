import * as THREE from 'three';
import {
  COMMUNITY_SERVICE_STATION,
  GREEN_ZONES,
  NORTH_GATE,
  WORLD_DEPTH,
  WORLD_WIDTH,
} from '../data/spatialLayout';
import type { LightingMode } from '../data/types';
import { CarFleetSystem } from './carFleet';
import { createRng, type TextureBundle } from './textures';

/**
 * Generates an organic multi-lobed foliage sphere cluster (80+ smooth triangles,
 * never a raw chunky polyhedron) for realistic Jiangnan tree crowns.
 */
function createOrganicCanopyGeometry(): THREE.BufferGeometry {
  const geom = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wave =
      1.0 +
      0.11 * Math.sin(x * 3.1 + y * 2.4) +
      0.09 * Math.cos(z * 3.5 - x * 2.1) +
      0.06 * Math.sin(y * 4.2 + z * 2.7);
    // Slightly flatten bottom & widen mid-canopy like camphor/plane trees
    const yScale = y < 0 ? 0.78 : 0.94;
    pos.setXYZ(i, x * wave * 1.06, y * wave * yScale, z * wave * 1.06);
  }
  geom.computeVertexNormals();
  return geom;
}

const DAY_FOG_COLOR = new THREE.Color('#e6eee8');
const DUSK_FOG_COLOR = new THREE.Color('#c28f78');

const DAY_SUN_POS = new THREE.Vector3(920, 560, 960);
const DUSK_SUN_POS = new THREE.Vector3(60, 165, 630);
const DAY_SUN_COLOR = new THREE.Color('#fff6e8');
const DUSK_SUN_COLOR = new THREE.Color('#ffa860');

const DAY_HEMI_SKY = new THREE.Color('#cce4f4');
const DUSK_HEMI_SKY = new THREE.Color('#6f7ca6');
const DAY_HEMI_GROUND = new THREE.Color('#dfd5c3');
const DUSK_HEMI_GROUND = new THREE.Color('#634a3e');

const DAY_BACKDROP_COLOR = new THREE.Color('#c0ceb5');
const DUSK_BACKDROP_COLOR = new THREE.Color('#5a5f64');

export class EnvironmentSystem {
  public readonly group = new THREE.Group();

  // Lighting & Atmosphere
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly fog: THREE.Fog;

  private readonly skyMat: THREE.ShaderMaterial;
  private readonly waterMat: THREE.ShaderMaterial;
  private readonly backdropMat: THREE.MeshStandardMaterial;
  private readonly guardGlassMat: THREE.MeshStandardMaterial;

  // Dusk streetlamp glow elements & North Gate Community Service Station flag
  private readonly lampBulbMat: THREE.MeshStandardMaterial;
  private readonly lampSprites: THREE.Sprite[] = [];
  private readonly lampPoolMeshes: THREE.Mesh[] = [];
  private stationFlagMesh: THREE.Mesh | null = null;

  // Realistic GLB parked & cruising car fleet
  private readonly carFleet: CarFleetSystem;

  // Smooth lighting state (0 = day, 1 = dusk)
  private targetDusk = 0;
  private currentDusk = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    scene: THREE.Scene,
    textures: TextureBundle,
    maxTextureSize = 4096,
    renderer?: THREE.WebGLRenderer,
  ) {
    this.group.name = 'BailongqiaoEnvironment';
    scene.add(this.group);

    // 1. Distance Atmospheric Fog (starts well past portrait overview distance so houses stay vivid)
    this.fog = new THREE.Fog(DAY_FOG_COLOR.clone(), 2200, 5400);
    scene.fog = this.fog;

    // 2. SkyDome Shader (smooth Jiangnan daylight <-> warm sunset gradient)
    this.skyMat = this.createSkyMaterial();
    const skyGeom = new THREE.SphereGeometry(3600, 32, 20);
    const skyMesh = new THREE.Mesh(skyGeom, this.skyMat);
    skyMesh.position.set(WORLD_WIDTH * 0.5, -100, WORLD_DEPTH * 0.5);
    skyMesh.renderOrder = -10;
    this.group.add(skyMesh);
    this.disposables.push(skyGeom, this.skyMat);

    // 3. Dual-Time Lighting Rig (Sun + Hemisphere + Subtle Sky Fill)
    const shadowRes = maxTextureSize >= 4096 ? 4096 : 2048;
    this.sunLight = new THREE.DirectionalLight(DAY_SUN_COLOR.clone(), 2.1);
    this.sunLight.position.copy(DAY_SUN_POS);
    this.sunLight.target.position.set(WORLD_WIDTH * 0.5, 0, WORLD_DEPTH * 0.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.left = -740;
    this.sunLight.shadow.camera.right = 740;
    this.sunLight.shadow.camera.top = 500;
    this.sunLight.shadow.camera.bottom = -500;
    this.sunLight.shadow.camera.near = 120;
    this.sunLight.shadow.camera.far = 2300;
    this.sunLight.shadow.bias = -0.00048;
    this.sunLight.shadow.normalBias = 0.44;
    this.sunLight.shadow.radius = 2.0;
    this.group.add(this.sunLight, this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(DAY_HEMI_SKY.clone(), DAY_HEMI_GROUND.clone(), 0.96);
    this.group.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight('#d5e6f4', 0.36);
    this.fillLight.position.set(200, 290, -260);
    this.fillLight.target.position.set(WORLD_WIDTH * 0.5, 0, WORLD_DEPTH * 0.5);
    this.group.add(this.fillLight, this.fillLight.target);

    // 4. Extended Jiangnan Countryside Ground Backdrop (deep below groundMesh to prevent Z-fighting on mobile GPUs)
    this.backdropMat = new THREE.MeshStandardMaterial({
      color: DAY_BACKDROP_COLOR.clone(),
      roughness: 0.96,
      metalness: 0.0,
    });
    const backdropGeom = new THREE.PlaneGeometry(7200, 7200);
    backdropGeom.rotateX(-Math.PI / 2);
    const backdropMesh = new THREE.Mesh(backdropGeom, this.backdropMat);
    backdropMesh.position.set(WORLD_WIDTH * 0.5, -2.4, WORLD_DEPTH * 0.5);
    backdropMesh.receiveShadow = false;
    this.group.add(backdropMesh);
    this.disposables.push(backdropGeom, this.backdropMat);

    // Subtle continuation strips of North/West/South roads into the misty countryside
    this.buildExtendedHorizonRoads();

    // 5. High-Resolution Detailed Community Ground Plane (1280 x 665)
    const groundGeom = new THREE.PlaneGeometry(WORLD_WIDTH, WORLD_DEPTH);
    groundGeom.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: textures.groundMap,
      bumpMap: textures.groundBump,
      bumpScale: 0.09,
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const groundMesh = new THREE.Mesh(groundGeom, groundMat);
    groundMesh.position.set(WORLD_WIDTH * 0.5, 0, WORLD_DEPTH * 0.5);
    groundMesh.receiveShadow = true;
    this.group.add(groundMesh);
    this.disposables.push(groundGeom, groundMat);

    // 6. East River (牌楼港/长安中心河) & West Canal (行船路河) Animated Water + Bluestone Embankments + Bridges
    this.waterMat = this.createWaterMaterial();
    this.disposables.push(this.waterMat);
    this.buildEastRiverAndBridges();

    // 7. North Gate Guardhouse, Calligraphy Feature Wall, Barrier Gates, South Gate & Aerial Streetscape Furnishings
    this.guardGlassMat = new THREE.MeshStandardMaterial({
      map: textures.windowDayColor,
      emissiveMap: textures.windowDuskColor,
      emissive: new THREE.Color('#ffd082'),
      emissiveIntensity: 0.05,
      roughness: 0.16,
      metalness: 0.3,
    });
    this.disposables.push(this.guardGlassMat);
    this.buildCommunityGates(textures);
    this.buildAerialStreetFurnishings(textures);

    // 8. Lush Multi-Cluster Botanical Trees & Ornamental Shrubs
    this.buildFoliage();

    // 9. Streetlamps & Dusk Warm Halo Sprites / Ground Light Pools
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: '#f2efe6',
      emissive: new THREE.Color('#ffc76e'),
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.1,
    });
    this.disposables.push(this.lampBulbMat);
    this.buildStreetlamps(textures);

    // 10. Realistic CC0 3D Car Fleet (7 Parking Lots + Yangzhong Curbside + Cruising Arterial Traffic)
    this.carFleet = new CarFleetSystem(renderer);
    this.group.add(this.carFleet.group);

    // Apply initial daytime lighting cleanly
    this.applyLightingBlend(0);
  }

  private createSkyMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uDusk: { value: 0 },
        uSunDir: { value: DAY_SUN_POS.clone().normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDusk;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;

        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);

          // Clear Jiangnan Daylight Gradient (#85b8d8 zenith -> #b9d7e8 mid -> #edf2ed horizon)
          vec3 dayZenith = vec3(0.51, 0.72, 0.85);
          vec3 dayMid    = vec3(0.725, 0.843, 0.91);
          vec3 dayHoriz  = vec3(0.929, 0.949, 0.929);
          vec3 dayCol = mix(dayHoriz, dayMid, smoothstep(0.0, 0.24, h));
          dayCol = mix(dayCol, dayZenith, smoothstep(0.22, 0.85, h));

          // Warm Jiangnan Twilight Sunset Gradient (indigo-violet zenith -> dusty mauve -> warm amber horizon)
          vec3 duskZenith = vec3(0.22, 0.29, 0.44);
          vec3 duskMid    = vec3(0.49, 0.43, 0.53);
          vec3 duskHoriz  = vec3(0.91, 0.64, 0.44);
          vec3 duskCol = mix(duskHoriz, duskMid, smoothstep(0.0, 0.22, h));
          duskCol = mix(duskCol, duskZenith, smoothstep(0.20, 0.82, h));

          vec3 sky = mix(dayCol, duskCol, uDusk);

          // Gentle atmospheric sun glow
          float sunAmt = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
          vec3 dayHalo = vec3(1.0, 0.97, 0.90) * pow(sunAmt, 14.0) * 0.22;
          vec3 duskHalo = vec3(1.0, 0.72, 0.42) * (pow(sunAmt, 8.0) * 0.34 + pow(sunAmt, 64.0) * 0.45);
          sky += mix(dayHalo, duskHalo, uDusk);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
  }

  private createWaterMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDusk: { value: 0 },
        uSunDir: { value: DAY_SUN_POS.clone().normalize() },
        uFogColor: { value: DAY_FOG_COLOR.clone() },
        uFogNear: { value: 1050 },
        uFogFar: { value: 3500 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDusk;
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          vec2 p = vWorldPos.xz;
          float t = uTime;

          // Gentle flowing Jiangnan canal ripples
          float w1 = sin(p.x * 0.24 + p.y * 0.14 + t * 1.15) * 0.5;
          float w2 = cos(p.x * 0.18 - p.y * 0.28 + t * 0.88) * 0.35;
          float w3 = sin(p.x * 0.52 + p.y * 0.45 - t * 1.65) * 0.18;
          float ripple = (w1 + w2 + w3);

          vec3 N = normalize(vec3(
            (cos(p.x * 0.24 + p.y * 0.14 + t * 1.15) * 0.08 + cos(p.x * 0.52 + p.y * 0.45 - t * 1.65) * 0.05),
            1.0,
            (sin(p.x * 0.18 - p.y * 0.28 + t * 0.88) * 0.08 + sin(p.x * 0.42 + p.y * 0.36 + t * 1.3) * 0.04)
          ));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

          // Bank-edge depth darkening
          float bankDist = min(vUv.x, 1.0 - vUv.x);
          float bankShade = smoothstep(0.0, 0.16, bankDist);

          // Authentic Jiangnan jade-teal canal tones (day) -> slate sunset-mirrored teal (dusk)
          vec3 dayDeep = vec3(0.31, 0.46, 0.41);
          vec3 dayShallow = vec3(0.41, 0.56, 0.49);
          vec3 dayBase = mix(dayDeep * 0.82, mix(dayDeep, dayShallow, 0.45 + ripple * 0.08), bankShade);

          vec3 duskDeep = vec3(0.18, 0.27, 0.32);
          vec3 duskShallow = vec3(0.27, 0.34, 0.38);
          vec3 duskBase = mix(duskDeep * 0.8, mix(duskDeep, duskShallow, 0.45 + ripple * 0.08), bankShade);

          vec3 baseCol = mix(dayBase, duskBase, uDusk);

          // Sky reflection & warm dusk sunset sheen
          vec3 skyRefl = mix(vec3(0.74, 0.86, 0.92), vec3(0.90, 0.62, 0.42), uDusk);
          vec3 col = mix(baseCol, skyRefl, clamp(fresnel * 0.68 + 0.08, 0.0, 0.78));

          // Soft sunlight / twilight wave glints
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), mix(46.0, 28.0, uDusk));
          vec3 specCol = mix(vec3(1.0, 0.98, 0.92), vec3(1.0, 0.75, 0.44), uDusk);
          col += specCol * spec * mix(0.42, 0.72, uDusk);

          // Subtle wave crest highlight
          col += vec3(0.03, 0.04, 0.035) * smoothstep(0.35, 0.95, ripple);

          // Distance atmospheric fog
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = smoothstep(uFogNear, uFogFar, dist);
          col = mix(col, uFogColor, fogFactor);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  private buildExtendedHorizonRoads(): void {
    const roadMat = new THREE.MeshStandardMaterial({
      color: '#888e94',
      roughness: 0.92,
      metalness: 0.02,
    });
    const greenApronMat = new THREE.MeshStandardMaterial({
      color: '#9db188',
      roughness: 0.95,
      metalness: 0.0,
    });
    this.disposables.push(roadMat, greenApronMat);

    const addStrip = (w: number, d: number, x: number, z: number, mat: THREE.Material, y = -0.65) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.receiveShadow = false;
      this.group.add(m);
      this.disposables.push(g);
    };

    // Extend outer municipal roads strictly OUTSIDE community bounds [0..1280, 0..665] (zero overlap -> zero Z-fighting!)
    addStrip(1800, 52, -900, 36.5, roadMat, -0.55);
    addStrip(1800, 52, WORLD_WIDTH + 900, 36.5, roadMat, -0.55);
    addStrip(36, 1500, 36, -750, roadMat, -0.55);
    addStrip(36, 1500, 36, WORLD_DEPTH + 750, roadMat, -0.55);
    addStrip(1800, 28, -900, 631, roadMat, -0.55);
    addStrip(1800, 28, WORLD_WIDTH + 900, 631, roadMat, -0.55);

    const subtleRoadMat = new THREE.MeshStandardMaterial({
      color: '#969c9a',
      roughness: 0.94,
      metalness: 0.0,
    });
    const fieldPlotMat = new THREE.MeshStandardMaterial({
      color: '#a9bc95',
      roughness: 0.96,
      metalness: 0.0,
    });
    const parkGreenMat = new THREE.MeshStandardMaterial({
      color: '#8da67b',
      roughness: 0.96,
      metalness: 0.0,
    });
    this.disposables.push(subtleRoadMat, fieldPlotMat, parkGreenMat);

    // Yangzhong Road transitions cleanly outside north/south borders
    addStrip(28, 220, 720, -110, subtleRoadMat, -0.55);
    addStrip(30, 650, 720, WORLD_DEPTH + 325, subtleRoadMat, -0.55);

    // Non-overlapping rural-urban context patches well separated vertically from backdrop (-2.4) and roads (-0.55)
    addStrip(560, 210, 340, -155, fieldPlotMat, -1.35);
    addStrip(440, 210, 980, -155, fieldPlotMat, -1.35);
    addStrip(520, 170, 340, -370, parkGreenMat, -1.35);
    addStrip(440, 170, 980, -370, parkGreenMat, -1.35);
    // East across 牌楼港 (工业与服务配套地块)
    addStrip(310, 560, WORLD_WIDTH + 195, 340, fieldPlotMat, -1.35);
    // West across 花园路 & 行船路河 (西南农田与生态苗圃, 匹配 Google 地图卫星图)
    addStrip(320, 500, -275, 355, fieldPlotMat, -1.35);
    addStrip(290, 210, -275, -145, parkGreenMat, -1.35);

    // Subtle low-contrast architectural context silhouettes across all 4 Google Maps borders (planning maquette style)
    const contextWallMat = new THREE.MeshStandardMaterial({
      color: '#e8e5dc',
      roughness: 0.92,
      metalness: 0.0,
    });
    const contextRoofMat = new THREE.MeshStandardMaterial({
      color: '#b9bec0',
      roughness: 0.88,
      metalness: 0.02,
    });
    const contextRedRoofMat = new THREE.MeshStandardMaterial({
      color: '#bfa19b',
      roughness: 0.88,
      metalness: 0.02,
    });
    const trackMat = new THREE.MeshStandardMaterial({
      color: '#c48f7f',
      roughness: 0.94,
      metalness: 0.0,
    });
    this.disposables.push(contextWallMat, contextRoofMat, contextRedRoofMat, trackMat);

    // Reusable pitched roof prism for authentic North-side 城南花苑北区 twin rows
    const ctxRoofShape = new THREE.Shape();
    ctxRoofShape.moveTo(-0.5, 0);
    ctxRoofShape.lineTo(0.5, 0);
    ctxRoofShape.lineTo(0, 1);
    ctxRoofShape.closePath();
    const ctxRoofGeom = new THREE.ExtrudeGeometry(ctxRoofShape, { depth: 1.0, bevelEnabled: false });
    ctxRoofGeom.translate(0, 0, -0.5);
    ctxRoofGeom.rotateY(Math.PI / 2);
    ctxRoofGeom.computeVertexNormals();
    this.disposables.push(ctxRoofGeom);

    // 1. North across 芦荡路: 城南花苑北区（庞杨片区）matching 3-story pitched-roof rows!
    const northRowZs = [-68, -114, -160, -206];
    const northBlockXs = [150, 238, 326, 424, 512, 600, 818, 906, 994, 1082, 1152];
    northRowZs.forEach((cz, rIdx) => {
      northBlockXs.forEach((cx, cIdx) => {
        const bw = cx > 1130 ? 54 : 74;
        const bh = 13.5;
        const bd = 16;
        const bg = new THREE.BoxGeometry(bw, bh, bd);
        const bm = new THREE.Mesh(bg, contextWallMat);
        bm.position.set(cx, bh * 0.5 - 0.55, cz);
        const rm = new THREE.Mesh(ctxRoofGeom, (rIdx + cIdx) % 5 === 0 ? contextRedRoofMat : contextRoofMat);
        rm.position.set(cx, bh - 0.55, cz);
        rm.scale.set(bw + 1.5, 4.2, bd + 1.6);
        this.group.add(bm, rm);
        this.disposables.push(bg);
      });
    });

    // 2. East across 牌楼港: 招商雍雅苑（百度/腾讯2026核验现代住宅楼群 1–11幢，暖米白雅致轮廓）
    const eastYongyaBlocks: Array<[number, number, number, number, number]> = [
      [1395, 118, 92, 24, 22],
      [1395, 210, 92, 24, 22],
      [1395, 305, 92, 26, 22],
      [1395, 405, 92, 26, 22],
      [1395, 505, 92, 24, 22],
    ];
    for (const [cx, cz, w, h, d] of eastYongyaBlocks) {
      const bg = new THREE.BoxGeometry(w, h, d);
      const bm = new THREE.Mesh(bg, contextWallMat);
      bm.position.set(cx, h * 0.5 - 0.55, cz);
      const rg = new THREE.BoxGeometry(w + 1.2, 1.1, d + 1.2);
      const rm = new THREE.Mesh(rg, contextRoofMat);
      rm.position.set(cx, h - 0.05, cz);
      this.group.add(bm, rm);
      this.disposables.push(bg, rg);
    }

    // 2b. South across 益和路: 正荣荣熙华庭（百度2026核验南侧现代住宅楼群）
    const southRongxiBlocks: Array<[number, number, number, number, number]> = [
      [885, 765, 78, 22, 22],
      [1015, 765, 78, 22, 22],
      [945, 845, 84, 24, 22],
    ];
    for (const [cx, cz, w, h, d] of southRongxiBlocks) {
      const bg = new THREE.BoxGeometry(w, h, d);
      const bm = new THREE.Mesh(bg, contextWallMat);
      bm.position.set(cx, h * 0.5 - 0.55, cz);
      const rg = new THREE.BoxGeometry(w + 1.2, 1.1, d + 1.2);
      const rm = new THREE.Mesh(rg, contextRoofMat);
      rm.position.set(cx, h - 0.05, cz);
      this.group.add(bm, rm);
      this.disposables.push(bg, rg);
    }

    // 2c. West across 花园路 & 行船路河: 华润尚林华庭住宅楼群（百度/腾讯2026核验）
    const westShanglinBlocks: Array<[number, number, number, number, number]> = [
      [-195, 185, 76, 22, 20],
      [-195, 295, 76, 22, 20],
      [-195, 405, 76, 22, 20],
      [-195, 515, 76, 22, 20],
    ];
    for (const [cx, cz, w, h, d] of westShanglinBlocks) {
      const bg = new THREE.BoxGeometry(w, h, d);
      const bm = new THREE.Mesh(bg, contextWallMat);
      bm.position.set(cx, h * 0.5 - 0.55, cz);
      const rg = new THREE.BoxGeometry(w + 1.2, 1.1, d + 1.2);
      const rm = new THREE.Mesh(rg, contextRoofMat);
      rm.position.set(cx, h - 0.05, cz);
      this.group.add(bm, rm);
      this.disposables.push(bg, rg);
    }

    // 3. NW across 花园路 & 芦荡路: 吴江区笠泽实验初级中学南门校园教学楼 + 操场轮廓 (Google Maps verified!)
    const schoolWings: Array<[number, number, number, number, number]> = [
      [-185, -108, 86, 17, 18],
      [-236, -152, 18, 17, 74],
      [-185, -196, 86, 17, 18],
    ];
    for (const [cx, cz, w, h, d] of schoolWings) {
      const bg = new THREE.BoxGeometry(w, h, d);
      const bm = new THREE.Mesh(bg, contextWallMat);
      bm.position.set(cx, h * 0.5 - 0.55, cz);
      const rm = new THREE.Mesh(ctxRoofGeom, contextRedRoofMat);
      rm.position.set(cx, h - 0.55, cz);
      rm.scale.set(w + 1.5, 3.4, d + 1.5);
      this.group.add(bm, rm);
      this.disposables.push(bg);
    }
    // Subtle terracotta school athletic track oval west of teaching buildings
    addStrip(82, 118, -328, -148, trackMat, -1.15);
    addStrip(56, 90, -328, -148, parkGreenMat, -1.05);
  }

  private buildEastRiverAndBridges(): void {
    // Continuous East Canal water surface running N-S (x: 1206..1262, z: -420..1080)
    const riverLen = 1500;
    const riverWidth = 56;
    const waterGeom = new THREE.PlaneGeometry(riverWidth, riverLen, 1, 1);
    waterGeom.rotateX(-Math.PI / 2);
    const waterMesh = new THREE.Mesh(waterGeom, this.waterMat);
    waterMesh.position.set(1234, 0.42, 330);
    this.group.add(waterMesh);
    this.disposables.push(waterGeom);

    // Bluestone Embankment Retaining Walls & Granite Coping along West & East Canal Banks
    const stoneWallMat = new THREE.MeshStandardMaterial({
      color: '#9b9c96',
      roughness: 0.88,
      metalness: 0.04,
    });
    const copingMat = new THREE.MeshStandardMaterial({
      color: '#d8d4ca',
      roughness: 0.78,
      metalness: 0.03,
    });
    const bridgeDeckMat = new THREE.MeshStandardMaterial({
      color: '#80858c',
      roughness: 0.86,
      metalness: 0.03,
    });
    const bridgeSidewalkMat = new THREE.MeshStandardMaterial({
      color: '#d4d0c6',
      roughness: 0.8,
      metalness: 0.03,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: '#e5e2d8',
      roughness: 0.72,
      metalness: 0.06,
    });
    this.disposables.push(stoneWallMat, copingMat, bridgeDeckMat, bridgeSidewalkMat, railMat);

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
      const g = new THREE.BoxGeometry(w, h, d);
      this.disposables.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = true;
      this.group.add(m);
    };

    // Main community-adjacent river embankments (z = 66..615)
    for (const bx of [1205.2, 1262.8]) {
      addBox(2.6, 1.0, 550, bx, 0.42, 340.5, stoneWallMat, false);
      addBox(3.1, 0.24, 550, bx, 1.0, 340.5, copingMat, false);
    }

    // Two Concrete/Stone Bridges spanning the East River (North Arterial Bridge & South Road Bridge)
    const buildBridge = (zCenter: number, deckDepth: number) => {
      const span = 64;
      const deckY = 0.78;
      // Bridge carriageway deck
      addBox(span, 0.72, deckDepth, 1234, deckY, zCenter, bridgeDeckMat, true);
      // Raised sidewalks on North & South bridge edges
      for (const side of [-1, 1]) {
        const edgeZ = zCenter + side * (deckDepth * 0.5 - 2.4);
        addBox(span + 1.5, 0.95, 4.6, 1234, deckY + 0.18, edgeZ, bridgeSidewalkMat, true);

        // Top bridge handrail beam & stone balustrade posts
        const railZ = zCenter + side * (deckDepth * 0.5 - 0.55);
        addBox(span + 2.0, 0.42, 0.52, 1234, deckY + 2.25, railZ, railMat, true);
        addBox(span + 2.0, 0.55, 0.64, 1234, deckY + 0.85, railZ, copingMat, true);
        for (let px = 1203; px <= 1265; px += 7.75) {
          addBox(0.62, 1.75, 0.62, px, deckY + 1.48, railZ, railMat, true);
        }
      }
    };

    buildBridge(36.5, 58); // North Road (芦荡路) Canal Bridge
    buildBridge(631.0, 34); // South Road (益和路) Canal Bridge

    // Western Canal (行船路河, Google Maps verified canal parallel to 花园路 on the West!)
    const westWaterGeom = new THREE.PlaneGeometry(42, 1500, 1, 1);
    westWaterGeom.rotateX(-Math.PI / 2);
    const westWaterMesh = new THREE.Mesh(westWaterGeom, this.waterMat);
    westWaterMesh.position.set(-64, 0.36, 330);
    this.group.add(westWaterMesh);
    this.disposables.push(westWaterGeom);
    addBox(2.2, 0.9, 1300, -43, 0.36, 330, stoneWallMat, false);
    addBox(2.2, 0.9, 1300, -85, 0.36, 330, stoneWallMat, false);
    // North Ludang Road Bridge over 行船路河
    addBox(52, 0.72, 54, -64, 0.76, 36.5, bridgeDeckMat, false);
    addBox(52, 0.72, 30, -64, 0.76, 631.0, bridgeDeckMat, false);
  }

  /**
   * Builds the North Gate Su-style Guardhouse, inscribed Calligraphy Feature Wall,
   * motorized barrier gates, and South Gate stone piers.
   */
  private buildCommunityGates(textures: TextureBundle): void {
    const plasterMat = new THREE.MeshStandardMaterial({
      color: '#f4f0e6',
      roughness: 0.84,
      metalness: 0.02,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#7c8084',
      roughness: 0.88,
      metalness: 0.04,
    });
    const roofTileMat = new THREE.MeshStandardMaterial({
      map: textures.greyTileColor,
      bumpMap: textures.tileBump,
      bumpScale: 0.5,
      roughness: 0.72,
      metalness: 0.06,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: '#3e4348',
      roughness: 0.65,
      metalness: 0.15,
    });
    const wallSignMat = new THREE.MeshStandardMaterial({
      map: textures.northGateWallTexture,
      roughness: 0.75,
      metalness: 0.04,
    });
    const boomRedMat = new THREE.MeshStandardMaterial({
      color: '#c84232',
      roughness: 0.45,
      metalness: 0.15,
    });
    const boomWhiteMat = new THREE.MeshStandardMaterial({
      color: '#f5f4f0',
      roughness: 0.45,
      metalness: 0.1,
    });
    this.disposables.push(
      plasterMat,
      stoneMat,
      roofTileMat,
      darkTrimMat,
      wallSignMat,
      boomRedMat,
      boomWhiteMat,
    );

    const addMesh = (
      geom: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rotY = 0,
      cast = true,
    ) => {
      this.disposables.push(geom);
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      m.castShadow = cast;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    // 1. East-side Su-Style 「白龙桥社区服务站」 (North Gate Community Service Station at red-circled site)
    const gx = COMMUNITY_SERVICE_STATION.x;
    const gz = COMMUNITY_SERVICE_STATION.z;
    const gw = COMMUNITY_SERVICE_STATION.width; // 12.2
    const gd = COMMUNITY_SERVICE_STATION.depth; // 9.2
    const wallH = 5.6;
    const baseY = 0.78;
    const ridgeRise = 3.1;

    const hSignMat = new THREE.MeshStandardMaterial({
      map: textures.serviceCenterHorizontalSign,
      roughness: 0.44,
      metalness: 0.08,
    });
    const vSignMat = new THREE.MeshStandardMaterial({
      map: textures.serviceCenterVerticalSign,
      roughness: 0.5,
      metalness: 0.05,
    });
    const pSignMat = new THREE.MeshStandardMaterial({
      map: textures.serviceCenterPracticeSign,
      roughness: 0.5,
      metalness: 0.05,
    });
    const bulletinMat = new THREE.MeshStandardMaterial({
      map: textures.bulletinBoardTexture,
      roughness: 0.45,
      metalness: 0.08,
    });
    const planterGreenMat = new THREE.MeshStandardMaterial({
      color: '#4e7948',
      roughness: 0.88,
      metalness: 0.02,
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
    this.disposables.push(hSignMat, vSignMat, pSignMat, bulletinMat, planterGreenMat, poleMat, flagMat);

    // Granite podium & North/West entrance steps
    addMesh(new THREE.BoxGeometry(gw + 1.2, baseY, gd + 1.2), stoneMat, gx, baseY * 0.5, gz);
    addMesh(new THREE.BoxGeometry(5.6, 0.4, 1.2), stoneMat, gx, 0.2, gz - gd * 0.5 - 1.1, 0, false);
    addMesh(new THREE.BoxGeometry(1.2, 0.4, 4.4), stoneMat, gx - gw * 0.5 - 1.1, 0.2, gz, 0, false);

    // Main white-plaster civic walls & dark Su-style eaves cornice
    addMesh(new THREE.BoxGeometry(gw, wallH, gd), plasterMat, gx, baseY + wallH * 0.5, gz);
    addMesh(new THREE.BoxGeometry(gw + 1.2, 0.36, gd + 1.2), darkTrimMat, gx, baseY + wallH + 0.06, gz);

    // Authentic Jiangnan dual-pitched gable roof (gable triangles facing North toward 芦荡路 & South toward community!)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-gw * 0.5, 0);
    gableShape.lineTo(gw * 0.5, 0);
    gableShape.lineTo(0, ridgeRise);
    gableShape.closePath();
    const gableGeom = new THREE.ExtrudeGeometry(gableShape, { depth: gd, bevelEnabled: false });
    gableGeom.translate(0, 0, -gd * 0.5);
    gableGeom.computeVertexNormals();
    addMesh(gableGeom, plasterMat, gx, baseY + wallH, gz);

    const halfSpan = gw * 0.5 + 0.85;
    const slopeLen = Math.hypot(halfSpan, ridgeRise + 0.32);
    const slopeAngle = Math.atan2(ridgeRise + 0.32, halfSpan);
    const roofMidY = baseY + wallH + ridgeRise * 0.48;
    for (const side of [-1, 1]) {
      const slopeMesh = addMesh(
        new THREE.BoxGeometry(slopeLen, 0.34, gd + 1.5),
        roofTileMat,
        gx + side * (halfSpan * 0.5),
        roofMidY,
        gz,
      );
      slopeMesh.rotation.z = -side * slopeAngle;

      // Dark Su-style sloped gable fascia trim along North & South gable edges
      for (const faceZ of [-gd * 0.5 - 0.14, gd * 0.5 + 0.14]) {
        const barge = addMesh(
          new THREE.BoxGeometry(slopeLen + 0.2, 0.38, 0.36),
          darkTrimMat,
          gx + side * (halfSpan * 0.5),
          roofMidY + 0.08,
          gz + faceZ,
        );
        barge.rotation.z = -side * slopeAngle;
      }
    }
    // Raised central N-S ridge beam
    addMesh(new THREE.BoxGeometry(0.56, 0.52, gd + 1.8), darkTrimMat, gx, baseY + wallH + ridgeRise + 0.2, gz);

    // Glazed double entrance doors on North (facing 芦荡路) & service windows on West/South/East
    addMesh(new THREE.BoxGeometry(4.4, 3.6, 0.2), this.guardGlassMat, gx, baseY + 1.85, gz - gd * 0.5 - 0.06, 0, false);
    addMesh(new THREE.BoxGeometry(4.8, 0.34, 1.3), darkTrimMat, gx, baseY + 3.85, gz - gd * 0.5 - 0.65);
    addMesh(new THREE.BoxGeometry(0.2, 2.8, 5.2), this.guardGlassMat, gx - gw * 0.5 - 0.06, baseY + 2.35, gz, 0, false);
    addMesh(new THREE.BoxGeometry(5.2, 2.8, 0.2), this.guardGlassMat, gx, baseY + 2.35, gz + gd * 0.5 + 0.06, 0, false);

    // Prominent Horizontal Civic Plaques 「白龙桥社区服务站」 on North, South, and West facades!
    const nPlaqueBack = addMesh(new THREE.BoxGeometry(7.2, 1.32, 0.2), darkTrimMat, gx, baseY + 4.82, gz - gd * 0.5 - 0.16);
    nPlaqueBack.castShadow = false;
    const nPlaque = addMesh(new THREE.PlaneGeometry(6.9, 1.18), hSignMat, gx, baseY + 4.82, gz - gd * 0.5 - 0.28, Math.PI, false);
    nPlaque.receiveShadow = false;

    const sPlaqueBack = addMesh(new THREE.BoxGeometry(7.0, 1.28, 0.2), darkTrimMat, gx, baseY + 4.82, gz + gd * 0.5 + 0.16);
    sPlaqueBack.castShadow = false;
    const sPlaque = addMesh(new THREE.PlaneGeometry(6.7, 1.14), hSignMat, gx, baseY + 4.82, gz + gd * 0.5 + 0.28, 0, false);
    sPlaque.receiveShadow = false;

    const wPlaqueBack = addMesh(new THREE.BoxGeometry(0.2, 1.15, 6.0), darkTrimMat, gx - gw * 0.5 - 0.16, baseY + 4.78, gz);
    wPlaqueBack.castShadow = false;
    const wPlaque = addMesh(new THREE.PlaneGeometry(5.7, 1.02), hSignMat, gx - gw * 0.5 - 0.28, baseY + 4.78, gz, -Math.PI / 2, false);
    wPlaque.receiveShadow = false;

    // Dual Vertical Side Plaques flanking the North entrance (白龙桥社区服务站 + 新时代文明实践站)
    const vPlaqueGeom = new THREE.PlaneGeometry(0.76, 3.0);
    this.disposables.push(vPlaqueGeom);
    const vLeft = new THREE.Mesh(vPlaqueGeom, pSignMat);
    vLeft.position.set(gx + 3.4, baseY + 2.1, gz - gd * 0.5 - 0.1);
    vLeft.rotation.y = Math.PI;
    const vRight = new THREE.Mesh(vPlaqueGeom, vSignMat);
    vRight.position.set(gx - 3.4, baseY + 2.1, gz - gd * 0.5 - 0.1);
    vRight.rotation.y = Math.PI;
    this.group.add(vLeft, vRight);

    // Flanking Granite Boxwood Planters
    for (const sx of [-4.6, 4.6]) {
      addMesh(new THREE.BoxGeometry(1.8, 0.72, 1.2), stoneMat, gx + sx, 0.36, gz - gd * 0.5 - 1.15, 0, false);
      addMesh(new THREE.BoxGeometry(1.5, 0.65, 0.92), planterGreenMat, gx + sx, 0.95, gz - gd * 0.5 - 1.15, 0, false);
    }

    // Covered Community Governance Bulletin Showcase Board (白龙桥社区 · 海棠先锋共治公示栏) beside East side
    const bullX = gx + gw * 0.5 + 3.6;
    const bullZ = gz + 1.4;
    addMesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), darkTrimMat, bullX - 2.1, 1.7, bullZ);
    addMesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), darkTrimMat, bullX + 2.1, 1.7, bullZ);
    addMesh(new THREE.BoxGeometry(4.5, 2.15, 0.26), darkTrimMat, bullX, 2.25, bullZ);
    addMesh(new THREE.BoxGeometry(5.1, 0.26, 1.05), roofTileMat, bullX, 3.45, bullZ);
    const bullGeom = new THREE.PlaneGeometry(4.2, 1.9);
    this.disposables.push(bullGeom);
    const bullFront = new THREE.Mesh(bullGeom, bulletinMat);
    bullFront.position.set(bullX, 2.25, bullZ + 0.15);
    const bullBack = new THREE.Mesh(bullGeom, bulletinMat);
    bullBack.position.set(bullX, 2.25, bullZ - 0.15);
    bullBack.rotation.y = Math.PI;
    this.group.add(bullFront, bullBack);

    // Community Station Flagpole with gently fluttering red flag on NE plaza corner
    const poleX = gx + gw * 0.5 + 2.6;
    const poleZ = gz - gd * 0.5 - 0.2;
    addMesh(new THREE.BoxGeometry(1.0, 0.5, 1.0), stoneMat, poleX, 0.25, poleZ, 0, false);
    addMesh(new THREE.CylinderGeometry(0.1, 0.15, 11.2, 10), poleMat, poleX, 5.85, poleZ);
    addMesh(new THREE.SphereGeometry(0.22, 10, 10), poleMat, poleX, 11.55, poleZ, 0, false);
    const flagGeom = new THREE.PlaneGeometry(2.8, 1.85, 8, 4);
    this.disposables.push(flagGeom);
    const flagMesh = new THREE.Mesh(flagGeom, flagMat);
    flagMesh.position.set(poleX + 1.45, 10.4, poleZ);
    flagMesh.castShadow = true;
    this.stationFlagMesh = flagMesh;
    this.group.add(flagMesh);

    // 2. West-side Inscribed Jiangnan Feature Wall (白龙桥社区景墙) at x = 694, z = 76.5
    const wx = NORTH_GATE.west - 5.5;
    const wz = NORTH_GATE.z + 0.5;
    addMesh(new THREE.BoxGeometry(15.4, 0.85, 2.4), stoneMat, wx, 0.425, wz);
    addMesh(new THREE.BoxGeometry(14.4, 4.8, 1.1), plasterMat, wx, 0.85 + 2.4, wz);
    // Stepped Su-style Matou-wall cap (苏式小青瓦压顶)
    addMesh(new THREE.BoxGeometry(15.2, 0.42, 1.75), darkTrimMat, wx, 5.8, wz);
    addMesh(new THREE.BoxGeometry(10.6, 0.78, 1.45), plasterMat, wx, 6.25, wz);
    addMesh(new THREE.BoxGeometry(11.4, 0.36, 1.9), darkTrimMat, wx, 6.72, wz);
    // Inscribed calligraphy panels on BOTH North & South faces so readable from any angle!
    const northSign = addMesh(new THREE.PlaneGeometry(13.2, 4.1), wallSignMat, wx, 3.35, wz - 0.58, Math.PI, false);
    northSign.receiveShadow = false;
    const southSign = addMesh(new THREE.PlaneGeometry(13.2, 4.1), wallSignMat, wx, 3.35, wz + 0.58, 0, false);
    southSign.receiveShadow = false;

    // 3. Motorized Barrier Gates across Yangzhong Road (x = 706..734, z = 78.5)
    const gateZ = NORTH_GATE.z + 2.5;
    // Central island bollard
    addMesh(new THREE.BoxGeometry(1.6, 0.45, 5.2), stoneMat, 720, 0.225, gateZ);
    addMesh(new THREE.CylinderGeometry(0.32, 0.36, 2.1, 10), darkTrimMat, 720, 1.3, gateZ);
    // Left & right barrier motor cabinets
    for (const bx of [706.8, 733.2]) {
      addMesh(new THREE.BoxGeometry(1.1, 2.35, 1.0), darkTrimMat, bx, 1.175, gateZ);
    }
    // Striped barrier arms (west arm horizontal, east arm slightly raised 24 deg)
    const buildBoom = (pivotX: number, dir: 1 | -1, tiltZ: number) => {
      const grp = new THREE.Group();
      grp.position.set(pivotX, 1.95, gateZ);
      grp.rotation.z = tiltZ;
      for (let s = 0; s < 6; s++) {
        const g = new THREE.BoxGeometry(1.75, 0.22, 0.14);
        this.disposables.push(g);
        const seg = new THREE.Mesh(g, s % 2 === 0 ? boomRedMat : boomWhiteMat);
        seg.position.x = dir * (0.95 + s * 1.75);
        seg.castShadow = true;
        grp.add(seg);
      }
      this.group.add(grp);
    };
    buildBoom(707.3, 1, 0);
    buildBoom(732.7, -1, -0.38);

    // 4. South Gate Entrance Stone Piers (南门入口立柱) & SE Red Guard Kiosk (航拍实景南门门岗亭) at z = 609
    for (const sx of [701.5, 738.5]) {
      addMesh(new THREE.BoxGeometry(2.2, 0.65, 2.2), stoneMat, sx, 0.325, 609);
      addMesh(new THREE.BoxGeometry(1.65, 4.4, 1.65), plasterMat, sx, 0.65 + 2.2, 609);
      const cap = new THREE.ConeGeometry(1.55, 1.05, 4);
      cap.rotateY(Math.PI / 4);
      addMesh(cap, roofTileMat, sx, 5.55, 609);
    }
    // Compact red-roof security kiosk on South Gate SE corner (seen clearly in aerial crop 03!)
    const skx = 744.2;
    const skz = 609.5;
    addMesh(new THREE.BoxGeometry(4.4, 4.2, 4.2), plasterMat, skx, 2.1, skz);
    addMesh(new THREE.BoxGeometry(0.16, 1.9, 2.6), this.guardGlassMat, skx - 2.22, 2.5, skz, 0, false);
    const skRoof = new THREE.ConeGeometry(3.8, 1.5, 4);
    skRoof.rotateY(Math.PI / 4);
    addMesh(skRoof, boomRedMat, skx, 4.95, skz);
  }

  /**
   * Builds Google Maps & aerial-photo verified streetscape landmarks:
   * - Ludang Road Bus Stop Shelter (城南花苑南区公交站)
   * - Yangzhong x Yihe SE Public Bike Rental Station (扬中路益和路自行车租赁点)
   * - Yangzhong Road West-Side Blue-Grey Corrugated E-Bike/Carport Sheds (exact match to aerial photo!)
   * - East River Embankment Utility Poles
   */
  private buildAerialStreetFurnishings(textures: TextureBundle): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#3f4b52',
      roughness: 0.44,
      metalness: 0.56,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#a8c3ce',
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.58,
    });
    const busSignMat = new THREE.MeshStandardMaterial({
      map: textures.busStopSignTexture,
      roughness: 0.42,
      metalness: 0.08,
    });
    const bikeCanopyMat = new THREE.MeshStandardMaterial({
      color: '#2c6e5c',
      roughness: 0.52,
      metalness: 0.18,
    });
    const carportRoofMat = new THREE.MeshStandardMaterial({
      color: '#3e5368', // authentic dark steel-blue corrugated shed seen in aerial photo!
      roughness: 0.58,
      metalness: 0.34,
    });
    const concretePoleMat = new THREE.MeshStandardMaterial({
      color: '#bcbcb4',
      roughness: 0.88,
      metalness: 0.04,
    });
    this.disposables.push(steelMat, glassMat, busSignMat, bikeCanopyMat, carportRoofMat, concretePoleMat);

    const addPart = (
      geom: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rotX = 0,
      rotY = 0,
      rotZ = 0,
      cast = true,
    ) => {
      this.disposables.push(geom);
      const m = new THREE.Mesh(geom, mat);
      m.position.set(x, y, z);
      m.rotation.set(rotX, rotY, rotZ);
      m.castShadow = cast;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    // 1. 芦荡路 · 城南花苑南区公交站台 (Google Maps bus stop just west of Yangzhong Rd on south edge of 芦荡路)
    const bsx = 642;
    const bsz = 64.2;
    addPart(new THREE.BoxGeometry(14.5, 0.32, 3.6), steelMat, bsx, 4.9, bsz, 0.06, 0, 0);
    for (const dx of [-6.0, 0, 6.0]) {
      addPart(new THREE.BoxGeometry(0.26, 4.8, 0.26), steelMat, bsx + dx, 2.4, bsz + 1.15);
    }
    addPart(new THREE.BoxGeometry(11.6, 3.4, 0.14), glassMat, bsx, 2.6, bsz + 1.15, 0, 0, 0, false);
    // Bus route signboard facing north toward 芦荡路 traffic & south toward pedestrians
    addPart(new THREE.PlaneGeometry(6.8, 2.4), busSignMat, bsx, 2.75, bsz + 1.04, 0, Math.PI, 0, false);
    addPart(new THREE.PlaneGeometry(6.8, 2.4), busSignMat, bsx, 2.75, bsz + 1.26, 0, 0, 0, false);
    // Waiting bench
    addPart(new THREE.BoxGeometry(6.2, 0.22, 0.9), steelMat, bsx, 0.95, bsz + 0.55, 0, 0, 0, false);

    // 2. 扬中路益和路 · 吴江公共自行车租赁点 (Google Maps verified POI on SE corner south of 益和路!)
    const bkx = 762;
    const bkz = 656;
    addPart(new THREE.BoxGeometry(20.0, 0.35, 5.2), bikeCanopyMat, bkx, 4.3, bkz, -0.08, 0, 0);
    for (const dx of [-8.6, 0, 8.6]) {
      addPart(new THREE.BoxGeometry(0.28, 4.2, 0.28), steelMat, bkx + dx, 2.1, bkz - 1.5);
      addPart(new THREE.BoxGeometry(0.28, 4.0, 0.28), steelMat, bkx + dx, 2.0, bkz + 1.5);
    }
    // Neat row of 8 docked green public bicycles silhouettes under canopy
    for (let i = 0; i < 8; i++) {
      const bx = bkx - 7.6 + i * 2.15;
      addPart(new THREE.BoxGeometry(0.32, 1.35, 2.2), bikeCanopyMat, bx, 0.8, bkz, 0, 0, 0, false);
    }

    // 3. 杨中路西侧浅蓝灰彩钢非机动车/停车棚（仅置放在纯民宅 423 号前空隙，绝不遮挡已核验商铺门面！）
    const carportZs = [115];
    for (const cz of carportZs) {
      const cx = 702.0;
      addPart(new THREE.BoxGeometry(4.6, 0.18, 16.5), carportRoofMat, cx, 4.1, cz, 0, 0, -0.14);
      for (const dz of [-7.4, 0, 7.4]) {
        addPart(new THREE.BoxGeometry(0.22, 4.0, 0.22), steelMat, cx - 1.9, 2.0, cz + dz, 0, 0, 0, false);
        addPart(new THREE.BoxGeometry(0.22, 3.6, 0.22), steelMat, cx + 1.9, 1.8, cz + dz, 0, 0, 0, false);
      }
    }

    // 4. 牌楼港西岸线杆 (concrete riverside utility poles clearly visible in aerial crop 05!)
    const poleGeom = new THREE.CylinderGeometry(0.18, 0.28, 15.5, 7);
    const crossGeom = new THREE.BoxGeometry(3.2, 0.2, 0.2);
    this.disposables.push(poleGeom, crossGeom);
    const poleZs = [105, 185, 265, 345, 425, 505, 585];
    const rPoleMesh = new THREE.InstancedMesh(poleGeom, concretePoleMat, poleZs.length);
    const rCrossMesh = new THREE.InstancedMesh(crossGeom, steelMat, poleZs.length);
    rPoleMesh.castShadow = true;
    const dummy = new THREE.Object3D();
    poleZs.forEach((pz, i) => {
      dummy.position.set(1199.5, 7.75, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rPoleMesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(1199.5, 14.4, pz);
      dummy.updateMatrix();
      rCrossMesh.setMatrixAt(i, dummy.matrix);
    });
    rPoleMesh.instanceMatrix.needsUpdate = true;
    rCrossMesh.instanceMatrix.needsUpdate = true;
    this.group.add(rPoleMesh, rCrossMesh);
    this.disposables.push(rPoleMesh, rCrossMesh);
  }

  /**
   * Populates realistic multi-cluster botanical trees (trunk + 3-4 varied organic foliage lobes)
   * and ornamental hedges across all 25 green zones, roadsides, and riverside embankments.
   */
  private buildFoliage(): void {
    const rng = createRng(9090);

    interface TreeSpec {
      x: number;
      z: number;
      scale: number;
      tall: boolean;
    }
    const trees: TreeSpec[] = [];
    const shrubs: Array<{ x: number; z: number; rx: number; ry: number; rz: number }> = [];

    // Helper: scatter trees inside a rectangular green zone with natural organic spacing
    const fillZone = (
      x: number,
      z: number,
      w: number,
      d: number,
      spacing: number,
      scaleMin: number,
      scaleMax: number,
      density = 0.88,
    ) => {
      const cols = Math.max(1, Math.floor(w / spacing));
      const rows = Math.max(1, Math.floor(d / spacing));
      const stepX = w / cols;
      const stepZ = d / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() > density) continue;
          const tx = x + (c + 0.25 + rng() * 0.5) * stepX;
          const tz = z + (r + 0.25 + rng() * 0.5) * stepZ;
          trees.push({
            x: tx,
            z: tz,
            scale: scaleMin + rng() * (scaleMax - scaleMin),
            tall: rng() > 0.35,
          });
        }
      }
    };

    // Vegetable plot indices in GREEN_ZONES (keep open for green crop furrows, add only low perimeter bushes)
    const veggieIndices = new Set([13, 14, 15]);

    GREEN_ZONES.forEach(([gx, gz, gw, gd], idx) => {
      if (veggieIndices.has(idx)) {
        // Neat low crop/hedgerow shrubs along west & east edges of vegetable gardens
        for (let sx = gx + 4; sx < gx + gw - 3; sx += 11) {
          shrubs.push({
            x: sx + (rng() - 0.5) * 2.5,
            z: gz + 2.2,
            rx: 1.8 + rng() * 0.8,
            ry: 0.9 + rng() * 0.45,
            rz: 1.5 + rng() * 0.6,
          });
        }
        // 1-2 occasional small fruit/mulberry trees at corner of vegetable garden
        trees.push({ x: gx + 3.5, z: gz + gd - 4, scale: 0.72 + rng() * 0.25, tall: false });
        return;
      }

      if (idx === 12) {
        // [986, 323, 77, 37] Dense mature community grove seen prominently in aerial photo!
        fillZone(gx + 3, gz + 3, gw - 6, gd - 6, 13.5, 1.05, 1.48, 0.95);
        return;
      }

      if (idx <= 7) {
        // Major perimeter green belts (North, West, East riverside, South inner & outer)
        fillZone(gx + 2, gz + 2, gw - 4, gd - 4, 16.5, 0.92, 1.38, 0.9);
      } else {
        // Internal pocket green belts & vacant courtyard gardens
        fillZone(gx + 2.5, gz + 2.5, Math.max(4, gw - 5), Math.max(4, gd - 5), 16.5, 0.78, 1.18, 0.82);
        // Add soft ornamental shrubs along pocket garden borders
        const shrubCount = Math.min(12, Math.max(2, Math.floor((gw + gd) / 22)));
        for (let s = 0; s < shrubCount; s++) {
          shrubs.push({
            x: gx + 2 + rng() * Math.max(1, gw - 4),
            z: gz + 2 + rng() * Math.max(1, gd - 4),
            rx: 2.0 + rng() * 1.4,
            ry: 1.15 + rng() * 0.65,
            rz: 1.8 + rng() * 1.2,
          });
        }
      }
    });

    // Far-west avenue tree belt (west of West Road x: 3..13)
    fillZone(3, 76, 10, 535, 18, 0.95, 1.42, 0.92);
    // East bank riverside willow/camphor strip (east of canal x: 1267..1278)
    fillZone(1267, 74, 11, 540, 21, 0.92, 1.32, 0.85);
    // North Arterial Road median & north sidewalk street trees
    for (let x = 85; x < 1190; x += 38) {
      if (x > 685 && x < 755) continue; // Keep Yangzhong intersection clear
      trees.push({ x: x + (rng() - 0.5) * 4, z: 6.2, scale: 0.8 + rng() * 0.28, tall: true });
    }
    // Ornamental hedges flanking North Gate feature wall & guardhouse
    for (const [hx, hz, rw] of [
      [682, 76.5, 5.2],
      [750, 78.5, 4.5],
    ]) {
      shrubs.push({ x: hx, z: hz, rx: rw, ry: 1.35, rz: 1.6 });
    }

    // Build InstancedMeshes: Trunks + Multi-Cluster Canopies + Shrubs
    const trunkGeom = new THREE.CylinderGeometry(0.32, 0.58, 1.0, 7);
    const canopyGeom = createOrganicCanopyGeometry();
    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#6b5848',
      roughness: 0.94,
      metalness: 0.0,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      roughness: 0.86,
      metalness: 0.01,
    });
    this.disposables.push(trunkGeom, canopyGeom, trunkMat, canopyMat);

    // Rich Jiangnan botanical palette (camphor, willow, osmanthus, cypress, sunlit leaf tips)
    const canopyPalette = [
      new THREE.Color('#4a7245'),
      new THREE.Color('#5a834c'),
      new THREE.Color('#699055'),
      new THREE.Color('#416643'),
      new THREE.Color('#77995d'),
      new THREE.Color('#527a4d'),
      new THREE.Color('#889a56'), // occasional sunlit warm olive/osmanthus
    ];

    const trunkMatrices: THREE.Matrix4[] = [];
    const canopyMatrices: THREE.Matrix4[] = [];
    const canopyColors: THREE.Color[] = [];
    const dummy = new THREE.Object3D();

    for (const t of trees) {
      const trunkH = (t.tall ? 5.6 : 4.2) * t.scale;
      const tiltX = (rng() - 0.5) * 0.09;
      const tiltZ = (rng() - 0.5) * 0.09;

      dummy.position.set(t.x, trunkH * 0.5, t.z);
      dummy.rotation.set(tiltX, rng() * Math.PI * 2, tiltZ);
      dummy.scale.set(t.scale * 1.15, trunkH, t.scale * 1.15);
      dummy.updateMatrix();
      trunkMatrices.push(dummy.matrix.clone());

      // 3 to 4 overlapping organic crown clusters per tree (zero single-blob trees!)
      const baseColor = canopyPalette[Math.floor(rng() * canopyPalette.length)];
      const clusterCount = 3 + (rng() > 0.45 ? 1 : 0);
      const baseCrownR = (3.4 + rng() * 1.35) * t.scale;
      const crownBaseY = trunkH + baseCrownR * 0.58;

      // Main upper crown
      dummy.position.set(t.x, crownBaseY + baseCrownR * 0.25, t.z);
      dummy.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
      dummy.scale.set(baseCrownR * 1.05, baseCrownR * 0.88, baseCrownR * 1.02);
      dummy.updateMatrix();
      canopyMatrices.push(dummy.matrix.clone());
      // Top cluster catches slightly warmer sunlight
      canopyColors.push(baseColor.clone().offsetHSL(0.01, 0.02, 0.035));

      // Surrounding secondary organic lobes
      for (let c = 1; c < clusterCount; c++) {
        const angle = ((c - 1) / (clusterCount - 1)) * Math.PI * 2 + rng() * 0.85;
        const offsetDist = baseCrownR * (0.48 + rng() * 0.24);
        const lobeR = baseCrownR * (0.64 + rng() * 0.24);
        dummy.position.set(
          t.x + Math.cos(angle) * offsetDist,
          crownBaseY - baseCrownR * (0.1 + rng() * 0.26),
          t.z + Math.sin(angle) * offsetDist,
        );
        dummy.rotation.set(rng() * 0.8, rng() * Math.PI * 2, rng() * 0.8);
        dummy.scale.set(lobeR * 1.08, lobeR * 0.82, lobeR * 1.04);
        dummy.updateMatrix();
        canopyMatrices.push(dummy.matrix.clone());
        canopyColors.push(
          baseColor.clone().offsetHSL((rng() - 0.5) * 0.025, (rng() - 0.5) * 0.05, -0.025 + rng() * 0.045),
        );
      }
    }

    // Add ornamental shrubs into the same canopy InstancedMesh for optimal draw-call batching
    for (const s of shrubs) {
      dummy.position.set(s.x, s.ry * 0.65, s.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(s.rx, s.ry, s.rz);
      dummy.updateMatrix();
      canopyMatrices.push(dummy.matrix.clone());
      canopyColors.push(canopyPalette[Math.floor(rng() * 5)].clone().offsetHSL(0, 0.03, -0.02));
    }

    const trunkMesh = new THREE.InstancedMesh(trunkGeom, trunkMat, trunkMatrices.length);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    trunkMatrices.forEach((m, i) => trunkMesh.setMatrixAt(i, m));
    trunkMesh.instanceMatrix.needsUpdate = true;

    const canopyMesh = new THREE.InstancedMesh(canopyGeom, canopyMat, canopyMatrices.length);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    canopyMatrices.forEach((m, i) => {
      canopyMesh.setMatrixAt(i, m);
      canopyMesh.setColorAt(i, canopyColors[i]);
    });
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;

    this.group.add(trunkMesh, canopyMesh);
    this.disposables.push(trunkMesh, canopyMesh);
  }

  /**
   * Builds refined dark-slate streetlamps along Yangzhong Road and perimeter arterial roads,
   * paired with soft warm glow sprites & gentle ground light pools for dusk mode.
   */
  private buildStreetlamps(textures: TextureBundle): void {
    interface LampSpec {
      x: number;
      z: number;
      armDirX: number;
      armDirZ: number;
      addPool: boolean;
    }
    const lamps: LampSpec[] = [];

    // Yangzhong Road (both sidewalks, every ~74 units)
    for (let z = 104; z <= 586; z += 74) {
      lamps.push({ x: 702.6, z, armDirX: 1, armDirZ: 0, addPool: true });
      lamps.push({ x: 737.4, z: z + 36, armDirX: -1, armDirZ: 0, addPool: true });
    }
    // North Arterial Road
    for (let x = 95; x <= 1185; x += 120) {
      if (Math.abs(x - 720) < 42) continue;
      lamps.push({ x, z: 10.2, armDirX: 0, armDirZ: 1, addPool: false });
      lamps.push({ x: x + 55, z: 62.8, armDirX: 0, armDirZ: -1, addPool: false });
    }
    // West Road
    for (let z = 115; z <= 580; z += 115) {
      lamps.push({ x: 55.2, z, armDirX: -1, armDirZ: 0, addPool: false });
    }
    // South Road
    for (let x = 135; x <= 1155; x += 135) {
      if (Math.abs(x - 720) < 45) continue;
      lamps.push({ x, z: 615.5, armDirX: 0, armDirZ: 1, addPool: false });
    }

    const poleGeom = new THREE.CylinderGeometry(0.16, 0.28, 13.8, 8);
    const armGeom = new THREE.BoxGeometry(2.8, 0.22, 0.22);
    const bulbGeom = new THREE.BoxGeometry(1.15, 0.34, 0.56);
    const poleMat = new THREE.MeshStandardMaterial({
      color: '#464b50',
      roughness: 0.52,
      metalness: 0.55,
    });
    const spriteMat = new THREE.SpriteMaterial({
      map: textures.lampGlowTexture,
      color: '#ffd68e',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const poolGeom = new THREE.PlaneGeometry(24, 24);
    poolGeom.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: textures.lampPoolTexture,
      color: '#ffcf80',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.disposables.push(poleGeom, armGeom, bulbGeom, poleMat, spriteMat, poolGeom, poolMat);

    const poleMesh = new THREE.InstancedMesh(poleGeom, poleMat, lamps.length);
    const armMesh = new THREE.InstancedMesh(armGeom, poleMat, lamps.length);
    const bulbMesh = new THREE.InstancedMesh(bulbGeom, this.lampBulbMat, lamps.length);
    poleMesh.castShadow = true;

    const dummy = new THREE.Object3D();
    lamps.forEach((l, i) => {
      const yaw = Math.atan2(-l.armDirZ, l.armDirX);
      dummy.position.set(l.x, 6.9, l.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      const tipX = l.x + l.armDirX * 1.4;
      const tipZ = l.z + l.armDirZ * 1.4;
      dummy.position.set(tipX, 13.7, tipZ);
      dummy.updateMatrix();
      armMesh.setMatrixAt(i, dummy.matrix);

      const headX = l.x + l.armDirX * 2.55;
      const headZ = l.z + l.armDirZ * 2.55;
      dummy.position.set(headX, 13.45, headZ);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);

      // Soft warm glow sprite at luminaire
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(headX, 13.25, headZ);
      sprite.scale.set(11.5, 11.5, 1);
      sprite.visible = false;
      this.group.add(sprite);
      this.lampSprites.push(sprite);

      if (l.addPool) {
        const pool = new THREE.Mesh(poolGeom, poolMat);
        pool.position.set(headX + l.armDirX * 2.0, 0.08, headZ);
        pool.visible = false;
        this.group.add(pool);
        this.lampPoolMeshes.push(pool);
      }
    });

    poleMesh.instanceMatrix.needsUpdate = true;
    armMesh.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
    this.group.add(poleMesh, armMesh, bulbMesh);
    this.disposables.push(poleMesh, armMesh, bulbMesh);
  }

  public setLighting(mode: LightingMode): void {
    this.targetDusk = mode === 'dusk' ? 1 : 0;
  }

  private applyLightingBlend(dusk: number): void {
    // Interpolate sun direction, color, intensity
    const sunPos = DAY_SUN_POS.clone().lerp(DUSK_SUN_POS, dusk);
    this.sunLight.position.copy(sunPos);
    this.sunLight.color.copy(DAY_SUN_COLOR).lerp(DUSK_SUN_COLOR, dusk);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.12, 1.52, dusk);

    // Hemisphere & sky bounce fill
    this.hemiLight.color.copy(DAY_HEMI_SKY).lerp(DUSK_HEMI_SKY, dusk);
    this.hemiLight.groundColor.copy(DAY_HEMI_GROUND).lerp(DUSK_HEMI_GROUND, dusk);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.96, 0.62, dusk);
    this.fillLight.intensity = THREE.MathUtils.lerp(0.36, 0.25, dusk);

    // Distance fog & extended countryside backdrop
    this.fog.color.copy(DAY_FOG_COLOR).lerp(DUSK_FOG_COLOR, dusk);
    this.backdropMat.color.copy(DAY_BACKDROP_COLOR).lerp(DUSK_BACKDROP_COLOR, dusk);

    // Sky & Water shader uniforms
    const sunDir = sunPos.clone().sub(new THREE.Vector3(WORLD_WIDTH * 0.5, 0, WORLD_DEPTH * 0.5)).normalize();
    this.skyMat.uniforms.uDusk.value = dusk;
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);

    this.waterMat.uniforms.uDusk.value = dusk;
    this.waterMat.uniforms.uSunDir.value.copy(sunDir);
    this.waterMat.uniforms.uFogColor.value.copy(this.fog.color);

    // Dusk warm streetlamps, guardhouse window & car lights
    this.guardGlassMat.emissiveIntensity = 0.05 + dusk * 1.2;
    this.lampBulbMat.emissiveIntensity = dusk * 2.1;
    this.carFleet.setDuskFactor(dusk);

    const showGlow = dusk > 0.04;
    if (this.lampSprites.length > 0) {
      const sm = this.lampSprites[0].material as THREE.SpriteMaterial;
      sm.opacity = dusk * 0.68;
      for (const s of this.lampSprites) s.visible = showGlow;
    }
    if (this.lampPoolMeshes.length > 0) {
      const pm = this.lampPoolMeshes[0].material as THREE.MeshBasicMaterial;
      pm.opacity = dusk * 0.42;
      for (const p of this.lampPoolMeshes) p.visible = showGlow;
    }
  }

  /**
   * Advances canal water ripples, moving traffic, and smooth day/dusk lighting transitions.
   * Returns current dusk factor (0..1) so BuildingsSystem can sync window lights in lockstep.
   */
  public update(dt: number, elapsed: number): number {
    this.waterMat.uniforms.uTime.value = elapsed;

    // Smooth day <-> dusk transition
    const deltaDusk = this.targetDusk - this.currentDusk;
    if (Math.abs(deltaDusk) > 0.001) {
      this.currentDusk += deltaDusk * Math.min(1, dt * 3.8);
      if (Math.abs(this.targetDusk - this.currentDusk) <= 0.002) {
        this.currentDusk = this.targetDusk;
      }
      this.applyLightingBlend(this.currentDusk);
    }

    // Gentle breeze ripple on North Gate Community Service Station flag
    if (this.stationFlagMesh) {
      const pos = this.stationFlagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const distFromPole = (x + 1.4) / 2.8;
        const wave = Math.sin(elapsed * 3.1 - distFromPole * 4.5) * 0.2 * distFromPole;
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    }

    // Calm outer-road vehicles (realistic 3D GLB fleet)
    this.carFleet.update(dt);

    return this.currentDusk;
  }

  public getCurrentDusk(): number {
    return this.currentDusk;
  }

  public dispose(): void {
    this.carFleet.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
