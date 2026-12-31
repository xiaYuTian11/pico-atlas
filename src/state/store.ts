import { reactive, watch } from 'vue';
import type { AgeBand, Lane } from '@/content/types';
import type { StickerInfo } from '@/state/runtime';

/**
 * 全局状态 + 本地持久化。
 *
 * 存储后端自动选择：
 *   - Capacitor Preferences（装了原生壳时）
 *   - localStorage（浏览器 / PWA）
 * 两者接口一致，上层无感。
 */

const STORAGE_KEY = 'pico-atlas:v2';

export type PlayMode = 'flip_and_read' | 'single_loop' | 'tap_to_read' | 'quiet_mute';

export const PLAY_MODES: PlayMode[] = ['flip_and_read', 'single_loop', 'tap_to_read', 'quiet_mute'];

export const PLAY_MODE_META: Record<
  PlayMode,
  { zh: string; short: string; desc: string; icon: string; voice: 'flip' | 'loop' | 'tap' | 'mute' }
> = {
  flip_and_read: {
    zh: '翻页即读',
    short: '翻页读',
    desc: '翻一页，读一页',
    icon: 'flip',
    voice: 'flip',
  },
  single_loop: {
    zh: '一直读这一页',
    short: '单页循环',
    desc: '读完一遍，再读一遍',
    icon: 'loop',
    voice: 'loop',
  },
  tap_to_read: {
    zh: '点哪里读哪里',
    short: '点读',
    desc: '点一下，才出声',
    icon: 'tap',
    voice: 'tap',
  },
  quiet_mute: {
    zh: '安静看书',
    short: '静音',
    desc: '只翻图，不出声',
    icon: 'mute',
    voice: 'mute',
  },
};

/** 可选语速档位（1 = 预烘焙音频原速） */
export const SPEECH_RATES: Array<{ v: number; zh: string }> = [
  { v: 0.8, zh: '慢' },
  { v: 0.9, zh: '稍慢' },
  { v: 1, zh: '正常' },
  { v: 1.15, zh: '快' },
];

/** 可以单独调语速的内容类别（孩子不同内容需要的节奏不一样） */
export type RateKey = 'object' | 'poem' | 'story' | 'number';

export type EyeCareMode = 'off' | 'warm' | 'night';

export type PoemReadMode = 'full' | 'follow' | 'explain';

export type PinyinDisplayMode = 'auto' | 'always' | 'off';

export type QuizLangMode = 'zh' | 'en' | 'mix';

export type NumberLangMode = 'zh' | 'en';

export interface GalleryItem {
  id: string;
  cardId: string;
  title: string;
  dataUrl: string;
  createdAt: string;
}

export interface NavState {
  lastSectionByLane: Partial<Record<Lane, string>>;
  lastPageBySection: Record<string, number>;
  lastCardBySection: Record<string, string>;
  gridViewMode: 'section' | 'scene';
  activeScene: string;
  lastSpecialIndex: {
    favorites: number;
    recent: number;
  };
  lastOpenedCardId: string | null;
}

/** 18 枚萌趣贴纸图鉴（每攒 5 颗小星星自动解锁一枚，无惩罚无排行） */
export const STICKER_CATALOG: StickerInfo[] = [
  { id: 'bee', zh: '勤劳小蜜蜂', emoji: '🐝' },
  { id: 'star', zh: '闪亮小星星', emoji: '🌟' },
  { id: 'panda', zh: '乖巧小熊猫', emoji: '🐼' },
  { id: 'strawberry', zh: '甜心小草莓', emoji: '🍓' },
  { id: 'sun', zh: '暖暖小太阳', emoji: '☀️' },
  { id: 'cat', zh: '好奇小橘猫', emoji: '🐱' },
  { id: 'flower', zh: '微笑向日葵', emoji: '🌻' },
  { id: 'balloon', zh: '七彩热气球', emoji: '🎈' },
  { id: 'train', zh: '嘀嘀小火车', emoji: '🚂' },
  { id: 'butterfly', zh: '翩翩花蝴蝶', emoji: '🦋' },
  { id: 'whale', zh: '喷水小鲸鱼', emoji: '🐳' },
  { id: 'rainbow', zh: '雨后小彩虹', emoji: '🌈' },
  { id: 'dino', zh: '开心小恐龙', emoji: '🦕' },
  { id: 'rocket', zh: '探索小火箭', emoji: '🚀' },
  { id: 'owl', zh: '聪明猫头鹰', emoji: '🦉' },
  { id: 'unicorn', zh: '梦幻独角兽', emoji: '🦄' },
  { id: 'crown', zh: '小小探险冠', emoji: '👑' },
  { id: 'trophy', zh: '图鉴大满贯', emoji: '🏆' },
];

