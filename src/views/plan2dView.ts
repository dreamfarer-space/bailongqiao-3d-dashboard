import {
  formatPersonName,
  hasActiveContrastFilter,
  isHouseholdHighlighted,
} from '../data/analytics';
import {
  PIONEER_GRIDS,
  SPECIAL_TAGS,
  VILLAGES,
  ZONE_NAMES,
} from '../data/metadata';
import {
  COMMUNITY_SERVICE_STATION,
  GREEN_ZONES,
  NORTH_GATE,
  PARKING_ZONES,
  ROW_CENTER_Z,
  ROW_LANE_Z,
  WORLD_DEPTH,
  WORLD_WIDTH,
} from '../data/spatialLayout';
import type {
  DashboardFilterState,
  HouseholdRecord,
  PlanOrientation,
  SpecialTag,
  ZoneId,
} from '../data/types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PLAN_STYLE_ID = 'blq-plan2d-style';

const WORLD_CX = WORLD_WIDTH / 2; // 640
const WORLD_CY = WORLD_DEPTH / 2; // 332.5
const HOUSE_DEPTH = 23.5;

const CARE_TAG_PRIORITY: SpecialTag[] = [
  'child',
  'pioneer',
  'disabled',
  'party',
  'courier',
];

export interface Plan2DCallbacks {
  onSelectHouse: (id: number | null) => void;
  onHoverHouse: (id: number | null) => void;
  onToggleOrientation?: (o: PlanOrientation) => void;
}

interface HouseVisualStyle {
  fill: string;
  stroke: string;
  textColor: string;
  dimmed: boolean;
  symbols: string;
  isPioneerHome: boolean;
  isServiceCenter: boolean;
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
  }
  return el;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * 依据十六进制颜色亮度返回高对比度文字色（宣纸白或石青深墨）
 */
function pickContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#FCFBF7';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 0.62 ? '#263B36' : '#FCFBF7';
}

function darkenHex(hex: string, factor = 0.78): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#5D706B';
  const r = Math.round(parseInt(clean.slice(0, 2), 16) * factor);
  const g = Math.round(parseInt(clean.slice(2, 4), 16) * factor);
  const b = Math.round(parseInt(clean.slice(4, 6), 16) * factor);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * 统一计算每栋房屋在当前看板专题与筛选条件下的视觉映射
 * （Plan2DView 与 MiniRadarMap 共用，确保图面语言 100% 一致）
 */
function resolveHouseVisual(
  h: HouseholdRecord,
  state: DashboardFilterState,
): HouseVisualStyle {
  const contrastActive = hasActiveContrastFilter(state);
  const highlighted = isHouseholdHighlighted(h, state);
  const grid = PIONEER_GRIDS[h.gridId - 1] ?? PIONEER_GRIDS[0];
  const isPioneerHome = h.id === grid.homeId;

  if (contrastActive && !highlighted) {
    return {
      fill: '#EAE6DC',
      stroke: '#D3CDC0',
      textColor: '#A19B8F',
      dimmed: true,
      symbols: '',
      isPioneerHome: false,
      isServiceCenter: h.isServiceCenter,
    };
  }

  let fill = '#75858B';
  let stroke = '#57666C';
  let symbols = '';

  const collectTagSymbols = (tags: SpecialTag[]): string =>
    tags
      .slice(0, 2)
      .map((t) => SPECIAL_TAGS[t].symbol)
      .join('');

  if (state.theme === 'overview') {
    if (h.isTeaHouse) {
      fill = '#8C5A34';
      stroke = '#663E20';
      symbols = '🍵';
    } else if (h.spatial?.redRoof) {
      fill = '#B96452';
      stroke = '#8E4637';
    } else {
      fill = '#76868C';
      stroke = '#58676D';
    }
    if (state.selectedTags.length > 0) {
      const matched = state.selectedTags.filter((t) => h.tags.includes(t));
      if (matched.length) symbols = collectTagSymbols(matched);
    } else if (state.onlyWorkshops && h.workshop) {
      symbols = '⚙';
    }
  } else if (state.theme === 'village') {
    const vMeta = h.village ? VILLAGES[h.village] : undefined;
    fill = vMeta ? vMeta.color : '#8C9592';
    stroke = vMeta ? darkenHex(vMeta.roofColor, 0.88) : '#656E6B';
    if (state.selectedTags.length > 0) {
      const matched = state.selectedTags.filter((t) => h.tags.includes(t));
      if (matched.length) symbols = collectTagSymbols(matched);
    } else if (state.onlyWorkshops && h.workshop) {
      symbols = '⚙';
    }
  } else if (state.theme === 'grid') {
    fill = grid.color;
    stroke = darkenHex(grid.color, 0.78);
    if (isPioneerHome) {
      symbols = '▲';
    }
    if (state.selectedTags.length > 0) {
      const matched = state.selectedTags.filter((t) => h.tags.includes(t));
      if (matched.length) symbols = collectTagSymbols(matched);
    } else if (state.onlyWorkshops && h.workshop) {
      symbols = '⚙';
    }
  } else if (state.theme === 'care') {
    const candidateTags =
      state.selectedTags.length > 0
        ? state.selectedTags.filter((t) => h.tags.includes(t))
        : CARE_TAG_PRIORITY.filter((t) => h.tags.includes(t));
    const primaryTag = candidateTags[0];
    if (primaryTag) {
      fill = SPECIAL_TAGS[primaryTag].color;
      stroke = darkenHex(fill, 0.78);
      symbols = collectTagSymbols(candidateTags);
    } else {
      fill = '#EAE6DC';
      stroke = '#D3CDC0';
    }
  } else if (state.theme === 'safety') {
    if (h.isTeaHouse) {
      fill = '#8C5A34';
      stroke = '#663E20';
      symbols = '🍵';
    } else if (h.workshop) {
      fill = '#D4882A';
      stroke = '#A36417';
      symbols = '⚙';
    } else if ((h.spatial?.facesYangzhong ?? 0) !== 0) {
      fill = '#2E7D8C';
      stroke = '#1F5C68';
    } else {
      fill = '#EAE6DC';
      stroke = '#D3CDC0';
    }
  }

  return {
    fill,
    stroke,
    textColor: pickContrastText(fill),
    dimmed: false,
    symbols,
    isPioneerHome,
    isServiceCenter: h.isServiceCenter,
  };
}

function defaultState(): DashboardFilterState {
  return {
    theme: 'overview',
    lighting: 'day',
    viewMode: '2d',
    planOrientation: 'north-up',
    privacyMasked: true,
    selectedZone: -1,
    selectedVillage: null,
    selectedGridId: null,
    selectedTags: [],
    onlyWorkshops: false,
    selectedHouseId: null,
    hoveredHouseId: null,
    panelsCollapsed: false,
    searchQuery: '',
  };
}

function ensurePlan2DStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(PLAN_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PLAN_STYLE_ID;
  style.textContent = `
.blq-plan2d-stage {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #F4F1E8;
  font-family: 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif;
  user-select: none;
  touch-action: none;
  transition: background-color 360ms ease;
}

.blq-plan2d-stage.is-dusk {
  background: #EFE9DA;
}

.blq-plan2d-svg {
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
}

.blq-plan2d-svg.is-panning {
  cursor: grabbing;
}

.blq-plan2d-rot-layer {
  transform-box: view-box;
  transform-origin: 0px 0px;
  transform: rotate(var(--blq-rot, 0deg));
}

.blq-plan2d-upright {
  transform-box: view-box;
  transform-origin: 0px 0px;
  transform: rotate(var(--blq-inv-rot, 0deg));
}

.blq-plan2d-house {
  cursor: pointer;
}

.blq-plan2d-house-rect {
  transition: fill 220ms ease, stroke 220ms ease, opacity 220ms ease;
}

.blq-plan2d-house:hover .blq-plan2d-house-hover-outline {
  opacity: 1;
}

.blq-plan2d-house.is-dimmed .blq-plan2d-house-shadow {
  opacity: 0.25;
}

@keyframes blq-pulse-ring {
  0% {
    stroke-opacity: 0.95;
    transform: scale(1);
  }
  70% {
    stroke-opacity: 0;
    transform: scale(1.38);
  }
  100% {
    stroke-opacity: 0;
    transform: scale(1.38);
  }
}

.blq-plan2d-sel-pulse {
  transform-box: fill-box;
  transform-origin: center;
  animation: blq-pulse-ring 1.85s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}

.blq-plan2d-service-pin {
  cursor: pointer;
  transition: opacity 200ms ease;
}

/* 顶部指南针与视角翻转控制条 */
.blq-plan2d-hud-top {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px 5px 7px;
  border-radius: 999px;
  border: 1px solid rgba(206, 198, 182, 0.92);
  background: rgba(252, 251, 247, 0.92);
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 16px rgba(38, 59, 54, 0.1);
  pointer-events: auto;
}

.blq-plan2d-compass {
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
}

.blq-plan2d-orient-group {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 999px;
  background: #EFECE2;
  border: 1px solid #DFD9C9;
  gap: 2px;
}

.blq-plan2d-orient-btn {
  border: none;
  background: transparent;
  color: #5D706B;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 180ms ease, color 180ms ease, box-shadow 180ms ease;
  font-family: inherit;
}

.blq-plan2d-orient-btn:hover {
  color: #1F5E52;
}

.blq-plan2d-orient-btn.is-active {
  background: #1F5E52;
  color: #FCFBF7;
  box-shadow: 0 1px 4px rgba(31, 94, 82, 0.28);
}

/* 左下角比例尺与缩放微控 */
.blq-plan2d-hud-bottom {
  position: absolute;
  left: 16px;
  bottom: 16px;
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 10px;
  border-radius: 10px;
  border: 1px solid rgba(206, 198, 182, 0.9);
  background: rgba(252, 251, 247, 0.9);
  backdrop-filter: blur(8px);
  box-shadow: 0 3px 12px rgba(38, 59, 54, 0.08);
  pointer-events: auto;
}

.blq-plan2d-scale {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 66px;
}

.blq-plan2d-scale-label {
  font-size: 9.5px;
  color: #5D706B;
  font-variant-numeric: tabular-nums;
  display: flex;
  justify-content: space-between;
}

.blq-plan2d-scale-bar {
  height: 5px;
  border: 1px solid #263B36;
  border-top: none;
  background: linear-gradient(90deg, #263B36 50%, #FCFBF7 50%);
  transition: width 160ms ease;
}

.blq-plan2d-zoom-btns {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border-left: 1px solid #DFD9C9;
  padding-left: 8px;
}

.blq-plan2d-zbtn {
  height: 24px;
  min-width: 24px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid #DBD4C5;
  background: #FCFBF7;
  color: #263B36;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
  font-family: inherit;
}

.blq-plan2d-zbtn:hover {
  background: #E8F2EF;
  border-color: #1F5E52;
  color: #1F5E52;
}

/* 悬浮房屋名片 Tooltip */
.blq-plan2d-tooltip {
  position: absolute;
  z-index: 18;
  pointer-events: none;
  min-width: 190px;
  max-width: 268px;
  padding: 9px 11px;
  border-radius: 10px;
  border: 1px solid #D4CCBC;
  background: rgba(252, 251, 247, 0.97);
  box-shadow: 0 8px 24px rgba(38, 59, 54, 0.16);
  color: #263B36;
  font-size: 12px;
  line-height: 1.45;
  opacity: 0;
  transform: translateY(4px);
  transition: opacity 130ms ease, transform 130ms ease;
}

.blq-plan2d-tooltip.is-visible {
  opacity: 1;
  transform: translateY(0);
}

.blq-plan2d-tt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.blq-plan2d-tt-id {
  font-size: 13.5px;
  font-weight: 700;
  color: #1F5E52;
  font-variant-numeric: tabular-nums;
}

.blq-plan2d-tt-vbadge {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 99px;
}

.blq-plan2d-tt-meta {
  font-size: 11px;
  color: #5D706B;
  margin-bottom: 4px;
}

.blq-plan2d-tt-names {
  font-size: 12.5px;
  font-weight: 600;
  color: #263B36;
  margin-bottom: 4px;
}

.blq-plan2d-tt-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}

.blq-plan2d-tt-tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 5px;
}

.blq-plan2d-tt-extra {
  margin-top: 5px;
  padding-top: 4px;
  border-top: 1px dashed #E2DCD0;
  font-size: 11px;
  color: #8C5613;
  font-weight: 600;
}

/* ===== MiniRadarMap ===== */
.blq-radar-root {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 112px;
  border-radius: 9px;
  overflow: hidden;
  background: #F6F3EB;
  border: 1px solid #DCD6C8;
  font-family: 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif;
  user-select: none;
}

.blq-radar-svg {
  width: 100%;
  height: 100%;
  display: block;
  cursor: crosshair;
}

.blq-radar-house {
  transition: fill 180ms ease, opacity 180ms ease;
}

.blq-radar-caption {
  position: absolute;
  left: 6px;
  bottom: 5px;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(252, 251, 247, 0.88);
  border: 1px solid rgba(212, 204, 188, 0.85);
  font-size: 9.5px;
  color: #5D706B;
  pointer-events: none;
  font-variant-numeric: tabular-nums;
}

.blq-radar-north {
  position: absolute;
  top: 5px;
  left: 6px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(252, 251, 247, 0.88);
  border: 1px solid rgba(206, 198, 182, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 700;
  color: #1F5E52;
  pointer-events: none;
  font-family: 'Songti SC', Georgia, serif;
}

@keyframes blq-radar-ripple {
  0% {
    r: 8;
    stroke-opacity: 0.9;
  }
  100% {
    r: 46;
    stroke-opacity: 0;
  }
}

.blq-radar-click-ripple {
  animation: blq-radar-ripple 650ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
`;
  document.head.appendChild(style);
}

