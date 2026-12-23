import { PIONEER_GRIDS, SPECIAL_TAG_ORDER, VERIFIED_STREET_SHOPS, VILLAGE_ORDER, ZONE_NAMES, resolveGridForId } from './metadata';
import { SPATIAL_BY_ID } from './spatialLayout';
import type {
  DashboardFilterState,
  HouseholdRecord,
  RawHouseholdRecord,
  SpecialTag,
  VillageKey,
  ZoneId,
} from './types';

export interface ZoneSummary {
  zone: ZoneId;
  name: string;
  occupied: number;
  vacant: number;
  total: number;
  occupancyRate: number;
}

export interface RowDensityPoint {
  row: number;
  occupied: number;
  vacant: number;
  total: number;
  byZone: Record<ZoneId, number>;
}

export interface VillageStat {
  key: VillageKey;
  count: number;
  share: number;
}

export interface GridStat {
  gridId: number;
  name: string;
  phone: string;
  rangeLabel: string;
  minId: number;
  maxId: number;
  homeId: number;
  color: string;
  softColor: string;
  occupiedCount: number;
  vacantCount: number;
  partyCount: number;
  careCount: number; // 困境儿童 + 残疾人
  workshopCount: number;
}

export interface GovernanceAnalytics {
  totalPlots: number;
  occupiedCount: number;
  vacantCount: number;
  occupancyRate: number;
  zoneSummaries: ZoneSummary[];
  rowDensity: RowDensityPoint[];
  villageStats: VillageStat[];
  tagHouseCounts: Record<SpecialTag, number>;
  gridStats: GridStat[];
  workshops: HouseholdRecord[];
  childrenHouseholds: HouseholdRecord[];
  pioneerHouseholds: HouseholdRecord[];
}

export function hydrateHouseholds(rawList: RawHouseholdRecord[]): HouseholdRecord[] {
  return rawList.map((r) => {
    const grid = resolveGridForId(r.id);
    const spatial = SPATIAL_BY_ID.get(r.id);
    return {
      ...r,
      spatial,
      gridId: grid.id,
      pioneerName: grid.name,
      pioneerPhone: grid.phone,
      zoneName: ZONE_NAMES[r.zone],
      isServiceCenter: false,
      isTeaHouse: r.id === 421,
      isKeySafety: Boolean(r.workshop) || r.id === 421,
    };
  });
}

export function computeAnalytics(records: HouseholdRecord[]): GovernanceAnalytics {
  const occupied = records.filter((r) => r.occupied);
  const vacant = records.filter((r) => !r.occupied);

  const zoneSummaries: ZoneSummary[] = ([0, 1, 2] as ZoneId[]).map((z) => {
    const inZone = records.filter((r) => r.zone === z);
    const occ = inZone.filter((r) => r.occupied).length;
    const vac = inZone.length - occ;
    return {
      zone: z,
      name: ZONE_NAMES[z],
      occupied: occ,
      vacant: vac,
      total: inZone.length,
      occupancyRate: inZone.length ? occ / inZone.length : 0,
    };
  });

  const rowDensity: RowDensityPoint[] = Array.from({ length: 11 }, (_, idx) => {
    const row = idx + 1;
    const inRow = records.filter((r) => r.row === row);
    const occ = inRow.filter((r) => r.occupied);
    return {
      row,
      occupied: occ.length,
      vacant: inRow.length - occ.length,
      total: inRow.length,
      byZone: {
        0: occ.filter((r) => r.zone === 0).length,
        1: occ.filter((r) => r.zone === 1).length,
        2: occ.filter((r) => r.zone === 2).length,
      },
    };
  });

  const villageStats: VillageStat[] = VILLAGE_ORDER.map((v) => {
    const count = occupied.filter((r) => r.village === v).length;
    return {
      key: v,
      count,
      share: occupied.length ? count / occupied.length : 0,
    };
  });

  const tagHouseCounts = Object.fromEntries(
    SPECIAL_TAG_ORDER.map((tag) => [
      tag,
      occupied.filter((r) => r.tags.includes(tag)).length,
    ]),
  ) as Record<SpecialTag, number>;

  const gridStats: GridStat[] = PIONEER_GRIDS.map((g) => {
    const inGrid = records.filter((r) => r.gridId === g.id);
    const occ = inGrid.filter((r) => r.occupied);
    return {
      gridId: g.id,
      name: g.name,
      phone: g.phone,
      rangeLabel: g.rangeLabel,
      minId: g.minId,
      maxId: g.maxId,
      homeId: g.homeId,
      color: g.color,
      softColor: g.softColor,
      occupiedCount: occ.length,
      vacantCount: inGrid.length - occ.length,
      partyCount: occ.filter((r) => r.tags.includes('party')).length,
      careCount: occ.filter(
        (r) => r.tags.includes('child') || r.tags.includes('disabled'),
      ).length,
      workshopCount: occ.filter((r) => Boolean(r.workshop)).length,
    };
  });

  return {
    totalPlots: records.length,
    occupiedCount: occupied.length,
    vacantCount: vacant.length,
    occupancyRate: records.length ? occupied.length / records.length : 0,
    zoneSummaries,
    rowDensity,
    villageStats,
    tagHouseCounts,
    gridStats,
    workshops: occupied.filter((r) => Boolean(r.workshop)),
    childrenHouseholds: occupied.filter((r) => r.tags.includes('child')),
    pioneerHouseholds: occupied.filter((r) => r.tags.includes('pioneer')),
  };
}

