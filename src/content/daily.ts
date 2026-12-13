/**
 * 今日小探索 —— 每天固定精选 4 张组合（1 识物 + 1 诗/童谣 + 1 故事封面 + 1 数数/益智），
 * 既能让家长从设置打开，也在首页以低干扰形式让孩子完成今日有限闭环（无打卡/无惩罚）。
 */
import type { Card, Lane } from './types';
import { cardsOfLane, cardsOfSection } from './index';
import { state } from '@/state/store';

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
  const raw = cardsOfLane(lane);
  const all =
    lane === 'read'
      ? raw.filter((c, i, arr) => c.type !== 'story' || arr.findIndex((x) => x.storyId === c.storyId) === i)
      : raw;
  if (all.length === 0) return [];
  const seen = new Set(state.progress[lane]?.seen ?? []);
  const fresh = all.filter((c) => !seen.has(c.id));
  const seed = daySeed() + laneSeed(lane);

  const picked = shuffleStable(fresh, seed).slice(0, n);
  if (picked.length >= n) return picked;

  const rest = shuffleStable(
    all.filter((c) => !picked.some((p) => p.id === c.id)),
    seed + 7919,
  );
  return [...picked, ...rest.slice(0, n - picked.length)];
}

/** 首页「今日小探索」4 张均衡组合：1 识物 + 1 诗/童谣 + 1 故事封面 + 1 数数/益智 */
export function dailyQuestCards(): Card[] {
  const seed = daySeed();
  const pickOne = (pool: Card[], salt: number): Card | undefined => {
    if (pool.length === 0) return undefined;
    const seen = new Set([
      ...state.progress.look.seen,
      ...state.progress.read.seen,
      ...state.progress.play.seen,
    ]);
    const fresh = pool.filter((c) => !seen.has(c.id));
    const arr = fresh.length ? fresh : pool;
    return shuffleStable(arr, seed + salt)[0];
  };

  const lookCard = pickOne(cardsOfLane('look'), 101);
  const poemPool = [...cardsOfSection('poems'), ...cardsOfSection('rhymes')];
  const poemCard = pickOne(poemPool, 202);
  const storyCovers = cardsOfSection('stories').filter((c) => c.page === 1);
  const storyCard = pickOne(storyCovers, 303);
  const playCard = pickOne(cardsOfLane('play'), 404);

  return [lookCard, poemCard, storyCard, playCard].filter((c): c is Card => !!c);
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
