import type { AgeBand, Card, Lane, SectionDef, TracingPayload } from './types';
import { cardsOfSection, getSection, sectionsOfLane } from './index';

/** L1（3–4 岁）核心认东西分区（生活高频，其余归入“更多分类”） */
export const L1_CORE_LOOK_SECTIONS = new Set<string>([
  'fruits',
  'vegetables',
  'animals',
  'food',
  'vehicle',
  'daily',
  'body',
  'family',
  'actions',
  'phrases',
  'toys',
  'clothing',
  'nature',
]);

/** L2（4–5 岁）开放扩展生活分区 */
export const L2_CORE_LOOK_SECTIONS = new Set<string>([
  ...L1_CORE_LOOK_SECTIONS,
  'kitchen',
  'furniture',
  'bath',
  'seasons',
  'emotion',
  'plants',
  'places',
]);

/** L1 启蒙精选古诗（简短意象直观，避开艰深边塞/苦寒诗） */
export const L1_POEM_IDS = new Set<string>([
  'yonge',
  'jingyesi',
  'chunxiao',
  'hua-tang-wangwei',
  'minnong',
  'shancun',
  'chishang',
  'xiaochi',
]);

/** 仅限 L3（5–6 岁）的较高难度古诗 */
export const L3_ONLY_POEM_IDS = new Set<string>([
  'minnong-2',
  'jiangxue',
  'fengxue',
  'jiangshangyuzhe',
  'niaminiao',
]);

const L1_SHAPES = new Set(['round', 'square', 'triangle', 'rectangle']);
const L2_SHAPES = new Set([...L1_SHAPES, 'oval', 'diamond']);

const L1_TRACING = new Set(['vertical_line', 'horizontal_line', 'circle']);
const L2_TRACING = new Set([...L1_TRACING, 'wave', 'zigzag']);

export function isSectionCoreForAge(sectionId: string, lane: Lane, band: AgeBand): boolean {
  if (lane !== 'look') return true;
  if (band === 'L1') return L1_CORE_LOOK_SECTIONS.has(sectionId);
  if (band === 'L2') return L2_CORE_LOOK_SECTIONS.has(sectionId);
  return true;
}

export interface AgeFilterOpts {
  showHundredBoardForL2?: boolean;
}

const WEEKDAY_IDS = new Set([
  'day-monday',
  'day-tuesday',
  'day-wednesday',
  'day-thursday',
  'day-friday',
  'day-saturday',
  'day-sunday',
]);

const L1_ACTION_IDS = new Set([
  'act-run',
  'act-jump',
  'act-clap',
  'act-wave',
  'act-dance',
  'act-sleep',
  'act-eat',
  'act-drink',
  'act-wash',
  'act-hug',
  'act-smile',
  'act-fly',
]);

const L1_PHRASE_IDS = new Set([
  'phr-hello',
  'phr-bye-bye',
  'phr-good-morning',
  'phr-good-night',
  'phr-please',
  'phr-share',
  'phr-more-please',
  'phr-all-done',
  'phr-help-me',
  'phr-i-love-you',
  'phr-lets-play',
  'phr-stop',
  'phr-yummy',
]);

export function isCardSuitableForAge(card: Card, band: AgeBand, opts: AgeFilterOpts = {}): boolean {
  if (band === 'L3') return true;

  if (card.type === 'number') {
    const n = card.count ?? 0;
    if (band === 'L1') {
      return n >= 1 && n <= 5 && card.numberMode !== 'pair';
    }
    return n >= 0 && n <= 10;
  }

  if (card.type === 'alphabet') {
    // 3–4 岁优先纯语音浸泡，避免字母名干扰汉语拼音/口语节奏；L2 起开放 ABC 乐园
    return band !== 'L1';
  }

  if (card.type === 'math_combine') {
    if (band === 'L1') return false;
    return (card.mathMax ?? 5) <= 5;
  }

  if (card.type === 'hundred_board') {
    return band === 'L2' && !!opts.showHundredBoardForL2;
  }

  if (card.section === 'seasons' && WEEKDAY_IDS.has(card.id)) {
    return false;
  }

  if (card.section === 'actions' && band === 'L1') {
    return L1_ACTION_IDS.has(card.id);
  }

  if (card.section === 'phrases' && band === 'L1') {
    return L1_PHRASE_IDS.has(card.id);
  }

  if (card.type === 'shape' && card.shape) {
    return band === 'L1' ? L1_SHAPES.has(card.shape) : L2_SHAPES.has(card.shape);
  }

  if (card.type === 'tracing') {
    const shape = (card.quizPayload as TracingPayload | undefined)?.pathShape;
    if (!shape) return true;
    return band === 'L1' ? L1_TRACING.has(shape) : L2_TRACING.has(shape);
  }

  if (card.type === 'poem' && card.section === 'poems') {
    if (band === 'L1') return L1_POEM_IDS.has(card.id);
    return !L3_ONLY_POEM_IDS.has(card.id);
  }

  return true;
}

export function filterCardsByAge(
  cards: Card[],
  band: AgeBand,
  strict: boolean,
  opts: AgeFilterOpts = {},
): Card[] {
  if (!strict || band === 'L3') return cards;
  const filtered = cards.filter((c) => isCardSuitableForAge(c, band, opts));
  return filtered.length > 0 ? filtered : cards;
}

export function sectionsForAge(
  lane: Lane,
  band: AgeBand,
  strict: boolean,
  includeAllLook = false,
  opts: AgeFilterOpts = {},
): Array<SectionDef & { count: number; isCore: boolean }> {
  const list = sectionsOfLane(lane)
    .map((s) => {
      const rawCards = cardsOfSection(s.id);
      if (strict && band === 'L1' && s.id === 'alphabet') {
        return { ...s, count: 0, isCore: false };
      }
      const count = filterCardsByAge(rawCards, band, strict, opts).length;
      return {
        ...s,
        count,
        isCore: isSectionCoreForAge(s.id, lane, band),
      };
    })
    .filter((s) => s.count > 0);

  if (!strict || includeAllLook || lane !== 'look' || band === 'L3') {
    return list;
  }
  const core = list.filter((s) => s.isCore);
  return core.length > 0 ? core : list;
}

export function hiddenLookSectionsCount(band: AgeBand, strict: boolean): number {
  if (!strict || band === 'L3') return 0;
  return sectionsOfLane('look').filter(
    (s) => cardsOfSection(s.id).length > 0 && !isSectionCoreForAge(s.id, 'look', band),
  ).length;
}

export function ageBandLabel(band: AgeBand): string {
  if (band === 'L1') return '3–4 岁精选';
  if (band === 'L2') return '4–5 岁进阶';
  return '5–6 岁全库';
}

export function sectionDisplayCount(
  sectionId: string,
  band: AgeBand,
  strict: boolean,
  opts: AgeFilterOpts = {},
): number {
  const sec = getSection(sectionId);
  if (!sec) return 0;
  return filterCardsByAge(cardsOfSection(sectionId), band, strict, opts).length;
}