/**
 * 判断某栋实住房屋在当前看板专题与筛选条件下是否处于“高亮/命中”状态
 * （用于驱动 3D 沙盘的“建筑规划白模衬托法”和 2D 平面图高亮）
 */
export function isHouseholdHighlighted(
  h: HouseholdRecord,
  state: DashboardFilterState,
): boolean {
  if (!h.occupied) return false;
  if (state.selectedZone !== -1 && h.zone !== state.selectedZone) return false;
  if (state.selectedVillage && h.village !== state.selectedVillage) return false;
  if (state.selectedGridId !== null && h.gridId !== state.selectedGridId) return false;
  if (state.onlyWorkshops && !h.workshop) return false;
  if (state.selectedTags.length > 0) {
    const matchesTag = state.selectedTags.some((t) => h.tags.includes(t));
    if (!matchesTag) return false;
  }

  // 在无额外细筛条件下，各专题的默认高亮逻辑
  if (state.theme === 'care' && state.selectedTags.length === 0) {
    return h.tags.length > 0;
  }
  if (state.theme === 'safety' && !state.onlyWorkshops) {
    return Boolean(h.workshop) || h.isTeaHouse || Boolean(VERIFIED_STREET_SHOPS[h.id]);
  }
  return true;
}

export function hasActiveContrastFilter(state: DashboardFilterState): boolean {
  return (
    state.selectedZone !== -1 ||
    state.selectedVillage !== null ||
    state.selectedGridId !== null ||
    state.selectedTags.length > 0 ||
    state.onlyWorkshops ||
    state.theme === 'care' ||
    state.theme === 'safety'
  );
}

export function formatPersonName(name: string, masked: boolean): string {
  const trimmed = name.trim();
  if (!masked || trimmed.length <= 1 || trimmed.includes('*')) return trimmed;
  return `${trimmed[0]}${'*'.repeat(trimmed.length - 1)}`;
}

export function formatPhone(phone: string, masked: boolean): string {
  if (!masked || phone.includes('*')) return phone;
  if (phone.length >= 11) {
    return `${phone.slice(0, 3)}******${phone.slice(9)}`;
  }
  return phone;
}

export function searchHouseholds(
  records: HouseholdRecord[],
  query: string,
): HouseholdRecord[] {
  const q = query.trim().toLowerCase().replace(/[号栋]$/, '');
  if (!q) return [];
  const exactNum = /^\d{1,3}$/.test(q) ? Number(q) : null;

  return records
    .filter((h) => {
      if (!h.occupied) return false;
      if (exactNum !== null && h.id === exactNum) return true;
      if (String(h.id).includes(q)) return true;
      if (h.names.some((n) => n.toLowerCase().includes(q))) return true;
      if (h.pioneerName.toLowerCase().includes(q)) return true;
      if (h.workshop && h.workshop.toLowerCase().includes(q)) return true;
      if (h.isTeaHouse && ('白龙桥社区老茶馆'.includes(q) || '老茶馆'.includes(q) || '茶馆'.includes(q))) return true;
      const shop = VERIFIED_STREET_SHOPS[h.id];
      if (
        shop &&
        shop.units.some(
          (u) =>
            u.name.toLowerCase().includes(q) ||
            u.signText.toLowerCase().includes(q) ||
            u.category.toLowerCase().includes(q),
        )
      ) {
        return true;
      }
      return false;
    })
    .sort((a, b) => {
      if (exactNum !== null) {
        if (a.id === exactNum) return -1;
        if (b.id === exactNum) return 1;
      }
      return a.id - b.id;
    })
    .slice(0, 12);
}
