import * as THREE from 'three';
import { formatPersonName, hasActiveContrastFilter, isHouseholdHighlighted } from '../data/analytics';
import { SPECIAL_TAGS } from '../data/metadata';
import { COMMUNITY_SERVICE_STATION, SPATIAL_BY_ID } from '../data/spatialLayout';
import type { DashboardFilterState, HouseholdRecord, SpecialTag } from '../data/types';

export interface OverlayCallbacks {
  onSelectHouse: (id: number) => void;
  onFlyToPoint: (x: number, z: number, distance?: number) => void;
  onFlyToServiceStation?: () => void;
}

interface Rect2D {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface LandmarkDef {
  key: string;
  label: string;
  sub?: string;
  variant: 'civic' | 'teahouse' | 'gate' | 'road' | 'water';
  worldPos: THREE.Vector3;
  flyTarget: { x: number; z: number; distance: number };
  selectHouseId?: number;
  isServiceStation?: boolean;
  el?: HTMLButtonElement;
}

interface BadgeCandidate {
  id: number;
  symbol: string;
  label: string;
  bgColor: string;
  borderColor: string;
  textColor: string;
  priority: number;
  worldPos: THREE.Vector3;
}

const STYLE_ELEMENT_ID = 'blq-overlays3d-styles';
const TAG_PRIORITY: SpecialTag[] = ['pioneer', 'child', 'disabled', 'party', 'courier'];

function injectOverlayStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
.blq-ov-root {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, -apple-system, sans-serif;
}

.blq-ov-item {
  position: absolute;
  top: 0;
  left: 0;
  will-change: transform;
  pointer-events: auto;
  border: none;
  background: transparent;
  padding: 0;
  margin: 0;
  cursor: pointer;
  display: none;
  flex-direction: column;
  align-items: center;
  transform-origin: center bottom;
}

.blq-plaque {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  letter-spacing: 0.01em;
  background: rgba(252, 251, 247, 0.95);
  color: #1f2b27;
  border: 1px solid rgba(31, 94, 82, 0.28);
  box-shadow: 0 3px 10px rgba(24, 34, 30, 0.14), 0 1px 2px rgba(24, 34, 30, 0.08);
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

.blq-ov-item:hover .blq-plaque {
  transform: translateY(-1px);
  box-shadow: 0 6px 14px rgba(24, 34, 30, 0.2);
}

.blq-plaque--civic {
  background: rgba(31, 94, 82, 0.96);
  color: #fcfbf7;
  border-color: rgba(236, 219, 178, 0.72);
  padding: 5px 11px;
  font-size: 12.5px;
}

.blq-plaque--teahouse {
  background: rgba(122, 78, 45, 0.96);
  color: #fcfbf7;
  border-color: rgba(242, 224, 178, 0.8);
  padding: 4.5px 10px;
  font-size: 12px;
}

.blq-plaque--selected {
  background: rgba(182, 59, 42, 0.97);
  color: #fcfbf7;
  border: 1.5px solid rgba(252, 242, 224, 0.9);
  padding: 5px 12px;
  font-size: 13px;
  box-shadow: 0 6px 18px rgba(120, 32, 20, 0.28);
}

.blq-plaque--selected-civic {
  background: rgba(31, 94, 82, 0.98);
  color: #fcfbf7;
  border: 1.5px solid rgba(242, 224, 178, 0.95);
  padding: 5px 12px;
  font-size: 13px;
  box-shadow: 0 6px 18px rgba(22, 66, 56, 0.3);
}

.blq-plaque--hover {
  background: rgba(252, 251, 247, 0.97);
  color: #1c3a33;
  border: 1.5px solid #1f5e52;
  padding: 4px 10px;
  font-size: 12px;
}

.blq-plaque--road {
  background: rgba(248, 245, 238, 0.88);
  color: #46504b;
  border-color: rgba(92, 102, 96, 0.28);
  font-size: 11px;
  padding: 3px 8px;
}

.blq-plaque--water {
  background: rgba(240, 247, 246, 0.92);
  color: #265961;
  border-color: rgba(46, 125, 140, 0.36);
  font-size: 11.5px;
  padding: 3px 8px;
}

.blq-plaque-sub {
  font-size: 10.5px;
  font-weight: 500;
  opacity: 0.85;
  padding-left: 4px;
  border-left: 1px solid currentColor;
  margin-left: 2px;
}

.blq-stem {
  width: 1.5px;
  height: 11px;
  background: rgba(44, 54, 49, 0.55);
}

.blq-stem--selected {
  width: 2px;
  height: 14px;
  background: rgba(182, 59, 42, 0.85);
}

.blq-stem--civic {
  width: 1.5px;
  height: 13px;
  background: rgba(31, 94, 82, 0.8);
}

.blq-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #1f5e52;
  border: 1px solid #fcfbf7;
  margin-top: -1px;
}

.blq-dot--selected {
  width: 7px;
  height: 7px;
  background: #c84b31;
  border: 1.5px solid #fcfbf7;
}

.blq-badge-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  box-shadow: 0 2px 7px rgba(24, 32, 28, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.85);
}

