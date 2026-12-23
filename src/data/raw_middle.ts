import type { RawHouseholdRecord } from './types';

/**
 * 《白龙桥社区共治服务图》中间（zone: 1）脱敏户档数据（公开展示版）
 * 布局：第1-4排每排9列（共36个编号），第5-11排每排10列（共70个编号）；
 * 合计 106 个编号，实住 95 户，空置 11 处。
 */
export const RAW_MIDDLE_HOUSEHOLDS: RawHouseholdRecord[] = [
  // ==================== 第一排（实住 8 户，188-196号） ====================
  { id: 188, zone: 1, row: 1, col: 1, occupied: true, names: ['邵**'], village: 'pangnan', tags: [] },
  { id: 189, zone: 1, row: 1, col: 2, occupied: true, names: ['房**'], village: 'pangnan', tags: [] },
  { id: 190, zone: 1, row: 1, col: 3, occupied: true, names: ['王**', '胡**'], village: 'pangnan', tags: ['pioneer'] },
  { id: 191, zone: 1, row: 1, col: 4, occupied: true, names: ['马**'], village: 'pangnan', tags: [] },
  { id: 192, zone: 1, row: 1, col: 5, occupied: false, names: [], tags: [] },
  { id: 193, zone: 1, row: 1, col: 6, occupied: true, names: ['史**'], village: 'pangnan', tags: [] },
  { id: 194, zone: 1, row: 1, col: 7, occupied: true, names: ['唐**'], village: 'pangnan', tags: ['courier'] },
  { id: 195, zone: 1, row: 1, col: 8, occupied: true, names: ['俞**'], village: 'pangnan', tags: [] },
  { id: 196, zone: 1, row: 1, col: 9, occupied: true, names: ['唐**'], village: 'pangnan', tags: [] },

  // ==================== 第二排（实住 8 户，210-218号） ====================
  { id: 210, zone: 1, row: 2, col: 1, occupied: true, names: ['胡**'], village: 'pangnan', tags: [] },
  { id: 211, zone: 1, row: 2, col: 2, occupied: true, names: ['倪**'], village: 'pangnan', tags: [] },
  { id: 212, zone: 1, row: 2, col: 3, occupied: true, names: ['周**'], village: 'pangnan', tags: [] },
  { id: 213, zone: 1, row: 2, col: 4, occupied: true, names: ['徐**'], village: 'pangnan', tags: [] },
  { id: 214, zone: 1, row: 2, col: 5, occupied: false, names: [], tags: [] },
  { id: 215, zone: 1, row: 2, col: 6, occupied: true, names: ['顾**'], village: 'pangnan', tags: [] },
  { id: 216, zone: 1, row: 2, col: 7, occupied: true, names: ['赵**'], village: 'pangnan', tags: [] },
  { id: 217, zone: 1, row: 2, col: 8, occupied: true, names: ['张**'], village: 'pangnan', tags: ['disabled'] },
  { id: 218, zone: 1, row: 2, col: 9, occupied: true, names: ['胡**'], village: 'pangnan', tags: [] },

  // ==================== 第三排（实住 7 户，233-241号） ====================
  { id: 233, zone: 1, row: 3, col: 1, occupied: true, names: ['薛**'], village: 'pangnan', tags: [] },
  { id: 234, zone: 1, row: 3, col: 2, occupied: true, names: ['陈**'], village: 'pangnan', tags: ['disabled'] },
  { id: 235, zone: 1, row: 3, col: 3, occupied: true, names: ['张**', '张**'], village: 'pangnan', tags: ['party'] },
  { id: 236, zone: 1, row: 3, col: 4, occupied: true, names: ['易**'], village: 'pangnan', tags: ['disabled'] },
  { id: 237, zone: 1, row: 3, col: 5, occupied: false, names: [], tags: [] },
  { id: 238, zone: 1, row: 3, col: 6, occupied: true, names: ['张**'], village: 'pangnan', tags: [] },
  { id: 239, zone: 1, row: 3, col: 7, occupied: false, names: [], tags: [] },
  { id: 240, zone: 1, row: 3, col: 8, occupied: true, names: ['张**'], village: 'pangnan', tags: ['disabled'] },
  { id: 241, zone: 1, row: 3, col: 9, occupied: true, names: ['钱**'], village: 'pangnan', tags: [] },

  // ==================== 第四排（实住 3 户，255-263号） ====================
  { id: 255, zone: 1, row: 4, col: 1, occupied: true, names: ['姚**'], village: 'pangdong', tags: ['party'] },
  { id: 256, zone: 1, row: 4, col: 2, occupied: true, names: ['陈**'], village: 'pangnan', tags: [] },
  { id: 257, zone: 1, row: 4, col: 3, occupied: false, names: [], tags: [] },
  { id: 258, zone: 1, row: 4, col: 4, occupied: false, names: [], tags: [] },
  { id: 259, zone: 1, row: 4, col: 5, occupied: false, names: [], tags: [] },
  { id: 260, zone: 1, row: 4, col: 6, occupied: false, names: [], tags: [] },
  { id: 261, zone: 1, row: 4, col: 7, occupied: false, names: [], tags: [] },
  { id: 262, zone: 1, row: 4, col: 8, occupied: false, names: [], tags: [] },
  { id: 263, zone: 1, row: 4, col: 9, occupied: true, names: ['马**'], village: 'pangnan', tags: [] },

  // ==================== 第五排（实住 10 户，279-288号） ====================
  { id: 279, zone: 1, row: 5, col: 1, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 280, zone: 1, row: 5, col: 2, occupied: true, names: ['李**'], village: 'pangshan', tags: [] },
  { id: 281, zone: 1, row: 5, col: 3, occupied: true, names: ['丁**'], village: 'pangshan', tags: [] },
  { id: 282, zone: 1, row: 5, col: 4, occupied: true, names: ['黄**', '黄**'], village: 'pangshan', tags: ['party'] },
  { id: 283, zone: 1, row: 5, col: 5, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 284, zone: 1, row: 5, col: 6, occupied: true, names: ['吴**'], village: 'pangshan', tags: [] },
  { id: 285, zone: 1, row: 5, col: 7, occupied: true, names: ['吴**'], village: 'pangshan', tags: [] },
  { id: 286, zone: 1, row: 5, col: 8, occupied: true, names: ['祁**'], village: 'pangshan', tags: [] },
  { id: 287, zone: 1, row: 5, col: 9, occupied: true, names: ['仇**'], village: 'pangshan', tags: ['party'] },
  { id: 288, zone: 1, row: 5, col: 10, occupied: true, names: ['刘**'], village: 'pangshan', tags: [] },

  // ==================== 第六排（实住 9 户，303-312号） ====================
  { id: 303, zone: 1, row: 6, col: 1, occupied: true, names: ['高**'], village: 'pangshan', tags: [] },
  { id: 304, zone: 1, row: 6, col: 2, occupied: true, names: ['毛**', '毛**'], village: 'pangshan', tags: ['party'] },
  { id: 305, zone: 1, row: 6, col: 3, occupied: false, names: [], tags: [] },
  { id: 306, zone: 1, row: 6, col: 4, occupied: true, names: ['胥**'], village: 'pangshan', tags: ['courier'] },
  { id: 307, zone: 1, row: 6, col: 5, occupied: true, names: ['何**'], village: 'pangshan', tags: [] },
  { id: 308, zone: 1, row: 6, col: 6, occupied: true, names: ['李**'], village: 'pangshan', tags: [] },
  { id: 309, zone: 1, row: 6, col: 7, occupied: true, names: ['金**'], village: 'pangshan', tags: [] },
  { id: 310, zone: 1, row: 6, col: 8, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 311, zone: 1, row: 6, col: 9, occupied: true, names: ['潘*'], village: 'pangshan', tags: ['courier'] },
  { id: 312, zone: 1, row: 6, col: 10, occupied: true, names: ['秦*'], village: 'pangshan', tags: [] },

  // ==================== 第七排（实住 10 户，327-336号） ====================
  { id: 327, zone: 1, row: 7, col: 1, occupied: true, names: ['王**'], village: 'pangshan', tags: ['disabled'] },
  { id: 328, zone: 1, row: 7, col: 2, occupied: true, names: ['赵**'], village: 'pangshan', tags: ['courier'] },
  { id: 329, zone: 1, row: 7, col: 3, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 330, zone: 1, row: 7, col: 4, occupied: true, names: ['曹**'], village: 'pangshan', tags: [] },
  { id: 331, zone: 1, row: 7, col: 5, occupied: true, names: ['金**'], village: 'pangshan', tags: ['pioneer'] },
  { id: 332, zone: 1, row: 7, col: 6, occupied: true, names: ['祁**'], village: 'pangshan', tags: ['courier'] },
  { id: 333, zone: 1, row: 7, col: 7, occupied: true, names: ['胡*'], village: 'pangshan', tags: [] },
  { id: 334, zone: 1, row: 7, col: 8, occupied: true, names: ['张**'], village: 'pangshan', tags: [] },
  { id: 335, zone: 1, row: 7, col: 9, occupied: true, names: ['吴**'], village: 'pangshan', tags: [] },
  { id: 336, zone: 1, row: 7, col: 10, occupied: true, names: ['赵**'], village: 'pangshan', tags: ['courier'] },

  // ==================== 第八排（实住 10 户，351-360号） ====================
  { id: 351, zone: 1, row: 8, col: 1, occupied: true, names: ['范**'], village: 'pangshan', tags: [] },
  { id: 352, zone: 1, row: 8, col: 2, occupied: true, names: ['肖**'], village: 'pangshan', tags: ['courier'] },
  { id: 353, zone: 1, row: 8, col: 3, occupied: true, names: ['李**'], village: 'pangshan', tags: [] },
  { id: 354, zone: 1, row: 8, col: 4, occupied: true, names: ['赵**'], village: 'pangshan', tags: [] },
  { id: 355, zone: 1, row: 8, col: 5, occupied: true, names: ['王*'], village: 'pangshan', tags: [] },
  { id: 356, zone: 1, row: 8, col: 6, occupied: true, names: ['吴**'], village: 'pangshan', tags: [] },
  { id: 357, zone: 1, row: 8, col: 7, occupied: true, names: ['杨**'], village: 'pangshan', tags: [] },
  { id: 358, zone: 1, row: 8, col: 8, occupied: true, names: ['戴**'], village: 'pangshan', tags: [] },
  { id: 359, zone: 1, row: 8, col: 9, occupied: true, names: ['毛**'], village: 'pangshan', tags: [] },
  { id: 360, zone: 1, row: 8, col: 10, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },

  // ==================== 第九排（实住 10 户，375-384号） ====================
  { id: 375, zone: 1, row: 9, col: 1, occupied: true, names: ['樊**', '孙**'], village: 'pangshan', tags: ['party', 'disabled'] },
  { id: 376, zone: 1, row: 9, col: 2, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 377, zone: 1, row: 9, col: 3, occupied: true, names: ['葛**'], village: 'pangshan', tags: [] },
  { id: 378, zone: 1, row: 9, col: 4, occupied: true, names: ['赵**'], village: 'pangshan', tags: [] },
  { id: 379, zone: 1, row: 9, col: 5, occupied: true, names: ['吴**'], village: 'pangshan', tags: ['courier'] },
  { id: 380, zone: 1, row: 9, col: 6, occupied: true, names: ['肖**'], village: 'pangshan', tags: [] },
  { id: 381, zone: 1, row: 9, col: 7, occupied: true, names: ['樊*'], village: 'pangshan', tags: [] },
  { id: 382, zone: 1, row: 9, col: 8, occupied: true, names: ['苏**'], village: 'pangshan', tags: [] },
  { id: 383, zone: 1, row: 9, col: 9, occupied: true, names: ['丁**'], village: 'pangshan', tags: [] },
  { id: 384, zone: 1, row: 9, col: 10, occupied: true, names: ['吴**'], village: 'pangshan', tags: [] },

  // ==================== 第十排（实住 10 户，399-408号） ====================
  { id: 399, zone: 1, row: 10, col: 1, occupied: true, names: ['张**'], village: 'pangshan', tags: [] },
  { id: 400, zone: 1, row: 10, col: 2, occupied: true, names: ['石**'], village: 'pangshan', tags: [] },
  { id: 401, zone: 1, row: 10, col: 3, occupied: true, names: ['顾**'], village: 'pangshan', tags: [] },
  { id: 402, zone: 1, row: 10, col: 4, occupied: true, names: ['程**'], village: 'pangshan', tags: [] },
  { id: 403, zone: 1, row: 10, col: 5, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 404, zone: 1, row: 10, col: 6, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 405, zone: 1, row: 10, col: 7, occupied: true, names: ['朱*'], village: 'pangshan', tags: [] },
  { id: 406, zone: 1, row: 10, col: 8, occupied: true, names: ['王**'], village: 'pangshan', tags: [] },
  { id: 407, zone: 1, row: 10, col: 9, occupied: true, names: ['吕**'], village: 'pangshan', tags: [] },
  { id: 408, zone: 1, row: 10, col: 10, occupied: true, names: ['毛**'], village: 'pangshan', tags: [] },

  // ==================== 第十一排（实住 10 户，423-432号） ====================
  { id: 423, zone: 1, row: 11, col: 1, occupied: true, names: ['吴**'], village: 'pangshan', tags: ['courier'] },
  { id: 424, zone: 1, row: 11, col: 2, occupied: true, names: ['祝**'], village: 'pangshan', tags: [] },
  { id: 425, zone: 1, row: 11, col: 3, occupied: true, names: ['范**'], village: 'pangshan', tags: [] },
  { id: 426, zone: 1, row: 11, col: 4, occupied: true, names: ['徐**'], village: 'pangshan', tags: [] },
  { id: 427, zone: 1, row: 11, col: 5, occupied: true, names: ['高**'], village: 'pangshan', tags: [] },
  { id: 428, zone: 1, row: 11, col: 6, occupied: true, names: ['金*'], village: 'pangshan', tags: [] },
  { id: 429, zone: 1, row: 11, col: 7, occupied: true, names: ['张**'], village: 'pangshan', tags: [] },
  { id: 430, zone: 1, row: 11, col: 8, occupied: true, names: ['吴**'], village: 'pangshan', tags: ['courier'] },
  { id: 431, zone: 1, row: 11, col: 9, occupied: true, names: ['苏**'], village: 'pangshan', tags: [] },
  { id: 432, zone: 1, row: 11, col: 10, occupied: true, names: ['沈**'], village: 'pangshan', tags: [] },
];