interface HouseNodeRef {
  record: HouseholdRecord;
  group: SVGGElement;
  rect: SVGRectElement;
  slopeShade: SVGRectElement;
  ridgeLine: SVGLineElement;
  idText: SVGTextElement;
  symText: SVGTextElement;
  hoverOutline: SVGRectElement;
  pioneerRing: SVGRectElement;
}

/**
 * 构建始终保持水平正向可读的标签容器：
 * 外层定位至世界坐标 (x, y)，内层受 CSS 变量 --blq-inv-rot 反向抵消旋转
 */
function createUprightAnchor(x: number, y: number): { outer: SVGGElement; inner: SVGGElement } {
  const outer = createSvgEl('g', {
    transform: `translate(${x.toFixed(2)}, ${y.toFixed(2)})`,
  });
  const inner = createSvgEl('g', { class: 'blq-plan2d-upright' });
  outer.appendChild(inner);
  return { outer, inner };
}

/**
 * 创建带宣纸圆角底的规划标注胶囊（支持横排与竖排）
 */
function createMapPillLabel(
  x: number,
  y: number,
  text: string,
  options: {
    vertical?: boolean;
    bg?: string;
    border?: string;
    color?: string;
    fontSize?: number;
    fontWeight?: number;
  } = {},
): SVGGElement {
  const {
    vertical = false,
    bg = 'rgba(252, 251, 247, 0.88)',
    border = '#CFC7B6',
    color = '#445853',
    fontSize = 11,
    fontWeight = 600,
  } = options;

  const { outer, inner } = createUprightAnchor(x, y);
  const chars = Array.from(text);

  if (vertical) {
    const lineH = fontSize + 3;
    const padX = 6;
    const padY = 6;
    const w = fontSize + padX * 2;
    const h = chars.length * lineH + padY * 2;
    inner.appendChild(
      createSvgEl('rect', {
        x: (-w / 2).toFixed(2),
        y: (-h / 2).toFixed(2),
        width: w.toFixed(2),
        height: h.toFixed(2),
        rx: 6,
        fill: bg,
        stroke: border,
        'stroke-width': 0.9,
      }),
    );
    chars.forEach((ch, idx) => {
      const ty = -((chars.length - 1) * lineH) / 2 + idx * lineH;
      const t = createSvgEl('text', {
        x: 0,
        y: ty.toFixed(2),
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': fontSize,
        'font-weight': fontWeight,
        fill: color,
      });
      t.textContent = ch;
      inner.appendChild(t);
    });
  } else {
    const estW = Math.max(36, chars.length * (fontSize * 1.05) + 16);
    const h = fontSize + 9;
    inner.appendChild(
      createSvgEl('rect', {
        x: (-estW / 2).toFixed(2),
        y: (-h / 2).toFixed(2),
        width: estW.toFixed(2),
        height: h.toFixed(2),
        rx: h / 2,
        fill: bg,
        stroke: border,
        'stroke-width': 0.9,
      }),
    );
    const t = createSvgEl('text', {
      x: 0,
      y: 0.5,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      'font-size': fontSize,
      'font-weight': fontWeight,
      fill: color,
    });
    t.textContent = text;
    inner.appendChild(t);
  }

  return outer;
}

/**
 * 全屏交互式 2D 城乡规划共治平面图组件
 * 支持「标准北上航拍（图1）」⇄「原共治图·上南下北（图2）」平滑 180° 翻转（文字始终正向可读）
 */
export class Plan2DView {
  private readonly container: HTMLElement;
  private readonly callbacks: Plan2DCallbacks;
  private readonly householdsById = new Map<number, HouseholdRecord>();
  private readonly spatialHouseholds: HouseholdRecord[];
  private readonly houseNodes = new Map<number, HouseNodeRef>();

  private readonly stageEl: HTMLDivElement;
  private readonly svgEl: SVGSVGElement;
  private readonly viewportGroup: SVGGElement;
  private readonly zoneHighlightLayer: SVGGElement;
  private readonly selectionOverlayGroup: SVGGElement;
  private readonly tooltipEl: HTMLDivElement;
  private readonly compassNeedle: SVGGElement;
  private readonly btnNorthUp: HTMLButtonElement;
  private readonly btnSouthUp: HTMLButtonElement;
  private readonly scaleBarEl: HTMLDivElement;
  private readonly scaleTextEl: HTMLSpanElement;
  private readonly zoomTextEl: HTMLSpanElement;

  private state: DashboardFilterState = defaultState();
  private visible = true;

  // 视口平移缩放状态
  private tx = 0;
  private ty = 0;
  private scale = 1;
  private lastFitScale = 1;
  private hasFittedOnce = false;

  // 平滑翻转角度（0 = north-up, 180 = chart-south-up）
  private currentRotDeg = 0;
  private targetRotDeg = 0;
  private rotAnimFrame: number | null = null;
  private viewAnimFrame: number | null = null;

  // 指针拖拽与双指捏合缩放状态
  private isPointerDown = false;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragOriginTx = 0;
  private dragOriginTy = 0;
  private activePointerId: number | null = null;
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartScale = 1;
  private pinchWorldCenterX = 0;
  private pinchWorldCenterY = 0;
  private isPinching = false;

  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;

  // 需清理的事件处理器引用
  private readonly handleWheelBound: (e: WheelEvent) => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handleDblClickBound: (e: MouseEvent) => void;

