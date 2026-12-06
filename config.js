// 遊戲 2 第 1 週設定表。所有成本與起始資源都是暫定值（規格 §4、§5.3），之後會調。
// 時間、產量、容量公式見規格 §4／§5.1／§5.2。
window.CONFIG = {
  VERSION: 'v0.1.9', // 與 git tag 一致（F9）
  SAVE_KEY: 'game2_save_v1',
  SAVE_BACKUP_KEY: 'game2_save_v1_bak',
  SAVE_NOTICE_KEY: 'game2_save_v1_notice',
  QUEUE_COLLAPSE_KEY: 'game2_queue_collapsed', // F2：佇列欄收合狀態（本機）
  MAX_LV: 8,
  SLOTS: 2,
  START_RES: { wood: 450, stone: 300, food: 150 },          // 暫定
  START_LV: { town: 1, lumber: 0, quarry: 0, farm: 0, storage: 0, house: 0 },

  // 每級建造時間（秒），索引 = 目前等級 L（L→L+1）。
  TOWN_TIME: [null, 60, 90, 180, 420, 900, 1800, 3600],
  OTHER_TIME: [20, 30, 45, 90, 210, 450, 900, 1800],

  // 產量（每小時）= 基礎 × GROWTH^(L−1)，Lv0 = 0。
  PROD: { lumber: { res: 'wood', base: 180 }, quarry: { res: 'stone', base: 120 }, farm: { res: 'food', base: 150 } },
  PROD_GROWTH: 1.6,

  // 倉庫容量 = floor(CAP_BASE × CAP_GROWTH^L)，Lv0 = 2400。
  CAP_BASE: 2400,
  CAP_GROWTH: 1.6,

  // 暫定成本 [木, 石, 糧]，索引 = 目前等級 L（L→L+1）。
  COST: {
    town:    [null, [20,16,10], [30,24,15], [45,36,23], [68,54,34], [102,81,51], [152,122,76], [228,183,114]],
    lumber:  [[5,3,2], [10,6,3], [15,9,5], [23,14,7], [34,21,11], [51,31,16], [76,46,23], [114,69,35]],
    quarry:  [[5,3,2], [10,6,3], [15,9,5], [23,14,7], [34,21,11], [51,31,16], [76,46,23], [114,69,35]],
    farm:    [[5,3,1], [10,6,2], [15,9,3], [23,14,5], [34,21,7], [51,31,11], [76,46,16], [114,69,23]],
    storage: [[6,5,2], [12,10,3], [18,15,5], [27,23,7], [41,34,11], [61,51,16], [92,76,23], [137,114,35]],
    house:   [[5,4,3], [10,8,5], [15,12,8], [23,18,12], [34,27,17], [51,41,26], [76,61,38], [114,92,57]],
  },

  // 人力頁示意值（人口系統第 2 週上線前不影響產出）。
  LABOR_FULL: 100,
  LABOR_IDLE: 100,

  // 城市地圖（佔位）：比畫面大，可拖移。
  MAP_W: 520,
  MAP_H: 900,
  // F3：地圖四周留白，已定案（上方 320、左右 80、下方 120；上方至少 160，320 是為了高螢幕也能把最上面的建築拖到畫面中間）。
  MAP_PAD: { top: 320, right: 80, bottom: 120, left: 80 },
  // 預設畫面：採石場建築中心離佇列欄右緣的距離，讓名牌不被佇列欄蓋住。已定案。
  MAP_START_GAP: 56,
  TOAST_MS: 2500, // F4：「世界地圖尚未開放」顯示秒數，已定案 2.5 秒
  DRAG_THRESHOLD: 8,

  // 建築美術顯示（不影響數值）。s0=Lv0 待建地基（5 棟共用 bld_plot_s0）、s1=Lv1–3、s2=Lv4–6、s3=Lv7–8。
  // 1.0 對應 80 CSS px 的方形畫布；比例依美術建議。一律用 512 @2x 轉成的 WebP。
  BLD_BASE: 80,
  BLD_SCALE: { town: 1, storage: 0.85, lumber: 0.8, quarry: 0.8, farm: 0.8, house: 0.6 },
  BLD_FILE: { town: 'main', house: 'house', storage: 'storage', lumber: 'lumber', quarry: 'quarry', farm: 'farm' },

  // 開發版時鐘快轉倍率（只在 ?dev=1 出現）。
  DEV_SPEED: 60,
};
