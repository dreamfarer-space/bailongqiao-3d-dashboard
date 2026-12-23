import * as THREE from 'three';
import { NORTH_GATE, SPATIAL_BY_ID } from '../data/spatialLayout';
import type { BuildingBounds } from './buildings';

export type WalkTarget = 'north' | 'yangzhong' | 'center' | { houseId: number };

const EYE_HEIGHT = 3.55; // ~1.78m human eye level (2 world units ≈ 1 meter)
const WALK_SPEED = 24;
const FAST_WALK_SPEED = 46;
const PLAYER_RADIUS = 2.0;

/**
 * First-person street-level strolling controller:
 * - WASD / Arrow keys to walk smoothly with inertia
 * - Drag on canvas to look around (no intrusive pointer-lock required)
 * - Soft boundary & anti-building collision pushout so walker never clips through walls
 * - Click-without-drag still bubbles cleanly to pick houses
 */
export class WalkController {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly boundsList: BuildingBounds[];
  private readonly onRequestExit: () => void;

  private active = false;
  private yaw = 0; // 0 = looking North (-Z), +PI/2 = West (-X), -PI/2 = East (+X)
  private pitch = 0;
  private readonly position = new THREE.Vector3(720, EYE_HEIGHT, 96);
  private readonly velocity = new THREE.Vector3();
  private bobPhase = 0;

  private readonly keys = new Set<string>();
  private dragging = false;
  private dragMoved = false;
  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    boundsList: BuildingBounds[],
    onRequestExit: () => void,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.boundsList = boundsList;
    this.onRequestExit = onRequestExit;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    this.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  public isActive(): boolean {
    return this.active;
  }

  /**
   * Allows touch D-pad controls on mobile devices to drive 4-way first-person movement cleanly:
   * KeyW = forward, KeyS = backward, KeyA = move left, KeyD = move right.
   */
  public setVirtualKey(code: 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD', pressed: boolean): void {
    if (!this.active) return;
    if (pressed) {
      this.keys.add(code);
    } else {
      this.keys.delete(code);
    }
  }

  /**
   * Immediate crisp step impulse for quick taps on mobile D-pad buttons so taps always feel responsive.
   */
  public stepOnce(code: 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD'): void {
    if (!this.active) return;
    const stepDist = 3.2;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    if (code === 'KeyW') {
      this.position.x += fwdX * stepDist;
      this.position.z += fwdZ * stepDist;
    } else if (code === 'KeyS') {
      this.position.x -= fwdX * stepDist;
      this.position.z -= fwdZ * stepDist;
    } else if (code === 'KeyA') {
      this.position.x -= rightX * stepDist;
      this.position.z -= rightZ * stepDist;
    } else if (code === 'KeyD') {
      this.position.x += rightX * stepDist;
      this.position.z += rightZ * stepDist;
    }
    this.resolveCollisions();
    this.applyCameraTransform();
  }

  /**
   * Returns true if the last pointer gesture was a look-around drag rather than a click.
   */
  public didDragLook(): boolean {
    return this.dragMoved;
  }

  /**
   * Teleports player to a scenic preset or directly in front of any house number and activates walking.
   */
  public enter(target: WalkTarget): string {
    this.active = true;
    this.keys.clear();
    this.velocity.set(0, 0, 0);
    this.bobPhase = 0;

    let spotLabel = '扬中路街景漫游';

    if (target === 'north') {
      // Just inside North Gate looking south down Yangzhong Road
      this.position.set(720, EYE_HEIGHT, NORTH_GATE.z + 18);
      this.yaw = Math.PI; // looking South (+Z)
      this.pitch = -0.02;
      spotLabel = '北门入口 · 扬中路北段';
    } else if (target === 'yangzhong') {
      // Mid-way along bustling Yangzhong Road looking slightly NW across shops
      this.position.set(720, EYE_HEIGHT, 345);
      this.yaw = 0.22; // looking North-West
      this.pitch = 0.02;
      spotLabel = '扬中路商业主街';
    } else if (target === 'center') {
      const sc = SPATIAL_BY_ID.get(320);
      const sx = sc?.adjustedX ?? 259;
      const sz = sc?.z ?? 333;
      // Stand obliquely across the south lane so the ENTIRE Service Center portico, full Chinese plaque & red roof fit in portrait & desktop frames
      this.position.set(sx + 25, EYE_HEIGHT + 0.5, sz + 31.5);
      this.yaw = Math.atan2(this.position.x - (sx - 1), this.position.z - (sz - 1));
      this.pitch = 0.14;
      spotLabel = '320号 · 社区党群服务中心门前';
    } else {
      const b = SPATIAL_BY_ID.get(target.houseId);
      if (b) {
        if (b.facesYangzhong !== 0) {
          // Stand across Yangzhong Road so the full 3-story storefront is clearly in frame
          const roadX = b.facesYangzhong > 0 ? 730 : 710;
          this.position.set(roadX, EYE_HEIGHT + 0.3, b.z + 12);
          this.yaw = Math.atan2(this.position.x - b.adjustedX, this.position.z - (b.z - 2));
          this.pitch = 0.15;
        } else {
          // Stand along the south lane with generous 3/4 distance so whole house & entrance read clearly
          this.position.set(b.adjustedX + 18, EYE_HEIGHT + 0.4, b.z + 28.0);
          this.yaw = Math.atan2(this.position.x - b.adjustedX, this.position.z - (b.z - 2));
          this.pitch = 0.16;
        }
        spotLabel = b.isServiceCenter ? '320号 · 党群服务中心门前' : `${b.id}号门前巷道`;
      } else {
        this.position.set(720, EYE_HEIGHT, 345);
        this.yaw = 0;
        this.pitch = 0;
      }
    }

    this.resolveCollisions();
    this.applyCameraTransform();
    return spotLabel;
  }

