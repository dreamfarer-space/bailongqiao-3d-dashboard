import type { CommunityFacts, PioneerGrid, SpecialTag, VillageKey, VillageMeta, ZoneId } from './types';

export const ZONE_NAMES: Record<ZoneId, string> = {
  0: '东片',
  1: '中片',
  2: '西片',
};

export const ZONE_CHART_NAMES: Record<ZoneId, string> = {
  0: '东面',
  1: '中间',
  2: '西面',
};

export const VILLAGE_ORDER: VillageKey[] = [
  'pangshan',
  'pangbei',
  'pangnan',
  'pangdong',
  'sanliqiao',
];

/**
 * 原村安置归属元数据 —— 兼顾图2原图识别度与城乡规划控规柔和配色
 */
export const VILLAGES: Record<VillageKey, VillageMeta> = {
  pangshan: {
    key: 'pangshan',
    name: '庞山',
    color: '#5A9E6F',
    roofColor: '#4E8F62',
    badgeBg: '#EAF4EC',
    badgeText: '#2A633C',
    expectedCount: 163,
  },
  pangbei: {
    key: 'pangbei',
    name: '庞北',
    color: '#D47278',
    roofColor: '#C56269',
    badgeBg: '#FCEEEF',
    badgeText: '#9B353C',
    expectedCount: 84,
  },
  pangnan: {
    key: 'pangnan',
    name: '庞南',
    color: '#D9AE42',
    roofColor: '#C99B2E',
    badgeBg: '#FBF5E2',
    badgeText: '#8A6712',
    expectedCount: 61,
  },
  pangdong: {
    key: 'pangdong',
    name: '庞东',
    color: '#52A1AF',
    roofColor: '#408F9E',
    badgeBg: '#E8F5F7',
    badgeText: '#236673',
    expectedCount: 46,
  },
  sanliqiao: {
    key: 'sanliqiao',
    name: '三里桥',
    color: '#6E777E',
    roofColor: '#5B646B',
    badgeBg: '#EEF0F2',
    badgeText: '#3F474E',
    expectedCount: 2,
  },
};

export interface SpecialTagMeta {
  key: SpecialTag;
  label: string;
  shortLabel: string;
  symbol: string;
  color: string;
  softBg: string;
  legendTotal: number; // 图2图例标注社区总人数
  description: string;
}

export const SPECIAL_TAG_ORDER: SpecialTag[] = [
  'party',
  'pioneer',
  'child',
  'disabled',
  'courier',
];

export const SPECIAL_TAGS: Record<SpecialTag, SpecialTagMeta> = {
  party: {
    key: 'party',
    label: '党员',
    shortLabel: '党员',
    symbol: '★',
    color: '#C84B31',
    softBg: '#FDEEEB',
    legendTotal: 39,
    description: '社区登记在册党员户',
  },
  pioneer: {
    key: 'pioneer',
    label: '海棠先锋',
    shortLabel: '先锋',
    symbol: '▲',
    color: '#A93226',
    softBg: '#FADBD8',
    legendTotal: 7,
    description: '海棠先锋网格包干负责人',
  },
  child: {
    key: 'child',
    label: '困境儿童',
    shortLabel: '困境儿童',
    symbol: '☀',
    color: '#D4882A',
    softBg: '#FDF3E2',
    legendTotal: 3,
    description: '社区重点帮扶困境儿童家庭',
  },
  disabled: {
    key: 'disabled',
    label: '残疾人',
    shortLabel: '残疾人',
    symbol: '♿',
    color: '#2E7D8C',
    softBg: '#E6F3F6',
    legendTotal: 35,
    description: '持证残疾人重点关爱家庭',
  },
  courier: {
    key: 'courier',
    label: '外卖小哥',
    shortLabel: '外卖小哥',
    symbol: '🛵',
    color: '#B84A7E',
    softBg: '#FAEBF2',
    legendTotal: 48,
    description: '新就业形态外卖配送从业群体',
  },
};

/**
 * 7 位海棠先锋包干责任网格（姓名与个人手机号已在数据源层全量脱敏）
 */
