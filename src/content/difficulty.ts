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

export function isCardSuitableForAge(card: Card, band: AgeBand): boolean {
  if (band === 'L3') return true;

  if (card.type === 'number') {
    const n = card.count ?? 1;
    return band === 'L1' ? n <= 5 : n <= 8;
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

export function filterCardsByAge(cards: Card[], band: AgeBand, strict: boolean): Card[] {
  if (!strict || band === 'L3') return cards;
  const filtered = cards.filter((c) => isCardSuitableForAge(c, band));
  return filtered.length > 0 ? filtered : cards;
}

export function sectionsForAge(
  lane: Lane,
  band: AgeBand,
  strict: boolean,
  includeAllLook = false,
): Array<SectionDef & { count: number; isCore: boolean }> {
  const list = sectionsOfLane(lane)
    .map((s) => {
      const rawCards = cardsOfSection(s.id);
      const count = filterCardsByAge(rawCards, band, strict).length;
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

export function sectionDisplayCount(sectionId: string, band: AgeBand, strict: boolean): number {
  const sec = getSection(sectionId);
  if (!sec) return 0;
  return filterCardsByAge(cardsOfSection(sectionId), band, strict).length;
}
