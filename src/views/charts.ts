import { VILLAGES, VILLAGE_ORDER } from '../data/metadata';
import type { GovernanceAnalytics, RowDensityPoint, ZoneSummary } from '../data/analytics';
import type { VillageKey, ZoneId } from '../data/types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STYLE_ID = 'blq-charts-style';

const ZONE_PALETTE: Record<ZoneId, { main: string; soft: string; border: string; text: string }> = {
  0: { main: '#1F5E52', soft: '#E8F2EF', border: '#9CC1B7', text: '#16463D' }, // 东片 · 黛青绿
  1: { main: '#2E7D8C', soft: '#E6F3F6', border: '#9EC8D1', text: '#1E5B67' }, // 中片 · 青瓷水蓝
  2: { main: '#D4882A', soft: '#FBF2E3', border: '#E4C08A', text: '#8C5613' }, // 西片 · 麦穗暖金
};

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

function formatPercent(ratio: number, digits = 1): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return '0.0%';
  return `${(ratio * 100).toFixed(digits)}%`;
}

function ensureChartStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.blq-vdonut-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  font-family: 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif;
  color: #263B36;
  user-select: none;
}

.blq-vdonut-svg-box {
  position: relative;
  flex: 0 0 126px;
  width: 126px;
  height: 126px;
  margin: 0 auto;
}

.blq-vdonut-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
  display: block;
}

.blq-vdonut-slice {
  cursor: pointer;
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease, filter 220ms ease;
  transform-box: view-box;
  transform-origin: 78px 78px;
}

.blq-vdonut-slice.is-dimmed {
  opacity: 0.3;
}

.blq-vdonut-slice.is-active,
.blq-vdonut-slice.is-hovered {
  filter: drop-shadow(0 3px 6px rgba(38, 59, 54, 0.2));
}

.blq-vdonut-center-hit {
  cursor: default;
  transition: fill 180ms ease;
}

.blq-vdonut-center-hit.is-clickable {
  cursor: pointer;
}

.blq-vdonut-center-hit.is-clickable:hover {
  fill: #F5F1E6;
}

.blq-vdonut-num {
  font-family: 'Songti SC', 'Noto Serif SC', Georgia, serif;
  font-size: 25px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  transition: fill 180ms ease;
}

.blq-vdonut-sub {
  font-size: 10.5px;
  font-weight: 600;
  fill: #5D706B;
}

.blq-vdonut-hint {
  font-size: 8.8px;
  fill: #889892;
}

.blq-vdonut-legend {
  flex: 1 1 124px;
  min-width: 118px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.blq-vdonut-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  padding: 3px 6px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: rgba(248, 245, 238, 0.65);
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease, opacity 180ms ease, transform 180ms ease;
}

.blq-vdonut-row:hover {
  background: #F4EFE3;
  border-color: #DCD4C3;
  transform: translateX(2px);
}

.blq-vdonut-row.is-dimmed {
  opacity: 0.45;
}

.blq-vdonut-row.is-active {
  font-weight: 600;
  transform: translateX(2px);
}

.blq-vdonut-row-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.blq-vdonut-dot {
  width: 8px;
  height: 8px;
  border-radius: 2.5px;
  flex: 0 0 auto;
  box-shadow: inset 0 0 0 1px rgba(38, 59, 54, 0.14);
}

.blq-vdonut-name {
  font-size: 12px;
  color: #263B36;
  white-space: nowrap;
}

.blq-vdonut-row-right {
  display: flex;
  align-items: baseline;
  gap: 5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.blq-vdonut-count {
  font-size: 12px;
  font-weight: 700;
  color: #263B36;
}

.blq-vdonut-share {
  font-size: 10.5px;
  color: #5D706B;
  min-width: 34px;
  text-align: right;
}

/* ===== Zone & Row Chart ===== */
.blq-zrow-root {
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-family: 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif;
  color: #263B36;
  user-select: none;
}

.blq-zrow-zones {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.blq-zrow-zone-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 4px 7px;
  border-radius: 7px;
  border: 1px solid #E5DFD2;
  background: #FCFBF7;
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease, opacity 180ms ease, box-shadow 180ms ease;
}

.blq-zrow-zone-card:hover {
  background: #F7F4EC;
  border-color: #CFC7B7;
}

.blq-zrow-zone-card.is-dimmed {
  opacity: 0.46;
}

.blq-zrow-zone-card.is-active {
  box-shadow: 0 2px 8px rgba(31, 94, 82, 0.1);
}

.blq-zrow-zone-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.blq-zrow-zone-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #263B36;
}