export const PIONEER_GRIDS: PioneerGrid[] = [
  {
    id: 1,
    name: '史**',
    phone: '139******62',
    rangeLabel: '1号-62号',
    minId: 1,
    maxId: 62,
    homeId: 18,
    color: '#3D8C6C',
    softColor: '#E7F4EE',
  },
  {
    id: 2,
    name: '朱**',
    phone: '133******09',
    rangeLabel: '63号-132号',
    minId: 63,
    maxId: 132,
    homeId: 120,
    color: '#C86D5C',
    softColor: '#FAEEEB',
  },
  {
    id: 3,
    name: '余**',
    phone: '189******85',
    rangeLabel: '133号-187号',
    minId: 133,
    maxId: 187,
    homeId: 165,
    color: '#4E8FA8',
    softColor: '#E8F3F7',
  },
  {
    id: 4,
    name: '王**',
    phone: '189******08',
    rangeLabel: '188号-276号',
    minId: 188,
    maxId: 276,
    homeId: 190,
    color: '#C79B3B',
    softColor: '#FBF4E3',
  },
  {
    id: 5,
    name: '陈**',
    phone: '181******68',
    rangeLabel: '279号-334号',
    minId: 279,
    maxId: 334,
    homeId: 227,
    color: '#739B56',
    softColor: '#EEF5E8',
  },
  {
    id: 6,
    name: '金**',
    phone: '137******06',
    rangeLabel: '335号-389号',
    minId: 335,
    maxId: 389,
    homeId: 331,
    color: '#8D72A8',
    softColor: '#F2EEF7',
  },
  {
    id: 7,
    name: '吉**',
    phone: '153******78',
    rangeLabel: '390号-446号',
    minId: 390,
    maxId: 446,
    homeId: 411,
    color: '#B57B52',
    softColor: '#F7EFE8',
  },
];

export function resolveGridForId(id: number): PioneerGrid {
  const found = PIONEER_GRIDS.find((g) => id >= g.minId && id <= g.maxId);
  if (found) return found;
  // 277-278 空缺过渡号归入相邻网格
  return id < 279 ? PIONEER_GRIDS[3] : PIONEER_GRIDS[4];
}

export interface ShopUnit {
  name: string;
  signText: string;
  category: string;
  source: string;
  color: string;
}

export interface VerifiedShopInfo {
  id: number;
  /** 同一栋建筑内可并存 1–3 处真实一楼底商（合栋多铺） */
  units: ShopUnit[];
  awningColor: string;
  face: 'east' | 'west' | 'south';
  wideCanopy?: boolean;
}

/**
 * 经百度地图 2026 实时 20 级逐栋门牌图层、必应地图（国内图商 19 级实时 POI）与公开政务/工商登记
 * 交叉核验的城南花苑南区（1–446 号）真实在营底商清单。
 * 严格按真实建筑栋号归属，一栋含多铺者如实合栋并列展示；已停业/迁址的旧地图点位已全部剔除。
 */