  constructor(
    container: HTMLElement,
    households: HouseholdRecord[],
    callbacks: Plan2DCallbacks,
  ) {
    ensurePlan2DStyles();
    this.container = container;
    this.callbacks = callbacks;
    this.spatialHouseholds = households.filter((h) => h.occupied && Boolean(h.spatial));
    for (const h of households) {
      this.householdsById.set(h.id, h);
    }

    this.container.innerHTML = '';

    // 舞台根容器
    this.stageEl = document.createElement('div');
    this.stageEl.className = 'blq-plan2d-stage';

    // 主 SVG
    this.svgEl = createSvgEl('svg', {
      class: 'blq-plan2d-svg',
      role: 'application',
      'aria-label': '白龙桥社区城南花苑南区 2D 城乡共治规划平面图',
    });
    this.svgEl.style.setProperty('--blq-rot', '0deg');
    this.svgEl.style.setProperty('--blq-inv-rot', '0deg');

    // <defs>：河道渐变、菜园纹理、停车斜纹
    this.svgEl.appendChild(this.buildDefs());

    // 视口变换层 -> 围绕世界中心 (640, 332.5) 旋转的图层
    this.viewportGroup = createSvgEl('g');
    const centerShift = createSvgEl('g', {
      transform: `translate(${WORLD_CX}, ${WORLD_CY})`,
    });
    const rotLayer = createSvgEl('g', { class: 'blq-plan2d-rot-layer' });
    const worldGroup = createSvgEl('g', {
      transform: `translate(${-WORLD_CX}, ${-WORLD_CY})`,
    });

    // 组装城乡规划底图各图层
    worldGroup.appendChild(this.buildPaperAndGridLayer());
    worldGroup.appendChild(this.buildRiverLayer());
    worldGroup.appendChild(this.buildRoadNetworkLayer());
    worldGroup.appendChild(this.buildGreenZonesLayer());
    worldGroup.appendChild(this.buildParkingZonesLayer());

    this.zoneHighlightLayer = createSvgEl('g', { 'pointer-events': 'none' });
    worldGroup.appendChild(this.zoneHighlightLayer);

    worldGroup.appendChild(this.buildRowAndZoneGuidesLayer());
    worldGroup.appendChild(this.buildBuildingsLayer());

    this.selectionOverlayGroup = createSvgEl('g', { 'pointer-events': 'none' });
    worldGroup.appendChild(this.selectionOverlayGroup);

    worldGroup.appendChild(this.buildLandmarksLayer());

    rotLayer.appendChild(worldGroup);
    centerShift.appendChild(rotLayer);
    this.viewportGroup.appendChild(centerShift);
    this.svgEl.appendChild(this.viewportGroup);

    // 顶部指南针 + 视角切换胶囊
    const { topHud, compassNeedle, btnNorthUp, btnSouthUp } = this.buildTopHud();
    this.compassNeedle = compassNeedle;
    this.btnNorthUp = btnNorthUp;
    this.btnSouthUp = btnSouthUp;

    // 左下角动态比例尺 + 快捷缩放栏
    const { bottomHud, scaleBarEl, scaleTextEl, zoomTextEl } = this.buildBottomHud();
    this.scaleBarEl = scaleBarEl;
    this.scaleTextEl = scaleTextEl;
    this.zoomTextEl = zoomTextEl;

    // 悬浮门牌详情卡片
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'blq-plan2d-tooltip';

    this.stageEl.append(this.svgEl, topHud, bottomHud, this.tooltipEl);
    this.container.appendChild(this.stageEl);

    // 绑定交互事件
    this.handleWheelBound = this.onWheel.bind(this);
    this.handlePointerDownBound = this.onPointerDown.bind(this);
    this.handlePointerMoveBound = this.onPointerMove.bind(this);
    this.handlePointerUpBound = this.onPointerUp.bind(this);
    this.handleDblClickBound = this.onDoubleClick.bind(this);

    this.svgEl.addEventListener('wheel', this.handleWheelBound, { passive: false });
    this.svgEl.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    window.addEventListener('pointercancel', this.handlePointerUpBound);
    this.svgEl.addEventListener('dblclick', this.handleDblClickBound);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.disposed || !this.visible) return;
        const { width, height } = this.getViewportSize();
        if (width > 10 && height > 10) {
          const nextFit = this.computeFitTransform();
          const nearFit =
            !this.hasFittedOnce ||
            Math.abs(this.scale - this.lastFitScale) / Math.max(0.001, this.lastFitScale) < 0.08;
          this.lastFitScale = nextFit.scale;
          if (nearFit) {
            this.applyTransformImmediate(nextFit);
            this.hasFittedOnce = true;
          } else {
            this.updateScaleBar();
          }
        }
      });
      this.resizeObserver.observe(this.stageEl);
    }

    // 初始适配视口
    const initialSize = this.getViewportSize();
    if (initialSize.width > 10 && initialSize.height > 10) {
      const initialFit = this.computeFitTransform();
      this.lastFitScale = initialFit.scale;
      this.applyTransformImmediate(initialFit);
      this.hasFittedOnce = true;
    }

    this.renderHouseStyles();
  }

  private buildDefs(): SVGDefsElement {
    const defs = createSvgEl('defs');

    // 东侧青瓷碧水河道渐变
    const riverGrad = createSvgEl('linearGradient', {
      id: 'blq-river-grad',
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '0%',
    });
    riverGrad.appendChild(createSvgEl('stop', { offset: '0%', 'stop-color': '#BCE0E4' }));
    riverGrad.appendChild(createSvgEl('stop', { offset: '45%', 'stop-color': '#9ACBD3' }));
    riverGrad.appendChild(createSvgEl('stop', { offset: '100%', 'stop-color': '#7EB3BE' }));
    defs.appendChild(riverGrad);

    // 菜园/绿地柔和垄线纹理
    const gardenPattern = createSvgEl('pattern', {
      id: 'blq-garden-pat',
      width: 10,
      height: 10,
      patternUnits: 'userSpaceOnUse',
    });
    gardenPattern.appendChild(
      createSvgEl('rect', { width: 10, height: 10, fill: '#CDE0C7' }),
    );
    gardenPattern.appendChild(
      createSvgEl('line', {
        x1: 0,
        y1: 4,
        x2: 10,
        y2: 4,
        stroke: '#B5CFAF',
        'stroke-width': 0.9,
      }),
    );
    gardenPattern.appendChild(
      createSvgEl('circle', { cx: 3, cy: 7.5, r: 1.1, fill: '#9AB994', opacity: 0.7 }),
    );
    gardenPattern.appendChild(
      createSvgEl('circle', { cx: 8, cy: 2, r: 0.9, fill: '#9AB994', opacity: 0.55 }),
    );
    defs.appendChild(gardenPattern);

    return defs;
  }

  private buildPaperAndGridLayer(): SVGGElement {
    const g = createSvgEl('g');

    // 超大暖米纸延展底，拖拽时四周无断层黑边
    g.appendChild(
      createSvgEl('rect', {
        x: -1400,
        y: -1200,
        width: WORLD_WIDTH + 2800,
        height: WORLD_DEPTH + 2400,
        fill: '#F4F1E8',
      }),
    );

    // 社区规划图幅内底
    g.appendChild(
      createSvgEl('rect', {
        x: 0,
        y: 0,
        width: WORLD_WIDTH,
        height: WORLD_DEPTH,
        fill: '#F7F4EC',
      }),
    );

    // 细密测绘坐标底网格（每 80 单位）
    const gridPath: string[] = [];
    for (let x = 80; x < WORLD_WIDTH; x += 80) {
      gridPath.push(`M ${x} 0 L ${x} ${WORLD_DEPTH}`);
    }
    for (let z = 80; z < WORLD_DEPTH; z += 80) {
      gridPath.push(`M 0 ${z} L ${WORLD_WIDTH} ${z}`);
    }
    g.appendChild(
      createSvgEl('path', {
        d: gridPath.join(' '),
        stroke: '#EAE4D7',
        'stroke-width': 0.7,
        fill: 'none',
      }),
    );

    // 雅致双线控规图框
    g.appendChild(
      createSvgEl('rect', {
        x: 2,
        y: 2,
        width: WORLD_WIDTH - 4,
        height: WORLD_DEPTH - 4,
        fill: 'none',
        stroke: '#CFC7B6',
        'stroke-width': 1.4,
      }),
    );
    g.appendChild(
      createSvgEl('rect', {
        x: 6,
        y: 6,
        width: WORLD_WIDTH - 12,
        height: WORLD_DEPTH - 12,
        fill: 'none',
        stroke: '#DFD8C8',
        'stroke-width': 0.7,
      }),
    );

    return g;
  }

  private buildRiverLayer(): SVGGElement {
    const g = createSvgEl('g');

    // 驳岸护堤
    g.appendChild(
      createSvgEl('path', {
        d: 'M 1204 -140 Q 1209 180 1206 340 T 1208 820 L 1340 820 L 1340 -140 Z',
        fill: '#D3CCB9',
      }),
    );

    // 青瓷碧水水面
    g.appendChild(
      createSvgEl('path', {
        d: 'M 1210 -140 Q 1215 180 1212 340 T 1214 820 L 1340 820 L 1340 -140 Z',
        fill: 'url(#blq-river-grad)',
      }),
    );

    // 岸线细描边
    g.appendChild(
      createSvgEl('path', {
        d: 'M 1210 -140 Q 1215 180 1212 340 T 1214 820',
        fill: 'none',
        stroke: '#70A4AF',
        'stroke-width': 1.3,
      }),
    );

    // 江南水韵柔波纹
    for (const offset of [14, 30, 48]) {
      const x = 1210 + offset;
      g.appendChild(
        createSvgEl('path', {
          d: `M ${x} 10 Q ${x + 5} 165 ${x - 2} 330 T ${x + 3} 655`,
          fill: 'none',
          stroke: '#E7F5F7',
          'stroke-width': 1.1,
          'stroke-dasharray': offset === 30 ? '18 14' : '12 18',
          opacity: 0.72,
        }),
      );
    }

    return g;
  }

  private buildRoadNetworkLayer(): SVGGElement {
    const g = createSvgEl('g');

    // 1. 排间内部巷道（10 条东西向 + 南北环通便道）
    const laneZs = [96, ...ROW_LANE_Z, 581];
    for (const lz of laneZs) {
      g.appendChild(
        createSvgEl('rect', {
          x: 92,
          y: lz - 5.5,
          width: 1088,
          height: 11,
          fill: '#EFECE3',
          stroke: '#E1DBC9',
          'stroke-width': 0.5,
        }),
      );
    }

    // 2. 社区辅路（西片与中片之间的南北通道，贴合真实地形微倾）
    g.appendChild(
      createSvgEl('polygon', {
        points: '453,66 466,66 456,616 441,616',
        fill: '#EAE5D9',
        stroke: '#CFC8B8',
        'stroke-width': 1,
      }),
    );
    g.appendChild(
      createSvgEl('line', {
        x1: 459.5,
        y1: 78,
        x2: 448.5,
        y2: 604,
        stroke: '#FCFBF7',
        'stroke-width': 1,
        'stroke-dasharray': '7 7',
        opacity: 0.85,
      }),
    );

    // 3. 扬中路（中片与东片之间的南北主轴，连接北门与南门）
    g.appendChild(
      createSvgEl('rect', {
        x: 700,
        y: 64,
        width: 41,
        height: 554,
        fill: '#E7E2D6',
        stroke: '#C8C0AF',
        'stroke-width': 1.1,
      }),
    );
    // 人行道缘石线
    g.appendChild(
      createSvgEl('line', {
        x1: 704,
        y1: 68,
        x2: 704,
        y2: 614,
        stroke: '#D6CFC0',
        'stroke-width': 0.8,
      }),
    );
    g.appendChild(
      createSvgEl('line', {
        x1: 737,
        y1: 68,
        x2: 737,
        y2: 614,
        stroke: '#D6CFC0',
        'stroke-width': 0.8,
      }),
    );
    // 扬中路中心标线
    g.appendChild(
      createSvgEl('line', {
        x1: 720.5,
        y1: 78,
        x2: 720.5,
        y2: 604,
        stroke: '#FCFBF7',
        'stroke-width': 1.35,
        'stroke-dasharray': '10 8',
      }),
    );

    // 4. 北侧主干道
    g.appendChild(
      createSvgEl('rect', {
        x: -140,
        y: 16,
        width: WORLD_WIDTH + 280,
        height: 50,
        fill: '#E2DDD0',
        stroke: '#C5BDAE',
        'stroke-width': 1.2,
      }),
    );
    g.appendChild(
      createSvgEl('line', {
        x1: -140,
        y1: 41,
        x2: WORLD_WIDTH + 140,
        y2: 41,
        stroke: '#FCFBF7',
        'stroke-width': 1.6,
        'stroke-dasharray': '14 10',
      }),
    );
    // 北侧跨河桥栏杆
    g.appendChild(
      createSvgEl('rect', {
        x: 1202,
        y: 13,
        width: 82,
        height: 56,
        fill: 'none',
        stroke: '#9B9382',
        'stroke-width': 2.2,
      }),
    );

    // 5. 西侧道路
    g.appendChild(
      createSvgEl('rect', {
        x: 14,
        y: -120,
        width: 44,
        height: WORLD_DEPTH + 240,
        fill: '#E4DFD3',
        stroke: '#C7C0B0',
        'stroke-width': 1.1,
      }),
    );
    g.appendChild(
      createSvgEl('line', {
        x1: 36,
        y1: -120,
        x2: 36,
        y2: WORLD_DEPTH + 120,
        stroke: '#FCFBF7',
        'stroke-width': 1.3,
        'stroke-dasharray': '12 9',
      }),
    );

    // 6. 南侧道路
    g.appendChild(
      createSvgEl('rect', {
        x: -140,
        y: 616,
        width: WORLD_WIDTH + 280,
        height: 30,
        fill: '#E4DFD3',
        stroke: '#C7C0B0',
        'stroke-width': 1.1,
      }),
    );
    g.appendChild(
      createSvgEl('line', {
        x1: -140,
        y1: 631,
        x2: WORLD_WIDTH + 140,
        y2: 631,
        stroke: '#FCFBF7',
        'stroke-width': 1.25,
        'stroke-dasharray': '11 9',
      }),
    );
    // 南侧跨河桥栏杆
    g.appendChild(
      createSvgEl('rect', {
        x: 1202,
        y: 613,
        width: 82,
        height: 36,
        fill: 'none',
        stroke: '#9B9382',
        'stroke-width': 2,
      }),
    );

    // 北门与南门斑马线细纹
    for (const cz of [68, 611]) {
      for (let sx = 706; sx <= 734; sx += 5.5) {
        g.appendChild(
          createSvgEl('rect', {
            x: sx,
            y: cz,
            width: 3,
            height: 7,
            rx: 0.6,
            fill: '#FCFBF7',
            opacity: 0.9,
          }),
        );
      }
    }

    return g;
  }

  private buildGreenZonesLayer(): SVGGElement {
    const g = createSvgEl('g');

    GREEN_ZONES.forEach(([x, z, w, d], idx) => {
      const isPerimeterBelt = w > 220 || d > 220;
      g.appendChild(
        createSvgEl('rect', {
          x,
          y: z,
          width: w,
          height: d,
          rx: isPerimeterBelt ? 4 : 3,
          fill: isPerimeterBelt ? '#CEE0C8' : 'url(#blq-garden-pat)',
          stroke: '#9DB998',
          'stroke-width': 0.9,
        }),
      );

      // 行道树冠点缀（规划图纸植物图例）
      if (isPerimeterBelt) {
        if (w > d) {
          const step = 34;
          for (let tx = x + 16; tx < x + w - 12; tx += step) {
            const cy = z + d / 2 + ((tx + idx * 7) % 5) - 2;
            const r = 4.6 + ((tx + idx) % 3) * 0.6;
            g.appendChild(
              createSvgEl('circle', {
                cx: tx.toFixed(1),
                cy: cy.toFixed(1),
                r: r.toFixed(1),
                fill: '#A9C8A2',
                stroke: '#88AC81',
                'stroke-width': 0.6,
                opacity: 0.85,
              }),
            );
          }
        } else {
          const step = 32;
          for (let ty = z + 16; ty < z + d - 12; ty += step) {
            const cx = x + w / 2 + ((ty + idx * 5) % 4) - 2;
            const r = 4.5 + ((ty + idx) % 3) * 0.6;
            g.appendChild(
              createSvgEl('circle', {
                cx: cx.toFixed(1),
                cy: ty.toFixed(1),
                r: r.toFixed(1),
                fill: '#A9C8A2',
                stroke: '#88AC81',
                'stroke-width': 0.6,
                opacity: 0.85,
              }),
            );
          }
        }
      }
    });

    return g;
  }

  private buildParkingZonesLayer(): SVGGElement {
    const g = createSvgEl('g');

    for (const [x, z, w, d] of PARKING_ZONES) {
      g.appendChild(
        createSvgEl('rect', {
          x,
          y: z,
          width: w,
          height: d,
          rx: 2,
          fill: '#E5E1D6',
          stroke: '#C4BCB0',
          'stroke-width': 0.85,
        }),
      );

      // 车位分隔细线
      const bayStep = 14;
      for (let bx = x + bayStep; bx < x + w - 6; bx += bayStep) {
        g.appendChild(
          createSvgEl('line', {
            x1: bx,
            y1: z + 2,
            x2: bx,
            y2: z + d - 2,
            stroke: '#CFC8BA',
            'stroke-width': 0.65,
          }),
        );
      }

      // 保持正向的 P 停车标识
      const { outer, inner } = createUprightAnchor(x + w / 2, z + d / 2);
      inner.appendChild(
        createSvgEl('circle', {
          cx: 0,
          cy: 0,
          r: 5.4,
          fill: '#FCFBF7',
          stroke: '#2E7D8C',
          'stroke-width': 0.9,
        }),
      );
      const pTxt = createSvgEl('text', {
        x: 0,
        y: 0.4,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': 7.5,
        'font-weight': 700,
        fill: '#2E7D8C',
      });
      pTxt.textContent = 'P';
      inner.appendChild(pTxt);
      g.appendChild(outer);
    }

    return g;
  }

  private buildRowAndZoneGuidesLayer(): SVGGElement {
    const g = createSvgEl('g', { 'pointer-events': 'none' });

    // 第 1 排至第 11 排两侧导引标号（始终正向）
    ROW_CENTER_Z.forEach((rz, idx) => {
      const rowNum = idx + 1;
      for (const gx of [77, 1190]) {
        const { outer, inner } = createUprightAnchor(gx, rz);
        inner.appendChild(
          createSvgEl('rect', {
            x: -11,
            y: -6.5,
            width: 22,
            height: 13,
            rx: 6.5,
            fill: 'rgba(252, 251, 247, 0.84)',
            stroke: '#D5CEBF',
            'stroke-width': 0.7,
          }),
        );
        const t = createSvgEl('text', {
          x: 0,
          y: 0.4,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'font-size': 7.6,
          'font-weight': 600,
          fill: '#60736E',
        });
        t.textContent = `${rowNum}排`;
        inner.appendChild(t);
        g.appendChild(outer);
      }
    });

    // 三片区方位水印标牌（置于南北绿带外侧空隙，正反视角均清晰）
    const zoneMarkers: Array<{ x: number; z: number; label: string }> = [
      { x: 960, z: 82, label: '东片区 · 140户' },
      { x: 580, z: 82, label: '中片区 · 95户' },
      { x: 274, z: 82, label: '西片区 · 121户' },
      { x: 960, z: 604, label: '东片区' },
      { x: 580, z: 604, label: '中片区' },
      { x: 274, z: 604, label: '西片区' },
    ];
    for (const zm of zoneMarkers) {
      g.appendChild(
        createMapPillLabel(zm.x, zm.z, zm.label, {
          bg: 'rgba(252, 251, 247, 0.9)',
          border: '#C8C0AF',
          color: '#1F5E52',
          fontSize: 9.8,
          fontWeight: 700,
        }),
      );
    }

    return g;
  }

  private buildBuildingsLayer(): SVGGElement {
    const g = createSvgEl('g');

    for (const h of this.spatialHouseholds) {
      const b = h.spatial;
      if (!b) continue;

      const w = b.alleyWidth;
      const d = HOUSE_DEPTH;
      const left = b.adjustedX - w / 2;
      const top = b.z - d / 2;

      const houseGroup = createSvgEl('g', {
        class: 'blq-plan2d-house',
        'data-house-id': h.id,
      });

      // 柔和投影
      houseGroup.appendChild(
        createSvgEl('rect', {
          x: (left + 1.5).toFixed(2),
          y: (top + 1.8).toFixed(2),
          width: w.toFixed(2),
          height: d.toFixed(2),
          rx: 2,
          fill: 'rgba(38, 59, 54, 0.13)',
          class: 'blq-plan2d-house-shadow',
        }),
      );

      // 主屋面矩形
      const rect = createSvgEl('rect', {
        x: left.toFixed(2),
        y: top.toFixed(2),
        width: w.toFixed(2),
        height: d.toFixed(2),
        rx: 2,
        fill: '#76868C',
        stroke: '#58676D',
        'stroke-width': 0.85,
        class: 'blq-plan2d-house-rect',
      });

      // 江南双坡屋顶北坡微暗层次 + 屋脊线
      const slopeShade = createSvgEl('rect', {
        x: (left + 0.6).toFixed(2),
        y: (top + 0.6).toFixed(2),
        width: Math.max(2, w - 1.2).toFixed(2),
        height: (d / 2 - 0.6).toFixed(2),
        rx: 1.4,
        fill: 'rgba(20, 32, 28, 0.1)',
        'pointer-events': 'none',
      });

      const ridgeLine = createSvgEl('line', {
        x1: (left + 1.5).toFixed(2),
        y1: b.z.toFixed(2),
        x2: (left + w - 1.5).toFixed(2),
        y2: b.z.toFixed(2),
        stroke: 'rgba(252, 251, 247, 0.36)',
        'stroke-width': 0.8,
        'pointer-events': 'none',
      });

      // 海棠先锋本户微金内框（网格主题下点亮）
      const pioneerRing = createSvgEl('rect', {
        x: (left - 1.4).toFixed(2),
        y: (top - 1.4).toFixed(2),
        width: (w + 2.8).toFixed(2),
        height: (d + 2.8).toFixed(2),
        rx: 3,
        fill: 'none',
        stroke: '#D4882A',
        'stroke-width': 1.5,
        opacity: 0,
        'pointer-events': 'none',
      });

      // 悬停高亮描边
      const hoverOutline = createSvgEl('rect', {
        x: (left - 1.6).toFixed(2),
        y: (top - 1.6).toFixed(2),
        width: (w + 3.2).toFixed(2),
        height: (d + 3.2).toFixed(2),
        rx: 3.2,
        fill: 'none',
        stroke: '#1F5E52',
        'stroke-width': 1.7,
        opacity: 0,
        class: 'blq-plan2d-house-hover-outline',
        'pointer-events': 'none',
      });

      // 始终正向可读的门牌号与特殊标签符号
      const { outer: labelOuter, inner: labelInner } = createUprightAnchor(
        b.adjustedX,
        b.z,
      );
      labelOuter.setAttribute('pointer-events', 'none');

      const idText = createSvgEl('text', {
        x: 0,
        y: 0.4,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': h.id >= 100 ? 7.3 : 7.8,
        'font-weight': 700,
        fill: '#FCFBF7',
      });
      idText.textContent = String(h.id);

      const symText = createSvgEl('text', {
        x: 0,
        y: -5.4,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': 7.5,
        'font-weight': 700,
        fill: '#FCFBF7',
      });

      labelInner.append(symText, idText);

      houseGroup.append(
        rect,
        slopeShade,
        ridgeLine,
        pioneerRing,
        hoverOutline,
        labelOuter,
      );

      // 交互绑定
      houseGroup.addEventListener('pointerenter', (e) => {
        if (this.isDragging) return;
        this.callbacks.onHoverHouse(h.id);
        this.showTooltip(h, e.clientX, e.clientY);
      });
      houseGroup.addEventListener('pointermove', (e) => {
        if (this.isDragging) return;
        this.positionTooltip(e.clientX, e.clientY);
      });
      houseGroup.addEventListener('pointerleave', () => {
        this.callbacks.onHoverHouse(null);
        this.hideTooltip();
      });
      houseGroup.addEventListener('click', (e) => {
        if (this.isDragging) return;
        e.stopPropagation();
        this.callbacks.onSelectHouse(h.id);
      });
      houseGroup.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        this.callbacks.onSelectHouse(h.id);
        this.focusHouse(h.id);
      });

      g.appendChild(houseGroup);
      this.houseNodes.set(h.id, {
        record: h,
        group: houseGroup,
        rect,
        slopeShade,
        ridgeLine,
        idText,
        symText,
        hoverOutline,
        pioneerRing,
      });
    }

    return g;
  }

  private buildLandmarksLayer(): SVGGElement {
    const g = createSvgEl('g');

    // 道路与河道正向标注
    g.appendChild(
      createMapPillLabel(720.5, 342, '扬中路', {
        vertical: true,
        bg: 'rgba(252, 251, 247, 0.94)',
        border: '#1F5E52',
        color: '#1F5E52',
        fontSize: 11.5,
        fontWeight: 700,
      }),
    );
    g.appendChild(
      createMapPillLabel(454, 342, '社区辅路', {
        vertical: true,
        bg: 'rgba(252, 251, 247, 0.88)',
        border: '#C9C1B1',
        color: '#5D706B',
        fontSize: 9.6,
        fontWeight: 600,
      }),
    );
    g.appendChild(
      createMapPillLabel(340, 41, '芦荡路', {
        bg: 'rgba(252, 251, 247, 0.9)',
        border: '#C4BCB0',
        color: '#465B56',
        fontSize: 10.5,
      }),
    );
    g.appendChild(
      createMapPillLabel(960, 41, '芦荡路', {
        bg: 'rgba(252, 251, 247, 0.9)',
        border: '#C4BCB0',
        color: '#465B56',
        fontSize: 10.5,
      }),
    );
    g.appendChild(
      createMapPillLabel(340, 631, '益和路', {
        bg: 'rgba(252, 251, 247, 0.9)',
        border: '#C4BCB0',
        color: '#556863',
        fontSize: 10,
      }),
    );
    g.appendChild(
      createMapPillLabel(960, 631, '益和路', {
        bg: 'rgba(252, 251, 247, 0.9)',
        border: '#C4BCB0',
        color: '#556863',
        fontSize: 10,
      }),
    );
    g.appendChild(
      createMapPillLabel(36, 342, '花园路', {
        vertical: true,
        bg: 'rgba(252, 251, 247, 0.88)',
        border: '#C4BCB0',
        color: '#556863',
        fontSize: 10,
      }),
    );
    g.appendChild(
      createMapPillLabel(1244, 342, '长安中心河', {
        vertical: true,
        bg: 'rgba(232, 246, 248, 0.92)',
        border: '#6FA3AE',
        color: '#236673',
        fontSize: 11,
        fontWeight: 700,
      }),
    );

    // 北门景墙柱墩、北门东侧「白龙桥社区服务站」建筑轮廓与标注
    g.appendChild(
      createSvgEl('rect', {
        x: NORTH_GATE.west - 5,
        y: NORTH_GATE.z - 4,
        width: 9,
        height: 8,
        rx: 1.5,
        fill: '#1F5E52',
      }),
    );
    g.appendChild(
      createSvgEl('rect', {
        x: COMMUNITY_SERVICE_STATION.x - COMMUNITY_SERVICE_STATION.width / 2,
        y: COMMUNITY_SERVICE_STATION.z - COMMUNITY_SERVICE_STATION.depth / 2,
        width: COMMUNITY_SERVICE_STATION.width,
        height: COMMUNITY_SERVICE_STATION.depth,
        rx: 2,
        fill: '#1F5E52',
        stroke: '#FCFBF7',
        'stroke-width': 1.2,
      }),
    );
    g.appendChild(
      createMapPillLabel(COMMUNITY_SERVICE_STATION.x + 12, COMMUNITY_SERVICE_STATION.z - 15, '★ 北门 · 社区服务站', {
        bg: '#1F5E52',
        border: '#FCFBF7',
        color: '#FCFBF7',
        fontSize: 8.8,
        fontWeight: 700,
      }),
    );

    // 南门柱墩与标注
    const southGateZ = 602;
    g.appendChild(
      createSvgEl('rect', {
        x: 695,
        y: southGateZ - 4,
        width: 9,
        height: 8,
        rx: 1.5,
        fill: '#1F5E52',
      }),
    );
    g.appendChild(
      createSvgEl('rect', {
        x: 737,
        y: southGateZ - 4,
        width: 9,
        height: 8,
        rx: 1.5,
        fill: '#1F5E52',
      }),
    );
    g.appendChild(
      createMapPillLabel(720.5, southGateZ, '南门', {
        bg: '#1F5E52',
        border: '#16463D',
        color: '#FCFBF7',
        fontSize: 9.8,
        fontWeight: 700,
      }),
    );

    // 421 号「白龙桥社区老茶馆」精致标牌（可点击聚焦）
    const teahouse = this.householdsById.get(421);
    if (teahouse?.spatial) {
      const { outer, inner } = createUprightAnchor(teahouse.spatial.adjustedX, teahouse.spatial.z);
      outer.classList.add('blq-plan2d-service-pin');

      inner.appendChild(
        createSvgEl('line', {
          x1: 0,
          y1: -11.5,
          x2: 0,
          y2: -15.5,
          stroke: '#8C5A34',
          'stroke-width': 1.25,
        }),
      );
      inner.appendChild(
        createSvgEl('circle', {
          cx: 0,
          cy: -11.5,
          r: 2.1,
          fill: '#8C5A34',
          stroke: '#FCFBF7',
          'stroke-width': 0.85,
        }),
      );
      inner.appendChild(
        createSvgEl('rect', {
          x: -50,
          y: -30.5,
          width: 100,
          height: 15.5,
          rx: 7.75,
          fill: '#7A4E2D',
          stroke: '#FCFBF7',
          'stroke-width': 1.15,
        }),
      );
      const t = createSvgEl('text', {
        x: 0,
        y: -22.5,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': 8.4,
        'font-weight': 700,
        fill: '#FCFBF7',
      });
      t.textContent = '🍵 421号 · 社区老茶馆';
      inner.appendChild(t);

      outer.addEventListener('click', (e) => {
        if (this.isDragging) return;
        e.stopPropagation();
        this.callbacks.onSelectHouse(421);
      });
      outer.addEventListener('pointerenter', (e) => {
        if (this.isDragging) return;
        this.callbacks.onHoverHouse(421);
        this.showTooltip(teahouse, e.clientX, e.clientY);
      });
      outer.addEventListener('pointerleave', () => {
        this.callbacks.onHoverHouse(null);
        this.hideTooltip();
      });

      g.appendChild(outer);
    }

    return g;
  }

  private buildTopHud(): {
    topHud: HTMLDivElement;
    compassNeedle: SVGGElement;
    btnNorthUp: HTMLButtonElement;
    btnSouthUp: HTMLButtonElement;
  } {
    const topHud = document.createElement('div');
    topHud.className = 'blq-plan2d-hud-top';

    const compassWrap = document.createElement('div');
    compassWrap.className = 'blq-plan2d-compass';
    compassWrap.title = '指北针（随地图视角实时联动）';

    const cSvg = createSvgEl('svg', {
      viewBox: '0 0 32 32',
      width: 28,
      height: 28,
    });
    cSvg.appendChild(
      createSvgEl('circle', {
        cx: 16,
        cy: 16,
        r: 14,
        fill: '#FCFBF7',
        stroke: '#C8C0AF',
        'stroke-width': 1.1,
      }),
    );

    const needle = createSvgEl('g', {
      transform: 'rotate(0 16 16)',
    });
    // 北针（海棠朱红）
    needle.appendChild(
      createSvgEl('polygon', {
        points: '16,4.5 19,16 16,14 13,16',
        fill: '#C84B31',
      }),
    );
    // 南针（石青灰）
    needle.appendChild(
      createSvgEl('polygon', {
        points: '16,27.5 19,16 16,18 13,16',
        fill: '#8E9E99',
      }),
    );
    needle.appendChild(
      createSvgEl('circle', {
        cx: 16,
        cy: 16,
        r: 2,
        fill: '#FCFBF7',
        stroke: '#263B36',
        'stroke-width': 0.9,
      }),
    );
    cSvg.appendChild(needle);
    compassWrap.appendChild(cSvg);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'blq-plan2d-orient-group';

    const btnNorthUp = document.createElement('button');
    btnNorthUp.type = 'button';
    btnNorthUp.className = 'blq-plan2d-orient-btn is-active';
    btnNorthUp.textContent = '北上航拍 (图1)';
    btnNorthUp.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setOrientationInternal('north-up', true);
    });

    const btnSouthUp = document.createElement('button');
    btnSouthUp.type = 'button';
    btnSouthUp.className = 'blq-plan2d-orient-btn';
    btnSouthUp.textContent = '共治图 · 上南下北 (图2)';
    btnSouthUp.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setOrientationInternal('chart-south-up', true);
    });

    btnGroup.append(btnNorthUp, btnSouthUp);
    topHud.append(compassWrap, btnGroup);

    return { topHud, compassNeedle: needle, btnNorthUp, btnSouthUp };
  }

  private buildBottomHud(): {
    bottomHud: HTMLDivElement;
    scaleBarEl: HTMLDivElement;
    scaleTextEl: HTMLSpanElement;
    zoomTextEl: HTMLSpanElement;
  } {
    const bottomHud = document.createElement('div');
    bottomHud.className = 'blq-plan2d-hud-bottom';

    const scaleBox = document.createElement('div');
    scaleBox.className = 'blq-plan2d-scale';

    const scaleLabel = document.createElement('div');
    scaleLabel.className = 'blq-plan2d-scale-label';
    const scaleTextEl = document.createElement('span');
    scaleTextEl.textContent = '约 50m';
    const zoomTextEl = document.createElement('span');
    zoomTextEl.textContent = '100%';
    scaleLabel.append(scaleTextEl, zoomTextEl);

    const scaleBarEl = document.createElement('div');
    scaleBarEl.className = 'blq-plan2d-scale-bar';
    scaleBarEl.style.width = '64px';

    scaleBox.append(scaleLabel, scaleBarEl);

    const zBtns = document.createElement('div');
    zBtns.className = 'blq-plan2d-zoom-btns';

    const btnOut = document.createElement('button');
    btnOut.type = 'button';
    btnOut.className = 'blq-plan2d-zbtn';
    btnOut.textContent = '−';
    btnOut.title = '缩小视图';
    btnOut.addEventListener('click', (e) => {
      e.stopPropagation();
      this.zoomBy(1 / 1.28);
    });

    const btnIn = document.createElement('button');
    btnIn.type = 'button';
    btnIn.className = 'blq-plan2d-zbtn';
    btnIn.textContent = '+';
    btnIn.title = '放大视图';
    btnIn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.zoomBy(1.28);
    });

    const btnReset = document.createElement('button');
    btnReset.type = 'button';
    btnReset.className = 'blq-plan2d-zbtn';
    btnReset.textContent = '全景';
    btnReset.title = '复位全景视野';
    btnReset.addEventListener('click', (e) => {
      e.stopPropagation();
      this.resetView();
    });

    zBtns.append(btnOut, btnIn, btnReset);
    bottomHud.append(scaleBox, zBtns);

    return { bottomHud, scaleBarEl, scaleTextEl, zoomTextEl };
  }

  private getViewportSize(): { width: number; height: number } {
    const rect = this.stageEl.getBoundingClientRect();
    return {
      width: rect.width || this.stageEl.clientWidth || 0,
      height: rect.height || this.stageEl.clientHeight || 0,
    };
  }

  private computeFitTransform(): { tx: number; ty: number; scale: number } {
    const { width, height } = this.getViewportSize();
    if (width <= 10 || height <= 10) {
      return { tx: 0, ty: 0, scale: 1 };
    }
    const padX = clamp(width * 0.04, 18, 48);
    const padTop = 58;
    const padBottom = 52;
    const availW = Math.max(120, width - padX * 2);
    const availH = Math.max(100, height - padTop - padBottom);
    const scale = Math.min(availW / WORLD_WIDTH, availH / WORLD_DEPTH);
    const tx = (width - WORLD_WIDTH * scale) / 2;
    const ty = padTop + (availH - WORLD_DEPTH * scale) / 2;
    return { tx, ty, scale };
  }

  private worldToRotated(wx: number, wz: number, deg = this.targetRotDeg): { rx: number; rz: number } {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = wx - WORLD_CX;
    const dz = wz - WORLD_CY;
    return {
      rx: WORLD_CX + dx * cos - dz * sin,
      rz: WORLD_CY + dx * sin + dz * cos,
    };
  }

  private applyTransformImmediate(next: { tx: number; ty: number; scale: number }): void {
    this.tx = next.tx;
    this.ty = next.ty;
    this.scale = next.scale;
    this.viewportGroup.setAttribute(
      'transform',
      `translate(${this.tx.toFixed(2)}, ${this.ty.toFixed(2)}) scale(${this.scale.toFixed(4)})`,
    );
    this.updateScaleBar();
  }

  private animateTransformTo(
    target: { tx: number; ty: number; scale: number },
    durationMs = 380,
  ): void {
    if (this.viewAnimFrame !== null) {
      cancelAnimationFrame(this.viewAnimFrame);
      this.viewAnimFrame = null;
    }
    const fromTx = this.tx;
    const fromTy = this.ty;
    const fromScale = this.scale;
    const startTime = performance.now();

    const step = (now: number): void => {
      if (this.disposed) return;
      const t = clamp((now - startTime) / durationMs, 0, 1);
      const k = easeOutCubic(t);
      this.applyTransformImmediate({
        tx: fromTx + (target.tx - fromTx) * k,
        ty: fromTy + (target.ty - fromTy) * k,
        scale: fromScale + (target.scale - fromScale) * k,
      });
      if (t < 1) {
        this.viewAnimFrame = requestAnimationFrame(step);
      } else {
        this.viewAnimFrame = null;
      }
    };
    this.viewAnimFrame = requestAnimationFrame(step);
  }

  private setOrientationInternal(orientation: PlanOrientation, notify: boolean): void {
    const nextTarget = orientation === 'chart-south-up' ? 180 : 0;
    this.btnNorthUp.classList.toggle('is-active', orientation === 'north-up');
    this.btnSouthUp.classList.toggle('is-active', orientation === 'chart-south-up');
    this.state = { ...this.state, planOrientation: orientation };

    if (notify) {
      this.callbacks.onToggleOrientation?.(orientation);
    }

    if (Math.abs(this.targetRotDeg - nextTarget) < 0.01 && Math.abs(this.currentRotDeg - nextTarget) < 0.01) {
      return;
    }

    this.targetRotDeg = nextTarget;
    if (this.rotAnimFrame !== null) {
      cancelAnimationFrame(this.rotAnimFrame);
      this.rotAnimFrame = null;
    }

    const fromDeg = this.currentRotDeg;
    const startTime = performance.now();
    const durationMs = 520;

    // 锁定当前屏幕中心对应的世界坐标点，在 180° 翻转期间围绕注视焦点平稳旋正
    const { width, height } = this.getViewportSize();
    const hasSize = width > 10 && height > 10;
    let anchorWx = WORLD_CX;
    let anchorWz = WORLD_CY;
    if (hasSize && this.scale > 0.001) {
      const rx0 = (width / 2 - this.tx) / this.scale;
      const rz0 = (height / 2 - this.ty) / this.scale;
      const inv = this.worldToRotated(rx0, rz0, -fromDeg);
      anchorWx = inv.rx;
      anchorWz = inv.rz;
    }

    const tick = (now: number): void => {
      if (this.disposed) return;
      const t = clamp((now - startTime) / durationMs, 0, 1);
      const deg = fromDeg + (nextTarget - fromDeg) * easeInOutCubic(t);
      this.currentRotDeg = deg;
      this.svgEl.style.setProperty('--blq-rot', `${deg.toFixed(2)}deg`);
      this.svgEl.style.setProperty('--blq-inv-rot', `${(-deg).toFixed(2)}deg`);
      this.compassNeedle.setAttribute('transform', `rotate(${deg.toFixed(2)} 16 16)`);

      if (hasSize && this.viewAnimFrame === null && !this.isDragging) {
        const curSize = this.getViewportSize();
        const { rx, rz } = this.worldToRotated(anchorWx, anchorWz, deg);
        this.applyTransformImmediate({
          tx: curSize.width / 2 - rx * this.scale,
          ty: curSize.height / 2 - rz * this.scale,
          scale: this.scale,
        });
      }

      if (t < 1) {
        this.rotAnimFrame = requestAnimationFrame(tick);
      } else {
        this.rotAnimFrame = null;
      }
    };

    this.rotAnimFrame = requestAnimationFrame(tick);
  }

  private updateScaleBar(): void {
    // 约 1.65 世界坐标单位 ≈ 1 米（1280 单位宽 ≈ 775m 社区东西向跨度）
    const worldUnitsPerMeter = 1.65;
    const pxPerMeter = this.scale * worldUnitsPerMeter;
    if (pxPerMeter <= 0.001) return;

    const niceMeters = [10, 20, 50, 100, 200];
    let picked = 50;
    for (const m of niceMeters) {
      const px = m * pxPerMeter;
      if (px >= 42 && px <= 96) {
        picked = m;
        break;
      }
      if (px < 42) picked = m;
    }
    const barPx = clamp(picked * pxPerMeter, 36, 98);
    this.scaleBarEl.style.width = `${barPx.toFixed(0)}px`;
    this.scaleTextEl.textContent = `${picked}m`;

    const fit = this.computeFitTransform();
    const pct = fit.scale > 0 ? Math.round((this.scale / fit.scale) * 100) : 100;
    this.zoomTextEl.textContent = `${pct}%`;
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.viewAnimFrame !== null) {
      cancelAnimationFrame(this.viewAnimFrame);
      this.viewAnimFrame = null;
    }
    const rect = this.svgEl.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const fit = this.computeFitTransform();
    const minScale = Math.max(0.28, fit.scale * 0.65);
    const maxScale = Math.max(4.5, fit.scale * 7.5);

    const zoomFactor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const nextScale = clamp(this.scale * zoomFactor, minScale, maxScale);

    const worldRx = (mx - this.tx) / this.scale;
    const worldRz = (my - this.ty) / this.scale;

    this.applyTransformImmediate({
      tx: mx - worldRx * nextScale,
      ty: my - worldRz * nextScale,
      scale: nextScale,
    });
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (this.viewAnimFrame !== null) {
      cancelAnimationFrame(this.viewAnimFrame);
      this.viewAnimFrame = null;
    }

    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const rect = this.svgEl.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      this.pinchStartDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      this.pinchStartScale = this.scale;
      this.pinchWorldCenterX = (midX - this.tx) / this.scale;
      this.pinchWorldCenterY = (midY - this.ty) / this.scale;
      this.isPinching = true;
      this.isDragging = true;
      this.hideTooltip();
      return;
    }

    if (this.activePointers.size === 1) {
      this.isPointerDown = true;
      this.isDragging = false;
      this.isPinching = false;
      this.activePointerId = e.pointerId;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.dragOriginTx = this.tx;
      this.dragOriginTy = this.ty;
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (this.isPinching && this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const rect = this.svgEl.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const fit = this.computeFitTransform();
      const minScale = Math.max(0.28, fit.scale * 0.65);
      const maxScale = Math.max(4.5, fit.scale * 7.5);
      const nextScale = clamp(this.pinchStartScale * (curDist / this.pinchStartDist), minScale, maxScale);
      this.applyTransformImmediate({
        tx: midX - this.pinchWorldCenterX * nextScale,
        ty: midY - this.pinchWorldCenterY * nextScale,
        scale: nextScale,
      });
      return;
    }

    if (!this.isPointerDown || e.pointerId !== this.activePointerId) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;

    if (!this.isDragging && Math.hypot(dx, dy) > 4.5) {
      this.isDragging = true;
      this.svgEl.classList.add('is-panning');
      this.hideTooltip();
    }

    if (this.isDragging) {
      this.applyTransformImmediate({
        tx: this.dragOriginTx + dx,
        ty: this.dragOriginTy + dy,
        scale: this.scale,
      });
    }
  }

  private onPointerUp(e: PointerEvent): void {
    this.activePointers.delete(e.pointerId);

    if (this.isPinching) {
      if (this.activePointers.size < 2) {
        this.isPinching = false;
        const remaining = Array.from(this.activePointers.entries())[0];
        if (remaining) {
          this.activePointerId = remaining[0];
          this.dragStartX = remaining[1].x;
          this.dragStartY = remaining[1].y;
          this.dragOriginTx = this.tx;
          this.dragOriginTy = this.ty;
          this.isPointerDown = true;
        } else {
          this.isPointerDown = false;
          this.activePointerId = null;
          this.svgEl.classList.remove('is-panning');
          window.setTimeout(() => {
            this.isDragging = false;
          }, 0);
        }
      }
      return;
    }

    if (!this.isPointerDown || e.pointerId !== this.activePointerId) return;
    const wasDragging = this.isDragging;
    this.isPointerDown = false;
    this.activePointerId = null;
    this.svgEl.classList.remove('is-panning');

    // 点击空白处清除当前选房
    if (!wasDragging) {
      const target = e.target as Element | null;
      const inHouse = target?.closest('.blq-plan2d-house, .blq-plan2d-service-pin');
      if (!inHouse && target?.closest('.blq-plan2d-svg')) {
        this.callbacks.onSelectHouse(null);
      }
    }

    // 下一事件周期再重置 isDragging，防止拖拽释放误触发 click
    window.setTimeout(() => {
      this.isDragging = false;
    }, 0);
  }

  private onDoubleClick(e: MouseEvent): void {
    const target = e.target as Element | null;
    if (target?.closest('.blq-plan2d-house, .blq-plan2d-service-pin')) return;
    this.resetView();
  }

  private showTooltip(h: HouseholdRecord, clientX: number, clientY: number): void {
    const vMeta = h.village ? VILLAGES[h.village] : undefined;
    const formattedNames =
      h.names.length > 0
        ? h.names.map((n) => formatPersonName(n, this.state.privacyMasked)).join('、')
        : '登记实住户';

    const tagPills = h.tags
      .map((t) => {
        const meta = SPECIAL_TAGS[t];
        return `<span class="blq-plan2d-tt-tag" style="background:${meta.softBg};color:${meta.color}">${meta.symbol} ${meta.label}</span>`;
      })
      .join('');

    const extras: string[] = [];
    if (h.isTeaHouse) extras.push('🍵 白龙桥社区老茶馆');
    if (h.workshop) extras.push(`⚙ ${h.workshop}`);

    this.tooltipEl.innerHTML = `
      <div class="blq-plan2d-tt-head">
        <span class="blq-plan2d-tt-id">${h.id} 号</span>
        ${
          vMeta
            ? `<span class="blq-plan2d-tt-vbadge" style="background:${vMeta.badgeBg};color:${vMeta.badgeText}">${vMeta.name}</span>`
            : ''
        }
      </div>
      <div class="blq-plan2d-tt-meta">${ZONE_NAMES[h.zone]} · 第 ${h.row} 排 · 网格员 ${h.pioneerName}</div>
      <div class="blq-plan2d-tt-names">${formattedNames}</div>
      ${tagPills ? `<div class="blq-plan2d-tt-tags">${tagPills}</div>` : ''}
      ${extras.length ? `<div class="blq-plan2d-tt-extra">${extras.join(' · ')}</div>` : ''}
    `;

    this.positionTooltip(clientX, clientY);
    this.tooltipEl.classList.add('is-visible');
  }

  private positionTooltip(clientX: number, clientY: number): void {
    const stageRect = this.stageEl.getBoundingClientRect();
    const relX = clientX - stageRect.left;
    const relY = clientY - stageRect.top;
    const ttW = this.tooltipEl.offsetWidth || 210;
    const ttH = this.tooltipEl.offsetHeight || 100;

    let left = relX + 16;
    let top = relY - ttH / 2;
    if (left + ttW > stageRect.width - 12) {
      left = relX - ttW - 16;
    }
    left = clamp(left, 10, Math.max(10, stageRect.width - ttW - 10));
    top = clamp(top, 10, Math.max(10, stageRect.height - ttH - 10));

    this.tooltipEl.style.left = `${left.toFixed(0)}px`;
    this.tooltipEl.style.top = `${top.toFixed(0)}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl.classList.remove('is-visible');
  }

  private renderHouseStyles(): void {
    const state = this.state;

    // 灯光氛围（严格保持宣纸暖亮底，黄昏仅微添暖秋韵）
    this.stageEl.classList.toggle('is-dusk', state.lighting === 'dusk');

    // 片区虚线聚焦框
    this.zoneHighlightLayer.innerHTML = '';
    if (state.selectedZone !== -1) {
      const zoneBoxes: Record<ZoneId, [number, number, number, number]> = {
        0: [737, 98, 444, 482],
        1: [454, 98, 250, 480],
        2: [90, 96, 365, 480],
      };
      const [zx, zz, zw, zd] = zoneBoxes[state.selectedZone];
      this.zoneHighlightLayer.appendChild(
        createSvgEl('rect', {
          x: zx,
          y: zz,
          width: zw,
          height: zd,
          rx: 10,
          fill: 'rgba(31, 94, 82, 0.04)',
          stroke: '#1F5E52',
          'stroke-width': 1.8,
          'stroke-dasharray': '7 5',
        }),
      );
    }

    // 更新 356 栋房屋着色、白模衬托与屋块内符号
    for (const [id, ref] of this.houseNodes) {
      const vis = resolveHouseVisual(ref.record, state);
      const isHovered = state.hoveredHouseId === id;

      ref.group.classList.toggle('is-dimmed', vis.dimmed);
      ref.rect.setAttribute('fill', vis.fill);
      ref.rect.setAttribute('stroke', vis.stroke);
      ref.rect.setAttribute('opacity', vis.dimmed ? '0.82' : '1');
      ref.slopeShade.setAttribute('opacity', vis.dimmed ? '0.25' : '1');
      ref.ridgeLine.setAttribute('opacity', vis.dimmed ? '0.2' : '1');

      ref.idText.setAttribute('fill', vis.textColor);
      ref.symText.setAttribute('fill', vis.textColor);
      ref.symText.textContent = vis.symbols;

      // 有符号时门牌微下移，无符号时严格居中
      if (vis.symbols) {
        ref.idText.setAttribute('y', '4.8');
        ref.symText.setAttribute('y', '-4.6');
      } else {
        ref.idText.setAttribute('y', '0.4');
      }

      // 海棠先锋本户在网格专题加金环
      ref.pioneerRing.setAttribute(
        'opacity',
        !vis.dimmed && state.theme === 'grid' && vis.isPioneerHome ? '1' : '0',
      );

      // 外部联动悬停描边
      ref.hoverOutline.style.opacity = isHovered ? '1' : '';
    }

    // 选中房屋海棠红脉冲高亮环
    this.selectionOverlayGroup.innerHTML = '';
    if (state.selectedHouseId !== null) {
      const sel = this.householdsById.get(state.selectedHouseId);
      if (sel?.spatial) {
        const b = sel.spatial;
        const w = b.alleyWidth;
        const d = HOUSE_DEPTH;
        const left = b.adjustedX - w / 2;
        const top = b.z - d / 2;

        this.selectionOverlayGroup.appendChild(
          createSvgEl('rect', {
            x: (left - 3).toFixed(2),
            y: (top - 3).toFixed(2),
            width: (w + 6).toFixed(2),
            height: (d + 6).toFixed(2),
            rx: 4.5,
            fill: 'none',
            stroke: '#C84B31',
            'stroke-width': 2.2,
            class: 'blq-plan2d-sel-pulse',
          }),
        );
        this.selectionOverlayGroup.appendChild(
          createSvgEl('rect', {
            x: (left - 2.2).toFixed(2),
            y: (top - 2.2).toFixed(2),
            width: (w + 4.4).toFixed(2),
            height: (d + 4.4).toFixed(2),
            rx: 3.6,
            fill: 'none',
            stroke: '#C84B31',
            'stroke-width': 2.2,
          }),
        );
        this.selectionOverlayGroup.appendChild(
          createSvgEl('rect', {
            x: (left - 0.8).toFixed(2),
            y: (top - 0.8).toFixed(2),
            width: (w + 1.6).toFixed(2),
            height: (d + 1.6).toFixed(2),
            rx: 2.6,
            fill: 'none',
            stroke: '#FCFBF7',
            'stroke-width': 1.1,
          }),
        );
      }
    }
  }

  public update(state: DashboardFilterState): void {
    const orientationChanged = state.planOrientation !== this.state.planOrientation;
    this.state = { ...state };
    if (orientationChanged) {
      this.setOrientationInternal(state.planOrientation, false);
    }
    this.renderHouseStyles();
  }

  public focusHouse(id: number): void {
    const h = this.householdsById.get(id);
    if (!h?.spatial) return;
    const { width, height } = this.getViewportSize();
    if (width <= 10 || height <= 10) return;

    const { rx, rz } = this.worldToRotated(h.spatial.adjustedX, h.spatial.z);
    const fit = this.computeFitTransform();
    const targetScale = clamp(fit.scale * 3.1, 1.35, 3.6);
    const targetTx = width / 2 - rx * targetScale;
    const targetTy = height / 2 - rz * targetScale;
    this.animateTransformTo({ tx: targetTx, ty: targetTy, scale: targetScale }, 420);
  }

  public focusZone(zone: ZoneId): void {
    const inZone = this.spatialHouseholds.filter((h) => h.zone === zone && h.spatial);
    if (inZone.length === 0) return;
    const { width, height } = this.getViewportSize();
    if (width <= 10 || height <= 10) return;

    let minRx = Infinity;
    let maxRx = -Infinity;
    let minRz = Infinity;
    let maxRz = -Infinity;

    for (const h of inZone) {
      const b = h.spatial!;
      const { rx, rz } = this.worldToRotated(b.adjustedX, b.z);
      minRx = Math.min(minRx, rx - b.alleyWidth / 2);
      maxRx = Math.max(maxRx, rx + b.alleyWidth / 2);
      minRz = Math.min(minRz, rz - HOUSE_DEPTH / 2);
      maxRz = Math.max(maxRz, rz + HOUSE_DEPTH / 2);
    }

    const margin = 46;
    const boxW = Math.max(80, maxRx - minRx + margin * 2);
    const boxH = Math.max(80, maxRz - minRz + margin * 2);
    const cx = (minRx + maxRx) / 2;
    const cy = (minRz + maxRz) / 2;

    const availW = Math.max(120, width - 48);
    const availH = Math.max(100, height - 110);
    const targetScale = clamp(Math.min(availW / boxW, availH / boxH), 0.5, 3.5);
    const targetTx = width / 2 - cx * targetScale;
    const targetTy = height / 2 - cy * targetScale;

    this.animateTransformTo({ tx: targetTx, ty: targetTy, scale: targetScale }, 460);
  }

  public resetView(): void {
    const target = this.computeFitTransform();
    this.lastFitScale = target.scale;
    this.hasFittedOnce = true;
    this.animateTransformTo(target, 380);
  }

  public zoomBy(factor: number): void {
    const { width, height } = this.getViewportSize();
    if (width <= 10 || height <= 10) return;

    const fit = this.computeFitTransform();
    const minScale = Math.max(0.28, fit.scale * 0.65);
    const maxScale = Math.max(4.5, fit.scale * 7.5);
    const nextScale = clamp(this.scale * factor, minScale, maxScale);

    const cx = width / 2;
    const cy = height / 2;
    const worldRx = (cx - this.tx) / this.scale;
    const worldRz = (cy - this.ty) / this.scale;

    this.animateTransformTo(
      {
        tx: cx - worldRx * nextScale,
        ty: cy - worldRz * nextScale,
        scale: nextScale,
      },
      220,
    );
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.stageEl.style.opacity = visible ? '1' : '0';
    this.stageEl.style.visibility = visible ? 'visible' : 'hidden';
    this.stageEl.style.pointerEvents = visible ? 'auto' : 'none';
    this.stageEl.setAttribute('aria-hidden', visible ? 'false' : 'true');
    if (!visible) {
      this.hideTooltip();
      return;
    }
    requestAnimationFrame(() => {
      if (this.disposed || !this.visible) return;
      const { width, height } = this.getViewportSize();
      if (width > 10 && height > 10) {
        const nextFit = this.computeFitTransform();
        if (!this.hasFittedOnce) {
          this.lastFitScale = nextFit.scale;
          this.applyTransformImmediate(nextFit);
          this.hasFittedOnce = true;
        } else {
          this.lastFitScale = nextFit.scale;
          this.updateScaleBar();
        }
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rotAnimFrame !== null) cancelAnimationFrame(this.rotAnimFrame);
    if (this.viewAnimFrame !== null) cancelAnimationFrame(this.viewAnimFrame);
    this.resizeObserver?.disconnect();
    this.svgEl.removeEventListener('wheel', this.handleWheelBound);
    this.svgEl.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    window.removeEventListener('pointercancel', this.handlePointerUpBound);
    this.svgEl.removeEventListener('dblclick', this.handleDblClickBound);
    this.container.innerHTML = '';
  }
}

/**
 * 右下角素雅 2D 规划微缩导览图
 * 实时同步 356 户专题着色、选中高亮与 3D 沙盘相机注视点/朝向扇形，点击任意处驱动飞镜跳转
 */
export class MiniRadarMap {
  private readonly container: HTMLElement;
  private readonly onClickPoint: (x: number, z: number, houseId?: number) => void;
  private readonly householdsById = new Map<number, HouseholdRecord>();
  private readonly spatialHouseholds: HouseholdRecord[];
  private readonly houseRects = new Map<number, SVGRectElement>();

  private readonly svgEl: SVGSVGElement;
  private readonly cameraGroup: SVGGElement;
  private readonly cameraConePath: SVGPathElement;
  private readonly selectedMarkerGroup: SVGGElement;
  private readonly rippleLayer: SVGGElement;
  private readonly captionEl: HTMLDivElement;

  private state: DashboardFilterState = defaultState();

  constructor(
    container: HTMLElement,
    households: HouseholdRecord[],
    onClickPoint: (x: number, z: number, houseId?: number) => void,
  ) {
    ensurePlan2DStyles();
    this.container = container;
    this.onClickPoint = onClickPoint;
    this.spatialHouseholds = households.filter((h) => h.occupied && Boolean(h.spatial));
    for (const h of households) {
      this.householdsById.set(h.id, h);
    }

    this.container.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'blq-radar-root';

    this.svgEl = createSvgEl('svg', {
      class: 'blq-radar-svg',
      viewBox: `0 0 ${WORLD_WIDTH} ${WORLD_DEPTH}`,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': '城南花苑南区微缩导览图，点击飞镜跳转',
    });

    // 渐变定义（相机朝向视锥）
    const defs = createSvgEl('defs');
    const coneGrad = createSvgEl('radialGradient', {
      id: 'blq-radar-cone-grad',
      cx: '50%',
      cy: '100%',
      r: '100%',
    });
    coneGrad.appendChild(
      createSvgEl('stop', { offset: '0%', 'stop-color': '#1F5E52', 'stop-opacity': 0.34 }),
    );
    coneGrad.appendChild(
      createSvgEl('stop', { offset: '100%', 'stop-color': '#1F5E52', 'stop-opacity': 0.03 }),
    );
    defs.appendChild(coneGrad);
    this.svgEl.appendChild(defs);

    // 规划底图：纸底、河道、道路、绿带
    this.svgEl.appendChild(
      createSvgEl('rect', {
        x: 0,
        y: 0,
        width: WORLD_WIDTH,
        height: WORLD_DEPTH,
        fill: '#F6F3EB',
      }),
    );
    // 东侧河道
    this.svgEl.appendChild(
      createSvgEl('rect', {
        x: 1208,
        y: 0,
        width: 72,
        height: WORLD_DEPTH,
        fill: '#ABD2D8',
      }),
    );
    // 主要路网（北侧、西侧、南侧、扬中路、社区辅路）
    const roads = createSvgEl('g', { fill: '#E3DED2' });
    roads.appendChild(createSvgEl('rect', { x: 0, y: 16, width: WORLD_WIDTH, height: 50 }));
    roads.appendChild(createSvgEl('rect', { x: 14, y: 0, width: 44, height: WORLD_DEPTH }));
    roads.appendChild(createSvgEl('rect', { x: 0, y: 616, width: WORLD_WIDTH, height: 30 }));
    roads.appendChild(createSvgEl('rect', { x: 700, y: 64, width: 41, height: 554 }));
    roads.appendChild(createSvgEl('polygon', { points: '453,66 466,66 456,616 441,616' }));
    this.svgEl.appendChild(roads);

    // 绿地微缩斑块
    const greens = createSvgEl('g', { fill: '#CDE0C7', opacity: 0.9 });
    for (const [x, z, w, d] of GREEN_ZONES) {
      greens.appendChild(createSvgEl('rect', { x, y: z, width: w, height: d, rx: 3 }));
    }
    this.svgEl.appendChild(greens);

    // 356 户微缩屋块
    const housesGroup = createSvgEl('g');
    for (const h of this.spatialHouseholds) {
      const b = h.spatial!;
      const rect = createSvgEl('rect', {
        x: (b.adjustedX - b.alleyWidth / 2).toFixed(1),
        y: (b.z - HOUSE_DEPTH / 2).toFixed(1),
        width: b.alleyWidth.toFixed(1),
        height: HOUSE_DEPTH.toFixed(1),
        rx: 2,
        fill: '#76868C',
        class: 'blq-radar-house',
        'data-house-id': h.id,
      });
      housesGroup.appendChild(rect);
      this.houseRects.set(h.id, rect);
    }
    this.svgEl.appendChild(housesGroup);

    // 素雅微缩地标字标（扬中路、东侧河道、320 党群星标）
    const radarLabels = createSvgEl('g', { 'pointer-events': 'none' });
    const yzChars = ['扬', '中', '路'];
    yzChars.forEach((ch, i) => {
      const t = createSvgEl('text', {
        x: 720.5,
        y: 285 + i * 52,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': 32,
        'font-weight': 700,
        fill: '#5D706B',
        opacity: 0.72,
      });
      t.textContent = ch;
      radarLabels.appendChild(t);
    });
    const riverChars = ['河', '道'];
    riverChars.forEach((ch, i) => {
      const t = createSvgEl('text', {
        x: 1244,
        y: 300 + i * 58,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': 30,
        'font-weight': 700,
        fill: '#236673',
        opacity: 0.72,
      });
      t.textContent = ch;
      radarLabels.appendChild(t);
    });
    // 北门社区服务站星标 & 421号社区老茶馆微缩点标
    radarLabels.appendChild(
      createSvgEl('circle', {
        cx: COMMUNITY_SERVICE_STATION.x.toFixed(1),
        cy: COMMUNITY_SERVICE_STATION.z.toFixed(1),
        r: 9,
        fill: '#1F5E52',
        stroke: '#FCFBF7',
        'stroke-width': 2.5,
        opacity: 0.94,
      }),
    );
    const thMini = this.householdsById.get(421);
    if (thMini?.spatial) {
      radarLabels.appendChild(
        createSvgEl('circle', {
          cx: thMini.spatial.adjustedX.toFixed(1),
          cy: thMini.spatial.z.toFixed(1),
          r: 8.5,
          fill: '#8C5A34',
          stroke: '#FCFBF7',
          'stroke-width': 2.5,
          opacity: 0.92,
        }),
      );
    }
    this.svgEl.appendChild(radarLabels);

    // 3D 相机注视点与朝向扇形层
    this.cameraGroup = createSvgEl('g', {
      transform: `translate(${WORLD_CX}, ${WORLD_CY}) rotate(0)`,
      'pointer-events': 'none',
    });
    this.cameraConePath = createSvgEl('path', {
      d: this.buildConePath(120),
      fill: 'url(#blq-radar-cone-grad)',
      stroke: '#1F5E52',
      'stroke-opacity': 0.35,
      'stroke-width': 2.5,
    });
    this.cameraGroup.appendChild(this.cameraConePath);
    this.cameraGroup.appendChild(
      createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: 18,
        fill: 'none',
        stroke: '#1F5E52',
        'stroke-width': 3,
        'stroke-dasharray': '7 6',
        opacity: 0.72,
      }),
    );
    this.cameraGroup.appendChild(
      createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: 9,
        fill: '#1F5E52',
        stroke: '#FCFBF7',
        'stroke-width': 3.5,
      }),
    );
    this.svgEl.appendChild(this.cameraGroup);

    // 当前选中房屋的海棠红高亮圆点
    this.selectedMarkerGroup = createSvgEl('g', { 'pointer-events': 'none' });
    this.svgEl.appendChild(this.selectedMarkerGroup);

    // 点击飞镜水波纹反馈层
    this.rippleLayer = createSvgEl('g', { 'pointer-events': 'none' });
    this.svgEl.appendChild(this.rippleLayer);

    // 角标指南针与交互提示
    const northBadge = document.createElement('div');
    northBadge.className = 'blq-radar-north';
    northBadge.textContent = '北';

    this.captionEl = document.createElement('div');
    this.captionEl.className = 'blq-radar-caption';
    this.captionEl.textContent = '点击微缩图飞镜定位';

    root.append(this.svgEl, northBadge, this.captionEl);
    this.container.appendChild(root);

    // 点击与悬停事件
    this.svgEl.addEventListener('click', (e) => {
      const pt = this.clientToWorld(e.clientX, e.clientY);
      if (!pt) return;
      const hitHouse = this.findNearestHouse(pt.x, pt.z, 22);
      const targetX = hitHouse?.spatial ? hitHouse.spatial.adjustedX : pt.x;
      const targetZ = hitHouse?.spatial ? hitHouse.spatial.z : pt.z;
      this.spawnClickRipple(targetX, targetZ);
      this.onClickPoint(targetX, targetZ, hitHouse?.id);
    });

    this.svgEl.addEventListener('pointermove', (e) => {
      const pt = this.clientToWorld(e.clientX, e.clientY);
      if (!pt) return;
      const hitHouse = this.findNearestHouse(pt.x, pt.z, 20);
      if (hitHouse) {
        this.captionEl.textContent = `${hitHouse.id}号 · ${ZONE_NAMES[hitHouse.zone]}第${hitHouse.row}排`;
      } else if (pt.x >= 1205) {
        this.captionEl.textContent = '长安中心河 · 点击飞镜';
      } else if (pt.x >= 696 && pt.x <= 745) {
        this.captionEl.textContent = '扬中路 · 点击飞镜';
      } else if (pt.z <= 65) {
        this.captionEl.textContent = '芦荡路 · 点击飞镜';
      } else if (pt.z >= 610) {
        this.captionEl.textContent = '益和路 · 点击飞镜';
      } else if (pt.x <= 60) {
        this.captionEl.textContent = '花园路 · 点击飞镜';
      } else {
        this.captionEl.textContent = '点击微缩图飞镜定位';
      }
    });

    this.svgEl.addEventListener('pointerleave', () => {
      this.captionEl.textContent = '点击微缩图飞镜定位';
    });

    this.renderHouseStates();
  }

  private buildConePath(radius: number): string {
    const r = clamp(radius, 64, 210);
    const halfAngle = (32 * Math.PI) / 180;
    const x1 = -Math.sin(halfAngle) * r;
    const y1 = -Math.cos(halfAngle) * r;
    const x2 = Math.sin(halfAngle) * r;
    const y2 = -Math.cos(halfAngle) * r;
    return `M 0 0 L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
  }

  private clientToWorld(clientX: number, clientY: number): { x: number; z: number } | null {
    const ctm = this.svgEl.getScreenCTM();
    if (!ctm) return null;
    const pt = this.svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const local = pt.matrixTransform(ctm.inverse());
    return {
      x: clamp(local.x, 0, WORLD_WIDTH),
      z: clamp(local.y, 0, WORLD_DEPTH),
    };
  }

  private findNearestHouse(wx: number, wz: number, maxDist: number): HouseholdRecord | undefined {
    let best: HouseholdRecord | undefined;
    let bestDistSq = maxDist * maxDist;
    for (const h of this.spatialHouseholds) {
      const b = h.spatial!;
      const dx = wx - b.adjustedX;
      const dz = wz - b.z;
      // 优先精确落入屋块矩形内
      if (Math.abs(dx) <= b.alleyWidth / 2 + 2 && Math.abs(dz) <= HOUSE_DEPTH / 2 + 2) {
        return h;
      }
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = h;
      }
    }
    return best;
  }

  private spawnClickRipple(x: number, z: number): void {
    const ring = createSvgEl('circle', {
      cx: x.toFixed(1),
      cy: z.toFixed(1),
      r: 8,
      fill: 'none',
      stroke: '#1F5E52',
      'stroke-width': 4,
      class: 'blq-radar-click-ripple',
    });
    this.rippleLayer.appendChild(ring);
    window.setTimeout(() => {
      ring.remove();
    }, 680);
  }

  private renderHouseStates(): void {
    const state = this.state;
    for (const [id, rect] of this.houseRects) {
      const h = this.householdsById.get(id);
      if (!h) continue;
      const vis = resolveHouseVisual(h, state);
      rect.setAttribute('fill', vis.fill);
      rect.setAttribute('opacity', vis.dimmed ? '0.68' : '1');
    }

    this.selectedMarkerGroup.innerHTML = '';

    // 悬停提示微环
    if (state.hoveredHouseId !== null && state.hoveredHouseId !== state.selectedHouseId) {
      const hov = this.householdsById.get(state.hoveredHouseId);
      if (hov?.spatial) {
        this.selectedMarkerGroup.appendChild(
          createSvgEl('circle', {
            cx: hov.spatial.adjustedX.toFixed(1),
            cy: hov.spatial.z.toFixed(1),
            r: 18,
            fill: 'none',
            stroke: '#1F5E52',
            'stroke-width': 4,
            opacity: 0.75,
          }),
        );
      }
    }

    // 当前选中房屋海棠朱红高亮圆点
    if (state.selectedHouseId !== null) {
      const sel = this.householdsById.get(state.selectedHouseId);
      if (sel?.spatial) {
        const sx = sel.spatial.adjustedX.toFixed(1);
        const sz = sel.spatial.z.toFixed(1);
        this.selectedMarkerGroup.appendChild(
          createSvgEl('circle', {
            cx: sx,
            cy: sz,
            r: 26,
            fill: 'rgba(200, 75, 49, 0.2)',
            stroke: '#C84B31',
            'stroke-width': 3.5,
          }),
        );
        this.selectedMarkerGroup.appendChild(
          createSvgEl('circle', {
            cx: sx,
            cy: sz,
            r: 11,
            fill: '#C84B31',
            stroke: '#FCFBF7',
            'stroke-width': 3.5,
          }),
        );
      }
    }
  }

  public update(state: DashboardFilterState): void {
    this.state = { ...state };
    this.renderHouseStates();
  }

  public updateCameraIndicator(cam: {
    x: number;
    z: number;
    yaw: number;
    scale: number;
  }): void {
    const cx = Number.isFinite(cam.x) ? clamp(cam.x, 16, WORLD_WIDTH - 16) : WORLD_CX;
    const cz = Number.isFinite(cam.z) ? clamp(cam.z, 16, WORLD_DEPTH - 16) : WORLD_CY;
    const yawDeg = Number.isFinite(cam.yaw) ? (cam.yaw * 180) / Math.PI : 0;

    // 兼容比例系数 (0.3..4) 或直接半径 (>20) 两种尺度传入
    let coneRadius = 115;
    if (Number.isFinite(cam.scale) && cam.scale > 0) {
      coneRadius = cam.scale > 12 ? cam.scale : 115 * cam.scale;
    }

    this.cameraConePath.setAttribute('d', this.buildConePath(coneRadius));
    this.cameraGroup.setAttribute(
      'transform',
      `translate(${cx.toFixed(1)}, ${cz.toFixed(1)}) rotate(${yawDeg.toFixed(1)})`,
    );
  }
}