.blq-zrow-zone-swatch {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  flex: 0 0 auto;
}

.blq-zrow-zone-tag {
  font-size: 9.5px;
  padding: 0 5px;
  border-radius: 99px;
  font-weight: 600;
  line-height: 15px;
}

.blq-zrow-zone-nums {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}

.blq-zrow-zone-occ {
  font-size: 12.5px;
  font-weight: 700;
  color: #263B36;
}

.blq-zrow-zone-vac {
  font-size: 10.5px;
  color: #7D8D87;
}

.blq-zrow-zone-rate {
  font-size: 10.5px;
  font-weight: 600;
  padding: 0 5px;
  border-radius: 4px;
  line-height: 16px;
}

.blq-zrow-bar-outer {
  position: relative;
  height: 6px;
  width: 100%;
  border-radius: 3px;
  background: #F2EEE4;
  overflow: hidden;
}

.blq-zrow-bar-total {
  position: relative;
  height: 100%;
  border-radius: 4px;
  background-image: repeating-linear-gradient(
    -45deg,
    #E4DEC9,
    #E4DEC9 2.5px,
    #F1EDE2 2.5px,
    #F1EDE2 5.5px
  );
  overflow: hidden;
  transition: width 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.blq-zrow-bar-fill {
  height: 100%;
  border-radius: 4px;
  transition: width 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.blq-zrow-lower {
  position: relative;
  padding: 7px 6px 4px;
  border-radius: 8px;
  border: 1px solid #E8E2D5;
  background: #FCFBF7;
}

.blq-zrow-lower-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 4px;
  padding: 0 2px;
}

.blq-zrow-lower-title {
  font-size: 11px;
  font-weight: 600;
  color: #5D706B;
}

.blq-zrow-mini-legend {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.blq-zrow-mleg-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  color: #5D706B;
  cursor: pointer;
  padding: 1px 3px;
  border-radius: 4px;
  transition: background-color 150ms ease, opacity 150ms ease;
}

.blq-zrow-mleg-item:hover {
  background: #EFEBE0;
}

.blq-zrow-mleg-item.is-dimmed {
  opacity: 0.38;
}

.blq-zrow-mleg-box {
  width: 6px;
  height: 6px;
  border-radius: 1.5px;
}

.blq-zrow-mleg-line {
  width: 10px;
  height: 2px;
  border-radius: 1px;
  background: #C84B31;
}

.blq-zrow-svg {
  width: 100%;
  height: auto;
  display: block;
  overflow: visible;
}

.blq-zrow-col-bg {
  fill: transparent;
  transition: fill 150ms ease;
}

.blq-zrow-col-group.is-hover .blq-zrow-col-bg {
  fill: rgba(31, 94, 82, 0.065);
}

.blq-zrow-dot {
  transition: r 150ms ease, stroke-width 150ms ease;
}

.blq-zrow-tooltip {
  position: absolute;
  top: 26px;
  z-index: 12;
  pointer-events: none;
  min-width: 150px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid #D4CCBC;
  background: rgba(252, 251, 247, 0.97);
  box-shadow: 0 6px 18px rgba(38, 59, 54, 0.14);
  font-size: 11px;
  line-height: 1.45;
  color: #263B36;
  opacity: 0;
  transform: translateY(3px);
  transition: opacity 150ms ease, transform 150ms ease;
  font-variant-numeric: tabular-nums;
}

.blq-zrow-tooltip.is-visible {
  opacity: 1;
  transform: translateY(0);
}

.blq-zrow-tt-title {
  font-weight: 700;
  color: #1F5E52;
  margin-bottom: 3px;
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.blq-zrow-tt-main {
  font-size: 11px;
  color: #263B36;
  margin-bottom: 4px;
}

.blq-zrow-tt-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 8px;
  font-size: 10.5px;
  color: #5D706B;
  border-top: 1px dashed #E2DCD0;
  padding-top: 4px;
}

.blq-zrow-tt-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
`;
  document.head.appendChild(style);
}

/**
 * 计算环形扇区 SVG 路径（顺时针，0 弧度在正上方 12 点钟方向）
 */
function describeDonutArc(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number,
): string {
  const sweep = endAngle - startAngle;
  if (sweep <= 0.0001) return '';
  const a0 = startAngle - Math.PI / 2;
  const a1 = endAngle - Math.PI / 2;
  const largeArc = sweep > Math.PI ? 1 : 0;

  const ox0 = cx + rOuter * Math.cos(a0);
  const oy0 = cy + rOuter * Math.sin(a0);
  const ox1 = cx + rOuter * Math.cos(a1);
  const oy1 = cy + rOuter * Math.sin(a1);

  const ix1 = cx + rInner * Math.cos(a1);
  const iy1 = cy + rInner * Math.sin(a1);
  const ix0 = cx + rInner * Math.cos(a0);
  const iy0 = cy + rInner * Math.sin(a0);

  return [
    `M ${ox0.toFixed(2)} ${oy0.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `L ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${ix0.toFixed(2)} ${iy0.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/**
 * 渲染「原村安置归属」控规风格环形图 + 紧凑交互图例
 */
export function renderVillageDonutChart(
  container: HTMLElement,
  analytics: GovernanceAnalytics,
  activeVillage: VillageKey | null,
  onSelectVillage: (v: VillageKey | null) => void,
): void {
  ensureChartStyles();
  container.innerHTML = '';

  const statsMap = new Map(analytics.villageStats.map((s) => [s.key, s]));
  const orderedStats = VILLAGE_ORDER.map(
    (key) => statsMap.get(key) ?? { key, count: 0, share: 0 },
  );
  const totalOccupied = analytics.occupiedCount;

  const root = document.createElement('div');
  root.className = 'blq-vdonut-wrap';

  const svgBox = document.createElement('div');
  svgBox.className = 'blq-vdonut-svg-box';

  const svg = createSvgEl('svg', {
    class: 'blq-vdonut-svg',
    viewBox: '0 0 156 156',
    role: 'img',
    'aria-label': '原村安置实住户数环形分布图',
  });

  const cx = 78;
  const cy = 78;
  const rInner = 44;
  const rOuter = 63;

  // 外圈控规测绘刻度环
  svg.appendChild(
    createSvgEl('circle', {
      cx,
      cy,
      r: 70,
      fill: 'none',
      stroke: '#E2DCD0',
      'stroke-width': 0.9,
      'stroke-dasharray': '2.5 3.5',
    }),
  );
  for (let i = 0; i < 12; i++) {
    const rad = (i * Math.PI) / 6;
    const isMajor = i % 3 === 0;
    const r0 = isMajor ? 67.5 : 68.8;
    const r1 = 72.5;
    svg.appendChild(
      createSvgEl('line', {
        x1: (cx + r0 * Math.cos(rad)).toFixed(2),
        y1: (cy + r0 * Math.sin(rad)).toFixed(2),
        x2: (cx + r1 * Math.cos(rad)).toFixed(2),
        y2: (cy + r1 * Math.sin(rad)).toFixed(2),
        stroke: isMajor ? '#BFB7A6' : '#D9D2C4',
        'stroke-width': isMajor ? 1.1 : 0.75,
      }),
    );
  }

  // 计算带最小可视弧宽的精确扇区角度，使 2 户的三里桥亦清晰可点
  const nonZero = orderedStats.filter((s) => s.count > 0);
  const padAngle = nonZero.length > 1 ? 0.024 : 0;
  const usableTotal = Math.max(0.1, Math.PI * 2 - padAngle * nonZero.length);
  const minSliceAngle = 0.072;

  const rawAngles = new Map<VillageKey, number>();
  let surplusNeeded = 0;
  let adjustablePool = 0;
  for (const s of nonZero) {
    const raw = totalOccupied > 0 ? (s.count / totalOccupied) * usableTotal : 0;
    if (raw < minSliceAngle) {
      surplusNeeded += minSliceAngle - raw;
      rawAngles.set(s.key, minSliceAngle);
    } else {
      rawAngles.set(s.key, raw);
      adjustablePool += raw - minSliceAngle;
    }
  }
  if (surplusNeeded > 0 && adjustablePool > 0) {
    for (const s of nonZero) {
      const a = rawAngles.get(s.key) ?? 0;
      if (a > minSliceAngle) {
        const share = (a - minSliceAngle) / adjustablePool;
        rawAngles.set(s.key, a - surplusNeeded * share);
      }
    }
  }

  const slicesGroup = createSvgEl('g');
  const sliceElements = new Map<
    VillageKey,
    { path: SVGPathElement; ux: number; uy: number }
  >();
  const legendRows = new Map<VillageKey, HTMLDivElement>();

  let cursorAngle = 0;
  for (const stat of orderedStats) {
    const angle = rawAngles.get(stat.key) ?? 0;
    if (angle <= 0) continue;
    const meta = VILLAGES[stat.key];
    const startA = cursorAngle;
    const endA = cursorAngle + angle;
    const midA = (startA + endA) / 2 - Math.PI / 2;
    const ux = Math.cos(midA);
    const uy = Math.sin(midA);
    cursorAngle = endA + padAngle;

    const path = createSvgEl('path', {
      d: describeDonutArc(cx, cy, rInner, rOuter, startA, endA),
      fill: meta.color,
      stroke: '#FCFBF7',
      'stroke-width': 1.2,
      class: 'blq-vdonut-slice',
    });
    path.setAttribute('data-village', stat.key);

    const title = createSvgEl('title');
    title.textContent = `${meta.name}：${stat.count} 户（${formatPercent(stat.share)}）`;
    path.appendChild(title);

    slicesGroup.appendChild(path);
    sliceElements.set(stat.key, { path, ux, uy });
  }
  svg.appendChild(slicesGroup);

  // 居中宣纸徽章圆与动态指标文字
  const centerCircle = createSvgEl('circle', {
    cx,
    cy,
    r: 40.5,
    fill: '#FCFBF7',
    stroke: '#E6E0D3',
    'stroke-width': 1,
    class: `blq-vdonut-center-hit${activeVillage ? ' is-clickable' : ''}`,
  });
  if (activeVillage) {
    const resetTitle = createSvgEl('title');
    resetTitle.textContent = '点击取消原村隔离';
    centerCircle.appendChild(resetTitle);
    centerCircle.addEventListener('click', () => onSelectVillage(null));
  }
  svg.appendChild(centerCircle);

  const centerNum = createSvgEl('text', {
    x: cx,
    y: cy - 1,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    class: 'blq-vdonut-num',
    fill: '#1F5E52',
    'pointer-events': 'none',
  });
  const centerSub = createSvgEl('text', {
    x: cx,
    y: cy + 22,
    'text-anchor': 'middle',
    class: 'blq-vdonut-sub',
    'pointer-events': 'none',
  });
  const centerHint = createSvgEl('text', {
    x: cx,
    y: cy - 23,
    'text-anchor': 'middle',
    class: 'blq-vdonut-hint',
    'pointer-events': 'none',
  });
  svg.appendChild(centerHint);
  svg.appendChild(centerNum);
  svg.appendChild(centerSub);

  svgBox.appendChild(svg);
  root.appendChild(svgBox);

  // 图例列表
  const legend = document.createElement('div');
  legend.className = 'blq-vdonut-legend';

  for (const stat of orderedStats) {
    const meta = VILLAGES[stat.key];
    const row = document.createElement('div');
    row.className = 'blq-vdonut-row';
    row.setAttribute('role', 'button');
    row.setAttribute('tabindex', '0');

    const left = document.createElement('div');
    left.className = 'blq-vdonut-row-left';

    const dot = document.createElement('span');
    dot.className = 'blq-vdonut-dot';
    dot.style.backgroundColor = meta.color;

    const name = document.createElement('span');
    name.className = 'blq-vdonut-name';
    name.textContent = meta.name;

    left.append(dot, name);

    const right = document.createElement('div');
    right.className = 'blq-vdonut-row-right';

    const countEl = document.createElement('span');
    countEl.className = 'blq-vdonut-count';
    countEl.textContent = `${stat.count}户`;

    const shareEl = document.createElement('span');
    shareEl.className = 'blq-vdonut-share';
    shareEl.textContent = formatPercent(stat.share);

    right.append(countEl, shareEl);
    row.append(left, right);
    legend.appendChild(row);
    legendRows.set(stat.key, row);
  }
  root.appendChild(legend);
  container.appendChild(root);

  let hoveredKey: VillageKey | null = null;

  const syncVisualState = (): void => {
    const focusKey = hoveredKey ?? activeVillage;
    if (focusKey) {
      const stat = statsMap.get(focusKey) ?? { key: focusKey, count: 0, share: 0 };
      const meta = VILLAGES[focusKey];
      centerHint.textContent =
        activeVillage === focusKey ? '点击取消隔离' : '点击隔离查看';
      centerNum.textContent = String(stat.count);
      centerNum.setAttribute('fill', meta.badgeText);
      centerSub.textContent = `${meta.name} · ${formatPercent(stat.share)}`;
    } else {
      centerHint.textContent = '5 原村安置';
      centerNum.textContent = String(totalOccupied);
      centerNum.setAttribute('fill', '#1F5E52');
      centerSub.textContent = '实住户数';
    }

    for (const stat of orderedStats) {
      const key = stat.key;
      const meta = VILLAGES[key];
      const isSelected = activeVillage === key;
      const isHovered = hoveredKey === key;
      const isDimmed =
        (activeVillage !== null && !isSelected && !isHovered) ||
        (activeVillage === null && hoveredKey !== null && !isHovered);

      const sliceInfo = sliceElements.get(key);
      if (sliceInfo) {
        const { path, ux, uy } = sliceInfo;
        path.classList.toggle('is-active', isSelected);
        path.classList.toggle('is-hovered', isHovered);
        path.classList.toggle('is-dimmed', isDimmed);
        if (isSelected || isHovered) {
          const offset = isSelected ? 4.8 : 4.2;
          path.style.transform = `translate(${(ux * offset).toFixed(2)}px, ${(uy * offset).toFixed(2)}px)`;
        } else {
          path.style.transform = 'translate(0px, 0px)';
        }
      }

      const row = legendRows.get(key);
      if (row) {
        row.classList.toggle('is-active', isSelected);
        row.classList.toggle('is-dimmed', isDimmed);
        if (isSelected) {
          row.style.backgroundColor = meta.badgeBg;
          row.style.borderColor = meta.color;
        } else if (isHovered) {
          row.style.backgroundColor = meta.badgeBg;
          row.style.borderColor = '#D5CEBF';
        } else {
          row.style.backgroundColor = '';
          row.style.borderColor = '';
        }
      }
    }
  };

  for (const stat of orderedStats) {
    const key = stat.key;
    const toggle = (): void => {
      onSelectVillage(activeVillage === key ? null : key);
    };
    const onEnter = (): void => {
      hoveredKey = key;
      syncVisualState();
    };
    const onLeave = (): void => {
      if (hoveredKey === key) {
        hoveredKey = null;
        syncVisualState();
      }
    };

    const sliceInfo = sliceElements.get(key);
    if (sliceInfo) {
      sliceInfo.path.addEventListener('mouseenter', onEnter);
      sliceInfo.path.addEventListener('mouseleave', onLeave);
      sliceInfo.path.addEventListener('click', toggle);
    }

    const row = legendRows.get(key);
    if (row) {
      row.addEventListener('mouseenter', onEnter);
      row.addEventListener('mouseleave', onLeave);
      row.addEventListener('click', toggle);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
    }
  }

  syncVisualState();
}

/**
 * 依据点列生成柔和单调三次贝塞尔 SVG 曲线（避免过冲变形）
 */
function buildSmoothCurvePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;

  const parts: string[] = [`M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const tension = 0.24;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;

    // 约束控制点 Y 在相邻两点的温和范围内，避免折线凹陷穿底
    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    const clampedY1 = Math.max(minY - 3, Math.min(maxY + 3, cp1y));
    const clampedY2 = Math.max(minY - 3, Math.min(maxY + 3, cp2y));

    parts.push(
      `C ${cp1x.toFixed(2)} ${clampedY1.toFixed(2)}, ${cp2x.toFixed(2)} ${clampedY2.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    );
  }
  return parts.join(' ');
}

/**
 * 渲染「片区实住对比 + 1~11 排空间密度分布」复合图表
 */
export function renderZoneRowChart(
  container: HTMLElement,
  analytics: GovernanceAnalytics,
  activeZone: ZoneId | -1,
  onSelectZone: (z: ZoneId | -1) => void,
): void {
  ensureChartStyles();
  container.innerHTML = '';

  const root = document.createElement('div');
  root.className = 'blq-zrow-root';

  // === 上半区：东片 / 中片 / 西片 实住与空置对比条 ===
  const zonesWrap = document.createElement('div');
  zonesWrap.className = 'blq-zrow-zones';

  const maxZoneTotal = Math.max(
    1,
    ...analytics.zoneSummaries.map((z: ZoneSummary) => z.total),
  );

  for (const summary of analytics.zoneSummaries) {
    const pal = ZONE_PALETTE[summary.zone];
    const isActive = activeZone === summary.zone;
    const isDimmed = activeZone !== -1 && !isActive;

    const card = document.createElement('div');
    card.className = `blq-zrow-zone-card${isActive ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}`;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    if (isActive) {
      card.style.backgroundColor = pal.soft;
      card.style.borderColor = pal.main;
    }

    const head = document.createElement('div');
    head.className = 'blq-zrow-zone-head';

    const title = document.createElement('div');
    title.className = 'blq-zrow-zone-title';

    const swatch = document.createElement('span');
    swatch.className = 'blq-zrow-zone-swatch';
    swatch.style.backgroundColor = pal.main;

    const label = document.createElement('span');
    label.textContent = summary.name;
    title.append(swatch, label);

    if (isActive) {
      const badge = document.createElement('span');
      badge.className = 'blq-zrow-zone-tag';
      badge.textContent = '已聚焦';
      badge.style.backgroundColor = pal.main;
      badge.style.color = '#FCFBF7';
      title.appendChild(badge);
    }

    const nums = document.createElement('div');
    nums.className = 'blq-zrow-zone-nums';

    const occEl = document.createElement('span');
    occEl.className = 'blq-zrow-zone-occ';
    occEl.textContent = `${summary.occupied} 户`;

    const vacEl = document.createElement('span');
    vacEl.className = 'blq-zrow-zone-vac';
    vacEl.textContent = `空置 ${summary.vacant}`;

    const rateEl = document.createElement('span');
    rateEl.className = 'blq-zrow-zone-rate';
    rateEl.textContent = formatPercent(summary.occupancyRate);
    rateEl.style.backgroundColor = pal.soft;
    rateEl.style.color = pal.text;

    nums.append(occEl, vacEl, rateEl);
    head.append(title, nums);

    // 比例条：外轨反映该片区总宅基地体量，实心段反映实住占比，斜纹段反映空置地块
    const barOuter = document.createElement('div');
    barOuter.className = 'blq-zrow-bar-outer';

    const barTotal = document.createElement('div');
    barTotal.className = 'blq-zrow-bar-total';
    barTotal.style.width = `${((summary.total / maxZoneTotal) * 100).toFixed(1)}%`;

    const barFill = document.createElement('div');
    barFill.className = 'blq-zrow-bar-fill';
    barFill.style.width = `${(summary.occupancyRate * 100).toFixed(1)}%`;
    barFill.style.backgroundColor = pal.main;

    barTotal.appendChild(barFill);
    barOuter.appendChild(barTotal);

    card.append(head, barOuter);

    const toggleZone = (): void => {
      onSelectZone(activeZone === summary.zone ? -1 : summary.zone);
    };
    card.addEventListener('click', toggleZone);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleZone();
      }
    });

    zonesWrap.appendChild(card);
  }
  root.appendChild(zonesWrap);

  // === 下半区：第 1 排至第 11 排实住户数堆叠细柱 + 趋势折线 ===
  const lower = document.createElement('div');
  lower.className = 'blq-zrow-lower';

  const lowerHead = document.createElement('div');
  lowerHead.className = 'blq-zrow-lower-head';

  const lowerTitle = document.createElement('div');
  lowerTitle.className = 'blq-zrow-lower-title';
  lowerTitle.textContent =
    activeZone === -1
      ? '1–11 排实住密度分布（南 → 北）'
      : `1–11 排 · ${analytics.zoneSummaries.find((z) => z.zone === activeZone)?.name ?? ''}分布`;

  const miniLegend = document.createElement('div');
  miniLegend.className = 'blq-zrow-mini-legend';
  for (const z of [0, 1, 2] as ZoneId[]) {
    const zSummary = analytics.zoneSummaries.find((s) => s.zone === z);
    const item = document.createElement('span');
    item.className = `blq-zrow-mleg-item${activeZone !== -1 && activeZone !== z ? ' is-dimmed' : ''}`;
    const box = document.createElement('span');
    box.className = 'blq-zrow-mleg-box';
    box.style.backgroundColor = ZONE_PALETTE[z].main;
    const txt = document.createElement('span');
    txt.textContent = zSummary?.name ?? '';
    item.append(box, txt);
    item.addEventListener('click', () => onSelectZone(activeZone === z ? -1 : z));
    miniLegend.appendChild(item);
  }
  const curveLegend = document.createElement('span');
  curveLegend.className = 'blq-zrow-mleg-item';
  curveLegend.style.cursor = 'default';
  const lineSw = document.createElement('span');
  lineSw.className = 'blq-zrow-mleg-line';
  const lineTxt = document.createElement('span');
  lineTxt.textContent = activeZone === -1 ? '总实住' : '片区线';
  curveLegend.append(lineSw, lineTxt);
  miniLegend.appendChild(curveLegend);

  lowerHead.append(lowerTitle, miniLegend);
  lower.appendChild(lowerHead);

  const svgW = 328;
  const svgH = 112;
  const padL = 22;
  const padR = 8;
  const padT = 10;
  const padB = 19;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const rows: RowDensityPoint[] = analytics.rowDensity;
  const rawMax = Math.max(
    10,
    ...rows.map((r) => (activeZone === -1 ? Math.max(r.occupied, r.total) : r.occupied)),
  );
  const yMax = Math.ceil(rawMax / 10) * 10;
  const tickStep = yMax <= 20 ? 5 : 10;

  const yOf = (val: number): number => padT + plotH - (val / yMax) * plotH;

  const svg = createSvgEl('svg', {
    class: 'blq-zrow-svg',
    viewBox: `0 0 ${svgW} ${svgH}`,
    role: 'img',
    'aria-label': '第1排至第11排实住户数柱状折线图',
  });

  // 水平网格线与 Y 轴刻度
  for (let v = 0; v <= yMax; v += tickStep) {
    const y = yOf(v);
    svg.appendChild(
      createSvgEl('line', {
        x1: padL,
        y1: y.toFixed(2),
        x2: svgW - padR,
        y2: y.toFixed(2),
        stroke: v === 0 ? '#CEC7B8' : '#EBE5D9',
        'stroke-width': v === 0 ? 1 : 0.8,
        'stroke-dasharray': v === 0 ? '' : '2.5 2.5',
      }),
    );
    const label = createSvgEl('text', {
      x: padL - 5,
      y: (y + 3).toFixed(2),
      'text-anchor': 'end',
      'font-size': 8.5,
      fill: '#869690',
    });
    label.textContent = String(v);
    svg.appendChild(label);
  }

  const colCount = Math.max(1, rows.length);
  const colStep = plotW / colCount;
  const barW = Math.min(13, colStep * 0.52);

  const curvePoints: Array<{ x: number; y: number; row: RowDensityPoint }> = [];
  const colGroups: Array<{ group: SVGGElement; dot: SVGCircleElement; row: RowDensityPoint; cx: number }> = [];

  // 底层悬停高亮列 + 堆叠柱
  const barsLayer = createSvgEl('g');
  const curveLayer = createSvgEl('g');
  const hitLayer = createSvgEl('g');

  rows.forEach((r, idx) => {
    const cx = padL + (idx + 0.5) * colStep;
    const bx = cx - barW / 2;
    const baseY = yOf(0);

    const colGroup = createSvgEl('g', { class: 'blq-zrow-col-group' });
    colGroup.appendChild(
      createSvgEl('rect', {
        x: (padL + idx * colStep + 1).toFixed(2),
        y: padT - 2,
        width: Math.max(2, colStep - 2).toFixed(2),
        height: plotH + 4,
        rx: 3,
        class: 'blq-zrow-col-bg',
      }),
    );

    // 宅基地总容量淡虚线轮廓（直观呈现第 3、4 排停车/绿化空缺）
    if (activeZone === -1 && r.total > r.occupied) {
      const topTotalY = yOf(r.total);
      colGroup.appendChild(
        createSvgEl('rect', {
          x: bx.toFixed(2),
          y: topTotalY.toFixed(2),
          width: barW.toFixed(2),
          height: Math.max(0, baseY - topTotalY).toFixed(2),
          rx: 2,
          fill: 'rgba(229, 224, 212, 0.35)',
          stroke: '#D6CFC0',
          'stroke-width': 0.7,
          'stroke-dasharray': '2 1.8',
        }),
      );
    }

    // 东/中/西三片堆叠实住细柱
    let acc = 0;
    const zoneOrder: ZoneId[] = [0, 1, 2];
    for (const z of zoneOrder) {
      const count = r.byZone[z] ?? 0;
      if (count <= 0) continue;
      const yBottom = yOf(acc);
      const yTop = yOf(acc + count);
      const segH = Math.max(0.8, yBottom - yTop);
      const isMuted = activeZone !== -1 && activeZone !== z;

      colGroup.appendChild(
        createSvgEl('rect', {
          x: bx.toFixed(2),
          y: yTop.toFixed(2),
          width: barW.toFixed(2),
          height: segH.toFixed(2),
          rx: 1.5,
          fill: ZONE_PALETTE[z].main,
          opacity: isMuted ? 0.2 : 0.92,
        }),
      );
      acc += count;
    }

    // X 轴排号
    const xLabel = createSvgEl('text', {
      x: cx.toFixed(2),
      y: svgH - 7,
      'text-anchor': 'middle',
      'font-size': 8.6,
      fill: '#5D706B',
      'font-weight': r.row === 1 || r.row === 11 ? 600 : 400,
    });
    xLabel.textContent = `${r.row}排`;
    colGroup.appendChild(xLabel);

    barsLayer.appendChild(colGroup);

    const curveVal = activeZone === -1 ? r.occupied : r.byZone[activeZone];
    const py = yOf(curveVal);
    curvePoints.push({ x: cx, y: py, row: r });

    const dot = createSvgEl('circle', {
      cx: cx.toFixed(2),
      cy: py.toFixed(2),
      r: 2.5,
      fill: '#FCFBF7',
      stroke: '#C84B31',
      'stroke-width': 1.6,
      class: 'blq-zrow-dot',
    });

    colGroups.push({ group: colGroup, dot, row: r, cx });
  });

  // 曲线光晕底线 + 海棠朱红主趋势线
  const curveD = buildSmoothCurvePath(curvePoints);
  if (curveD) {
    curveLayer.appendChild(
      createSvgEl('path', {
        d: curveD,
        fill: 'none',
        stroke: '#FCFBF7',
        'stroke-width': 3.6,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: 0.85,
      }),
    );
    curveLayer.appendChild(
      createSvgEl('path', {
        d: curveD,
        fill: 'none',
        stroke: '#C84B31',
        'stroke-width': 1.75,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  }
  for (const item of colGroups) {
    curveLayer.appendChild(item.dot);
  }

  // 悬停浮动明细 Tooltip
  const tooltip = document.createElement('div');
  tooltip.className = 'blq-zrow-tooltip';

  colGroups.forEach((item, idx) => {
    const hitRect = createSvgEl('rect', {
      x: (padL + idx * colStep).toFixed(2),
      y: padT - 4,
      width: colStep.toFixed(2),
      height: plotH + padB,
      fill: 'transparent',
      style: 'cursor: crosshair;',
    });

    hitRect.addEventListener('mouseenter', () => {
      item.group.classList.add('is-hover');
      item.dot.setAttribute('r', '4');
      item.dot.setAttribute('stroke-width', '2');

      const r = item.row;
      const posHint = r.row === 1 ? '最南排' : r.row === 11 ? '最北排' : '';
      const occRate = r.total > 0 ? formatPercent(r.occupied / r.total) : '0.0%';

      tooltip.innerHTML = `
        <div class="blq-zrow-tt-title">
          <span>第 ${r.row} 排${posHint ? ` · ${posHint}` : ''}</span>
          <span>${occRate}</span>
        </div>
        <div class="blq-zrow-tt-main">实住 <strong>${r.occupied}</strong> 户 / 共 ${r.total} 宅基</div>
        <div class="blq-zrow-tt-grid">
          <span class="blq-zrow-tt-chip"><i class="blq-zrow-mleg-box" style="background:${ZONE_PALETTE[0].main}"></i>东片 ${r.byZone[0]}</span>
          <span class="blq-zrow-tt-chip"><i class="blq-zrow-mleg-box" style="background:${ZONE_PALETTE[1].main}"></i>中片 ${r.byZone[1]}</span>
          <span class="blq-zrow-tt-chip"><i class="blq-zrow-mleg-box" style="background:${ZONE_PALETTE[2].main}"></i>西片 ${r.byZone[2]}</span>
          <span class="blq-zrow-tt-chip"><i class="blq-zrow-mleg-box" style="background:#D8D1C2"></i>空置 ${r.vacant}</span>
        </div>
      `;

      // 根据列位置智能左右停靠，防止裁切
      const ratio = item.cx / svgW;
      if (ratio > 0.54) {
        tooltip.style.left = '8px';
        tooltip.style.right = 'auto';
      } else {
        tooltip.style.left = 'auto';
        tooltip.style.right = '8px';
      }
      tooltip.classList.add('is-visible');
    });

    hitRect.addEventListener('mouseleave', () => {
      item.group.classList.remove('is-hover');
      item.dot.setAttribute('r', '2.5');
      item.dot.setAttribute('stroke-width', '1.6');
      tooltip.classList.remove('is-visible');
    });

    hitLayer.appendChild(hitRect);
  });

  svg.append(barsLayer, curveLayer, hitLayer);
  lower.append(svg, tooltip);
  root.appendChild(lower);
  container.appendChild(root);
}