export const STARS_PER_STICKER = 5;

export const RATE_GROUPS: Array<{ key: RateKey; zh: string; desc: string }> = [
  { key: 'object', zh: '识物短词', desc: '单词 + 短句' },
  { key: 'poem', zh: '古诗词', desc: '建议偏慢' },
  { key: 'story', zh: '故事插画', desc: '建议偏慢' },
  { key: 'number', zh: '数数 / 益智', desc: '点数时需要更慢' },
];

/** 取某类内容的语速：优先分类档位，其次全局，最后原速 */
export function rateFor(key?: RateKey): number {
  const prefs = state.prefs;
  if (key) {
    const v = prefs.speechRates?.[key];
    if (typeof v === 'number' && v > 0) return v;
  }
  return prefs.speechRate || 1;
}

export interface LaneProgress {
  lastId: string | null;
  seen: string[];
}

export interface AppState {
  v: 2;
  /** 年龄档，null = 还没选 */
  ageBand: AgeBand | null;
  progress: Record<Lane | 'favorites', LaneProgress>;
  favorites: string[];
  /** 最近看过（新的在前，最多 24 张）—— 复习用 */
  recent: string[];
  /** 导航与网格上下文记忆 */
  nav: NavState;
  /** 今日小探索完成记录（按本地自然日锁定当天 4 张探索卡与完成状态） */
  dailyDone: {
    day: string;
    ids: string[];
    questIds: string[];
    rewarded?: boolean;
  };
  /** 宝宝激励与掌握度（纯正向累计，无扣分） */
  rewards: {
    stars: number;
    stickers: string[];
    mastered: string[];
    todayStars: number;
    todayDay: string;
  };
  /** 宝宝画廊（最多保留 16 幅） */
  gallery: GalleryItem[];
  prefs: {
    playMode: PlayMode;
    /** 家长可锁定模式，防止孩子在舞台乱点 */
    modeLocked: boolean;
    /** 自动巡航每张停留 */
    cruiseHoldMs: number;
    /** 每日时长上限（分钟），0 = 不限 */
    limitMinutes: number;
    /** 音效开关 */
    soundFx: boolean;
    /** 朗读语速倍率：孩子们听不清就调慢（全局兜底值） */
    speechRate: number;
    /** 按内容类型分别设的语速，缺省则用 speechRate */
    speechRates: Partial<Record<RateKey, number>>;
    /** 已播过引导语的内容类型（每类只引导一次，不反复打扰） */
    guidedTypes: RateKey[];
    /** 古诗朗读风格：整首吟诵 / 逐句跟读 / 白话讲诗 */
    poemReadMode: PoemReadMode;
    /** 护眼纸感滤镜 */
    eyeCare: EyeCareMode;
    /** 晚间（19:30–07:00）自动柔暖低蓝光 */
    eyeCareAutoNight: boolean;
    /** 远眺微休息间隔（分钟），0 = 关闭 */
    restIntervalMinutes: number;
    /** 开场坐姿/距离轻提醒 */
    postureReminder: boolean;
    /** 识物/古诗跟读拍子留白 */
    followReadPause: boolean;
    /** 是否显示动态小手势示范 */
    showHandGuide: boolean;
    /** 是否按年龄档精选过滤高难度内容 */
    ageFilterStrict: boolean;
    /** 识物连续浏览时自动穿插趣味小考 */
    autoChallenge: boolean;
    /** 拼音显示策略：auto=L1隐藏/L2+显示，always=始终显示，off=隐藏 */
    pinyinDisplay: PinyinDisplayMode;
    /** 趣味小考默认语言：zh=中文，en=英文，mix=中英混合 */
    quizLang: QuizLangMode;
    /** 数数报数默认语言 */
    numberLang: NumberLangMode;
    /** 英文强化浸泡（L1 自动多读一遍英文词，允许点听短句） */
    englishBoost: boolean;
    /** 是否为 4–5 岁（L2）提前开放百数板 */
    showHundredBoardForL2: boolean;
  };
  session: {
    /** 本次已用秒数 */
    currentSessionSeconds: number;
    /** 上次微休息后已用看屏秒数 */
    sinceRestSeconds: number;
    /** 本轮是否已播过 2 分钟临近晚安预告 */
    warnedLimitSoon: boolean;
    /** 是否已进入晚安态 */
    isSleeping: boolean;
  };
  stats: {
    totalSeconds: number;
    listenSeconds: number;
    lastOpenAt: string | null;
    lastActiveAt?: string | null;
  };
}