  public exit(): void {
    this.active = false;
    this.keys.clear();
    this.dragging = false;
    this.velocity.set(0, 0, 0);
  }

  public getPosition(): THREE.Vector3 {
    return this.position;
  }

  public getYaw(): number {
    return this.yaw;
  }

  public update(dt: number): void {
    if (!this.active) return;

    const clampedDt = Math.min(0.08, dt);
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? FAST_WALK_SPEED : WALK_SPEED;

    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    // Horizontal forward vector from camera yaw (yaw=0 -> -Z)
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let wishX = fwdX * moveForward + rightX * moveRight;
    let wishZ = fwdZ * moveForward + rightZ * moveRight;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX = (wishX / wishLen) * speed;
      wishZ = (wishZ / wishLen) * speed;
    }

    // Smooth acceleration / damping
    const accel = 1 - Math.exp(-11 * clampedDt);
    this.velocity.x += (wishX - this.velocity.x) * accel;
    this.velocity.z += (wishZ - this.velocity.z) * accel;

    this.position.x += this.velocity.x * clampedDt;
    this.position.z += this.velocity.z * clampedDt;

    this.resolveCollisions();

    // Gentle natural footsteps head-bob while walking
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizSpeed > 1.2) {
      this.bobPhase += clampedDt * (horizSpeed * 0.34);
      this.position.y = EYE_HEIGHT + Math.sin(this.bobPhase) * 0.08;
    } else {
      this.position.y += (EYE_HEIGHT - this.position.y) * Math.min(1, clampedDt * 8);
    }

    this.applyCameraTransform();
  }

  private resolveCollisions(): void {
    // Clamp cleanly inside walkable neighborhood & roads (keep out of East River canal x > 1202)
    this.position.x = Math.max(18, Math.min(1201, this.position.x));
    this.position.z = Math.max(16, Math.min(646, this.position.z));

    // Circle vs AABB pushout against all 356 building footprints
    for (const b of this.boundsList) {
      const closestX = Math.max(b.minX, Math.min(this.position.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(this.position.z, b.maxZ));
      const dx = this.position.x - closestX;
      const dz = this.position.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const push = PLAYER_RADIUS - dist;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        } else {
          // Inside AABB fallback: push out along nearest edge
          const dLeft = Math.abs(this.position.x - b.minX);
          const dRight = Math.abs(b.maxX - this.position.x);
          const dTop = Math.abs(this.position.z - b.minZ);
          const dBottom = Math.abs(b.maxZ - this.position.z);
          const m = Math.min(dLeft, dRight, dTop, dBottom);
          if (m === dLeft) this.position.x = b.minX - PLAYER_RADIUS;
          else if (m === dRight) this.position.x = b.maxX + PLAYER_RADIUS;
          else if (m === dTop) this.position.z = b.minZ - PLAYER_RADIUS;
          else this.position.z = b.maxZ + PLAYER_RADIUS;
        }
      }
    }
  }

  private applyCameraTransform(): void {
    this.camera.position.copy(this.position);
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;
    // Ignore typing inside search inputs
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Escape') {
      this.onRequestExit();
      return;
    }
    if (
      e.code === 'KeyW' ||
      e.code === 'KeyA' ||
      e.code === 'KeyS' ||
      e.code === 'KeyD' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ShiftLeft' ||
      e.code === 'ShiftRight'
    ) {
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.active) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target !== this.domElement) return;
    if (this.dragPointerId !== null) return;
    this.dragging = true;
    this.dragMoved = false;
    this.dragPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.active || !this.dragging || e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (Math.abs(dx) + Math.abs(dy) > 2) {
      this.dragMoved = true;
    }

    // Natural Street-View drag: dragging finger right pulls the panorama smoothly to the right
    const sensitivity = e.pointerType === 'touch' ? 0.0042 : 0.0032;
    this.yaw += dx * sensitivity;
    this.pitch = Math.max(-0.42, Math.min(0.62, this.pitch + dy * sensitivity));
    this.applyCameraTransform();
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.dragPointerId) {
      this.dragging = false;
      this.dragPointerId = null;
    }
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
  }
}
