import {
  formatPersonName,
  formatPhone,
  hasActiveContrastFilter,
  isHouseholdHighlighted,
  searchHouseholds,
} from '../data/analytics';
import type { GovernanceAnalytics } from '../data/analytics';
import {
  SPECIAL_TAGS,
  SPECIAL_TAG_ORDER,
  VILLAGES,
  ZONE_NAMES,
} from '../data/metadata';
import type {
  CommunityFacts,
  DashboardFilterState,
  HouseholdRecord,
  LightingMode,
  SpecialTag,
  ThemeMode,
  ViewMode,
  VillageKey,
  ZoneId,
} from '../data/types';
import { renderHouseholdCard } from './householdCard';

export interface DashboardUIActions {
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeLighting: (lighting: LightingMode) => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onTogglePlanOrientation: () => void;
  onTogglePrivacyMask: () => void;
  onTogglePanels: () => void;
  onSelectZone: (zone: ZoneId | -1) => void;
  onSelectVillage: (village: VillageKey | null) => void;
  onSelectGrid: (gridId: number | null) => void;
  onToggleTag: (tag: SpecialTag) => void;
  onToggleWorkshops: () => void;
  onSelectHouse: (id: number | null, flyTo?: boolean) => void;
  onFocusServiceStation?: () => void;
  onResetView: () => void;
  onZoom: (factor: number) => void;
  onWalkSpot: (spot: 'north' | 'station' | 'yangzhong' | 'teahouse' | { houseId: number }) => void;
  onExitWalk: () => void;
  onWalkKey?: (code: 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD', pressed: boolean) => void;
  onWalkStep?: (code: 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD') => void;
  onClearFilters: () => void;
}

type FocusTabKey = 'children' | 'workshops' | 'landmarks';
type MobileTabKey = 'stats' | 'grids' | 'focus' | 'detail';
type MobileSheetState = 'collapsed' | 'half' | 'full';

const THEME_ITEMS: ReadonlyArray<{ key: ThemeMode; label: string }> = [
  { key: 'overview', label: '实景总览' },
  { key: 'village', label: '原村归属' },
  { key: 'grid', label: '海棠网格' },
  { key: 'care', label: '重点关爱' },
  { key: 'safety', label: '安全治理' },
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class DashboardUI {
  readonly canvasEl: HTMLCanvasElement;
  readonly labelLayerEl: HTMLElement;
  readonly plan2dLayerEl: HTMLElement;
  readonly villageChartEl: HTMLElement;
  readonly zoneRowChartEl: HTMLElement;
  readonly miniRadarEl: HTMLElement;

  private readonly wrapperEl: HTMLElement;
  private readonly brandTitleEl: HTMLElement;
  private readonly brandSubtitleEl: HTMLElement;
  private readonly searchInputEl: HTMLInputElement;
  private readonly searchClearEl: HTMLButtonElement;
  private readonly searchDropdownEl: HTMLElement;
  private readonly privacyBtnEl: HTMLButtonElement;
  private readonly collapseBtnEl: HTMLButtonElement;
  private readonly kpiGridEl: HTMLElement;
  private readonly occupancyBadgeEl: HTMLElement;
  private readonly villageFilterActionEl: HTMLElement;
  private readonly zoneFilterActionEl: HTMLElement;
  private readonly focusTabsEl: HTMLElement;
  private readonly focusListEl: HTMLElement;
  private readonly gridFilterActionEl: HTMLElement;
  private readonly gridListEl: HTMLElement;
  private readonly overviewSubviewEl: HTMLElement;
  private readonly householdSubviewEl: HTMLElement;
  private readonly matchCountBadgeEl: HTMLElement;
  private readonly overviewClearBtnEl: HTMLButtonElement;
  private readonly factsGeoEl: HTMLElement;
  private readonly factsSummaryEl: HTMLElement;
  private readonly factsSourcesEl: HTMLElement;
  private readonly filterBarEl: HTMLElement;
  private readonly mobileFilterBarEl: HTMLElement;
  private readonly orientBtnEl: HTMLButtonElement;
  private readonly mobileOrientBtnEl: HTMLButtonElement;
  private readonly mobileLightingBtnEl: HTMLButtonElement;
  private readonly mobileSheetTitleEl: HTMLElement;
  private readonly mobileSheetExpandBtnEl: HTMLButtonElement;
  private readonly mobileDetailBadgeEl: HTMLElement;
  private readonly mobileFocusDotEl: HTMLElement;
  private readonly mobileZoneClearEl: HTMLButtonElement;
  private readonly toastEl: HTMLElement;

  private readonly actions: DashboardUIActions;
  private households: HouseholdRecord[];
  private analytics: GovernanceAnalytics;
  private facts: CommunityFacts;
  private currentState: DashboardFilterState | null = null;
  private focusTab: FocusTabKey = 'children';
  private mobileTab: MobileTabKey = 'stats';
  private mobileSheet: MobileSheetState = 'collapsed';
  private mobileSearchOpen = false;
  private prevSelectedHouseId: number | null = null;
  private prevSelectedVillage: VillageKey | null = null;
  private prevSelectedZone: ZoneId | -1 = -1;
  private searchResults: HouseholdRecord[] = [];
  private searchFocusedIdx = -1;
  private toastTimer: number | null = null;

  // 渲染缓存键，避免鼠标 3D 悬停引发不必要的大块 DOM 重绘
  private lastKpiKey = '';
  private lastCardActionKey = '';
  private lastFocusTabsKey = '';
  private lastFocusKey = '';
  private lastGridKey = '';
  private lastHouseholdKey = '';
  private lastFilterKey = '';
  private lastTheme: ThemeMode | null = null;

  constructor(
    root: HTMLElement,
    households: HouseholdRecord[],
    analytics: GovernanceAnalytics,
    facts: CommunityFacts,
    actions: DashboardUIActions,
  ) {
    this.households = households;
    this.analytics = analytics;
    this.facts = facts;
    this.actions = actions;

    root.innerHTML = this.buildSkeletonHtml(facts);

    const q = <T extends HTMLElement>(selector: string): T => {
      const el = root.querySelector<T>(selector);
      if (!el) {
        throw new Error(`DashboardUI missing required element: ${selector}`);
      }
      return el;
    };

    this.wrapperEl = q<HTMLElement>('.blq-dashboard');
    this.canvasEl = q<HTMLCanvasElement>('[data-el="scene-canvas"]');
    this.labelLayerEl = q<HTMLElement>('[data-el="label-layer"]');
    this.plan2dLayerEl = q<HTMLElement>('[data-el="plan2d-layer"]');
    this.villageChartEl = q<HTMLElement>('[data-el="village-chart"]');
    this.zoneRowChartEl = q<HTMLElement>('[data-el="zone-row-chart"]');
    this.miniRadarEl = q<HTMLElement>('[data-el="mini-radar"]');

    this.brandTitleEl = q<HTMLElement>('[data-el="brand-title"]');
    this.brandSubtitleEl = q<HTMLElement>('[data-el="brand-subtitle"]');
    this.searchInputEl = q<HTMLInputElement>('[data-el="search-input"]');
    this.searchClearEl = q<HTMLButtonElement>('[data-el="search-clear"]');
    this.searchDropdownEl = q<HTMLElement>('[data-el="search-dropdown"]');
    this.privacyBtnEl = q<HTMLButtonElement>('[data-el="privacy-btn"]');
    this.collapseBtnEl = q<HTMLButtonElement>('[data-el="collapse-btn"]');
    this.kpiGridEl = q<HTMLElement>('[data-el="kpi-grid"]');
    this.occupancyBadgeEl = q<HTMLElement>('[data-el="occupancy-badge"]');
    this.villageFilterActionEl = q<HTMLElement>('[data-el="village-filter-action"]');
    this.zoneFilterActionEl = q<HTMLElement>('[data-el="zone-filter-action"]');
    this.focusTabsEl = q<HTMLElement>('[data-el="focus-tabs"]');
    this.focusListEl = q<HTMLElement>('[data-el="focus-list"]');
    this.gridFilterActionEl = q<HTMLElement>('[data-el="grid-filter-action"]');
    this.gridListEl = q<HTMLElement>('[data-el="grid-list"]');
    this.overviewSubviewEl = q<HTMLElement>('[data-el="overview-subview"]');
    this.householdSubviewEl = q<HTMLElement>('[data-el="household-subview"]');
    this.matchCountBadgeEl = q<HTMLElement>('[data-el="match-count-badge"]');
    this.overviewClearBtnEl = q<HTMLButtonElement>('[data-el="overview-clear-btn"]');
    this.factsGeoEl = q<HTMLElement>('[data-el="facts-geo"]');
    this.factsSummaryEl = q<HTMLElement>('[data-el="facts-summary"]');
    this.factsSourcesEl = q<HTMLElement>('[data-el="facts-sources"]');
    this.filterBarEl = q<HTMLElement>('[data-el="filter-bar"]');
    this.mobileFilterBarEl = q<HTMLElement>('[data-el="mobile-filter-bar"]');
    this.orientBtnEl = q<HTMLButtonElement>('[data-action="toggle-orient"]');
    this.mobileOrientBtnEl = q<HTMLButtonElement>('[data-action="mobile-toggle-orient"]');
    this.mobileLightingBtnEl = q<HTMLButtonElement>('[data-action="mobile-lighting-toggle"]');
    this.mobileSheetTitleEl = q<HTMLElement>('[data-el="mobile-sheet-title"]');
    this.mobileSheetExpandBtnEl = q<HTMLButtonElement>('[data-action="mobile-sheet-expand"]');
    this.mobileDetailBadgeEl = q<HTMLElement>('[data-el="mobile-detail-badge"]');
    this.mobileFocusDotEl = q<HTMLElement>('[data-el="mobile-focus-dot"]');
    this.mobileZoneClearEl = q<HTMLButtonElement>('[data-action="mobile-clear-filters"]');
    this.toastEl = q<HTMLElement>('[data-el="toast"]');

    this.bindStaticEvents();
    this.updateFacts(facts);
    this.renderKpis(analytics);
    this.renderFocusTabs(analytics);
  }

  renderState(
    state: DashboardFilterState,
    households: HouseholdRecord[],
    analytics: GovernanceAnalytics,
  ): void {
    this.currentState = state;
    this.households = households;
    this.analytics = analytics;

    // 专题切换时联动聚焦清单默认页签（仍允许用户随时手动切）
    if (this.lastTheme !== state.theme) {
      if (state.theme === 'safety') {
        this.focusTab = 'workshops';
      } else if (state.theme === 'care') {
        this.focusTab = 'children';
      }
      this.lastTheme = state.theme;
    }

    // 同步全局状态属性（驱动纸质昼夜配色、面板收起、2D/漫游切换）
    this.wrapperEl.dataset.lighting = state.lighting;
    this.wrapperEl.dataset.view = state.viewMode;
    this.wrapperEl.dataset.theme = state.theme;
    this.wrapperEl.dataset.collapsed = String(state.panelsCollapsed);
    this.wrapperEl.dataset.masked = String(state.privacyMasked);

    // 移动端智能抽屉联动：选房自动滑出半屏「一户一档」；取消选房/切原村/大片区自动回落露沙盘
    if (this.isMobileViewport()) {
      if (state.viewMode === 'walk') {
        this.mobileSheet = 'collapsed';
        this.setMobileSearch(false);
      } else if (state.selectedHouseId !== this.prevSelectedHouseId) {
        if (state.selectedHouseId !== null) {
          this.mobileTab = 'detail';
          this.mobileSheet = 'half';
          this.setMobileSearch(false);
        } else if (this.mobileTab === 'detail') {
          this.mobileSheet = 'collapsed';
        }
      } else if (
        state.selectedVillage !== this.prevSelectedVillage &&
        state.selectedVillage !== null &&
        this.mobileTab === 'stats'
      ) {
        this.mobileSheet = 'collapsed';
      } else if (
        state.selectedZone !== this.prevSelectedZone &&
        state.selectedZone !== -1 &&
        this.mobileTab === 'stats'
      ) {
        this.mobileSheet = 'collapsed';
      }
    }
    this.prevSelectedHouseId = state.selectedHouseId;
    this.prevSelectedVillage = state.selectedVillage;
    this.prevSelectedZone = state.selectedZone;
    this.syncMobileChrome(state, households);

    // 1. 顶部 5 大专题 Tab
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-theme-btn]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.themeBtn === state.theme);
    });

