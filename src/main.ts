import './styles/dashboard.css';

import {
  ALL_HOUSEHOLDS,
  GOVERNANCE_ANALYTICS,
  HOUSEHOLD_BY_ID,
} from './data/governanceData';
import {
  DEFAULT_COMMUNITY_FACTS,
  PIONEER_GRIDS,
  SPECIAL_TAGS,
  VILLAGES,
  ZONE_NAMES,
} from './data/metadata';
import type {
  DashboardFilterState,
  LightingMode,
  SpecialTag,
  ThemeMode,
  ViewMode,
  VillageKey,
  ZoneId,
} from './data/types';
import { BailongqiaoScene } from './scene3d/BailongqiaoScene';
import { DashboardUI } from './ui/dashboardUI';
import { renderVillageDonutChart, renderZoneRowChart } from './views/charts';
import { MiniRadarMap, Plan2DView } from './views/plan2dView';

function bootstrap(): void {
  const root = document.getElementById('app');
  if (!root) {
    throw new Error('Missing #app root container');
  }

  const state: DashboardFilterState = {
    theme: 'overview',
    lighting: 'day',
    viewMode: '3d',
    planOrientation: 'north-up',
    privacyMasked: true, // 公开展示版：数据源层已永久全量脱敏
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

  let scene!: BailongqiaoScene;
  let plan2d!: Plan2DView;
  let miniRadar!: MiniRadarMap;
  let ui!: DashboardUI;
  let lastVillageChartKey = '';
  let lastZoneChartKey = '';

  function syncCharts(): void {
    const vKey = `${state.selectedVillage ?? 'all'}`;
    if (vKey !== lastVillageChartKey) {
      lastVillageChartKey = vKey;
      renderVillageDonutChart(
        ui.villageChartEl,
        GOVERNANCE_ANALYTICS,
        state.selectedVillage,
        (village) => handleSelectVillage(village),
      );
    }

    const zKey = `${state.selectedZone}`;
    if (zKey !== lastZoneChartKey) {
      lastZoneChartKey = zKey;
      renderZoneRowChart(
        ui.zoneRowChartEl,
        GOVERNANCE_ANALYTICS,
        state.selectedZone,
        (zone) => handleSelectZone(zone),
      );
    }
  }

  function syncAll(options?: { skipScene?: boolean; skipCharts?: boolean }): void {
    ui.renderState(state, ALL_HOUSEHOLDS, GOVERNANCE_ANALYTICS);
    if (!options?.skipCharts) {
      syncCharts();
    }
    if (!options?.skipScene) {
      scene.setFilterState(state);
    }
    plan2d.update(state);
    miniRadar.update(state);
  }

  function ensureNotWalking(): void {
    if (state.viewMode === 'walk') {
      scene.exitWalk();
      state.viewMode = '3d';
    }
  }

  function handleChangeTheme(theme: ThemeMode): void {
    ensureNotWalking();
    state.theme = theme;
    // 切换专题时清理跨专题冲突的细筛，保证专题立意清晰
    if (theme === 'overview') {
      state.selectedVillage = null;
      state.selectedGridId = null;
      state.selectedTags = [];
      state.onlyWorkshops = false;
    } else if (theme === 'village') {
      state.selectedGridId = null;
      state.selectedTags = [];
      state.onlyWorkshops = false;
    } else if (theme === 'grid') {
      state.selectedVillage = null;
      state.selectedTags = [];
      state.onlyWorkshops = false;
    } else if (theme === 'care') {
      state.selectedVillage = null;
      state.selectedGridId = null;
      state.onlyWorkshops = false;
    } else if (theme === 'safety') {
      state.selectedVillage = null;
      state.selectedGridId = null;
      state.selectedTags = [];
    }
    syncAll();
  }

  function handleChangeLighting(lighting: LightingMode): void {
    state.lighting = lighting;
    scene.setLighting(lighting);
    syncAll({ skipCharts: true });
    ui.showToast(lighting === 'day' ? '已切换：晴日规划沙盘' : '已切换：傍晚人间烟火');
  }

  function handleChangeViewMode(mode: ViewMode): void {
    if (mode === state.viewMode) return;
    if (mode === 'walk') {
      if (state.viewMode === '2d') {
        plan2d.setVisible(false);
        scene.setActive(true);
      }
      state.viewMode = 'walk';
      // Clicking general 漫游 enters open scenic Yangzhong Avenue (North Gate); 「漫游到门前」 uses onWalkSpot({ houseId })
      scene.enterWalk('north');
      syncAll({ skipCharts: true });
      return;
    }

    if (state.viewMode === 'walk') {
      scene.exitWalk();
    }
    state.viewMode = mode;
    if (mode === '2d') {
      scene.setActive(false);
      plan2d.setVisible(true);
      if (state.selectedHouseId !== null) {
        plan2d.focusHouse(state.selectedHouseId);
      } else if (state.selectedZone !== -1) {
        plan2d.focusZone(state.selectedZone);
      } else {
        plan2d.resetView();
      }
    } else {
      plan2d.setVisible(false);
      scene.setActive(true);
      scene.resize();
    }
    syncAll({ skipCharts: true });
  }

  function handleSelectZone(zone: ZoneId | -1): void {
    ensureNotWalking();
    state.selectedZone = zone;
    syncAll();
    if (state.viewMode === '2d') {
      if (zone === -1) plan2d.resetView();
      else plan2d.focusZone(zone);
    } else {
      if (zone === -1) scene.flyToOverview();
      else scene.flyToZone(zone);
    }
    if (zone !== -1) {
      ui.showToast(`已聚焦：${ZONE_NAMES[zone]}`);
    }
  }

  function handleSelectVillage(village: VillageKey | null): void {
    ensureNotWalking();
    state.selectedVillage = village;
    if (village !== null) {
      state.theme = 'village';
      state.selectedGridId = null;
      state.selectedTags = [];
      state.onlyWorkshops = false;
      ui.showToast(`原村归属高亮：${VILLAGES[village].name}村`);
    }
    syncAll();
  }

  function handleSelectGrid(gridId: number | null): void {
    ensureNotWalking();
    state.selectedGridId = gridId;
    if (gridId !== null) {
      state.theme = 'grid';
      state.selectedVillage = null;
      state.selectedTags = [];
      state.onlyWorkshops = false;
      const g = PIONEER_GRIDS.find((item) => item.id === gridId);
      if (state.viewMode === '3d') {
        scene.flyToGrid(gridId);
      }
      if (g) {
        ui.showToast(`海棠先锋网格：${g.name}（${g.rangeLabel}）`);
      }
    } else if (state.viewMode === '3d') {
      scene.flyToOverview();
    }
    syncAll();
  }

  function handleToggleTag(tag: SpecialTag): void {
    ensureNotWalking();
    const exists = state.selectedTags.includes(tag);
    state.selectedTags = exists
      ? state.selectedTags.filter((t) => t !== tag)
      : [...state.selectedTags, tag];
    if (state.selectedTags.length > 0) {
      state.theme = 'care';
      state.onlyWorkshops = false;
      ui.showToast(`已高亮：${SPECIAL_TAGS[tag].label}`);
    }
    syncAll();
  }

  function handleToggleWorkshops(): void {
    ensureNotWalking();
    state.onlyWorkshops = !state.onlyWorkshops;
    if (state.onlyWorkshops) {
      state.theme = 'safety';
      state.selectedTags = [];
      ui.showToast(`安全治理高亮：家庭加工作坊（${GOVERNANCE_ANALYTICS.workshops.length} 户）`);
    }
    syncAll();
  }

  function handleSelectHouse(id: number | null, flyTo = false): void {
    state.selectedHouseId = id;
    syncAll({ skipCharts: true });
    if (id !== null && flyTo) {
      if (state.viewMode === 'walk') {
        scene.enterWalk({ houseId: id });
      } else if (state.viewMode === '2d') {
        plan2d.focusHouse(id);
      } else {
        scene.flyToHouse(id);
      }
      const h = HOUSEHOLD_BY_ID.get(id);
      if (h) {
        const title = h.isTeaHouse ? `${h.id} 号 · 白龙桥社区老茶馆` : `${h.id} 号`;
        ui.showToast(`已定位：${title}`);
      }
    }
  }

  function handleResetView(): void {
    ensureNotWalking();
    state.selectedZone = -1;
    state.selectedHouseId = null;
    syncAll();
    if (state.viewMode === '2d') {
      plan2d.resetView();
    } else {
      scene.flyToOverview();
    }
  }

  function handleClearFilters(): void {
    ensureNotWalking();
    state.theme = 'overview';
    state.selectedZone = -1;
    state.selectedVillage = null;
    state.selectedGridId = null;
    state.selectedTags = [];
    state.onlyWorkshops = false;
    syncAll();
    if (state.viewMode === '2d') {
      plan2d.resetView();
    } else {
      scene.flyToOverview();
    }
    ui.showToast('已恢复全域实景总览');
  }

  ui = new DashboardUI(
    root,
    ALL_HOUSEHOLDS,
    GOVERNANCE_ANALYTICS,
    DEFAULT_COMMUNITY_FACTS,
    {
      onChangeTheme: handleChangeTheme,
      onChangeLighting: handleChangeLighting,
      onChangeViewMode: handleChangeViewMode,
      onTogglePlanOrientation: () => {
        state.planOrientation =
          state.planOrientation === 'north-up' ? 'chart-south-up' : 'north-up';
        syncAll({ skipScene: true, skipCharts: true });
        ui.showToast(
          state.planOrientation === 'north-up'
            ? '2D 视角：标准北上（对应航拍图）'
            : '2D 视角：原共治图方向（上南下北、左东右西）',
        );
      },
      onTogglePrivacyMask: () => {
        ui.showToast('为保护居民隐私，公开沙盘所有姓名与个人手机号已在数据源层永久脱敏');
      },
      onTogglePanels: () => {
        state.panelsCollapsed = !state.panelsCollapsed;
        syncAll({ skipCharts: true });
        window.setTimeout(() => scene.resize(), 340);
      },
      onSelectZone: handleSelectZone,
      onSelectVillage: handleSelectVillage,
      onSelectGrid: handleSelectGrid,
      onToggleTag: handleToggleTag,
      onToggleWorkshops: handleToggleWorkshops,
      onSelectHouse: handleSelectHouse,
      onFocusServiceStation: () => {
        if (state.viewMode === '2d') {
          plan2d.setVisible(false);
          scene.setActive(true);
          state.viewMode = '3d';
          syncAll({ skipCharts: true });
        }
        scene.flyToServiceStation();
        ui.showToast('已定位：北门东侧 · 白龙桥社区服务站');
      },
      onResetView: handleResetView,
      onZoom: (factor) => {
        if (state.viewMode === '2d') {
          plan2d.zoomBy(1 / factor);
        } else if (state.viewMode === '3d') {
          scene.zoomBy(factor);
        }
      },
      onWalkSpot: (spot) => {
        if (state.viewMode === '2d') {
          plan2d.setVisible(false);
          scene.setActive(true);
        }
        state.viewMode = 'walk';
        scene.enterWalk(spot);
        syncAll({ skipCharts: true });
      },
      onExitWalk: () => {
        if (state.viewMode === 'walk') {
          scene.exitWalk();
          state.viewMode = '3d';
          syncAll({ skipCharts: true });
        }
      },
      onWalkKey: (code, pressed) => {
        scene.setWalkKey(code, pressed);
      },
      onWalkStep: (code) => {
        scene.stepWalkKey(code);
      },
      onClearFilters: handleClearFilters,
    },
  );

  scene = new BailongqiaoScene(
    ui.canvasEl,
    ui.labelLayerEl,
    ALL_HOUSEHOLDS,
    {
      onSelectHouse: (id) => {
        if (id === null) {
          handleSelectHouse(null, false);
        } else {
          handleSelectHouse(id, true);
        }
      },
      onHoverHouse: (id) => {
        if (state.hoveredHouseId === id) return;
        state.hoveredHouseId = id;
        miniRadar.update(state);
      },
      onCameraChange: (cam) => {
        miniRadar.updateCameraIndicator(cam);
      },
      onWalkStateChange: (walking, spotLabel) => {
        if (!walking && state.viewMode === 'walk') {
          state.viewMode = '3d';
          syncAll({ skipCharts: true });
        } else if (walking && spotLabel) {
          ui.showToast(`街景漫游：${spotLabel}`);
        }
      },
    },
  );

  plan2d = new Plan2DView(ui.plan2dLayerEl, ALL_HOUSEHOLDS, {
    onSelectHouse: (id) => handleSelectHouse(id, false),
    onHoverHouse: (id) => {
      if (state.hoveredHouseId === id) return;
      state.hoveredHouseId = id;
      miniRadar.update(state);
    },
    onToggleOrientation: (o) => {
      state.planOrientation = o;
      syncAll({ skipScene: true, skipCharts: true });
    },
  });
  plan2d.setVisible(false);

  miniRadar = new MiniRadarMap(ui.miniRadarEl, ALL_HOUSEHOLDS, (x, z, houseId) => {
    if (houseId !== undefined) {
      handleSelectHouse(houseId, true);
    } else if (state.viewMode === '3d') {
      scene.flyToPoint(x, z, 260);
    }
  });

  // 初始同步渲染
  scene.setLighting(state.lighting);
  syncAll();

  // 全局 Esc 快捷键（未在漫游中时取消选房）
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.viewMode !== 'walk') {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      if (state.selectedHouseId !== null) {
        handleSelectHouse(null, false);
      }
    }
  });
}

bootstrap();