function defaultState(): AppState {
  const today = localDay();
  return {
    v: 2,
    ageBand: null,
    progress: {
      look: { lastId: null, seen: [] },
      read: { lastId: null, seen: [] },
      play: { lastId: null, seen: [] },
      favorites: { lastId: null, seen: [] },
    },
    // 默认空！不给孩子"不是自己收的"假数据
    favorites: [],
    recent: [],
    nav: {
      lastSectionByLane: {},
      lastPageBySection: {},
      lastCardBySection: {},
      gridViewMode: 'section',
      activeScene: 'living',
      lastSpecialIndex: { favorites: 0, recent: 0 },
      lastOpenedCardId: null,
    },
    dailyDone: {
      day: today,
      ids: [],
      questIds: [],
      rewarded: false,
    },
    rewards: {
      stars: 0,
      stickers: [],
      mastered: [],
      todayStars: 0,
      todayDay: today,
    },
    gallery: [],
    prefs: {
      playMode: 'flip_and_read',
      modeLocked: false,
      cruiseHoldMs: 1400,
      limitMinutes: 15,
      soundFx: true,
      speechRate: 1,
      speechRates: {},
      guidedTypes: [],
      poemReadMode: 'full',
      eyeCare: 'warm',
      eyeCareAutoNight: true,
      // 默认 10 分钟远眺休息，与 15 分钟时长上限错开，避免 nearSleep<=3min 屏蔽
      restIntervalMinutes: 10,
      postureReminder: true,
      followReadPause: false,
      showHandGuide: true,
      ageFilterStrict: true,
      autoChallenge: true,
      pinyinDisplay: 'auto',
      quizLang: 'zh',
      numberLang: 'zh',
      englishBoost: false,
      showHundredBoardForL2: false,
    },
    session: { currentSessionSeconds: 0, sinceRestSeconds: 0, warnedLimitSoon: false, isSleeping: false },
    stats: { totalSeconds: 0, listenSeconds: 0, lastOpenAt: null, lastActiveAt: null },
  };
}