export const VERIFIED_STREET_SHOPS: Record<number, VerifiedShopInfo> = {
  // ==================== 一、杨中路东侧（东片临街，门面朝西） ====================
  187: {
    id: 187,
    face: 'west',
    awningColor: '#C2463A',
    units: [
      { name: '赵一鸣零食（城南花苑店）', signText: '赵一鸣零食', category: '量贩零食', source: '百度2026 + 大众点评', color: '#C4382C' },
      { name: '得力文具', signText: '得力文具', category: '文具办公', source: '百度地图2026', color: '#245A8D' },
    ],
  },
  170: {
    id: 170,
    face: 'west',
    awningColor: '#3B5C78',
    wideCanopy: true,
    units: [
      { name: '大盛车行', signText: '大 盛 车 行', category: '电动车 / 车行', source: '百度地图2026 + 航拍宽棚', color: '#2F4F6B' },
    ],
  },
  153: {
    id: 153,
    face: 'west',
    awningColor: '#B83D32',
    units: [
      { name: '蜜雪冰城', signText: '蜜雪冰城', category: '茶饮甜品', source: '百度地图2026', color: '#C6362C' },
      { name: '二哥鲜卤熟食', signText: '二哥鲜卤熟食', category: '熟食卤味', source: '百度地图2026', color: '#8F4D28' },
    ],
  },
  136: {
    id: 136,
    face: 'west',
    awningColor: '#B85A34',
    units: [
      { name: '重庆小面', signText: '重 庆 小 面', category: '面食餐饮', source: '百度地图2026', color: '#A84A28' },
    ],
  },
  119: {
    id: 119,
    face: 'west',
    awningColor: '#3B6F8A',
    units: [
      { name: '利民百货', signText: '利 民 百 货', category: '日用百货', source: '百度2026 + 必应2026', color: '#2C617D' },
    ],
  },
  102: {
    id: 102,
    face: 'west',
    awningColor: '#2E7D6D',
    units: [
      { name: '苏州市庞杨大药房', signText: '庞杨大药房', category: '社区药房', source: '工商/医保实址102号', color: '#1F6A5C' },
      { name: '润达人力', signText: '润达人力', category: '人力资源服务', source: '百度地图2026', color: '#3E5E7A' },
    ],
  },
  85: {
    id: 85,
    face: 'west',
    awningColor: '#488255',
    units: [
      { name: '四季鲜蔬菜粮油', signText: '四季鲜蔬菜粮油', category: '生鲜粮油', source: '百度2026 + 必应2026', color: '#357344' },
      { name: '成人用品（无人便利）', signText: '成人用品', category: '无人零售', source: '百度地图2026', color: '#6E4C6B' },
    ],
  },
  68: {
    id: 68,
    face: 'west',
    awningColor: '#3B6D85',
    units: [
      { name: '恋之家精品百货超市', signText: '恋之家精品百货', category: '精品百货超市', source: '百度2026 + 必应2026', color: '#2B5E78' },
    ],
  },
  51: {
    id: 51,
    face: 'west',
    awningColor: '#B55B34',
    units: [
      { name: '杭州小笼包', signText: '杭州小笼包', category: '早餐小吃', source: '百度2026 + 必应2026', color: '#A84E29' },
      { name: '指日登人力', signText: '指日登人力', category: '人力服务', source: '百度地图2026', color: '#3F5D73' },
    ],
  },
  34: {
    id: 34,
    face: 'west',
    awningColor: '#B3532E',
    units: [
      { name: '吴记逍遥镇牛肉胡辣汤', signText: '吴记牛肉胡辣汤', category: '特色早餐', source: '百度地图2026', color: '#A24523' },
    ],
  },
  17: {
    id: 17,
    face: 'west',
    awningColor: '#B85C32',
    units: [
      { name: '沙县小吃 · 黄焖鸡米饭', signText: '沙县小吃·黄焖鸡', category: '大众快餐', source: '百度地图2026', color: '#A84D24' },
    ],
  },

  // ==================== 二、杨中路西侧（中片临街，门面朝东） ====================
  // 注：423号在百度20级核验无商铺，保持纯民宅
  399: {
    id: 399,
    face: 'east',
    awningColor: '#B55530',
    units: [
      { name: '老郑州烩面', signText: '老郑州烩面', category: '面食餐饮', source: '百度2026 + 必应2026', color: '#A34725' },
    ],
  },
  375: {
    id: 375,
    face: 'east',
    awningColor: '#488557',
    units: [
      { name: '侬田里平价蔬菜生鲜', signText: '侬田里生鲜', category: '生鲜超市', source: '百度2026 + 必应2026', color: '#357344' },
      { name: '乐尔美企业管理', signText: '乐尔美服务', category: '商务服务', source: '百度地图2026', color: '#475F75' },
    ],
  },
  351: {
    id: 351,
    face: 'east',
    awningColor: '#2B786B',
    units: [
      { name: '陵南堂大药房', signText: '陵南堂大药房', category: '社区药房', source: '百度 + 必应 + 工商四重核验', color: '#1F6A5C' },
      { name: '中国移动（芦荡路指定专营店）', signText: '中国移动', category: '通信营业厅', source: '百度2026 + 必应2026', color: '#1C6AA8' },
    ],
  },
  327: {
    id: 327,
    face: 'east',
    awningColor: '#BA5C32',
    units: [
      { name: '如意馄饨', signText: '如意馄饨', category: '餐饮小吃', source: '百度地图2026', color: '#B04A2A' },
      { name: '老式大饼油条', signText: '老式大饼油条', category: '传统早餐', source: '百度2026 + 必应2026', color: '#B8742A' },
    ],
  },
  303: {
    id: 303,
    face: 'east',
    awningColor: '#3B6F64',
    units: [
      { name: '河南烩面馆', signText: '河南烩面', category: '面食餐饮', source: '百度2026 + 必应2026', color: '#A84B2A' },
      { name: '爱玛电动车', signText: '爱玛电动车', category: '电动车专卖', source: '百度2026 + 必应2026', color: '#C23D36' },
      { name: '山东蔬菜粮油', signText: '蔬菜粮油', category: '粮油蔬果', source: '百度地图2026', color: '#3D784B' },
    ],
  },
  279: {
    id: 279,
    face: 'east',
    awningColor: '#B5542E',
    units: [
      { name: '徐州味道鲜椒炒鸡大席鱼', signText: '徐州味道炒鸡', category: '地方菜馆', source: '百度地图2026', color: '#A64524' },
      { name: '馍乡人', signText: '馍乡人', category: '面点小吃', source: '百度地图2026', color: '#B8722B' },
    ],
  },
  255: {
    id: 255,
    face: 'east',
    awningColor: '#4A6378',
    units: [
      { name: '城南五金百货', signText: '城南五金百货', category: '五金日杂', source: '百度地图2026', color: '#3A556B' },
      { name: '诚成租房', signText: '诚成租房', category: '房屋租赁', source: '百度地图2026', color: '#586278' },
    ],
  },
  233: {
    id: 233,
    face: 'east',
    awningColor: '#B35B34',
    units: [
      { name: '东北打卤面', signText: '东北打卤面', category: '面食餐饮', source: '百度地图2026', color: '#A64E29' },
    ],
  },
  210: {
    id: 210,
    face: 'east',
    awningColor: '#357464',
    units: [
      { name: '鑫祥超市', signText: '鑫 祥 超 市', category: '社区超市', source: '百度地图2026', color: '#276455' },
    ],
  },
  188: {
    id: 188,
    face: 'east',
    awningColor: '#3D627E',
    units: [
      { name: '雅迪电动车', signText: '雅迪电动车', category: '电动车专卖', source: '百度地图2026', color: '#2C5375' },
      { name: '淮南牛肉汤', signText: '淮南牛肉汤', category: '特色餐饮', source: '百度地图2026', color: '#A84D28' },
    ],
  },

  // ==================== 三、社区辅路两侧（中片西端朝西 / 西片东端朝东） ====================
  432: {
    id: 432,
    face: 'west',
    awningColor: '#415E76',
    units: [
      { name: '平安车行', signText: '平安车行', category: '车行维修', source: '百度2026 + 必应2026', color: '#335069' },
      { name: '金箭电动车', signText: '金箭电动车', category: '电动车专卖', source: '百度地图2026', color: '#8F3C34' },
    ],
  },
  433: {
    id: 433,
    face: 'east',
    awningColor: '#B56334',
    units: [
      { name: '早禾面', signText: '早 禾 面', category: '面食早餐', source: '百度地图2026', color: '#A65429' },
    ],
  },
  408: {
    id: 408,
    face: 'west',
    awningColor: '#397865',
    units: [
      { name: '叮咚超市', signText: '叮 咚 超 市', category: '社区超市', source: '百度2026 + 必应2026', color: '#2B6856' },
    ],
  },
  361: {
    id: 361,
    face: 'east',
    awningColor: '#3D7669',
    units: [
      { name: '便利选超市', signText: '便利选超市', category: '便利超市', source: '百度地图2026', color: '#2E6659' },
      { name: '口味王', signText: '口味王', category: '副食专营', source: '百度地图2026', color: '#A6462C' },
    ],
  },
  336: {
    id: 336,
    face: 'west',
    awningColor: '#A85838',
    units: [
      { name: '小胖江湖菜', signText: '小胖江湖菜', category: '川湘炒菜', source: '百度地图2026', color: '#9E4829' },
      { name: '名剪造型', signText: '名剪造型', category: '生活美发', source: '百度地图2026', color: '#4E5869' },
    ],
  },
  312: {
    id: 312,
    face: 'west',
    awningColor: '#B05632',
    units: [
      { name: '襄阳牛肉面', signText: '襄阳牛肉面', category: '特色面馆', source: '百度地图2026', color: '#A34826' },
      { name: '银龙人力', signText: '银龙人力', category: '人力资源', source: '百度地图2026', color: '#3E5C73' },
    ],
  },
  313: {
    id: 313,
    face: 'east',
    awningColor: '#B54E34',
    units: [
      { name: '牛牛麻辣烫', signText: '牛牛麻辣烫', category: '风味小吃', source: '百度地图2026', color: '#A64128' },
    ],
  },
  288: {
    id: 288,
    face: 'west',
    awningColor: '#367591',
    units: [
      { name: '288生活超市', signText: '288生活超市', category: '生活超市', source: '百度 + 必应 + 大众点评', color: '#276480' },
    ],
  },
  289: {
    id: 289,
    face: 'east',
    awningColor: '#B35D34',
    units: [
      { name: '小味道家常菜', signText: '小味道家常菜', category: '家常菜馆', source: '百度地图2026', color: '#A34F28' },
    ],
  },
  263: {
    id: 263,
    face: 'west',
    awningColor: '#486F7E',
    units: [
      { name: '百一顺批发部', signText: '百一顺批发部', category: '日用批发', source: '百度地图2026', color: '#385F6E' },
    ],
  },
  241: {
    id: 241,
    face: 'west',
    awningColor: '#4E7D5A',
    units: [
      { name: '比那多粮油超市', signText: '比那多粮油超市', category: '粮油超市', source: '百度地图2026', color: '#3D6E49' },
    ],
  },
  242: {
    id: 242,
    face: 'east',
    awningColor: '#3A746E',
    units: [
      { name: '优沃森超市', signText: '优沃森超市', category: '社区超市', source: '百度地图2026', color: '#2B635D' },
    ],
  },
  218: {
    id: 218,
    face: 'west',
    awningColor: '#6E4C5E',
    units: [
      { name: '华鑫烟酒超市', signText: '华鑫烟酒超市', category: '烟酒百货', source: '百度地图2026', color: '#5E3D4F' },
      { name: '鑫熹美学工作室', signText: '鑫熹美学', category: '美甲美学', source: '百度地图2026', color: '#7D546B' },
    ],
  },
  219: {
    id: 219,
    face: 'east',
    awningColor: '#4A8254',
    units: [
      { name: '小霞鲜果', signText: '小 霞 鲜 果', category: '水果零售', source: '百度地图2026', color: '#3A7344' },
    ],
  },
  196: {
    id: 196,
    face: 'west',
    awningColor: '#336E85',
    units: [
      { name: '万鑫隆超市', signText: '万鑫隆超市', category: '生活超市', source: '百度2026 + 必应2026', color: '#245F75' },
      { name: '中国福利彩票', signText: '中国福利彩票', category: '福彩投注站', source: '百度地图2026', color: '#BD3C32' },
    ],
  },

  // ==================== 四、社区内部巷道及东南沿河真实在营网点（朝南门面） ====================
  186: {
    id: 186,
    face: 'south',
    awningColor: '#3B617A',
    units: [
      { name: '小鱼电脑', signText: '小 鱼 电 脑', category: '电脑数码维修', source: '百度地图2026', color: '#2C516B' },
    ],
  },
  185: {
    id: 185,
    face: 'south',
    awningColor: '#B55B32',
    units: [
      { name: '燕子美食店', signText: '燕子美食店', category: '风味餐饮', source: '百度地图2026', color: '#A64D26' },
    ],
  },
  181: {
    id: 181,
    face: 'south',
    awningColor: '#377363',
    units: [
      { name: '志励超市', signText: '志 励 超 市', category: '社区超市', source: '百度地图2026', color: '#296354' },
    ],
  },
  154: {
    id: 154,
    face: 'south',
    awningColor: '#3B7865',
    units: [
      { name: '旺旺超市', signText: '旺 旺 超 市', category: '临河便民超市', source: '百度地图2026', color: '#2D6856' },
    ],
  },
  137: {
    id: 137,
    face: 'south',
    awningColor: '#C26C2C',
    units: [
      { name: '鸡柳弟弟', signText: '鸡 柳 弟 弟', category: '炸物小吃', source: '百度地图2026', color: '#B35D1E' },
    ],
  },
  134: {
    id: 134,
    face: 'south',
    awningColor: '#4E6B66',
    units: [
      { name: '苏州梦都有房民宿', signText: '梦都有房民宿', category: '社区民宿', source: '百度2026 + 携程实址134号', color: '#3D5B56' },
    ],
  },
  118: {
    id: 118,
    face: 'south',
    awningColor: '#525C6E',
    units: [
      { name: '金地造型', signText: '金 地 造 型', category: '生活美发', source: '百度地图2026', color: '#424C5E' },
    ],
  },
  75: {
    id: 75,
    face: 'south',
    awningColor: '#3D7862',
    units: [
      { name: '老地方超市', signText: '老地方超市', category: '社区超市', source: '百度2026 + 大众点评', color: '#2E6853' },
    ],
  },
  66: {
    id: 66,
    face: 'south',
    awningColor: '#B55934',
    units: [
      { name: '翠花家常菜', signText: '翠花家常菜', category: '家常菜馆', source: '百度地图2026', color: '#A34A26' },
    ],
  },
  50: {
    id: 50,
    face: 'south',
    awningColor: '#B35C30',
    units: [
      { name: '幸运大排档', signText: '幸运大排档', category: '夜宵大排档', source: '百度地图2026', color: '#A64B26' },
      { name: '水果炒货', signText: '水果炒货', category: '果品零食', source: '百度地图2026', color: '#477D4E' },
    ],
  },
  14: {
    id: 14,
    face: 'south',
    awningColor: '#4A6173',
    units: [
      { name: '金辰门窗', signText: '金 辰 门 窗', category: '门窗建材', source: '百度地图2026', color: '#395163' },
    ],
  },
  5: {
    id: 5,
    face: 'south',
    awningColor: '#3A7466',
    units: [
      { name: '小计超市', signText: '小 计 超 市', category: '便民超市', source: '百度地图2026', color: '#2B6356' },
    ],
  },
  1: {
    id: 1,
    face: 'south',
    awningColor: '#3B667D',
    units: [
      { name: '万家批发部', signText: '万家批发部', category: '临路百货批发', source: '百度地图2026', color: '#2C566E' },
    ],
  },
  424: {
    id: 424,
    face: 'south',
    awningColor: '#2B7573',
    units: [
      { name: '小史牙科', signText: '小 史 牙 科', category: '口腔诊所', source: '百度地图2026', color: '#1F6462' },
    ],
  },
  400: {
    id: 400,
    face: 'south',
    awningColor: '#3C697D',
    units: [
      { name: '渔人码头渔具', signText: '渔人码头渔具', category: '渔具户外', source: '百度2026 + 必应2026', color: '#2D596E' },
    ],
  },
  280: {
    id: 280,
    face: 'south',
    awningColor: '#B55B30',
    units: [
      { name: '陕西砂锅', signText: '陕 西 砂 锅', category: '砂锅小吃', source: '百度地图2026', color: '#A64D24' },
    ],
  },
  211: {
    id: 211,
    face: 'south',
    awningColor: '#BA6530',
    units: [
      { name: '中草花鸡腿汤米饭', signText: '鸡腿汤米饭', category: '快餐简餐', source: '百度地图2026', color: '#A85524' },
    ],
  },
  421: {
    id: 421,
    face: 'south',
    awningColor: '#7A5434',
    units: [
      {
        name: '白龙桥社区老茶馆',
        signText: '白龙桥社区老茶馆',
        category: '社区茶馆 · 邻里议事点',
        source: '社区实景核定',
        color: '#2B594C',
      },
    ],
  },
  347: {
    id: 347,
    face: 'south',
    awningColor: '#5C695E',
    units: [
      { name: 'Oxygen Cake&Coffee', signText: 'Oxygen咖啡烘焙', category: '咖啡烘焙', source: '百度地图2026', color: '#6E5542' },
      { name: '苏州和平有房民宿', signText: '和平有房民宿', category: '社区民宿', source: '百度地图2026', color: '#45635D' },
    ],
  },
};