    // 2. 光影切换
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-lighting-btn]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.lightingBtn === state.lighting);
    });

    // 3. 永久隐私脱敏保护标识（数据源层已脱敏）
    this.privacyBtnEl.classList.add('is-masked');
    this.privacyBtnEl.setAttribute('aria-pressed', 'true');
    const privacyText = this.privacyBtnEl.querySelector<HTMLElement>('[data-el="privacy-text"]');
    if (privacyText) {
      privacyText.textContent = '已脱敏';
    }
    this.privacyBtnEl.title = '为保护居民隐私，所有个人姓名与手机号已在数据源层永久脱敏';

    // 4. 收起 / 展开面板开关
    this.collapseBtnEl.classList.toggle('is-active', state.panelsCollapsed);
    const collapseText = this.collapseBtnEl.querySelector<HTMLElement>('[data-el="collapse-text"]');
    if (collapseText) {
      collapseText.textContent = state.panelsCollapsed ? '展开面板' : '收起面板';
    }

    // 5. 左侧 KPI 与筛选指示
    this.renderKpis(analytics);
    this.renderCardFilterActions(state);

    // 6. 右侧聚焦清单（困境儿童 / 家庭作坊 / 社区要地）
    this.renderFocusTabs(analytics);
    this.renderFocusList(state, analytics);

    // 7. 右侧 7 大海棠先锋包干网格
    this.renderGridList(state, analytics);

    // 8. 右下动态卡片（规划总览缩略图 ↔ 一户一档）
    this.renderDynamicCard(state, households, analytics);

    // 9. 底部共治人群快筛与视角控制
    this.renderFilterBar(state, analytics);
    this.renderViewControls(state);

    // 若搜索下拉框当前打开，响应脱敏切换及时刷新
    if (this.searchDropdownEl.classList.contains('is-open')) {
      this.renderSearchDropdown();
    }
  }

  updateFacts(facts: CommunityFacts): void {
    this.facts = facts;
    this.brandTitleEl.innerHTML = `${escapeHtml(facts.name)}<span class="brand-title-ext"> · 城乡共治数字沙盘</span>`;
    this.brandSubtitleEl.textContent = `苏州 · ${facts.subName}`;

    this.factsGeoEl.innerHTML = `
      <span>${escapeHtml(facts.district)}</span>
      <span class="facts-geo-dot">·</span>
      <span>${escapeHtml(facts.roads.center)}</span>
      <span class="facts-geo-dot">·</span>
      <span>${escapeHtml(facts.roads.eastRiver)}</span>
    `;
    this.factsSummaryEl.textContent = facts.summary;

    if (facts.sources.length > 0) {
      this.factsSourcesEl.innerHTML = facts.sources
        .map(
          (src) => `
            <a
              class="facts-source-link"
              href="${escapeHtml(src.url)}"
              target="_blank"
              rel="noopener noreferrer"
            >${escapeHtml(src.label)} ↗</a>
          `,
        )
        .join('');
    } else {
      this.factsSourcesEl.innerHTML = '';
    }
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 2600);
  }

  private buildSkeletonHtml(facts: CommunityFacts): string {
    const themeTabsHtml = THEME_ITEMS.map(
      (t) => `
        <button type="button" class="theme-tab" data-theme-btn="${t.key}">
          <span class="theme-tab-dot"></span>
          <span>${t.label}</span>
        </button>
      `,
    ).join('');

    return `
      <div
        class="blq-dashboard"
        data-lighting="day"
        data-view="3d"
        data-theme="overview"
        data-collapsed="false"
        data-masked="true"
        data-mobile-sheet="collapsed"
        data-mobile-tab="stats"
        data-mobile-search="false"
      >
        <!-- 全屏 3D / 2D 舞台层 -->
        <div class="stage-layer">
          <canvas class="scene-canvas" data-el="scene-canvas"></canvas>
          <div class="label-layer" data-el="label-layer"></div>
          <div class="plan2d-layer" data-el="plan2d-layer"></div>
        </div>

        <!-- 顶部政务指挥栏 -->
        <header class="top-header">
          <div class="brand-block">
            <div class="brand-emblem" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 28 28" fill="none">
                <path d="M3.5 13.5C7 12.2 10.5 9.6 14 6.2C17.5 9.6 21 12.2 24.5 13.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M6.5 12.6V21.5H21.5V12.6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M11.6 21.5V16.2H16.4V21.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M4.5 23.5H23.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.65"/>
              </svg>
            </div>
            <div class="brand-text">
              <div class="brand-title-row">
                <h1 class="brand-title" data-el="brand-title">${escapeHtml(facts.name)}<span class="brand-title-ext"> · 城乡共治数字沙盘</span></h1>
                <span class="brand-seal">苏式沙盘</span>
              </div>
              <div class="brand-subtitle" data-el="brand-subtitle">苏州 · ${escapeHtml(facts.subName)}</div>
            </div>
          </div>

          <nav class="theme-tabs" aria-label="治理专题切换">
            ${themeTabsHtml}
          </nav>

          <div class="header-tools">
            <div class="search-wrap" data-el="search-wrap">
              <div class="search-box">
                <span class="search-icon" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="11" cy="11" r="7.5"/>
                    <path d="m20 20-3.8-3.8"/>
                  </svg>
                </span>
                <input
                  type="text"
                  class="search-input"
                  data-el="search-input"
                  placeholder="搜门牌 / 姓氏 / 商铺 / 作坊..."
                  autocomplete="off"
                  spellcheck="false"
                  aria-label="检索门牌、脱敏姓氏、临街商铺或家庭作坊"
                />
                <button
                  type="button"
                  class="search-clear"
                  data-el="search-clear"
                  aria-label="清空搜索"
                  title="清空"
                >×</button>
                <button
                  type="button"
                  class="mobile-search-cancel"
                  data-action="mobile-search-close"
                >取消</button>
              </div>
              <div class="search-dropdown blq-scroll" data-el="search-dropdown" role="listbox"></div>
            </div>

            <button
              type="button"
              class="tool-btn mobile-search-trigger"
              data-action="mobile-search-open"
              aria-label="搜索门牌、户主、先锋或作坊"
              title="搜索"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7.5"/>
                <path d="m20 20-3.8-3.8"/>
              </svg>
            </button>

            <button
              type="button"
              class="tool-btn mobile-lighting-btn"
              data-action="mobile-lighting-toggle"
              title="切换晴日 / 傍晚光影"
            >
              <span data-el="mobile-lighting-text">☀ 晴日</span>
            </button>

            <div class="segmented-control" role="group" aria-label="光影氛围切换">
              <button type="button" class="seg-btn is-active" data-lighting-btn="day" title="晴日江南实景光照">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4"/>
                  <path d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77"/>
                </svg>
                <span>晴日</span>
              </button>
              <button type="button" class="seg-btn" data-lighting-btn="dusk" title="傍晚人间烟火暖灯光照">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 10V3"/>
                  <path d="m4.93 10.93 1.41 1.41"/>
                  <path d="M2 18h2"/>
                  <path d="M20 18h2"/>
                  <path d="m19.07 10.93-1.41 1.41"/>
                  <path d="M22 22H2"/>
                  <path d="M16 18a4 4 0 0 0-8 0"/>
                </svg>
                <span>傍晚</span>
              </button>
            </div>

            <button type="button" class="tool-btn is-masked" data-el="privacy-btn" aria-pressed="true">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
              <span data-el="privacy-text">已脱敏</span>
            </button>

            <button type="button" class="tool-btn" data-el="collapse-btn" title="收起或展开两侧数据面板，沉浸观赏沙盘">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2"/>
                <path d="M9 4v16"/>
                <path d="M15 4v16"/>
              </svg>
              <span class="btn-label-long" data-el="collapse-text">收起面板</span>
            </button>
          </div>
        </header>

        <!-- 左侧悬浮数据列（3 卡） -->
        <aside class="side-col side-left" aria-label="社区概况与规划统计">
          <section class="panel-card card-kpi">
            <div class="card-header">
              <div class="card-title-group">
                <span class="card-title-bar"></span>
                <h2 class="card-title">社区人居总览</h2>
              </div>
              <span class="card-badge tabular" data-el="occupancy-badge">入住率 --</span>
            </div>
            <div class="kpi-grid" data-el="kpi-grid"></div>
          </section>

          <section class="panel-card card-village">
            <div class="card-header">
              <div class="card-title-group">
                <span class="card-title-bar is-water"></span>
                <h2 class="card-title">原村安置归属</h2>
              </div>
              <div data-el="village-filter-action"></div>
            </div>
            <div class="chart-slot chart-slot-village" data-el="village-chart"></div>
          </section>

          <section class="panel-card card-zone-row">
            <div class="card-header">
              <div class="card-title-group">
                <span class="card-title-bar"></span>
                <h2 class="card-title">片区与排布密度</h2>
              </div>
              <div data-el="zone-filter-action"></div>
            </div>
            <div class="chart-slot chart-slot-zone" data-el="zone-row-chart"></div>
          </section>
        </aside>

        <!-- 右侧悬浮治理列（3 卡） -->
        <aside class="side-col side-right" aria-label="重点治理与一户一档">
          <section class="panel-card card-focus">
            <div class="card-header">
              <div class="card-title-group">
                <span class="card-title-bar is-gold"></span>
                <h2 class="card-title">重点关爱与安全聚焦</h2>
              </div>
              <span class="card-badge is-gold">点击定位</span>
            </div>
            <div class="mobile-filter-wrap" data-el="mobile-filter-bar"></div>
            <div class="focus-tabs" data-el="focus-tabs" role="tablist"></div>
            <div class="focus-list blq-scroll" data-el="focus-list"></div>
          </section>

          <section class="panel-card card-grids">
            <div class="card-header">
              <div class="card-title-group">
                <span class="card-title-bar is-red"></span>
                <h2 class="card-title">海棠先锋 7 大包干网格</h2>
              </div>
              <div data-el="grid-filter-action"></div>
            </div>
            <div class="grid-list blq-scroll" data-el="grid-list"></div>
          </section>

          <section class="panel-card card-dynamic">
            <!-- 默认态：规划总览缩略图 + 社区真实概况 -->
            <div class="overview-subview" data-el="overview-subview">
              <div class="card-header">
                <div class="card-title-group">
                  <span class="card-title-bar"></span>
                  <h2 class="card-title">规划总览缩略图</h2>
                </div>
                <div style="display:flex;align-items:center;gap:5px;">
                  <span class="card-badge tabular" data-el="match-count-badge">356 户</span>
                  <button
                    type="button"
                    class="card-clear-btn"
                    data-el="overview-clear-btn"
                    style="display:none;"
                  >重置</button>
                </div>
              </div>
              <div class="mini-radar-slot" data-el="mini-radar"></div>
              <div class="facts-body blq-scroll">
                <div class="facts-geo-line" data-el="facts-geo"></div>
                <p class="facts-summary" data-el="facts-summary"></p>
                <div class="facts-provenance">
                  <span class="facts-provenance-label">底图依据：城南花苑南区实景航拍与社区网格实录图</span>
                  <div class="facts-sources" data-el="facts-sources"></div>
                </div>
              </div>
            </div>

            <!-- 选中态：一户一档详情卡 -->
            <div class="household-subview is-hidden" data-el="household-subview"></div>
          </section>
        </aside>

        <!-- 底部居中悬浮快筛与视角控制栏 -->
        <div class="bottom-dock" aria-label="快捷筛选与视角控制">
          <div class="dock-row dock-filters" data-el="filter-bar"></div>
          <div class="dock-row dock-views">
            <button type="button" class="view-btn is-active" data-view-zone="-1">全区鸟瞰</button>
            <button type="button" class="view-btn" data-view-zone="0">东片</button>
            <button type="button" class="view-btn" data-view-zone="1">中片</button>
            <button type="button" class="view-btn" data-view-zone="2">西片</button>
            <span class="dock-sep" aria-hidden="true"></span>
            <button type="button" class="view-btn" data-mode-btn="2d">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2"/>
                <path d="M3 9h18M9 21V9"/>
              </svg>
              <span>2D 共治图</span>
            </button>
            <button type="button" class="view-btn is-orient" data-action="toggle-orient" title="切换 2D 平面图朝向（北上实景 / 原表南上）">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4"/>
              </svg>
              <span data-el="orient-text">视角翻转：北上</span>
            </button>
            <button type="button" class="view-btn" data-mode-btn="walk">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="13" cy="4.5" r="2"/>
                <path d="M10.5 21l2-6.5 2.5 2V21M9 12.5l2.5-3.5 3.5 1.5 2.5 2"/>
              </svg>
              <span>街景漫游</span>
            </button>
            <span class="dock-sep" aria-hidden="true"></span>
            <button type="button" class="view-btn" data-action="reset-view" title="复位至全区最佳鸟瞰视角">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
                <path d="M3 3v5h5"/>
              </svg>
              <span>视角复位</span>
            </button>
            <button type="button" class="view-icon-btn" data-action="zoom-in" title="拉近视角" aria-label="拉近视角">+</button>
            <button type="button" class="view-icon-btn" data-action="zoom-out" title="拉远视角" aria-label="拉远视角">−</button>
          </div>
        </div>

        <!-- 移动端专属：右侧悬浮地图工具条（高德/规划展陈风格） -->
        <div class="mobile-map-tools" aria-label="快捷沙盘控制">
          <button type="button" class="mtool-btn" data-mode-btn="2d" title="切换 2D 共治平面图">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2"/>
              <path d="M3 9h18M9 21V9"/>
            </svg>
            <span data-el="mobile-2d-label">2D</span>
          </button>
          <button type="button" class="mtool-btn is-orient" data-action="mobile-toggle-orient" title="翻转 2D 朝向">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4"/>
            </svg>
            <span data-el="mobile-orient-text">北上</span>
          </button>
          <button type="button" class="mtool-btn" data-mode-btn="walk" title="进入街景漫游">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="13" cy="4.5" r="2"/>
              <path d="M10.5 21l2-6.5 2.5 2V21M9 12.5l2.5-3.5 3.5 1.5 2.5 2"/>
            </svg>
            <span>漫游</span>
          </button>
          <button type="button" class="mtool-btn" data-action="reset-view" title="复位全景视角">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
              <path d="M3 3v5h5"/>
            </svg>
            <span>复位</span>
          </button>
          <div class="mtool-zoom-pair">
            <button type="button" class="mtool-zoom-btn" data-action="zoom-in" aria-label="拉近">+</button>
            <button type="button" class="mtool-zoom-btn" data-action="zoom-out" aria-label="拉远">−</button>
          </div>
        </div>

        <!-- 移动端专属：悬浮片区快切胶囊 -->
        <div class="mobile-zone-bar" aria-label="快速切换片区">
          <button type="button" class="mzone-btn is-active" data-view-zone="-1">全区</button>
          <button type="button" class="mzone-btn" data-view-zone="0">东片</button>
          <button type="button" class="mzone-btn" data-view-zone="1">中片</button>
          <button type="button" class="mzone-btn" data-view-zone="2">西片</button>
          <button type="button" class="mzone-clear" data-action="mobile-clear-filters">清除筛选 ×</button>
        </div>

        <!-- 移动端专属：底部抽屉吸顶把手栏 -->
        <div class="mobile-sheet-header" data-el="mobile-sheet-header">
          <div class="mobile-sheet-grab" aria-hidden="true"></div>
          <div class="mobile-sheet-bar-row">
            <span class="mobile-sheet-title" data-el="mobile-sheet-title">社区人居统计</span>
            <div class="mobile-sheet-actions">
              <button type="button" class="msheet-btn" data-action="mobile-sheet-expand">展开全屏</button>
              <button type="button" class="msheet-btn is-close" data-action="mobile-sheet-close">收起</button>
            </div>
          </div>
        </div>

        <!-- 移动端专属：底部 4 页签常驻导航栏 -->
        <nav class="mobile-tabbar" aria-label="移动端看板页签">
          <button type="button" class="mtab-btn" data-mobile-tab-btn="stats">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 3v18h18"/>
              <path d="M7 16v-5M12 16V8M17 16v-8"/>
            </svg>
            <span>总览图表</span>
          </button>
          <button type="button" class="mtab-btn" data-mobile-tab-btn="grids">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1"/>
              <rect x="14" y="3" width="7" height="7" rx="1"/>
              <rect x="3" y="14" width="7" height="7" rx="1"/>
              <rect x="14" y="14" width="7" height="7" rx="1"/>
            </svg>
            <span>海棠网格</span>
          </button>
          <button type="button" class="mtab-btn" data-mobile-tab-btn="focus">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
            </svg>
            <span>重点聚焦</span>
            <span class="mtab-dot" data-el="mobile-focus-dot"></span>
          </button>
          <button type="button" class="mtab-btn" data-mobile-tab-btn="detail">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>
            </svg>
            <span data-el="mobile-detail-label">规划档案</span>
            <span class="mtab-badge" data-el="mobile-detail-badge"></span>
          </button>
        </nav>

        <!-- 第一人称街景漫游专属极简控制条 -->
        <div class="walk-hud" aria-label="第一人称街景漫游控制条">
          <span class="walk-badge">实景街巷漫游</span>
          <div class="walk-spot-group">
            <button type="button" class="walk-spot-btn" data-walk-spot="station">北门服务站</button>
            <button type="button" class="walk-spot-btn" data-walk-spot="yangzhong">扬中路中轴</button>
            <button type="button" class="walk-spot-btn" data-walk-spot="teahouse">421 老茶馆</button>
          </div>
          <span class="walk-hint">
            <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 · 拖拽环顾 · <kbd>Esc</kbd> 退出
          </span>
          <button type="button" class="walk-exit-btn" data-action="exit-walk">退出漫游</button>
        </div>

        <!-- 移动端第一人称街景触控方向盘（清晰 ← → ↑ ↓ 移动键，滑动画面环顾四周） -->
        <div class="mobile-walk-pad" aria-label="街景触控移动方向键">
          <button type="button" class="mwalk-key is-up" data-walk-key="KeyW" aria-label="前进">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 19V5M5 12l7-7 7 7"/>
            </svg>
          </button>
          <button type="button" class="mwalk-key is-left" data-walk-key="KeyA" aria-label="左移">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </button>
          <button type="button" class="mwalk-key is-down" data-walk-key="KeyS" aria-label="后退">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14M5 12l7 7 7-7"/>
            </svg>
          </button>
          <button type="button" class="mwalk-key is-right" data-walk-key="KeyD" aria-label="右移">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 12h14M12 5l7 7-7 7"/>
            </svg>
          </button>
        </div>

        <!-- 轻量 Toast 反馈 -->
        <div class="blq-toast" data-el="toast" role="status" aria-live="polite"></div>
      </div>
    `;
  }

  private bindStaticEvents(): void {
    // 顶部 5 大专题
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-theme-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const theme = btn.dataset.themeBtn as ThemeMode | undefined;
        if (theme) this.actions.onChangeTheme(theme);
      });
    });

    // 晴日 / 傍晚切换
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-lighting-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lighting = btn.dataset.lightingBtn as LightingMode | undefined;
        if (lighting) this.actions.onChangeLighting(lighting);
      });
    });

    // 隐私脱敏保护标识说明
    this.privacyBtnEl.addEventListener('click', () => this.actions.onTogglePrivacyMask());

    // 收起 / 展开面板
    this.collapseBtnEl.addEventListener('click', () => this.actions.onTogglePanels());

    // 搜索框实时联想
    this.searchInputEl.addEventListener('input', () => {
      const val = this.searchInputEl.value;
      this.searchClearEl.classList.toggle('is-visible', val.trim().length > 0);
      this.updateSearchResults(val);
    });

    this.searchInputEl.addEventListener('focus', () => {
      if (this.searchInputEl.value.trim().length > 0) {
        this.updateSearchResults(this.searchInputEl.value);
      }
    });

    this.searchInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeSearchDropdown();
        this.searchInputEl.blur();
        return;
      }
      if (!this.searchDropdownEl.classList.contains('is-open')) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.searchResults.length > 0) {
          this.searchFocusedIdx = (this.searchFocusedIdx + 1) % this.searchResults.length;
          this.highlightSearchItem();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.searchResults.length > 0) {
          this.searchFocusedIdx =
            (this.searchFocusedIdx - 1 + this.searchResults.length) % this.searchResults.length;
          this.highlightSearchItem();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const pick =
          this.searchResults[this.searchFocusedIdx >= 0 ? this.searchFocusedIdx : 0];
        if (pick) {
          this.selectSearchResult(pick);
        }
      }
    });

    this.searchClearEl.addEventListener('click', () => {
      this.searchInputEl.value = '';
      this.searchClearEl.classList.remove('is-visible');
      this.closeSearchDropdown();
      this.searchInputEl.focus();
    });

    // 点击外部收起搜索联想
    document.addEventListener('mousedown', (e) => {
      const target = e.target as Node | null;
      const searchWrap = this.wrapperEl.querySelector('[data-el="search-wrap"]');
      if (searchWrap && target && !searchWrap.contains(target)) {
        this.closeSearchDropdown();
      }
    });

    // 总览卡片重置筛选
    this.overviewClearBtnEl.addEventListener('click', () => {
      this.clearSearchInput();
      this.actions.onClearFilters();
    });

    // 底部片区预设
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-view-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = Number(btn.dataset.viewZone);
        const zone = (raw === 0 || raw === 1 || raw === 2 ? raw : -1) as ZoneId | -1;
        if (zone === -1) {
          if (this.currentState?.viewMode !== '3d') {
            this.actions.onChangeViewMode('3d');
          }
          this.actions.onSelectZone(-1);
        } else {
          const isSame = this.currentState?.selectedZone === zone;
          this.actions.onSelectZone(isSame ? -1 : zone);
        }
      });
    });

    // 底部 2D / 街景漫游切换
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-mode-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.modeBtn as ViewMode | undefined;
        if (!mode) return;
        if (mode === '2d') {
          this.actions.onChangeViewMode(this.currentState?.viewMode === '2d' ? '3d' : '2d');
        } else if (mode === 'walk') {
          this.actions.onChangeViewMode('walk');
        }
      });
    });

    // 2D 视角翻转
    this.orientBtnEl.addEventListener('click', () => this.actions.onTogglePlanOrientation());
    this.mobileOrientBtnEl.addEventListener('click', () => this.actions.onTogglePlanOrientation());

    // 移动端搜索展收
    this.wrapperEl
      .querySelector<HTMLButtonElement>('[data-action="mobile-search-open"]')
      ?.addEventListener('click', () => {
        this.setMobileSearch(true);
        window.setTimeout(() => this.searchInputEl.focus(), 40);
      });
    this.wrapperEl
      .querySelector<HTMLButtonElement>('[data-action="mobile-search-close"]')
      ?.addEventListener('click', () => {
        this.clearSearchInput();
        this.setMobileSearch(false);
        this.searchInputEl.blur();
      });

    // 移动端晴日/傍晚单按钮切换
    this.mobileLightingBtnEl.addEventListener('click', () => {
      const next: LightingMode = this.currentState?.lighting === 'dusk' ? 'day' : 'dusk';
      this.actions.onChangeLighting(next);
    });

    // 移动端一键清除筛选
    this.mobileZoneClearEl.addEventListener('click', () => {
      this.clearSearchInput();
      this.actions.onClearFilters();
    });

    // 移动端底部 4 页签抽屉控制
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-mobile-tab-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.mobileTabBtn as MobileTabKey | undefined;
        if (!tab) return;
        if (this.mobileTab === tab && this.mobileSheet !== 'collapsed') {
          this.mobileSheet = 'collapsed';
        } else {
          this.mobileTab = tab;
          this.mobileSheet = 'half';
        }
        if (this.currentState) {
          this.syncMobileChrome(this.currentState, this.households);
        }
      });
    });

    this.mobileSheetExpandBtnEl.addEventListener('click', () => {
      this.mobileSheet = this.mobileSheet === 'full' ? 'half' : 'full';
      if (this.currentState) {
        this.syncMobileChrome(this.currentState, this.households);
      }
    });

    this.wrapperEl
      .querySelector<HTMLButtonElement>('[data-action="mobile-sheet-close"]')
      ?.addEventListener('click', () => {
        this.mobileSheet = 'collapsed';
        if (this.currentState) {
          this.syncMobileChrome(this.currentState, this.households);
        }
      });

    // 移动端抽屉把手上下轻扫手势
    const sheetHeader = this.wrapperEl.querySelector<HTMLElement>('[data-el="mobile-sheet-header"]');
    if (sheetHeader) {
      let swipeStartY = 0;
      sheetHeader.addEventListener(
        'touchstart',
        (e) => {
          swipeStartY = e.touches[0]?.clientY ?? 0;
        },
        { passive: true },
      );
      sheetHeader.addEventListener(
        'touchend',
        (e) => {
          const endY = e.changedTouches[0]?.clientY ?? swipeStartY;
          const dy = endY - swipeStartY;
          if (dy > 28) {
            this.mobileSheet = this.mobileSheet === 'full' ? 'half' : 'collapsed';
            if (this.currentState) this.syncMobileChrome(this.currentState, this.households);
          } else if (dy < -28) {
            this.mobileSheet = this.mobileSheet === 'collapsed' ? 'half' : 'full';
            if (this.currentState) this.syncMobileChrome(this.currentState, this.households);
          }
        },
        { passive: true },
      );
    }

    // 视角复位 / 缩放（桌面与移动端按钮统一绑定）
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-action="reset-view"]').forEach((btn) => {
      btn.addEventListener('click', () => this.actions.onResetView());
    });
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-action="zoom-in"]').forEach((btn) => {
      btn.addEventListener('click', () => this.actions.onZoom(0.82));
    });
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-action="zoom-out"]').forEach((btn) => {
      btn.addEventListener('click', () => this.actions.onZoom(1.22));
    });

    // 移动端街景漫游触控方向盘（同时兼容 Touch 与 Mouse，去 setPointerCapture 防 WebKit 中断，且轻点即走一步）
    const activeWalkButtons = new Set<HTMLButtonElement>();
    const releaseAllWalkKeys = () => {
      activeWalkButtons.forEach((b) => {
        const c = b.dataset.walkKey as 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD' | undefined;
        b.classList.remove('is-pressed');
        if (c) this.actions.onWalkKey?.(c, false);
      });
      activeWalkButtons.clear();
    };
    window.addEventListener('blur', releaseAllWalkKeys);

    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-walk-key]').forEach((btn) => {
      const code = btn.dataset.walkKey as 'KeyW' | 'KeyA' | 'KeyS' | 'KeyD' | undefined;
      if (!code) return;
      let touchActive = false;

      const startHold = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        if (!activeWalkButtons.has(btn)) {
          activeWalkButtons.add(btn);
          btn.classList.add('is-pressed');
          this.actions.onWalkStep?.(code);
          this.actions.onWalkKey?.(code, true);
        }
      };
      const endHold = (e: Event) => {
        e.stopPropagation();
        if (activeWalkButtons.has(btn)) {
          activeWalkButtons.delete(btn);
          btn.classList.remove('is-pressed');
          this.actions.onWalkKey?.(code, false);
        }
      };

      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });
      btn.addEventListener(
        'touchstart',
        (e) => {
          touchActive = true;
          startHold(e);
        },
        { passive: false },
      );
      btn.addEventListener('touchend', (e) => {
        endHold(e);
        window.setTimeout(() => {
          touchActive = false;
        }, 350);
      });
      btn.addEventListener('touchcancel', (e) => {
        endHold(e);
        touchActive = false;
      });
      btn.addEventListener('mousedown', (e) => {
        if (touchActive) return;
        startHold(e);
      });
      btn.addEventListener('mouseup', (e) => {
        if (touchActive) return;
        endHold(e);
      });
      btn.addEventListener('mouseleave', (e) => {
        if (touchActive) return;
        endHold(e);
      });
    });

    // 街景漫游快捷传送 & 退出
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-walk-spot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spot = btn.dataset.walkSpot as 'north' | 'station' | 'yangzhong' | 'teahouse' | undefined;
        if (spot) this.actions.onWalkSpot(spot);
      });
    });
    this.wrapperEl
      .querySelector<HTMLButtonElement>('[data-action="exit-walk"]')
      ?.addEventListener('click', () => this.actions.onExitWalk());
  }

  private renderKpis(analytics: GovernanceAnalytics): void {
    const key = `${analytics.occupiedCount}|${analytics.vacantCount}|${analytics.totalPlots}`;
    if (this.lastKpiKey === key) return;
    this.lastKpiKey = key;

    const rateText = `${(analytics.occupancyRate * 100).toFixed(1)}%`;
    this.occupancyBadgeEl.textContent = `入住率 ${rateText}`;

    const activeVillages = analytics.villageStats.filter((v) => v.count > 0);
    const topVillage = [...activeVillages].sort((a, b) => b.count - a.count)[0];
    const topVillageText = topVillage
      ? `${VILLAGES[topVillage.key].name}居首 · ${topVillage.count} 户`
      : '5 个原村安置';

    const partyTotal = SPECIAL_TAGS.party.legendTotal;
    const pioneerTotal = SPECIAL_TAGS.pioneer.legendTotal;
    const childTotal = SPECIAL_TAGS.child.legendTotal;
    const disabledTotal = SPECIAL_TAGS.disabled.legendTotal;
    const courierTotal = SPECIAL_TAGS.courier.legendTotal;
    const careTotal = childTotal + disabledTotal;

    this.kpiGridEl.innerHTML = `
      <button type="button" class="kpi-tile tone-brand" data-kpi-theme="overview" title="切换至实景总览">
        <span class="kpi-label">
          <span>实住户数</span>
          <span class="kpi-dot" style="background:var(--brand);"></span>
        </span>
        <span class="kpi-value-row">
          <span class="kpi-value">${analytics.occupiedCount}</span>
          <span class="kpi-unit">户</span>
        </span>
        <span class="kpi-sub">空置 ${analytics.vacantCount} 处 · 共 ${analytics.totalPlots} 宅基</span>
      </button>

      <button type="button" class="kpi-tile" data-kpi-theme="village" title="切换至原村归属专题">
        <span class="kpi-label">
          <span>原村归属</span>
          <span class="kpi-dot" style="background:#5A9E6F;"></span>
        </span>
        <span class="kpi-value-row">
          <span class="kpi-value">${activeVillages.length || 5}</span>
          <span class="kpi-unit">个原村</span>
        </span>
        <span class="kpi-sub">${escapeHtml(topVillageText)}</span>
      </button>

      <button type="button" class="kpi-tile tone-red" data-kpi-theme="grid" title="切换至海棠先锋网格专题">
        <span class="kpi-label">
          <span>党建先锋</span>
          <span class="kpi-dot" style="background:var(--red);"></span>
        </span>
        <span class="kpi-value-row">
          <span class="kpi-value">${partyTotal}</span>
          <span class="kpi-unit">党员 · ${pioneerTotal} 先锋</span>
        </span>
        <span class="kpi-sub">7 大海棠先锋网格全覆盖</span>
      </button>

      <button type="button" class="kpi-tile tone-water" data-kpi-theme="care" title="切换至重点关爱专题">
        <span class="kpi-label">
          <span>重点服务</span>
          <span class="kpi-dot" style="background:var(--water);"></span>
        </span>
        <span class="kpi-value-row">
          <span class="kpi-value">${careTotal}</span>
          <span class="kpi-unit">关爱 · ${courierTotal} 外卖</span>
        </span>
        <span class="kpi-sub">${childTotal} 困境儿童 · ${disabledTotal} 残疾人</span>
      </button>
    `;

    this.kpiGridEl.querySelectorAll<HTMLButtonElement>('[data-kpi-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const theme = btn.dataset.kpiTheme as ThemeMode | undefined;
        if (theme) this.actions.onChangeTheme(theme);
      });
    });
  }

  private renderCardFilterActions(state: DashboardFilterState): void {
    const key = `${state.selectedVillage ?? ''}|${state.selectedZone}|${state.selectedGridId ?? ''}`;
    if (this.lastCardActionKey === key) return;
    this.lastCardActionKey = key;

    // 原村筛选清除条
    if (state.selectedVillage) {
      const vMeta = VILLAGES[state.selectedVillage];
      this.villageFilterActionEl.innerHTML = `
        <button type="button" class="card-clear-btn" data-clear-village="true" title="取消原村筛选">
          <span>${escapeHtml(vMeta.name)}</span>
          <span>×</span>
        </button>
      `;
      this.villageFilterActionEl
        .querySelector('[data-clear-village]')
        ?.addEventListener('click', () => this.actions.onSelectVillage(null));
    } else {
      this.villageFilterActionEl.innerHTML = `<span class="card-badge">5 原村</span>`;
    }

    // 片区筛选清除条
    if (state.selectedZone !== -1) {
      this.zoneFilterActionEl.innerHTML = `
        <button type="button" class="card-clear-btn" data-clear-zone="true" title="恢复全区统计">
          <span>${escapeHtml(ZONE_NAMES[state.selectedZone])}</span>
          <span>×</span>
        </button>
      `;
      this.zoneFilterActionEl
        .querySelector('[data-clear-zone]')
        ?.addEventListener('click', () => this.actions.onSelectZone(-1));
    } else {
      this.zoneFilterActionEl.innerHTML = `<span class="card-badge">3 片 · 11 排</span>`;
    }

    // 网格筛选清除条
    if (state.selectedGridId !== null) {
      this.gridFilterActionEl.innerHTML = `
        <button type="button" class="card-clear-btn" data-clear-grid="true" title="取消网格聚焦">
          <span>网格 ${state.selectedGridId}</span>
          <span>×</span>
        </button>
      `;
      this.gridFilterActionEl
        .querySelector('[data-clear-grid]')
        ?.addEventListener('click', () => this.actions.onSelectGrid(null));
    } else {
      this.gridFilterActionEl.innerHTML = `<span class="card-badge is-red">7 网格</span>`;
    }
  }

  private renderFocusTabs(analytics: GovernanceAnalytics): void {
    const key = `${this.focusTab}|${analytics.childrenHouseholds.length}|${analytics.workshops.length}`;
    if (this.lastFocusTabsKey === key) return;
    this.lastFocusTabsKey = key;

    const tabs: Array<{ key: FocusTabKey; label: string; count: number }> = [
      { key: 'children', label: '困境儿童', count: analytics.childrenHouseholds.length },
      { key: 'workshops', label: '家庭作坊', count: analytics.workshops.length },
      { key: 'landmarks', label: '社区要地', count: 3 },
    ];

    this.focusTabsEl.innerHTML = tabs
      .map(
        (t) => `
          <button
            type="button"
            role="tab"
            class="focus-tab-btn ${this.focusTab === t.key ? 'is-active' : ''}"
            aria-selected="${this.focusTab === t.key}"
            data-focus-tab="${t.key}"
          >
            <span>${t.label}</span>
            <span class="focus-tab-count">(${t.count})</span>
          </button>
        `,
      )
      .join('');

    this.focusTabsEl.querySelectorAll<HTMLButtonElement>('[data-focus-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.focusTab as FocusTabKey | undefined;
        if (!nextTab || nextTab === this.focusTab) return;
        this.focusTab = nextTab;
        this.lastFocusKey = '';
        if (this.currentState) {
          this.renderFocusTabs(this.analytics);
          this.renderFocusList(this.currentState, this.analytics);
        }
      });
    });
  }

  private renderFocusList(state: DashboardFilterState, analytics: GovernanceAnalytics): void {
    const key = `${this.focusTab}|${state.privacyMasked}|${state.selectedHouseId ?? 'none'}|${analytics.childrenHouseholds.length}|${analytics.workshops.length}`;
    if (this.lastFocusKey === key) return;
    this.lastFocusKey = key;

    if (this.focusTab === 'children') {
      const items = analytics.childrenHouseholds;
      if (items.length === 0) {
        this.focusListEl.innerHTML = `<div class="focus-empty">暂无登记条目</div>`;
        return;
      }
      this.focusListEl.innerHTML = items
        .map((h) => {
          const names = h.names.map((n) => formatPersonName(n, state.privacyMasked)).join('、');
          const villageName = h.village ? `${VILLAGES[h.village].name}村` : '';
          const selected = state.selectedHouseId === h.id;
          return `
            <button
              type="button"
              class="focus-row ${selected ? 'is-selected' : ''}"
              data-focus-house="${h.id}"
            >
              <span class="focus-row-left">
                <span class="door-pill is-gold">${h.id}号</span>
                <span class="focus-row-info">
                  <span class="focus-row-title">${escapeHtml(names || `${h.id} 号住户`)}</span>
                  <span class="focus-row-sub">${escapeHtml(h.zoneName)} · 第 ${h.row} 排${villageName ? ` · ${escapeHtml(villageName)}` : ''}</span>
                </span>
              </span>
              <span class="focus-row-tag is-child">☀ 困境儿童</span>
            </button>
          `;
        })
        .join('');
    } else if (this.focusTab === 'workshops') {
      const items = analytics.workshops;
      if (items.length === 0) {
        this.focusListEl.innerHTML = `<div class="focus-empty">暂无作坊标注条目</div>`;
        return;
      }
      this.focusListEl.innerHTML = items
        .map((h) => {
          const names = h.names.map((n) => formatPersonName(n, state.privacyMasked)).join('、');
          const selected = state.selectedHouseId === h.id;
          return `
            <button
              type="button"
              class="focus-row ${selected ? 'is-selected' : ''}"
              data-focus-house="${h.id}"
            >
              <span class="focus-row-left">
                <span class="door-pill">${h.id}号</span>
                <span class="focus-row-info">
                  <span class="focus-row-title">${escapeHtml(names || `${h.id} 号住户`)}</span>
                  <span class="focus-row-sub">${escapeHtml(h.zoneName)} · 第 ${h.row} 排 · 网格 ${h.gridId}</span>
                </span>
              </span>
              <span class="focus-row-tag is-workshop" title="${escapeHtml(h.workshop ?? '')}">
                ${escapeHtml(h.workshop ?? '家庭作坊')}
              </span>
            </button>
          `;
        })
        .join('');
    } else {
      const teahouseSelected = state.selectedHouseId === 421;
      this.focusListEl.innerHTML = `
        <button
          type="button"
          class="focus-row"
          data-focus-station="true"
        >
          <span class="focus-row-left">
            <span class="door-pill is-red">北门东</span>
            <span class="focus-row-info">
              <span class="focus-row-title">白龙桥社区服务站</span>
              <span class="focus-row-sub">芦荡路与杨中路北门东侧 · 0512-63888837</span>
            </span>
          </span>
          <span class="focus-row-tag is-center">飞镜定位</span>
        </button>

        <button
          type="button"
          class="focus-row ${teahouseSelected ? 'is-selected' : ''}"
          data-focus-house="421"
        >
          <span class="focus-row-left">
            <span class="door-pill is-gold">421号</span>
            <span class="focus-row-info">
              <span class="focus-row-title">白龙桥社区老茶馆</span>
              <span class="focus-row-sub">西片 · 第 10 排 · 邻里茶叙与便民活动点</span>
            </span>
          </span>
          <span class="focus-row-tag is-workshop">一户一档</span>
        </button>

        <button
          type="button"
          class="focus-row"
          data-focus-walk="station"
        >
          <span class="focus-row-left">
            <span class="door-pill">北门</span>
            <span class="focus-row-info">
              <span class="focus-row-title">社区北门与服务站街景</span>
              <span class="focus-row-sub">${escapeHtml(this.facts.roads.north)} · ${escapeHtml(this.facts.roads.center)}北端主入口</span>
            </span>
          </span>
          <span class="focus-row-tag is-landmark">街景直达</span>
        </button>
      `;
    }

    this.focusListEl.querySelectorAll<HTMLButtonElement>('[data-focus-station]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.isMobileViewport()) {
          this.mobileSheet = 'collapsed';
          if (this.currentState) this.syncMobileChrome(this.currentState, this.households);
        }
        this.actions.onFocusServiceStation?.();
      });
    });

    this.focusListEl.querySelectorAll<HTMLButtonElement>('[data-focus-house]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.focusHouse);
        if (!Number.isNaN(id)) this.actions.onSelectHouse(id, true);
      });
    });

    this.focusListEl.querySelectorAll<HTMLButtonElement>('[data-focus-walk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const spot = btn.dataset.focusWalk as 'north' | 'station' | 'yangzhong' | 'teahouse' | undefined;
        if (spot) this.actions.onWalkSpot(spot);
      });
    });
  }

  private renderGridList(state: DashboardFilterState, analytics: GovernanceAnalytics): void {
    const key = `${state.selectedGridId ?? 'none'}|${state.privacyMasked}|${analytics.gridStats.length}`;
    if (this.lastGridKey === key) return;
    this.lastGridKey = key;

    this.gridListEl.innerHTML = analytics.gridStats
      .map((g) => {
        const active = state.selectedGridId === g.gridId;
        const nameDisplay = formatPersonName(g.name, state.privacyMasked);
        const phoneDisplay = formatPhone(g.phone, state.privacyMasked);
        return `
          <button
            type="button"
            class="grid-item ${active ? 'is-active' : ''}"
            data-grid-id="${g.gridId}"
            style="--grid-color:${g.color};--grid-soft:${g.softColor};"
            title="${active ? '再次点击取消网格筛选' : `点击聚焦第 ${g.gridId} 网格（${g.rangeLabel}）`}"
          >
            <span class="grid-item-stripe" style="background:${g.color};"></span>
            <div class="grid-item-top">
              <span class="grid-item-identity">
                <span class="grid-num" style="background:${g.color};">网${g.gridId}</span>
                <span class="grid-name">${escapeHtml(nameDisplay)}</span>
                <span class="grid-range">${escapeHtml(g.rangeLabel)}</span>
              </span>
              <span class="grid-phone">${escapeHtml(phoneDisplay)}</span>
            </div>
            <div class="grid-item-stats">
              <span class="grid-stat-pill">实住 <strong>${g.occupiedCount}</strong> 户</span>
              <span class="grid-stat-pill is-party">★ 党员 <strong>${g.partyCount}</strong></span>
              <span class="grid-stat-pill is-care">关爱 <strong>${g.careCount}</strong></span>
              ${
                g.workshopCount > 0
                  ? `<span class="grid-stat-pill is-workshop">作坊 <strong>${g.workshopCount}</strong></span>`
                  : ''
              }
            </div>
          </button>
        `;
      })
      .join('');

    this.gridListEl.querySelectorAll<HTMLButtonElement>('[data-grid-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gridId = Number(btn.dataset.gridId);
        if (Number.isNaN(gridId)) return;
        const isSame = this.currentState?.selectedGridId === gridId;
        if (this.isMobileViewport()) {
          this.mobileSheet = 'collapsed';
        }
        this.actions.onSelectGrid(isSame ? null : gridId);
      });
    });
  }

  private renderDynamicCard(
    state: DashboardFilterState,
    households: HouseholdRecord[],
    analytics: GovernanceAnalytics,
  ): void {
    const selectedHouse =
      state.selectedHouseId !== null
        ? households.find((h) => h.id === state.selectedHouseId) ?? null
        : null;

    if (selectedHouse) {
      this.overviewSubviewEl.classList.add('is-hidden');
      this.householdSubviewEl.classList.remove('is-hidden');

      const houseKey = `${selectedHouse.id}|${state.privacyMasked}`;
      if (this.lastHouseholdKey !== houseKey) {
        this.lastHouseholdKey = houseKey;
        renderHouseholdCard(this.householdSubviewEl, selectedHouse, state.privacyMasked, {
          onClose: () => this.actions.onSelectHouse(null, false),
          onWalkToDoor: (id) => this.actions.onWalkSpot({ houseId: id }),
          onFocusGrid: (gridId) => this.actions.onSelectGrid(gridId),
          onFocusVillage: (v) => this.actions.onSelectVillage(v),
        });
      }
    } else {
      this.lastHouseholdKey = '';
      this.householdSubviewEl.classList.add('is-hidden');
      this.overviewSubviewEl.classList.remove('is-hidden');

      const filtered = hasActiveContrastFilter(state);
      const matchedCount = filtered
        ? households.filter((h) => isHouseholdHighlighted(h, state)).length
        : analytics.occupiedCount;

      this.matchCountBadgeEl.textContent = filtered
        ? `命中 ${matchedCount} / ${analytics.occupiedCount} 户`
        : `实住 ${analytics.occupiedCount} 户`;
      this.overviewClearBtnEl.style.display = filtered ? 'inline-flex' : 'none';
    }
  }

  private renderFilterBar(state: DashboardFilterState, analytics: GovernanceAnalytics): void {
    const hasFilters = hasActiveContrastFilter(state);
    const key = `${state.selectedTags.join(',')}|${state.onlyWorkshops}|${hasFilters}|${analytics.workshops.length}|${SPECIAL_TAG_ORDER.map((t) => analytics.tagHouseCounts[t]).join(',')}`;
    if (this.lastFilterKey === key) return;
    this.lastFilterKey = key;

    const tagButtonsHtml = SPECIAL_TAG_ORDER.map((tagKey) => {
      const meta = SPECIAL_TAGS[tagKey];
      const legendTotal = meta.legendTotal;
      const houseCount = analytics.tagHouseCounts[tagKey] ?? 0;
      const active = state.selectedTags.includes(tagKey);
      const hasGap = houseCount !== legendTotal;
      const tooltip = hasGap
        ? `${meta.label}：图2社区统计共 ${legendTotal} 人，平面图标注定位 ${houseCount} 户`
        : `${meta.label}：图2统计共 ${legendTotal} 户，全部定位至楼栋`;

      return `
        <button
          type="button"
          class="filter-chip ${active ? 'is-active' : ''}"
          data-filter-tag="${tagKey}"
          style="--chip-active-bg:${meta.color};"
          title="${escapeHtml(tooltip)}"
        >
          <span class="filter-chip-sym" style="${active ? '' : `color:${meta.color};`}">${meta.symbol}</span>
          <span>${escapeHtml(meta.label)}</span>
          <span class="filter-chip-count">${legendTotal}${hasGap ? '人' : ''}</span>
          ${hasGap ? `<span class="filter-chip-sub">图注${houseCount}户</span>` : ''}
        </button>
      `;
    }).join('');

    const workshopActive = state.onlyWorkshops;
    const workshopBtnHtml = `
      <button
        type="button"
        class="filter-chip ${workshopActive ? 'is-active' : ''}"
        data-filter-workshop="true"
        style="--chip-active-bg:#D4882A;"
        title="筛选图2括号标注的生产经营 / 家庭作坊门牌（共 ${analytics.workshops.length} 户）"
      >
        <span class="filter-chip-sym" style="${workshopActive ? '' : 'color:#D4882A;'}">⚒</span>
        <span>家庭作坊</span>
        <span class="filter-chip-count">${analytics.workshops.length}户</span>
      </button>
    `;

    const clearBtnHtml = `
      <button
        type="button"
        class="filter-clear-chip ${hasFilters ? 'is-visible' : ''}"
        data-filter-clear="true"
        title="清除当前所有专题与人群筛选"
      >清除筛选 ×</button>
    `;

    const chipsHtml = `${tagButtonsHtml}${workshopBtnHtml}${clearBtnHtml}`;
    this.filterBarEl.innerHTML = chipsHtml;
    this.mobileFilterBarEl.innerHTML = chipsHtml;

    const bindFilterEvents = (container: HTMLElement, collapseOnPick: boolean) => {
      container.querySelectorAll<HTMLButtonElement>('[data-filter-tag]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tag = btn.dataset.filterTag as SpecialTag | undefined;
          if (!tag) return;
          if (collapseOnPick && this.isMobileViewport()) {
            this.mobileSheet = 'collapsed';
          }
          this.actions.onToggleTag(tag);
        });
      });

      container
        .querySelector<HTMLButtonElement>('[data-filter-workshop]')
        ?.addEventListener('click', () => {
          if (collapseOnPick && this.isMobileViewport()) {
            this.mobileSheet = 'collapsed';
          }
          this.actions.onToggleWorkshops();
        });

      container
        .querySelector<HTMLButtonElement>('[data-filter-clear]')
        ?.addEventListener('click', () => {
          this.clearSearchInput();
          if (collapseOnPick && this.isMobileViewport()) {
            this.mobileSheet = 'collapsed';
          }
          this.actions.onClearFilters();
        });
    };

    bindFilterEvents(this.filterBarEl, false);
    bindFilterEvents(this.mobileFilterBarEl, true);
  }

  private renderViewControls(state: DashboardFilterState): void {
    // 片区按钮高亮
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-view-zone]').forEach((btn) => {
      const z = Number(btn.dataset.viewZone);
      const active =
        z === -1
          ? state.viewMode === '3d' && state.selectedZone === -1
          : state.selectedZone === z;
      btn.classList.toggle('is-active', active);
    });

    // 2D / 街景按钮高亮
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-mode-btn]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.modeBtn === state.viewMode);
    });

    // 2D 模式下额外亮出 视角翻转：北上 / 原表
    const is2D = state.viewMode === '2d';
    this.orientBtnEl.classList.toggle('is-visible', is2D);
    this.mobileOrientBtnEl.classList.toggle('is-visible', is2D);
    const orientText = this.orientBtnEl.querySelector<HTMLElement>('[data-el="orient-text"]');
    if (orientText) {
      orientText.textContent =
        state.planOrientation === 'north-up' ? '视角翻转：北上' : '视角翻转：原表';
    }
    const mobileOrientText = this.mobileOrientBtnEl.querySelector<HTMLElement>('[data-el="mobile-orient-text"]');
    if (mobileOrientText) {
      mobileOrientText.textContent = state.planOrientation === 'north-up' ? '北上' : '原表';
    }
    const mobile2dLabel = this.wrapperEl.querySelector<HTMLElement>('[data-el="mobile-2d-label"]');
    if (mobile2dLabel) {
      mobile2dLabel.textContent = is2D ? '3D' : '2D';
    }
    const mobileLightText = this.mobileLightingBtnEl.querySelector<HTMLElement>('[data-el="mobile-lighting-text"]');
    if (mobileLightText) {
      mobileLightText.textContent = state.lighting === 'day' ? '☀ 晴日' : '🌅 傍晚';
    }
  }

  private isMobileViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth <= 960;
  }

  private setMobileSearch(open: boolean): void {
    this.mobileSearchOpen = open;
    this.wrapperEl.dataset.mobileSearch = String(open);
    if (!open) {
      this.closeSearchDropdown();
    }
  }

  private syncMobileChrome(state: DashboardFilterState, households: HouseholdRecord[]): void {
    this.wrapperEl.dataset.mobileSheet = this.mobileSheet;
    this.wrapperEl.dataset.mobileTab = this.mobileTab;
    this.wrapperEl.dataset.mobileSearch = String(this.mobileSearchOpen);

    // 底部 4 页签高亮
    this.wrapperEl.querySelectorAll<HTMLButtonElement>('[data-mobile-tab-btn]').forEach((btn) => {
      const tab = btn.dataset.mobileTabBtn as MobileTabKey | undefined;
      btn.classList.toggle('is-active', this.mobileSheet !== 'collapsed' && tab === this.mobileTab);
    });

    // 抽屉吸顶标题与展开文案
    const selected =
      state.selectedHouseId !== null
        ? households.find((h) => h.id === state.selectedHouseId) ?? null
        : null;
    const titleMap: Record<MobileTabKey, string> = {
      stats: '社区人居与原村统计',
      grids: '海棠先锋 7 大包干网格',
      focus: '重点关爱与群体筛查',
      detail: selected
        ? `${selected.id} 号 · ${selected.isTeaHouse ? '社区老茶馆' : '一户一档'}`
        : '规划总览缩略图与社区档案',
    };
    this.mobileSheetTitleEl.textContent = titleMap[this.mobileTab];
    this.mobileSheetExpandBtnEl.textContent = this.mobileSheet === 'full' ? '半屏' : '展开';

    // 徽章提示（选中门牌号 / 筛选状态点 / 清除筛选条）
    if (selected) {
      this.mobileDetailBadgeEl.textContent = `${selected.id}号`;
      this.mobileDetailBadgeEl.classList.add('is-visible');
    } else {
      this.mobileDetailBadgeEl.textContent = '';
      this.mobileDetailBadgeEl.classList.remove('is-visible');
    }

    const filtered = hasActiveContrastFilter(state);
    this.mobileFocusDotEl.classList.toggle('is-visible', filtered);
    this.mobileZoneClearEl.classList.toggle('is-visible', filtered);
  }

  private updateSearchResults(rawQuery: string): void {
    const q = rawQuery.trim();
    if (!q) {
      this.closeSearchDropdown();
      return;
    }
    this.searchResults = searchHouseholds(this.households, q);
    this.searchFocusedIdx = this.searchResults.length > 0 ? 0 : -1;
    this.renderSearchDropdown();
    this.searchDropdownEl.classList.add('is-open');
  }

  private renderSearchDropdown(): void {
    const masked = true;
    if (this.searchResults.length === 0) {
      this.searchDropdownEl.innerHTML = `<div class="search-empty">未找到匹配的实住门牌、姓氏、商铺或作坊</div>`;
      return;
    }

    this.searchDropdownEl.innerHTML = this.searchResults
      .map((h, idx) => {
        const names = h.names.map((n) => formatPersonName(n, masked)).join('、');
        const village = h.village ? VILLAGES[h.village] : null;
        const tagSymbols = h.tags.map((t) => SPECIAL_TAGS[t].symbol).join(' ');
        return `
          <button
            type="button"
            role="option"
            class="search-item ${idx === this.searchFocusedIdx ? 'is-focused' : ''}"
            data-search-idx="${idx}"
          >
            <span class="search-item-main">
              <span class="search-item-id ${h.isTeaHouse ? 'is-center' : ''}">${h.id}号</span>
              <span class="search-item-info">
                <span class="search-item-name">
                  ${escapeHtml(h.isTeaHouse ? `白龙桥社区老茶馆（${names || '421号'}）` : names || `${h.id} 号`)}
                </span>
                <span class="search-item-meta">
                  <span>${escapeHtml(h.zoneName)}·${h.row}排</span>
                  ${village ? `<span style="color:${village.badgeText};">${escapeHtml(village.name)}</span>` : ''}
                  <span>先锋:${escapeHtml(formatPersonName(h.pioneerName, masked))}</span>
                </span>
              </span>
            </span>
            <span class="search-item-badges">
              ${h.workshop ? `<span class="focus-row-tag is-workshop">${escapeHtml(h.workshop)}</span>` : ''}
              ${tagSymbols ? `<span style="font-size:11px;color:var(--red);">${tagSymbols}</span>` : ''}
            </span>
          </button>
        `;
      })
      .join('');

    this.searchDropdownEl
      .querySelectorAll<HTMLButtonElement>('[data-search-idx]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.searchIdx);
          const pick = this.searchResults[idx];
          if (pick) this.selectSearchResult(pick);
        });
      });
  }

  private highlightSearchItem(): void {
    this.searchDropdownEl
      .querySelectorAll<HTMLButtonElement>('[data-search-idx]')
      .forEach((btn, idx) => {
        btn.classList.toggle('is-focused', idx === this.searchFocusedIdx);
        if (idx === this.searchFocusedIdx) {
          btn.scrollIntoView({ block: 'nearest' });
        }
      });
  }

  private selectSearchResult(record: HouseholdRecord): void {
    this.closeSearchDropdown();
    this.setMobileSearch(false);
    this.searchInputEl.value = `${record.id}号`;
    this.searchClearEl.classList.add('is-visible');
    this.searchInputEl.blur();
    this.actions.onSelectHouse(record.id, true);
  }

  private clearSearchInput(): void {
    this.searchInputEl.value = '';
    this.searchClearEl.classList.remove('is-visible');
    this.closeSearchDropdown();
  }

  private closeSearchDropdown(): void {
    this.searchDropdownEl.classList.remove('is-open');
    this.searchFocusedIdx = -1;
  }
}
