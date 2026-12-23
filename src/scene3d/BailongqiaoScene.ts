import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { COMMUNITY_SERVICE_STATION, SPATIAL_BY_ID, WORLD_DEPTH, WORLD_WIDTH } from '../data/spatialLayout';
import type { DashboardFilterState, HouseholdRecord, LightingMode, ZoneId } from '../data/types';
import { BuildingsSystem } from './buildings';
import { EnvironmentSystem } from './environment';
import { Overlays3D } from './overlays3d';
import { createTextureBundle, type TextureBundle } from './textures';
import { WalkController, type WalkTarget } from './walkController';

export interface SceneCallbacks {
  onSelectHouse: (id: number | null) => void;
  onHoverHouse: (id: number | null) => void;
  onCameraChange?: (camInfo: { x: number; z: number; yaw: number; scale: number }) => void;
  onWalkStateChange?: (walking: boolean, spotLabel?: string) => void;
}

interface CameraFlight {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startTime: number;
  duration: number;
}

export class BailongqiaoScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly households: HouseholdRecord[];
  private readonly callbacks: SceneCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly textures: TextureBundle;
  private readonly environment: EnvironmentSystem;
  private readonly buildings: BuildingsSystem;
  private readonly overlays: Overlays3D;
  private readonly walkController: WalkController;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDirty = false;
  private pointerInside = false;
  private downClientX = 0;
  private downClientY = 0;
  private lastHoveredId: number | null = null;

  private flight: CameraFlight | null = null;
  private savedOrbitPos = new THREE.Vector3();
  private savedOrbitTarget = new THREE.Vector3();

  private active = true;
  private disposed = false;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private viewportW = 1;
  private viewportH = 1;

  private readonly lastCamEmit = { x: NaN, z: NaN, yaw: NaN, scale: NaN };
  private readonly resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    labelLayer: HTMLElement,
    households: HouseholdRecord[],
    callbacks: SceneCallbacks,
  ) {
    this.canvas = canvas;
    this.households = households;
    this.callbacks = callbacks;

    // 1. WebGLRenderer tuned for warm Jiangnan architectural realism
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    // Crisp Retina rendering on both mobile & desktop (cap 2.5 keeps sharp textures without excessive GPU load)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // 2. Scene & PerspectiveCamera (high near plane in orbit mode prevents mobile GPU Z-fighting)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dce9f0');

    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 6.0, 4800);

    // 3. OrbitControls with soft architectural limits
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.rotateSpeed = 0.68;
    this.controls.zoomSpeed = 0.92;
    this.controls.panSpeed = 0.85;
    this.controls.screenSpacePanning = false;
    this.controls.minPolarAngle = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.472;
    this.controls.minDistance = 54;
    this.controls.maxDistance = 2700;
    this.controls.addEventListener('start', this.handleOrbitStart);

    // 4. Procedural PBR Textures, Environment, 356 Jiangnan Buildings, 3D Plaques & Walk Controller
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const maxTexSize = this.renderer.capabilities.maxTextureSize;
    this.textures = createTextureBundle(maxAniso);
    this.environment = new EnvironmentSystem(this.scene, this.textures, maxTexSize, this.renderer);
    this.buildings = new BuildingsSystem(this.textures);
    this.scene.add(this.buildings.group);

    this.overlays = new Overlays3D(labelLayer, households, {
      onSelectHouse: (id) => {
        this.callbacks.onSelectHouse(id);
      },
      onFlyToPoint: (x, z, distance) => {
        this.flyToPoint(x, z, distance);
      },
      onFlyToServiceStation: () => {
        this.flyToServiceStation();
      },
    });

    this.walkController = new WalkController(
      this.camera,
      canvas,
      this.buildings.boundsList,
      () => this.exitWalk(),
    );

    // 5. Initial sizing & graceful overview framing
    this.resize();
    const initView = this.computeOverviewCamera();
    this.camera.position.copy(initView.pos);
    this.controls.target.copy(initView.target);
    this.controls.update();
    this.savedOrbitPos.copy(initView.pos);
    this.savedOrbitTarget.copy(initView.target);

    // 6. DOM & Resize listeners
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('dblclick', this.handleDoubleClick);
    window.addEventListener('resize', this.handleWindowResize);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas.parentElement ?? canvas);
    }

    // 7. Start main loop
    this.lastFrameMs = performance.now();
    this.startLoop();
  }

  /**
   * Computes a balanced bird's-eye overview camera adapted to viewport aspect ratio
   * so the entire community (1280x665 + East River + North Road) frames cleanly.
   */
  private computeEffectiveFov(): number {
    const aspect = Math.max(0.4, this.viewportW / Math.max(1, this.viewportH));
    if (this.walkController.isActive()) {
      // Balanced wide street lens on portrait phones without fisheye softness
      return aspect < 1.0 ? Math.min(60, Math.max(52, 46 / Math.pow(aspect, 0.32))) : 48;
    }
    // Keep orbit FOV tight and crisp so roofs and facades stay razor-sharp on mobile
    return aspect < 1.0 ? Math.min(46, Math.max(41, 40 / Math.pow(aspect, 0.16))) : 40;
  }

  private syncCameraProjection(): void {
    const nextFov = this.computeEffectiveFov();
    if (Math.abs(this.camera.fov - nextFov) > 0.1) {
      this.camera.fov = nextFov;
    }
    this.camera.aspect = this.viewportW / Math.max(1, this.viewportH);
    this.camera.updateProjectionMatrix();
  }

  private computeOverviewCamera(): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const aspect = Math.max(0.42, Math.min(2.4, this.viewportW / Math.max(1, this.viewportH)));
    const isPortrait = aspect < 0.92;
    const distScale = isPortrait
      ? Math.min(1.88, Math.max(1.22, 0.94 / aspect))
      : aspect < 1.55
        ? Math.min(1.42, 1.55 / aspect)
        : 1.0;

    if (isPortrait) {
      // Scenic architectural 3/4 oblique overview calibrated for wide portrait FOV (frames West 320 -> East River)
      const target = new THREE.Vector3(WORLD_WIDTH * 0.5 + 8, 0, WORLD_DEPTH * 0.5 + 14);
      const pos = new THREE.Vector3(
        WORLD_WIDTH * 0.5 - 150 * distScale,
        820 * distScale,
        WORLD_DEPTH * 0.5 + 900 * distScale,
      );
      return { pos, target };
    }

    const target = new THREE.Vector3(WORLD_WIDTH * 0.5 + 10, 0, WORLD_DEPTH * 0.5 + 16);
    const pos = new THREE.Vector3(
      WORLD_WIDTH * 0.5 + 22,
      745 * distScale,
      WORLD_DEPTH * 0.5 + 895 * distScale,
    );
    return { pos, target };
  }

  private startFlight(endPos: THREE.Vector3, endTarget: THREE.Vector3, duration = 780): void {
    this.flight = {
      startPos: this.camera.position.clone(),
      endPos: endPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: endTarget.clone(),
      startTime: performance.now(),
      duration,
    };
  }

  private ensureOrbitMode(): void {
    if (!this.walkController.isActive()) return;
    const pos = this.walkController.getPosition();
    const yaw = this.walkController.getYaw();
    this.walkController.exit();
    this.controls.enabled = true;
    // Set orbit target cleanly ahead of walker so subsequent camera flight is seamless
    this.controls.target.set(
      pos.x - Math.sin(yaw) * 40,
      4,
      pos.z - Math.cos(yaw) * 40,
    );
    this.callbacks.onWalkStateChange?.(false);
  }

  public setFilterState(state: DashboardFilterState): void {
    if (this.disposed) return;
    this.buildings.applyVisualState(this.households, state);
    this.overlays.setState(state);
    this.environment.setLighting(state.lighting);
  }

  public setLighting(mode: LightingMode): void {
    if (this.disposed) return;
    this.environment.setLighting(mode);
  }

  public flyToOverview(): void {
    if (this.disposed) return;
    this.ensureOrbitMode();
    const { pos, target } = this.computeOverviewCamera();
    this.startFlight(pos, target, 850);
  }

  public flyToZone(zone: ZoneId): void {
    if (this.disposed) return;
    this.ensureOrbitMode();
    const centers: Record<ZoneId, { x: number; z: number; dist: number }> = {
      0: { x: 960, z: 340, dist: 510 }, // 东片
      1: { x: 582, z: 340, dist: 455 }, // 中片
      2: { x: 278, z: 340, dist: 510 }, // 西片
    };
    const cfg = centers[zone];
    this.flyToPoint(cfg.x, cfg.z, cfg.dist);
  }

  public flyToGrid(gridId: number): void {
    if (this.disposed) return;
    this.ensureOrbitMode();
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let count = 0;

    for (const h of this.households) {
      if (h.gridId === gridId && h.spatial) {
        minX = Math.min(minX, h.spatial.adjustedX);
        maxX = Math.max(maxX, h.spatial.adjustedX);
        minZ = Math.min(minZ, h.spatial.z);
        maxZ = Math.max(maxZ, h.spatial.z);
        count++;
      }
    }

    if (count === 0) {
      this.flyToOverview();
      return;
    }

    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const span = Math.max(140, Math.hypot(maxX - minX, maxZ - minZ));
    const distance = Math.max(240, Math.min(620, span * 0.92));
    this.flyToPoint(cx, cz, distance);
  }

  public flyToServiceStation(): void {
    if (this.disposed) return;
    this.ensureOrbitMode();
    const isMobile = this.viewportW <= 960;
    const sx = COMMUNITY_SERVICE_STATION.x;
    const sz = COMMUNITY_SERVICE_STATION.z;
    // Scenic NW vantage framing the North entrance plaque, gable roof, North Gate barrier & Yangzhong Rd
    const target = new THREE.Vector3(sx - 6, 4.5, sz + (isMobile ? 12 : 4));
    const pos = isMobile
      ? new THREE.Vector3(sx - 56, 62, sz - 84)
      : new THREE.Vector3(sx - 46, 44, sz - 66);
    this.startFlight(pos, target, 760);
  }

  public flyToHouse(id: number): void {
    if (this.disposed) return;
    const info = this.buildings.getBuildingInfo(id);
    if (!info) return;

    if (this.walkController.isActive()) {
      const spotLabel = this.walkController.enter({ houseId: id });
      this.callbacks.onWalkStateChange?.(true, spotLabel);
      return;
    }

    const isMobile = this.viewportW <= 960;
    const isFeatured = info.spatial.isTeaHouse;
    // Shift target southward on mobile so the ENTIRE focused building & courtyard sit cleanly above the bottom sheet
    const zLead = isMobile ? 46 : 4;
    const target = new THREE.Vector3(info.x, 10, info.z + zLead);
    const offsetX =
      info.spatial.facesYangzhong !== 0
        ? info.spatial.facesYangzhong * (isMobile ? 54 : 48)
        : isFeatured
          ? isMobile
            ? 42
            : 36
          : isMobile
            ? 38
            : 32;
    const camHeight = isMobile ? (isFeatured ? 162 : 154) : isFeatured ? 108 : 104;
    const camDz = isMobile ? (isFeatured ? 186 : 178) : isFeatured ? 132 : 128;
    const pos = new THREE.Vector3(info.x + offsetX, camHeight, info.z + camDz);
    this.startFlight(pos, target, 760);
  }

  public flyToPoint(x: number, z: number, distance = 220): void {
    if (this.disposed) return;
    this.ensureOrbitMode();
    const d = Math.max(70, Math.min(1300, distance));
    const target = new THREE.Vector3(
      Math.max(40, Math.min(WORLD_WIDTH - 40, x)),
      4,
      Math.max(20, Math.min(WORLD_DEPTH - 20, z)),
    );
    // Graceful south-southeast architectural oblique vantage
    const pos = new THREE.Vector3(
      target.x + d * 0.14,
      d * 0.62,
      target.z + d * 0.77,
    );
    this.startFlight(pos, target, 760);
  }

  public enterWalk(target: WalkTarget): void {
    if (this.disposed) return;
    if (!this.walkController.isActive()) {
      this.savedOrbitPos.copy(this.camera.position);
      this.savedOrbitTarget.copy(this.controls.target);
    }
    this.flight = null;
    this.controls.enabled = false;
    const spotLabel = this.walkController.enter(target);
    this.syncCameraProjection();
    this.callbacks.onWalkStateChange?.(true, spotLabel);
  }

  public exitWalk(): void {
    if (this.disposed || !this.walkController.isActive()) return;
    const walkPos = this.walkController.getPosition().clone();
    this.walkController.exit();
    this.controls.enabled = true;
    this.syncCameraProjection();
    this.controls.target.set(walkPos.x, 4, walkPos.z);

    // Smoothly lift camera from street level back to a scenic bird's-eye view above the walker
    const endTarget = this.savedOrbitTarget.lengthSq() > 1 ? this.savedOrbitTarget : new THREE.Vector3(walkPos.x, 4, walkPos.z);
    const endPos =
      this.savedOrbitPos.lengthSq() > 1
        ? this.savedOrbitPos
        : new THREE.Vector3(walkPos.x + 30, 210, walkPos.z + 250);
    this.startFlight(endPos, endTarget, 720);
    this.callbacks.onWalkStateChange?.(false);
  }

  public isWalking(): boolean {
    return this.walkController.isActive();
  }

  public setWalkKey(code: 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD', pressed: boolean): void {
    this.walkController.setVirtualKey(code, pressed);
  }

  public stepWalkKey(code: 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD'): void {
    this.walkController.stepOnce(code);
  }

  public zoomBy(factor: number): void {
    if (this.disposed || this.walkController.isActive()) return;
    const safeFactor = Math.max(0.35, Math.min(2.6, factor));
    const target = this.flight ? this.flight.endTarget.clone() : this.controls.target.clone();
    const curPos = this.flight ? this.flight.endPos.clone() : this.camera.position.clone();
    const offset = curPos.sub(target);
    const curDist = offset.length();
    const nextDist = Math.max(
      this.controls.minDistance,
      Math.min(this.controls.maxDistance, curDist * safeFactor),
    );
    offset.setLength(nextDist);
    this.startFlight(target.clone().add(offset), target, 280);
  }

  public resize(): void {
    if (this.disposed) return;
    const parent = this.canvas.parentElement;
    const w = Math.max(1, Math.floor(parent ? parent.clientWidth : this.canvas.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.floor(parent ? parent.clientHeight : this.canvas.clientHeight || window.innerHeight));
    if (w === this.viewportW && h === this.viewportH) return;

    this.viewportW = w;
    this.viewportH = h;
    this.renderer.setSize(w, h, false);
    this.syncCameraProjection();
  }

  public setActive(active: boolean): void {
    if (this.disposed || this.active === active) return;
    this.active = active;
    if (active) {
      this.resize();
      this.lastFrameMs = performance.now();
      this.startLoop();
    } else if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private startLoop(): void {
    if (this.rafId !== null || !this.active || this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly tick = (nowMs: number): void => {
    if (!this.active || this.disposed) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(0.08, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    // 1. Update camera (walk mode vs orbit / smooth flight)
    if (this.walkController.isActive()) {
      this.walkController.update(dt);
    } else {
      if (this.flight) {
        const t = Math.min(1, (nowMs - this.flight.startTime) / this.flight.duration);
        const eased = 1 - Math.pow(1 - t, 3);
        this.camera.position.lerpVectors(this.flight.startPos, this.flight.endPos, eased);
        this.controls.target.lerpVectors(this.flight.startTarget, this.flight.endTarget, eased);
        if (t >= 1) {
          this.flight = null;
        }
      }
      this.controls.update();
      this.clampOrbitTarget();
    }

    // 2. Update environment (canal ripples, cruising cars, day/dusk blend) & sync building windows
    const dusk = this.environment.update(dt, this.elapsedSec);
    this.buildings.setDuskFactor(dusk);
    this.buildings.update(dt, this.elapsedSec);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.04, 1.09, dusk);

    // 3. Coalesced hover picking
    if (this.pointerDirty && this.pointerInside) {
      this.pointerDirty = false;
      const hitId = this.pickAtCurrentPointer();
      if (hitId !== this.lastHoveredId) {
        this.lastHoveredId = hitId;
        this.canvas.style.cursor = hitId !== null ? 'pointer' : '';
        this.callbacks.onHoverHouse(hitId);
      }
    }

    // 3.5 Dynamically adapt camera near plane for maximum mobile/desktop depth buffer precision (kills Z-fighting!)
    const camDist = this.walkController.isActive()
      ? 24
      : this.camera.position.distanceTo(this.controls.target);
    const desiredNear = this.walkController.isActive()
      ? 0.55
      : Math.max(4.5, Math.min(48, camDist * 0.022));
    if (Math.abs(this.camera.near - desiredNear) > 0.35) {
      this.camera.near = desiredNear;
      this.camera.updateProjectionMatrix();
    }

    // 4. Render 3D scene
    this.renderer.render(this.scene, this.camera);

    // 5. Project 3D-anchored physical overlay plaques
    this.overlays.update(
      this.camera,
      this.viewportW,
      this.viewportH,
      camDist,
      this.walkController.isActive(),
    );

    // 6. Emit camera telemetry for compass / minimap sync
    this.emitCameraChangeIfNeeded(camDist);
  };

  private clampOrbitTarget(): void {
    const t = this.controls.target;
    const prevX = t.x;
    const prevZ = t.z;
    t.x = Math.max(40, Math.min(WORLD_WIDTH - 20, t.x));
    t.z = Math.max(20, Math.min(WORLD_DEPTH - 20, t.z));
    t.y = Math.max(0, Math.min(48, t.y));
    const dx = t.x - prevX;
    const dz = t.z - prevZ;
    if (dx !== 0 || dz !== 0) {
      this.camera.position.x += dx;
      this.camera.position.z += dz;
    }
  }

  private emitCameraChangeIfNeeded(camDist: number): void {
    if (!this.callbacks.onCameraChange) return;

    let x: number;
    let z: number;
    let yaw: number;
    let scale: number;

    if (this.walkController.isActive()) {
      const p = this.walkController.getPosition();
      x = p.x;
      z = p.z;
      yaw = this.walkController.getYaw();
      scale = 6.5;
    } else {
      x = this.controls.target.x;
      z = this.controls.target.z;
      // Azimuth from camera -> target so yaw=0 means looking North (-Z)
      const dx = this.controls.target.x - this.camera.position.x;
      const dz = this.controls.target.z - this.camera.position.z;
      yaw = Math.atan2(-dx, -dz);
      scale = Math.max(0.25, Math.min(8, 700 / Math.max(40, camDist)));
    }

    const prev = this.lastCamEmit;
    if (
      Number.isNaN(prev.x) ||
      Math.abs(x - prev.x) > 0.6 ||
      Math.abs(z - prev.z) > 0.6 ||
      Math.abs(yaw - prev.yaw) > 0.012 ||
      Math.abs(scale - prev.scale) > 0.015
    ) {
      prev.x = x;
      prev.z = z;
      prev.yaw = yaw;
      prev.scale = scale;
      this.callbacks.onCameraChange({ x, z, yaw, scale });
    }
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickAtCurrentPointer(): number | null {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.buildings.pickHouse(this.raycaster);
  }

  private readonly handleOrbitStart = (): void => {
    this.flight = null;
  };

  private readonly handleWindowResize = (): void => {
    this.resize();
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.downClientX = e.clientX;
    this.downClientY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    // Ignore touch drags so mobile orbiting never triggers phantom hover flicker
    if (e.pointerType !== 'mouse') return;
    this.pointerInside = true;
    this.updatePointerNdc(e.clientX, e.clientY);
    this.pointerDirty = true;
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.walkController.isActive() && this.walkController.didDragLook()) return;

    const moved = Math.hypot(e.clientX - this.downClientX, e.clientY - this.downClientY);
    if (moved > 5) return; // Ignore orbit drag releases

    this.updatePointerNdc(e.clientX, e.clientY);
    const hitId = this.pickAtCurrentPointer();
    this.callbacks.onSelectHouse(hitId);
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerInside = false;
    this.pointerDirty = false;
    if (this.lastHoveredId !== null) {
      this.lastHoveredId = null;
      this.canvas.style.cursor = '';
      this.callbacks.onHoverHouse(null);
    }
  };

  private readonly handleDoubleClick = (e: MouseEvent): void => {
    this.updatePointerNdc(e.clientX, e.clientY);
    const hitId = this.pickAtCurrentPointer();
    if (hitId !== null && SPATIAL_BY_ID.has(hitId)) {
      this.callbacks.onSelectHouse(hitId);
      this.flyToHouse(hitId);
    }
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('dblclick', this.handleDoubleClick);
    window.removeEventListener('resize', this.handleWindowResize);
    this.resizeObserver?.disconnect();

    this.controls.removeEventListener('start', this.handleOrbitStart);
    this.controls.dispose();
    this.walkController.dispose();
    this.overlays.dispose();
    this.buildings.dispose();
    this.environment.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