export const DEFAULT_COMMUNITY_FACTS: CommunityFacts = {
  name: '白龙桥社区',
  subName: '城南花苑南区',
  district: '江苏省苏州市吴江区江陵街道（吴江经济技术开发区）',
  roads: {
    north: '芦荡路',
    west: '花园路',
    south: '益和路',
    center: '杨中路（扬中路）',
    auxiliary: '社区辅路',
    eastRiver: '牌楼港（长安中心河）',
  },
  summary:
    '江苏省苏州市吴江区江陵街道白龙桥社区（辖区 3.35 km²）核心安置片区——城南花苑南区（约 550m×260m，北临芦荡路、南至益和路、西接花园路及行船路河/笠泽实验初级中学、东依牌楼港/长安中心河），分东、中、西三片 11 排 443 个登记编号（1–446 号，其中 356 户实住、87 处空置），安置原庞山、庞北、庞南、庞东及三里桥等村居民；北门东侧设有白龙桥社区服务站（0512-63888837），421 号为白龙桥社区老茶馆，依托 7 位「海棠先锋」实现网格全覆盖共治。',
  sources: [
    {
      label: '江苏政务服务网 · 白龙桥社区主页',
      url: 'https://wjjljd.jszwfw.gov.cn/art/2024/12/17/art_169507_31073.html',
    },
    {
      label: '苏州市政府 · 苏府地名函〔2020〕41号（道路水系四至）',
      url: 'https://www.suzhou.gov.cn/szsrmzf/szfqt/202004/ed69777562054ef48dfc03b8df5e08ed.shtml',
    },
    {
      label: '吴江区政府 · 城南花苑南区基层治理与不动产登记公告',
      url: 'https://www.wujiang.gov.cn/zgwj/gggshi/202111/7f7c6fd10bb241728745b5b5e60939ac.shtml',
    },
  ],
};