/** 深合并，保证旧存档升级后不缺字段 */
function mergeState(base: AppState, loaded: Partial<AppState>): AppState {
  const mergedPrefs = { ...base.prefs, ...(loaded.prefs ?? {}) };
  // 修复旧版默认 15 分钟远眺与 15 分钟上限重合导致永不触发的问题
  if (
    mergedPrefs.restIntervalMinutes === 8 ||
    (loaded.prefs?.restIntervalMinutes === 15 && (loaded.prefs?.limitMinutes ?? 15) === 15)
  ) {
    mergedPrefs.restIntervalMinutes = 10;
  }
  // 旧存档只有全局 speechRate：用户调过的值平移到四个分类，别让设置"突然变回原速"
  if (!loaded.prefs?.speechRates) {
    const legacy = loaded.prefs?.speechRate;
    if (typeof legacy === 'number' && legacy > 0 && legacy !== 1) {
      mergedPrefs.speechRates = {
        object: legacy,
        poem: legacy,
        story: legacy,
        number: legacy,
      };
    }
  }
  const loadedNav = loaded.nav ?? ({} as Partial<NavState>);
  const mergedNav: NavState = {
    ...base.nav,
    ...loadedNav,
    lastSectionByLane: { ...base.nav.lastSectionByLane, ...(loadedNav.lastSectionByLane ?? {}) },
    lastPageBySection: { ...base.nav.lastPageBySection, ...(loadedNav.lastPageBySection ?? {}) },
    lastCardBySection: { ...base.nav.lastCardBySection, ...(loadedNav.lastCardBySection ?? {}) },
    lastSpecialIndex: { ...base.nav.lastSpecialIndex, ...(loadedNav.lastSpecialIndex ?? {}) },
  };
  const loadedDaily = loaded.dailyDone;
  const today = localDay();
  const dailyDone =
    loadedDaily && loadedDaily.day === today && Array.isArray(loadedDaily.ids)
      ? {
          day: today,
          ids: loadedDaily.ids,
          questIds: Array.isArray(loadedDaily.questIds) ? loadedDaily.questIds : [],
          rewarded: !!loadedDaily.rewarded,
        }
      : { day: today, ids: [], questIds: [], rewarded: false };

  const loadedRewards = loaded.rewards;
  const rewards = {
    stars: typeof loadedRewards?.stars === 'number' && loadedRewards.stars >= 0 ? loadedRewards.stars : 0,
    stickers: Array.isArray(loadedRewards?.stickers) ? loadedRewards.stickers : [],
    mastered: Array.isArray(loadedRewards?.mastered) ? loadedRewards.mastered : [],
    todayStars:
      loadedRewards?.todayDay === today && typeof loadedRewards.todayStars === 'number'
        ? loadedRewards.todayStars
        : 0,
    todayDay: today,
  };

  return {
    ...base,
    ...loaded,
    progress: { ...base.progress, ...(loaded.progress ?? {}) },
    nav: mergedNav,
    dailyDone,
    rewards,
    gallery: Array.isArray(loaded.gallery) ? loaded.gallery.slice(0, 16) : [],
    prefs: mergedPrefs,
    session: { ...base.session, ...(loaded.session ?? {}) },
    stats: { ...base.stats, ...(loaded.stats ?? {}) },
    favorites: Array.isArray(loaded.favorites) ? loaded.favorites : [],
    recent: Array.isArray(loaded.recent) ? loaded.recent.slice(0, 24) : [],
  };
}

/* ---------------- 存储适配 ---------------- */

interface Storage {
  get(key: string): Promise<{ value: string | null } | null>;
  set(key: string, value: string): Promise<void>;
}

const capacitorPrefs = (
  globalThis as unknown as {
    Capacitor?: { Plugins?: { Preferences?: Storage } };
  }
).Capacitor?.Plugins?.Preferences;

const storage: Storage = capacitorPrefs
  ? {
      get: (k) => capacitorPrefs.get(k),
      set: (k, v) => capacitorPrefs.set(k, v).then(() => undefined),
    }
  : {
      get: async (k) => {
        try {
          return { value: localStorage.getItem(k) };
        } catch {
          return null;
        }
      },
      set: async (k, v) => {
        try {
          localStorage.setItem(k, v);
        } catch {
          /* 隐私模式 / 存储满，静默降级为内存态 */
        }
      },
    };

/* ---------------- 状态实例 ---------------- */

export const state = reactive<AppState>(defaultState());

let saveTimer: ReturnType<typeof setTimeout> | null = null;

