/**
 * 今日小探索 —— 每天固定精选 4 张组合（1 识物 + 1 诗/童谣 + 1 故事封面 + 1 数数/益智）。
 *
 * 修复：
 *   - 按本地自然日将当天的 4 张卡 ID 锁定在 state.dailyDone.questIds；
 *   - 孩子看完第 1 张返回首页时，不会再因为 seen 过滤而把卡替换掉，确保 4 颗星稳定点亮；
 *   - 结合年龄档（L1/L2/L3）精选合适难度的探索内容。
 */
import type { AgeBand, Card, Lane } from './types';
import { cardsOfLane, cardsOfSection, getCard } from './index';
import { filterCardsByAge, isSectionCoreForAge } from './difficulty';
import { setDailyQuestIds, state } from '@/state/store';

function localDayStr(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 日期种子：同一天同一序列 */
function daySeed(d = new Date()): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/** 确定性洗牌（不用 Math.random，否则每次渲染都变） */
function shuffleStable<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = Math.floor((s / 4294967296) * (i + 1));
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

export function dailyPicks(lane: Lane, n = 3): Card[] {
  const band: AgeBand = state.ageBand ?? 'L1';
  const strict = state.prefs.ageFilterStrict ?? true;
  const ageOpts = { showHundredBoardForL2: state.prefs.showHundredBoardForL2 };
  const raw = filterCardsByAge(cardsOfLane(lane), band, strict, ageOpts);
  const all =
    lane === 'read'
      ? raw.filter((c, i, arr) => c.type !== 'story' || arr.findIndex((x) => x.storyId === c.storyId) === i)
      : lane === 'look' && strict && band !== 'L3'
        ? raw.filter((c) => isSectionCoreForAge(c.section, 'look', band))
        : raw;

  const pool = all.length > 0 ? all : raw;
  if (pool.length === 0) return [];
  const seen = new Set(state.progress[lane]?.seen ?? []);
  const fresh = pool.filter((c) => !seen.has(c.id));
  const seed = daySeed() + laneSeed(lane);

  const picked = shuffleStable(fresh, seed).slice(0, n);
  if (picked.length >= n) return picked;

  const rest = shuffleStable(
    pool.filter((c) => !picked.some((p) => p.id === c.id)),
    seed + 7919,
  );
  return [...picked, ...rest.slice(0, n - picked.length)];
}

function buildTodayQuestCards(preferFresh: boolean): Card[] {
  const seed = daySeed();
  const band: AgeBand = state.ageBand ?? 'L1';
  const strict = state.prefs.ageFilterStrict ?? true;
  const seen = new Set([
    ...state.progress.look.seen,
    ...state.progress.read.seen,
    ...state.progress.play.seen,
  ]);

  const pickOne = (pool: Card[], salt: number): Card | undefined => {
    if (pool.length === 0) return undefined;
    if (preferFresh) {
      const fresh = pool.filter((c) => !seen.has(c.id));
      if (fresh.length > 0) return shuffleStable(fresh, seed + salt)[0];
    }
    return shuffleStable(pool, seed + salt)[0];
  };

  const ageOpts = { showHundredBoardForL2: state.prefs.showHundredBoardForL2 };
  const lookPoolRaw = filterCardsByAge(cardsOfLane('look'), band, strict, ageOpts);
  const lookPool =
    strict && band !== 'L3'
      ? lookPoolRaw.filter((c) => isSectionCoreForAge(c.section, 'look', band))
      : lookPoolRaw;
  const lookCard = pickOne(lookPool.length ? lookPool : lookPoolRaw, 101);

  const poemPool = filterCardsByAge(
    [...cardsOfSection('poems'), ...cardsOfSection('rhymes')],
    band,
    strict,
    ageOpts,
  );
  const poemCard = pickOne(poemPool, 202);

  const storyCovers = cardsOfSection('stories').filter((c) => c.page === 1);
  const storyCard = pickOne(storyCovers, 303);

  const playPool = filterCardsByAge(cardsOfLane('play'), band, strict, ageOpts);
  const playCard = pickOne(playPool, 404);

  return [lookCard, poemCard, storyCard, playCard].filter((c): c is Card => !!c);
}

/**
 * 锁定今天挑选的 4 张探索卡（在应用启动、日切或年龄切档时调用）。
 * 一旦今天锁定了 4 张卡，当天内不会因 seen 变化而换卡。
 */
export function ensureTodayQuest(forceRefresh = false): Card[] {
  const today = localDayStr();
  if (
    !forceRefresh &&
    state.dailyDone.day === today &&
    Array.isArray(state.dailyDone.questIds) &&
    state.dailyDone.questIds.length === 4
  ) {
    const resolved = state.dailyDone.questIds.map((id) => getCard(id)).filter((c): c is Card => !!c);
    if (resolved.length === 4) return resolved;
  }
  const picked = buildTodayQuestCards(true);
  setDailyQuestIds(picked.map((c) => c.id));
  return picked;
}

/** 首页「今日小探索」4 张均衡组合（只读无副作用，安全供 computed 使用） */
export function dailyQuestCards(): Card[] {
  const today = localDayStr();
  if (
    state.dailyDone.day === today &&
    Array.isArray(state.dailyDone.questIds) &&
    state.dailyDone.questIds.length > 0
  ) {
    const resolved = state.dailyDone.questIds.map((id) => getCard(id)).filter((c): c is Card => !!c);
    if (resolved.length > 0) return resolved;
  }
  return buildTodayQuestCards(false);
}

/** 每个入口一个独立 seed，否则三个入口会挑出同一批位置的卡片 */
function laneSeed(lane: Lane): number {
  let hash = 0;
  for (const ch of lane) hash = (hash * 31 + ch.charCodeAt(0)) % 100000;
  return hash * 1000;
}

/** 家长端展示用的三个入口（与首页一致） */
export const DAILY_LANES: Array<{ id: Lane; zh: string }> = [
  { id: 'look', zh: '认东西' },
  { id: 'read', zh: '读一读' },
  { id: 'play', zh: '玩一玩' },
];

/** 每日 4 关完成后的非强制英语听音寻宝池（优先选动作/短语/家庭/动物/水果） */
export function englishTreasureCards(n = 4): Card[] {
  const band: AgeBand = state.ageBand ?? 'L1';
  const strict = state.prefs.ageFilterStrict ?? true;
  const favSections = ['actions', 'phrases', 'family', 'animals', 'fruits', 'toys'];
  const pool = favSections
    .flatMap((sec) => filterCardsByAge(cardsOfSection(sec), band, strict))
    .filter((c) => !!c.en && c.type === 'object');
  const source = pool.length >= n ? pool : cardsOfLane('look').filter((c) => !!c.en);
  return shuffleStable(source, daySeed() + 551).slice(0, n);
}
