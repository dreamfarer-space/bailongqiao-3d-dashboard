import { formatPersonName, formatPhone } from '../data/analytics';
import { SPECIAL_TAGS, VERIFIED_STREET_SHOPS, VILLAGES, resolveGridForId } from '../data/metadata';
import type { HouseholdRecord, VillageKey } from '../data/types';

export interface HouseholdCardCallbacks {
  onClose: () => void;
  onWalkToDoor: (id: number) => void;
  onFocusGrid: (gridId: number) => void;
  onFocusVillage: (v: VillageKey) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 渲染温润纸质社区档案质感的「一户一档」详情卡
 */
export function renderHouseholdCard(
  container: HTMLElement,
  household: HouseholdRecord,
  masked: boolean,
  callbacks: HouseholdCardCallbacks,
): void {
  const village = household.village ? VILLAGES[household.village] : null;
  const grid = resolveGridForId(household.id);
  const facesYangzhong = (household.spatial?.facesYangzhong ?? 0) !== 0;
  const verifiedShop = VERIFIED_STREET_SHOPS[household.id] ?? null;

  const formattedNames =
    household.names.length > 0
      ? household.names.map((n) => formatPersonName(n, masked)).join('、')
      : household.occupied
        ? '实住登记户'
        : '空置 / 待建宅基地';

  const pioneerDisplayName = formatPersonName(household.pioneerName || grid.name, masked);
  const pioneerDisplayPhone = formatPhone(household.pioneerPhone || grid.phone, masked);

  const villageBadgeHtml = village
    ? `
      <button
        type="button"
        class="hc-village-btn"
        data-action="focus-village"
        style="background:${village.badgeBg};color:${village.badgeText};border-color:${village.color}44;"
        title="点击高亮所有${escapeHtml(village.name)}原村安置户"
      >
        <span class="hc-village-dot" style="background:${village.color};"></span>
        <span>${escapeHtml(village.name)}村</span>
      </button>
    `
    : '';

  const teahousePill = household.isTeaHouse
    ? `<span class="hc-tag-pill" style="background:#F7EFE4;color:#7A4E2D;border-color:#7A4E2D44;">🍵 白龙桥社区老茶馆 · 邻里活动点</span>`
    : '';

  const tagsHtml =
    household.tags.length > 0 || teahousePill
      ? teahousePill +
        household.tags
          .map((tagKey) => {
            const meta = SPECIAL_TAGS[tagKey];
            return `
              <span
                class="hc-tag-pill"
                style="background:${meta.softBg};color:${meta.color};border-color:${meta.color}38;"
                title="${escapeHtml(meta.description)}"
              >
                <span>${meta.symbol}</span>
                <span>${escapeHtml(meta.label)}</span>
              </span>
            `;
          })
          .join('')
      : `<span class="hc-tag-normal">${household.occupied ? '实住居民户' : '未建 / 空置编号'}</span>`;

  const workshopHtml = household.workshop
    ? `
      <div class="hc-workshop-box">
        <div class="hc-workshop-head">
          <span>生产经营 / 家庭作坊</span>
          <span>安全治理重点关注</span>
        </div>
        <div class="hc-workshop-value">${escapeHtml(household.workshop)}</div>
      </div>
    `
    : '';

  const shopHtml = verifiedShop
    ? `
      <div class="hc-shop-box">
        <div class="hc-shop-head">
          <span>${
            verifiedShop.units.length > 1
              ? `同栋底商（${verifiedShop.units.length} 处）`
              : household.isTeaHouse
                ? '社区活动点'
                : '临街底商'
          }</span>
        </div>
        <div class="hc-shop-list">
          ${verifiedShop.units
            .map(
              (u) => `
                <div class="hc-shop-item">
                  <div class="hc-shop-item-top">
                    <span class="hc-shop-dot" style="background:${u.color};"></span>
                    <span class="hc-shop-value">${escapeHtml(u.name)}</span>
                  </div>
                  <div class="hc-shop-meta">
                    <span>${escapeHtml(u.category)}</span>
                  </div>
                </div>
              `,
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  const noteHtml = household.note
    ? `<div class="hc-note">备注：${escapeHtml(household.note)}</div>`
    : '';

  const canWalk = Boolean(household.spatial?.built ?? household.occupied);

  container.innerHTML = `
    <div class="hc-root">
      <div class="hc-head">
        <div class="hc-head-left">
          <div class="hc-door-row">
            <span class="hc-door-num">${household.id} 号</span>
            ${household.isTeaHouse ? '<span class="hc-center-seal">社区老茶馆</span>' : ''}
            ${!household.occupied ? '<span class="hc-vacant-pill">空置地块</span>' : ''}
            ${villageBadgeHtml}
          </div>
          <div class="hc-meta-row">
            <span>${escapeHtml(household.zoneName)} · 第 ${household.row} 排</span>
            ${facesYangzhong ? '<span class="hc-road-chip">临扬中路</span>' : ''}
          </div>
        </div>
        <button
          type="button"
          class="hc-close-btn"
          data-action="close-card"
          title="关闭档案，返回规划总览缩略图"
          aria-label="关闭档案"
        >×</button>
      </div>

      <div class="hc-scroll-body blq-scroll">
        <div class="hc-section">
          <div class="hc-section-label">
            <span>户主 / 登记人</span>
            <span class="hc-mask-indicator is-masked">
              隐私脱敏
            </span>
          </div>
          <div class="hc-names">${escapeHtml(formattedNames)}</div>
          ${noteHtml}
        </div>

        <div class="hc-section">
          <div class="hc-section-label">
            <span>共治身份与服务标签</span>
          </div>
          <div class="hc-tags-wrap">
            ${tagsHtml}
          </div>
        </div>

        ${workshopHtml}
        ${shopHtml}

        <div class="hc-grid-box">
          <div class="hc-section-label">
            <span>包干网格责任人（海棠先锋）</span>
            <span class="hc-grid-range">${escapeHtml(grid.rangeLabel)}</span>
          </div>
          <div class="hc-grid-row">
            <div class="hc-grid-who">
              <span class="hc-grid-badge" style="background:${grid.color};">第 ${grid.id} 网格</span>
              <span class="hc-grid-name">${escapeHtml(pioneerDisplayName)}</span>
            </div>
          </div>
          <div class="hc-grid-phone-row">
            <span class="hc-grid-phone">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.362 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.338 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>
              </svg>
              <span>${escapeHtml(pioneerDisplayPhone)}</span>
            </span>
            <button type="button" class="hc-grid-link" data-action="focus-grid">
              查看本网格全部房屋
            </button>
          </div>
        </div>
      </div>

      <div class="hc-actions">
        <button
          type="button"
          class="hc-btn hc-btn-primary"
          data-action="walk-door"
          ${canWalk ? '' : 'title="定位至该地块附近巷道"'}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 22s7-5.33 7-12a7 7 0 1 0-14 0c0 6.67 7 12 7 12z"/>
            <circle cx="12" cy="10" r="2.6"/>
          </svg>
          <span>漫游到门前</span>
        </button>
        <button type="button" class="hc-btn hc-btn-secondary" data-action="close-card">
          <span>返回规划总览缩略图</span>
        </button>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-action="close-card"]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onClose());
  });

  const walkBtn = container.querySelector<HTMLButtonElement>('[data-action="walk-door"]');
  walkBtn?.addEventListener('click', () => callbacks.onWalkToDoor(household.id));

  const gridBtn = container.querySelector<HTMLButtonElement>('[data-action="focus-grid"]');
  gridBtn?.addEventListener('click', () => callbacks.onFocusGrid(household.gridId));

  const villageBtn = container.querySelector<HTMLButtonElement>('[data-action="focus-village"]');
  if (villageBtn && household.village) {
    const vKey = household.village;
    villageBtn.addEventListener('click', () => callbacks.onFocusVillage(vKey));
  }
}