@media (max-width: 820px) {
  .blq-plaque {
    font-size: 10.5px;
    padding: 3px 7px;
    border-radius: 5px;
  }
  .blq-plaque--selected,
  .blq-plaque--civic,
  .blq-plaque--teahouse {
    font-size: 11px;
    padding: 4px 8px;
  }
  .blq-plaque--road,
  .blq-plaque--water {
    font-size: 10px;
    padding: 2px 6px;
  }
  .blq-stem {
    height: 8px;
  }
  .blq-badge-pill {
    font-size: 10px;
    padding: 1.5px 5px;
  }
}

.blq-badge-stem {
  width: 1px;
  height: 7px;
  background: rgba(45, 52, 48, 0.48);
}

.blq-num-pill {
  pointer-events: none;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  background: rgba(252, 251, 247, 0.9);
  color: #2b3833;
  border: 1px solid rgba(58, 72, 66, 0.22);
  box-shadow: 0 1px 4px rgba(22, 30, 26, 0.12);
  white-space: nowrap;
}
`;
  document.head.appendChild(style);
}

function rectsOverlap(a: Rect2D, b: Rect2D, pad = 4): boolean {
  return !(
    a.right + pad < b.left ||
    a.left - pad > b.right ||
    a.bottom + pad < b.top ||
    a.top - pad > b.bottom
  );
}

export class Overlays3D {
  private readonly root: HTMLDivElement;
  private readonly callbacks: OverlayCallbacks;
  private readonly householdById = new Map<number, HouseholdRecord>();
  private readonly spatialHouseholds: HouseholdRecord[] = [];

  private readonly landmarks: LandmarkDef[];
  private readonly selectedEl: HTMLButtonElement;
  private readonly selectedCard: HTMLSpanElement;
  private readonly selectedStem: HTMLSpanElement;
  private readonly selectedDot: HTMLSpanElement;

  private readonly hoverEl: HTMLDivElement;
  private readonly hoverCard: HTMLSpanElement;

  private readonly badgePool: Array<{
    el: HTMLButtonElement;
    pill: HTMLSpanElement;
    assignedId: number;
    lastKey: string;
  }> = [];
  private readonly numberPool: Array<{
    el: HTMLDivElement;
    lastText: string;
  }> = [];

  private badgeCandidates: BadgeCandidate[] = [];
  private currentState: DashboardFilterState | null = null;
  private readonly tempVec = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    households: HouseholdRecord[],
    callbacks: OverlayCallbacks,
  ) {
    injectOverlayStyles();
    this.callbacks = callbacks;

    for (const h of households) {
      this.householdById.set(h.id, h);
      if (h.spatial) {
        this.spatialHouseholds.push(h);
      }
    }

    this.root = document.createElement('div');
    this.root.className = 'blq-ov-root';
    container.appendChild(this.root);

    // 1. Persistent Bird's-Eye Landmark Plaques
    const th421 = SPATIAL_BY_ID.get(421);
    this.landmarks = [
      {
        key: 'service-station',
        label: '北门 · 社区服务站',
        variant: 'civic',
        worldPos: new THREE.Vector3(COMMUNITY_SERVICE_STATION.x, 12.5, COMMUNITY_SERVICE_STATION.z),
        flyTarget: { x: COMMUNITY_SERVICE_STATION.x, z: COMMUNITY_SERVICE_STATION.z, distance: 135 },
        isServiceStation: true,
      },
      {
        key: 'teahouse-421',
        label: '421号 · 社区老茶馆',
        variant: 'teahouse',
        worldPos: new THREE.Vector3(th421?.adjustedX ?? 142.5, 25.5, (th421?.z ?? 155.5) - 1),
        flyTarget: { x: th421?.adjustedX ?? 142.5, z: th421?.z ?? 155.5, distance: 190 },
        selectHouseId: 421,
      },
      {
        key: 'south-gate',
        label: '南门 · 益和路',
        variant: 'gate',
        worldPos: new THREE.Vector3(720, 8.5, 610),
        flyTarget: { x: 720, z: 565, distance: 260 },
      },
      {
        key: 'yangzhong-road',
        label: '杨中路（扬中路）',
        variant: 'road',
        worldPos: new THREE.Vector3(720, 4.0, 345),
        flyTarget: { x: 720, z: 345, distance: 340 },
      },
      {
        key: 'huayuan-road',
        label: '花园路',
        variant: 'road',
        worldPos: new THREE.Vector3(36, 4.0, 330),
        flyTarget: { x: 180, z: 330, distance: 380 },
      },
      {
        key: 'east-river',
        label: '牌楼港 · 长安中心河',
        variant: 'water',
        worldPos: new THREE.Vector3(1234, 4.5, 340),
        flyTarget: { x: 1140, z: 340, distance: 360 },
      },
    ];

    for (const lm of this.landmarks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'blq-ov-item';
      btn.style.zIndex = lm.variant === 'civic' || lm.variant === 'teahouse' ? '28' : '18';

      const card = document.createElement('span');
      card.className = `blq-plaque ${
        lm.variant === 'civic'
          ? 'blq-plaque--civic'
          : lm.variant === 'teahouse'
            ? 'blq-plaque--teahouse'
            : lm.variant === 'road'
              ? 'blq-plaque--road'
              : lm.variant === 'water'
                ? 'blq-plaque--water'
                : ''
      }`;
      card.textContent = lm.label;

      const stem = document.createElement('span');
      stem.className = `blq-stem ${lm.variant === 'civic' || lm.variant === 'teahouse' ? 'blq-stem--civic' : ''}`;

      const dot = document.createElement('span');
      dot.className = 'blq-dot';

      btn.append(card, stem, dot);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (lm.isServiceStation && this.callbacks.onFlyToServiceStation) {
          this.callbacks.onFlyToServiceStation();
        } else if (lm.selectHouseId !== undefined) {
          this.callbacks.onSelectHouse(lm.selectHouseId);
        } else {
          this.callbacks.onFlyToPoint(lm.flyTarget.x, lm.flyTarget.z, lm.flyTarget.distance);
        }
      });

      this.root.appendChild(btn);
      lm.el = btn;
    }

    // 2. Selected House Hero Plaque
    this.selectedEl = document.createElement('button');
    this.selectedEl.type = 'button';
    this.selectedEl.className = 'blq-ov-item';
    this.selectedEl.style.zIndex = '40';

    this.selectedCard = document.createElement('span');
    this.selectedCard.className = 'blq-plaque blq-plaque--selected';
    this.selectedStem = document.createElement('span');
    this.selectedStem.className = 'blq-stem blq-stem--selected';
    this.selectedDot = document.createElement('span');
    this.selectedDot.className = 'blq-dot blq-dot--selected';
    this.selectedEl.append(this.selectedCard, this.selectedStem, this.selectedDot);
    this.selectedEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = this.currentState?.selectedHouseId;
      if (id !== null && id !== undefined) {
        this.callbacks.onSelectHouse(id);
      }
    });
    this.root.appendChild(this.selectedEl);

    // 3. Hovered House Mini Plaque
    this.hoverEl = document.createElement('div');
    this.hoverEl.className = 'blq-ov-item';
    this.hoverEl.style.pointerEvents = 'none';
    this.hoverEl.style.zIndex = '35';
    this.hoverCard = document.createElement('span');
    this.hoverCard.className = 'blq-plaque blq-plaque--hover';
    const hStem = document.createElement('span');
    hStem.className = 'blq-stem';
    this.hoverEl.append(this.hoverCard, hStem);
    this.root.appendChild(this.hoverEl);

    // 4. Pooled Thematic Roof Badges (up to 64 visible clickable pins)
    for (let i = 0; i < 64; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'blq-ov-item';
      btn.style.zIndex = '24';
      const pill = document.createElement('span');
      pill.className = 'blq-badge-pill';
      const stem = document.createElement('span');
      stem.className = 'blq-badge-stem';
      btn.append(pill, stem);

      const slot = { el: btn, pill, assignedId: -1, lastKey: '' };
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (slot.assignedId > 0) {
          this.callbacks.onSelectHouse(slot.assignedId);
        }
      });
      this.root.appendChild(btn);
      this.badgePool.push(slot);
    }

    // 5. Pooled Close-Up House Number Tags (up to 72 visible nearby numbers)
    for (let i = 0; i < 72; i++) {
      const div = document.createElement('div');
      div.className = 'blq-ov-item';
      div.style.pointerEvents = 'none';
      div.style.zIndex = '12';
      const pill = document.createElement('span');
      pill.className = 'blq-num-pill';
      div.appendChild(pill);
      this.root.appendChild(div);
      this.numberPool.push({ el: div, lastText: '' });
    }
  }

  /**
   * Recomputes badge candidate list whenever filter/theme/selection/privacy state updates.
   */
  public setState(state: DashboardFilterState): void {
    this.currentState = state;
    this.badgeCandidates = [];

    // Update Selected House Hero Card content immediately
    const sel = state.selectedHouseId !== null ? this.householdById.get(state.selectedHouseId) : undefined;
    if (sel) {
      const isSpecial = sel.isTeaHouse;
      this.selectedCard.className = isSpecial
        ? 'blq-plaque blq-plaque--selected-civic'
        : 'blq-plaque blq-plaque--selected';
      const nameStr = sel.isTeaHouse
        ? '白龙桥社区老茶馆'
        : sel.names.length > 0
          ? formatPersonName(sel.names[0], state.privacyMasked)
          : `${sel.zoneName}`;
      const extraTag = sel.workshop
        ? `⚙ ${sel.workshop}`
        : sel.tags.length > 0
          ? `${SPECIAL_TAGS[sel.tags[0]].symbol} ${SPECIAL_TAGS[sel.tags[0]].shortLabel}`
          : '';
      this.selectedCard.innerHTML = extraTag
        ? `<span>${sel.id}号 · ${this.escapeHtml(nameStr)}</span><span class="blq-plaque-sub">${this.escapeHtml(extraTag)}</span>`
        : `<span>${sel.id}号 · ${this.escapeHtml(nameStr)}</span>`;
    }

    // Update Hovered House Mini Card content immediately
    const hov =
      state.hoveredHouseId !== null && state.hoveredHouseId !== state.selectedHouseId
        ? this.householdById.get(state.hoveredHouseId)
        : undefined;
    if (hov) {
      const nameStr = hov.isTeaHouse
        ? '社区老茶馆'
        : hov.names.length > 0
          ? formatPersonName(hov.names[0], state.privacyMasked)
          : hov.zoneName;
      this.hoverCard.textContent = `${hov.id}号 · ${nameStr}`;
    }

    // Build Thematic / Focused Roof Badge Candidates
    const contrast = hasActiveContrastFilter(state);
    const matched = this.spatialHouseholds.filter((h) => isHouseholdHighlighted(h, state));
    const showBadges =
      state.theme === 'care' ||
      state.theme === 'safety' ||
      (contrast && matched.length > 0 && matched.length <= 60);

    if (showBadges) {
      for (const h of matched) {
        if (!h.spatial || h.id === state.selectedHouseId) continue;

        let symbol = '';
        let bgColor = '#fcfbf7';
        let borderColor = '#1f5e52';
        let textColor = '#1f2b27';
        let priority = 1;

        if (state.theme === 'safety' || state.onlyWorkshops) {
          if (h.isTeaHouse) {
            symbol = '🍵';
            bgColor = '#7A4E2D';
            borderColor = '#f5e6c8';
            textColor = '#fcfbf7';
            priority = 10;
          } else if (h.workshop) {
            symbol = '⚙';
            bgColor = '#d07830';
            borderColor = '#fff3e2';
            textColor = '#ffffff';
            priority = 9;
          } else {
            // Skip plain Yangzhong road shops from badge spam unless zoomed close, keep badges clean
            continue;
          }
        } else {
          // Care / tag / focused filter badges
          let chosenTag: SpecialTag | undefined;
          if (state.selectedTags.length > 0) {
            chosenTag = state.selectedTags.find((t) => h.tags.includes(t));
          }
          if (!chosenTag) {
            chosenTag = TAG_PRIORITY.find((t) => h.tags.includes(t));
          }

          if (chosenTag) {
            const meta = SPECIAL_TAGS[chosenTag];
            symbol = meta.symbol;
            bgColor = meta.color;
            borderColor = '#fcfbf7';
            textColor = '#ffffff';
            priority =
              chosenTag === 'pioneer'
                ? 10
                : chosenTag === 'child'
                  ? 9
                  : chosenTag === 'disabled'
                    ? 7
                    : chosenTag === 'party'
                      ? 6
                      : 4;
          } else if (h.workshop) {
            symbol = '⚙';
            bgColor = '#d07830';
            borderColor = '#fff3e2';
            textColor = '#ffffff';
            priority = 8;
          } else {
            symbol = '•';
            bgColor = '#fcfbf7';
            borderColor = '#1f5e52';
            textColor = '#1f4d43';
            priority = 2;
          }
        }

        this.badgeCandidates.push({
          id: h.id,
          symbol,
          label: `${symbol} ${h.id}`,
          bgColor,
          borderColor,
          textColor,
          priority,
          worldPos: new THREE.Vector3(h.spatial.adjustedX, 23.2, h.spatial.z - 1.0),
        });
      }

      this.badgeCandidates.sort((a, b) => b.priority - a.priority || a.id - b.id);
    }
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private projectToScreen(
    worldPos: THREE.Vector3,
    camera: THREE.Camera,
    width: number,
    height: number,
    marginX = 32,
    marginTop = 64,
    marginBottom = 56,
  ): { x: number; y: number; visible: boolean } {
    this.tempVec.copy(worldPos).project(camera);
    if (this.tempVec.z < -1 || this.tempVec.z > 1) {
      return { x: 0, y: 0, visible: false };
    }
    const x = (this.tempVec.x * 0.5 + 0.5) * width;
    const y = (-this.tempVec.y * 0.5 + 0.5) * height;
    const visible =
      x >= marginX &&
      x <= width - marginX &&
      y >= marginTop &&
      y <= height - marginBottom;
    return { x, y, visible };
  }

  private placeElement(el: HTMLElement, x: number, y: number): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const prevKey = el.dataset.posKey;
    const nextKey = `${rx},${ry}`;
    if (el.style.display !== 'flex') {
      el.style.display = 'flex';
    }
    if (prevKey !== nextKey) {
      el.dataset.posKey = nextKey;
      el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
    }
  }

  private hideElement(el: HTMLElement): void {
    if (el.style.display !== 'none') {
      el.style.display = 'none';
    }
  }

  /**
   * Projects and places all 3D-anchored plaques with screen-space collision avoidance
   * and zero-thrash DOM caching.
   */
  public update(
    camera: THREE.Camera,
    width: number,
    height: number,
    cameraDistance: number,
    isWalking: boolean,
  ): void {
    const occupied: Rect2D[] = [];
    const state = this.currentState;
    const isMobile = width <= 960;
    const marginX = isMobile ? 54 : 32;
    const marginTop = isMobile ? 104 : 68;
    const marginBottom = isMobile ? 86 : 64;

    // 1. Selected House Hero Plaque (top priority, hidden during close walk mode to avoid wall overlap)
    if (!isWalking && state && state.selectedHouseId !== null) {
      const sp = SPATIAL_BY_ID.get(state.selectedHouseId);
      if (sp) {
        const pos = new THREE.Vector3(sp.adjustedX, sp.isTeaHouse ? 28.0 : 27.5, sp.z - 1.0);
        const p = this.projectToScreen(pos, camera, width, height, 28, marginTop - 8, 40);
        if (p.visible) {
          this.placeElement(this.selectedEl, p.x, p.y);
          occupied.push({ left: p.x - 86, right: p.x + 86, top: p.y - 44, bottom: p.y });
        } else {
          this.hideElement(this.selectedEl);
        }
      } else {
        this.hideElement(this.selectedEl);
      }
    } else {
      this.hideElement(this.selectedEl);
    }

    // 2. Hovered House Mini Plaque (desktop mouse only)
    if (
      !isWalking &&
      !isMobile &&
      state &&
      state.hoveredHouseId !== null &&
      state.hoveredHouseId !== state.selectedHouseId
    ) {
      const sp = SPATIAL_BY_ID.get(state.hoveredHouseId);
      if (sp) {
        const pos = new THREE.Vector3(sp.adjustedX, 24.5, sp.z - 1.0);
        const p = this.projectToScreen(pos, camera, width, height, marginX, marginTop, marginBottom);
        if (p.visible) {
          this.placeElement(this.hoverEl, p.x, p.y);
          occupied.push({ left: p.x - 62, right: p.x + 62, top: p.y - 36, bottom: p.y });
        } else {
          this.hideElement(this.hoverEl);
        }
      } else {
        this.hideElement(this.hoverEl);
      }
    } else {
      this.hideElement(this.hoverEl);
    }

    // 3. Persistent Landmarks
    // Hide completely in walk mode (prevents floating through walls!) & hide secondary road/gate tags when inspecting a house
    const hasSelectedHouse = state?.selectedHouseId !== null && state?.selectedHouseId !== undefined;
    for (const lm of this.landmarks) {
      if (!lm.el) continue;
      if (isWalking) {
        this.hideElement(lm.el);
        continue;
      }
      if (lm.selectHouseId !== undefined && state?.selectedHouseId === lm.selectHouseId) {
        this.hideElement(lm.el);
        continue;
      }
      if (hasSelectedHouse && lm.variant !== 'civic' && lm.variant !== 'teahouse') {
        this.hideElement(lm.el);
        continue;
      }
      if (cameraDistance < 260 && (lm.variant === 'road' || lm.variant === 'water')) {
        this.hideElement(lm.el);
        continue;
      }
      const lmMarginX = lm.variant === 'civic' || lm.variant === 'teahouse' ? (isMobile ? 48 : 64) : marginX;
      const p = this.projectToScreen(lm.worldPos, camera, width, height, lmMarginX, marginTop, marginBottom);
      if (!p.visible) {
        this.hideElement(lm.el);
        continue;
      }
      const halfW = lm.variant === 'civic' || lm.variant === 'teahouse' ? 72 : lm.label.length * 7 + 16;
      const box: Rect2D = { left: p.x - halfW, right: p.x + halfW, top: p.y - 38, bottom: p.y };
      if (lm.variant !== 'civic' && lm.variant !== 'teahouse' && occupied.some((o) => rectsOverlap(box, o, 6))) {
        this.hideElement(lm.el);
        continue;
      }
      occupied.push(box);
      this.placeElement(lm.el, p.x, p.y);
    }

    // 4. Thematic / Focused Roof Badges (clickable, anti-overlap)
    let badgeUsed = 0;
    const badgeActiveIds = new Set<number>();
    if (!isWalking && this.badgeCandidates.length > 0) {
      for (const cand of this.badgeCandidates) {
        if (badgeUsed >= this.badgePool.length) break;
        const p = this.projectToScreen(cand.worldPos, camera, width, height, marginX, marginTop, marginBottom);
        if (!p.visible) continue;
        const box: Rect2D = { left: p.x - 28, right: p.x + 28, top: p.y - 28, bottom: p.y };
        if (occupied.some((o) => rectsOverlap(box, o, 4))) continue;

        occupied.push(box);
        badgeActiveIds.add(cand.id);
        const slot = this.badgePool[badgeUsed++];
        slot.assignedId = cand.id;
        const key = `${cand.label}|${cand.bgColor}`;
        if (slot.lastKey !== key) {
          slot.lastKey = key;
          slot.pill.textContent = cand.label;
          slot.pill.style.backgroundColor = cand.bgColor;
          slot.pill.style.color = cand.textColor;
          slot.pill.style.borderColor = cand.borderColor;
        }
        this.placeElement(slot.el, p.x, p.y);
      }
    }
    for (let i = badgeUsed; i < this.badgePool.length; i++) {
      this.hideElement(this.badgePool[i].el);
    }

    // 5. Close-Up Crisp House Number Pills (bird's-eye closeup only, or strictly immediate facing neighbor in walk mode)
    let numUsed = 0;
    const showNumbers = isWalking || cameraDistance < 370;
    if (showNumbers) {
      const camPos = camera.position;
      const maxSqDist = isWalking ? 44 * 44 : 460 * 460;
      const maxCount = isWalking ? 3 : this.numberPool.length;
      for (const h of this.spatialHouseholds) {
        if (numUsed >= maxCount) break;
        if (!h.spatial) continue;
        if (
          h.id === state?.selectedHouseId ||
          h.id === state?.hoveredHouseId ||
          badgeActiveIds.has(h.id)
        ) {
          continue;
        }
        const dx = h.spatial.adjustedX - camPos.x;
        const dz = h.spatial.z - camPos.z;
        if (dx * dx + dz * dz > maxSqDist) continue;

        const worldY = isWalking ? 18.5 : 22.0;
        const p = this.projectToScreen(
          new THREE.Vector3(h.spatial.adjustedX, worldY, h.spatial.z - 0.5),
          camera,
          width,
          height,
          28,
          marginTop,
          marginBottom,
        );
        if (!p.visible) continue;
        const box: Rect2D = { left: p.x - 20, right: p.x + 20, top: p.y - 20, bottom: p.y };
        if (occupied.some((o) => rectsOverlap(box, o, 4))) continue;

        occupied.push(box);
        const slot = this.numberPool[numUsed++];
        const text = `${h.id}号`;
        if (slot.lastText !== text) {
          slot.lastText = text;
          const span = slot.el.firstElementChild;
          if (span) span.textContent = text;
        }
        this.placeElement(slot.el, p.x, p.y);
      }
    }
    for (let i = numUsed; i < this.numberPool.length; i++) {
      this.hideElement(this.numberPool[i].el);
    }
  }

  public dispose(): void {
    this.root.remove();
  }
}
