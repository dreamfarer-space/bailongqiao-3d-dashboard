export type ZoneId = 0 | 1 | 2; // 0: 东片, 1: 中片, 2: 西片

export type VillageKey = 'pangshan' | 'pangbei' | 'pangnan' | 'pangdong' | 'sanliqiao';

export type SpecialTag = 'party' | 'pioneer' | 'child' | 'disabled' | 'courier';

export type ThemeMode = 'overview' | 'village' | 'grid' | 'care' | 'safety';

export type LightingMode = 'day' | 'dusk';

export type ViewMode = '3d' | '2d' | 'walk';

export type PlanOrientation = 'north-up' | 'chart-south-up';

export interface VillageMeta {
  key: VillageKey;
  name: string;
  color: string;
  roofColor: string;
  badgeBg: string;
  badgeText: string;
  expectedCount: number;
}

export interface PioneerGrid {
  id: number;
  name: string;
  phone: string;
  rangeLabel: string;
  minId: number;
  maxId: number;
  homeId: number; // 海棠先锋本人居住门牌号
  color: string;
  softColor: string;
}

export interface SpatialBuilding {
  id: number;
  x: number;
  z: number;
  w: number;
  zone: ZoneId;
  row: number; // 1..11 (1=南排, 11=北排)
  built: boolean;
  floors: number;
  redRoof: boolean;
  isServiceCenter: boolean;
  isTeaHouse: boolean;
  facesYangzhong: -1 | 0 | 1; // 1: 中片东侧临扬中路, -1: 东片西侧临扬中路, 0: 内部
  alleyWidth: number;
  adjustedX: number;
}

export interface RawHouseholdRecord {
  id: number;
  zone: ZoneId;
  row: number;
  col: number; // 该片区内从左(东)到右(西)的列序（1-based，对照图2）
  occupied: boolean;
  names: string[]; // 已脱敏户主姓氏（如 史**）
  village?: VillageKey;
  tags: SpecialTag[];
  workshop?: string; // 括号内的加工作坊/业态备注
  note?: string;
}

export interface HouseholdRecord extends RawHouseholdRecord {
  spatial?: SpatialBuilding;
  gridId: number; // 1..7 所属海棠先锋网格编号
  pioneerName: string;
  pioneerPhone: string;
  zoneName: string;
  isServiceCenter: boolean;
  isTeaHouse: boolean;
  /** 仅图2明确标注作坊或421社区老茶馆等重点阵地 */
  isKeySafety: boolean;
}

export interface DashboardFilterState {
  theme: ThemeMode;
  lighting: LightingMode;
  viewMode: ViewMode;
  planOrientation: PlanOrientation;
  privacyMasked: boolean; // 默认 true（公开展示版，数据源层已永久全量脱敏）
  selectedZone: ZoneId | -1;
  selectedVillage: VillageKey | null;
  selectedGridId: number | null;
  selectedTags: SpecialTag[];
  onlyWorkshops: boolean;
  selectedHouseId: number | null;
  hoveredHouseId: number | null;
  panelsCollapsed: boolean;
  searchQuery: string;
}

export interface CommunityFacts {
  name: string;
  subName: string;
  district: string;
  roads: {
    north: string;
    west: string;
    south: string;
    center: string;
    auxiliary: string;
    eastRiver: string;
  };
  summary: string;
  sources: Array<{ label: string; url: string }>;
}

export interface LegendCheckTotals {
  occupied: number;
  vacant: number;
  totalPlots: number;
  zones: Record<ZoneId, number>;
  villages: Record<VillageKey, number>;
  tags: Record<SpecialTag, number>;
}