/** 本地自然日。不能用 toISOString：那是 UTC，北京时间凌晨 0–8 点会被算成同一天。 */
function localDay(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function persist(): void {
  if (saveTimer) clearTimeout(saveTimer);
  // 防抖：狂点收藏时不疯狂写盘
  saveTimer = setTimeout(() => {
    void storage.set(STORAGE_KEY, JSON.stringify(state));
  }, 300);
}

export async function initState(): Promise<void> {
  const raw = await storage.get(STORAGE_KEY);
  const text = raw?.value ?? null;
  let loaded: Partial<AppState> | null = null;
  if (text) {
    try {
      const parsed = JSON.parse(text) as Partial<AppState>;
      if (parsed && typeof parsed === 'object') loaded = parsed;
    } catch {
      /* 存档损坏，用默认值，不阻塞启动 */
    }
  }
  if (loaded) Object.assign(state, mergeState(defaultState(), loaded));

  // 防沉迷与护眼会话恢复策略：
  //   1. 跨自然日重置（含今日小探索与今日星星）；
  //   2. 离开 App 超过 5 分钟视为“已休息完毕”，重置单次连续时长；
  //   3. 若上次退出时已达上限/处于晚安态，重开直接开启新一轮，避免 15 秒后立刻再弹锁屏。
  const now = new Date();
  const today = localDay(now);
  const nowIso = now.toISOString();
  const lastOpen = state.stats.lastOpenAt ? new Date(state.stats.lastOpenAt) : null;
  const lastDay = lastOpen && !Number.isNaN(lastOpen.getTime()) ? localDay(lastOpen) : '';
  const crossedDay = lastDay !== today;

  const lastActiveRaw = state.stats.lastActiveAt ?? state.stats.lastOpenAt;
  const lastActive = lastActiveRaw ? new Date(lastActiveRaw) : null;
  const lastActiveMs = lastActive && !Number.isNaN(lastActive.getTime()) ? lastActive.getTime() : 0;
  const restedLongEnough = !lastActiveMs || now.getTime() - lastActiveMs >= 5 * 60_000;

  const limitSec = (state.prefs.limitMinutes ?? 15) * 60;
  const alreadyHitLimit = limitSec > 0 && state.session.currentSessionSeconds >= limitSec;

  if (crossedDay || state.dailyDone.day !== today) {
    state.dailyDone = { day: today, ids: [], questIds: [], rewarded: false };
  }
  if (crossedDay || state.rewards.todayDay !== today) {
    state.rewards.todayDay = today;
    state.rewards.todayStars = 0;
  }
  if (crossedDay || restedLongEnough || state.session.isSleeping || alreadyHitLimit) {
    state.session.currentSessionSeconds = 0;
    state.session.sinceRestSeconds = 0;
    state.session.warnedLimitSoon = false;
  }

  state.stats.lastOpenAt = nowIso;
  state.stats.lastActiveAt = nowIso;
  state.session.isSleeping = false;
  persist();
}

/** 任何状态改动自动落盘 */
watch(state, persist, { deep: true });

/* ---------------- 便捷操作 ---------------- */

export function setAgeBand(band: AgeBand): void {
  state.ageBand = band;
}

export function toggleFavorite(id: string): boolean {
  const i = state.favorites.indexOf(id);
  if (i >= 0) {
    state.favorites.splice(i, 1);
    return false;
  }
  state.favorites.push(id);
  return true;
}

export function isFavorite(id: string): boolean {
  return state.favorites.includes(id);
}

export function markSeen(lane: Lane, id: string): void {
  const p = state.progress[lane];
  if (!p.seen.includes(id)) p.seen.push(id);
  p.lastId = id;
  state.nav.lastOpenedCardId = id;
  pushRecent(id);
}

export function markMastered(cardId: string): void {
  if (!cardId) return;
  if (!state.rewards.mastered.includes(cardId)) {
    state.rewards.mastered.push(cardId);
  }
}

export function isMastered(cardId: string): boolean {
  return state.rewards.mastered.includes(cardId);
}

/** 颁发小星星；每满 5 颗自动解锁一枚新贴纸 */
export function awardStar(
  amount = 1,
  cardId?: string,
): { starsAdded: number; totalStars: number; newSticker?: StickerInfo } {
  const today = localDay();
  if (state.rewards.todayDay !== today) {
    state.rewards.todayDay = today;
    state.rewards.todayStars = 0;
  }
  if (cardId) markMastered(cardId);

  const add = Math.max(1, amount);
  state.rewards.stars += add;
  state.rewards.todayStars += add;

  const targetCount = Math.min(STICKER_CATALOG.length, Math.floor(state.rewards.stars / STARS_PER_STICKER));
  let newSticker: StickerInfo | undefined;
  if (state.rewards.stickers.length < targetCount) {
    const candidate = STICKER_CATALOG.find((s) => !state.rewards.stickers.includes(s.id));
    if (candidate) {
      state.rewards.stickers.push(candidate.id);
      newSticker = candidate;
    }
  }
  return { starsAdded: add, totalStars: state.rewards.stars, newSticker };
}

/** 锁定今天挑选的 4 张探索卡 ID */
export function setDailyQuestIds(ids: string[]): void {
  const today = localDay();
  state.dailyDone = {
    day: today,
    ids: state.dailyDone.day === today ? state.dailyDone.ids : [],
    questIds: ids,
    rewarded: state.dailyDone.day === today ? state.dailyDone.rewarded : false,
  };
}

/** 记录今日小探索已完成某张卡 */
export function markDailyDone(id: string): void {
  const today = localDay();
  if (state.dailyDone.day !== today) {
    state.dailyDone = { day: today, ids: [id], questIds: [], rewarded: false };
    return;
  }
  if (!state.dailyDone.ids.includes(id)) {
    state.dailyDone.ids.push(id);
  }
}

export function markDailyRewarded(): void {
  state.dailyDone.rewarded = true;
}

export function resetGuidedTypes(): void {
  state.prefs.guidedTypes = [];
}

/** 维护"最近看过"：去重 + 新的在前 + 上限 24 */
export function pushRecent(id: string): void {
  const i = state.recent.indexOf(id);
  if (i >= 0) state.recent.splice(i, 1);
  state.recent.unshift(id);
  if (state.recent.length > 24) state.recent.length = 24;
}

export function setLastId(lane: Lane | 'favorites' | 'recent', id: string, index = 0): void {
  state.nav.lastOpenedCardId = id;
  if (lane === 'recent') {
    state.nav.lastSpecialIndex.recent = Math.max(0, index);
    return;
  }
  if (lane === 'favorites') {
    state.progress.favorites.lastId = id;
    state.nav.lastSpecialIndex.favorites = Math.max(0, index);
    return;
  }
  const p = state.progress[lane];
  if (p) p.lastId = id;
}

/** 保存某个入口最后停留的分区与页码 */
export function saveGridState(lane: Lane, sectionId: string, page: number): void {
  if (!sectionId) return;
  state.nav.lastSectionByLane[lane] = sectionId;
  state.nav.lastPageBySection[sectionId] = Math.max(0, page);
}

/** 保存某个分区最后点开的卡片 */
export function saveSectionCard(sectionId: string, cardId: string): void {
  if (!sectionId || !cardId) return;
  state.nav.lastCardBySection[sectionId] = cardId;
}

export function getSavedSection(lane: Lane): string | undefined {
  return state.nav.lastSectionByLane[lane];
}

export function getSavedPage(sectionId: string): number {
  return Math.max(0, state.nav.lastPageBySection[sectionId] ?? 0);
}

export function getSavedCard(sectionId: string): string | undefined {
  return state.nav.lastCardBySection[sectionId];
}

/** 保存宝宝画作到画廊 */
export function saveToGallery(cardId: string, title: string, dataUrl: string): void {
  const item: GalleryItem = {
    id: `${cardId}-${Date.now()}`,
    cardId,
    title,
    dataUrl,
    createdAt: new Date().toISOString(),
  };
  state.gallery.unshift(item);
  if (state.gallery.length > 16) state.gallery.length = 16;
}

export function removeFromGallery(id: string): void {
  const idx = state.gallery.findIndex((g) => g.id === id);
  if (idx >= 0) state.gallery.splice(idx, 1);
}

export function cyclePlayMode(): PlayMode {
  const i = PLAY_MODES.indexOf(state.prefs.playMode);
  state.prefs.playMode = PLAY_MODES[(i + 1) % PLAY_MODES.length];
  return state.prefs.playMode;
}

/* ---------------- 护眼与会话计时（防沉迷 + 20-20-20 微休息） ---------------- */

export interface SessionTimerCallbacks {
  onReachLimit: () => void;
  onLimitSoon?: () => void;
  onRestNeeded?: () => void;
  isListening?: () => boolean;
  isPaused?: () => boolean;
}

let tickTimer: ReturnType<typeof setInterval> | null = null;

/** 每 15 秒评估一次真实看屏时间：息屏/后台、弹窗暂停或闭眼听书时不累计看屏时长 */
export function startSessionTimer(cbOrLimit: SessionTimerCallbacks | (() => void)): void {
  if (tickTimer) return;
  const cbs: SessionTimerCallbacks =
    typeof cbOrLimit === 'function' ? { onReachLimit: cbOrLimit } : cbOrLimit;

  tickTimer = setInterval(() => {
    if (state.session.isSleeping) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (cbs.isPaused?.()) return;

    state.stats.lastActiveAt = new Date().toISOString();

    if (cbs.isListening?.()) {
      state.stats.listenSeconds += 15;
      return;
    }

    state.session.currentSessionSeconds += 15;
    state.session.sinceRestSeconds += 15;
    state.stats.totalSeconds += 15;

    const limit = state.prefs.limitMinutes * 60;
    if (limit > 0) {
      if (state.session.currentSessionSeconds >= limit) {
        state.session.isSleeping = true;
        cbs.onReachLimit();
        return;
      }
      const remaining = limit - state.session.currentSessionSeconds;
      if (!state.session.warnedLimitSoon && remaining <= 120 && remaining > 0) {
        state.session.warnedLimitSoon = true;
        cbs.onLimitSoon?.();
      }
    }

    const restSec = (state.prefs.restIntervalMinutes ?? 0) * 60;
    // 即将到达晚安上限（≤3 分钟）时不再叠加远眺休息，避免连续弹出两个门禁弹窗
    const nearSleep = limit > 0 && limit - state.session.currentSessionSeconds <= 180;
    if (restSec > 0 && !nearSleep && state.session.sinceRestSeconds >= restSec) {
      state.session.sinceRestSeconds = 0;
      cbs.onRestNeeded?.();
    }
  }, 15_000);
}

export function stopSessionTimer(): void {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

/** 微休息完成后清零本段用眼计时 */
export function ackEyeRest(): void {
  state.session.sinceRestSeconds = 0;
}

/** 晚安仪式后家长重置 */
export function resetSession(): void {
  state.session.currentSessionSeconds = 0;
  state.session.sinceRestSeconds = 0;
  state.session.warnedLimitSoon = false;
  state.session.isSleeping = false;
}

/** 统一判断当前年龄档是否展示拼音（CardText / NumberCard / PoemCard 共用） */
export function shouldShowPinyin(band: AgeBand): boolean {
  const mode = state.prefs.pinyinDisplay ?? 'auto';
  if (mode === 'always') return true;
  if (mode === 'off') return false;
  return band !== 'L1';
}

/** 计算当前生效的护眼滤镜（结合夜间时段自动增强） */
export function effectiveEyeCare(now = new Date()): EyeCareMode {
  const base = state.prefs.eyeCare ?? 'warm';
  if (base === 'night') return 'night';
  if (state.prefs.eyeCareAutoNight) {
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins >= 19 * 60 + 30 || mins < 7 * 60) {
      return 'night';
    }
  }
  return base;
}

/** 导出存档（家长备份用） */
export function exportSnapshot(): string {
  return JSON.stringify(state, null, 2);
}

/** 导入存档：只接受合法对象，失败不破坏现有数据 */
export function importSnapshot(text: string): boolean {
  try {
    const parsed = JSON.parse(text) as Partial<AppState>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.v !== 'number') return false;
    Object.assign(state, mergeState(defaultState(), parsed));
    persist();
    return true;
  } catch {
    return false;
  }
}

/** 本次已用分钟（用于家长面板显示） */
export function sessionMinutes(): number {
  return Math.floor(state.session.currentSessionSeconds / 60);
}
