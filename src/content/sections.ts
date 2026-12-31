import type { SectionDef } from './types';

/**
 * 分区定义 —— Atlas Grid 的顶部胶囊条就来自这里。
 * 新增分区：在这里加一条，然后把卡片 JSON 的 section 填成这个 id。
 *
 * 顺序 = 孩子认知的由易到难阶梯（见 docs/content-catalog.md §1）。
 */
export const SECTIONS: SectionDef[] = [
  // ---------- 认东西 ----------
  { id: 'fruits', lane: 'look', zh: '水果', icon: '🍎', order: 1, tint: 'var(--pa-pal-warm)' },
  { id: 'vegetables', lane: 'look', zh: '蔬菜', icon: '🥕', order: 2, tint: 'var(--pa-pal-mint)' },
  { id: 'animals', lane: 'look', zh: '动物', icon: '🐱', order: 3, tint: 'var(--pa-pal-sand)' },
  { id: 'food', lane: 'look', zh: '好吃的', icon: '🍰', order: 4, tint: 'var(--pa-pal-cream)' },
  { id: 'kitchen', lane: 'look', zh: '厨房餐具', icon: '🍳', order: 5, tint: 'var(--pa-pal-warm)' },
  { id: 'daily', lane: 'look', zh: '家里日常', icon: '🪑', order: 6, tint: 'var(--pa-pal-stone)' },
  { id: 'furniture', lane: 'look', zh: '家具家纺', icon: '🛋️', order: 7, tint: 'var(--pa-pal-sand)' },
  { id: 'bath', lane: 'look', zh: '洗漱卫浴', icon: '🚿', order: 8, tint: 'var(--pa-pal-sky)' },
  { id: 'appliance', lane: 'look', zh: '家用电器', icon: '📺', order: 9, tint: 'var(--pa-pal-sky)' },
  { id: 'tech_study', lane: 'look', zh: '数码办公', icon: '💻', order: 10, tint: 'var(--pa-pal-lilac)' },
  { id: 'vehicle', lane: 'look', zh: '交通出行', icon: '🚗', order: 11, tint: 'var(--pa-pal-sky)' },
  { id: 'clothing', lane: 'look', zh: '穿戴鞋帽', icon: '👕', order: 12, tint: 'var(--pa-pal-lilac)' },
  { id: 'toys', lane: 'look', zh: '玩具', icon: '🧸', order: 13, tint: 'var(--pa-pal-rose)' },
  { id: 'body', lane: 'look', zh: '身体', icon: '👀', order: 14, tint: 'var(--pa-pal-rose)' },
  { id: 'family', lane: 'look', zh: '一家人', icon: '👨‍👩‍👧', order: 15, tint: 'var(--pa-pal-warm)' },
  { id: 'actions', lane: 'look', zh: '动起来', icon: '🏃', order: 16, tint: 'var(--pa-pal-mint)' },
  { id: 'phrases', lane: 'look', zh: '开口说', icon: '💬', order: 17, tint: 'var(--pa-pal-cream)' },
  { id: 'seasons', lane: 'look', zh: '时间季节', icon: '🍂', order: 18, tint: 'var(--pa-pal-sky)' },
  { id: 'emotion', lane: 'look', zh: '情绪礼貌', icon: '😊', order: 19, tint: 'var(--pa-pal-cream)' },
  { id: 'nature', lane: 'look', zh: '大自然', icon: '🌳', order: 20, tint: 'var(--pa-pal-mint)' },
  { id: 'roles', lane: 'look', zh: '职业工作', icon: '👩‍⚕️', order: 21, tint: 'var(--pa-pal-cream)' },
  { id: 'plants', lane: 'look', zh: '花草', icon: '🌻', order: 22, tint: 'var(--pa-pal-mint)' },
  { id: 'places', lane: 'look', zh: '地方', icon: '🏠', order: 23, tint: 'var(--pa-pal-stone)' },

  // ---------- 读一读 ----------
  { id: 'poems', lane: 'read', zh: '古诗', icon: '📜', order: 1, tint: 'var(--pa-pal-sky)' },
  { id: 'rhymes', lane: 'read', zh: '童谣', icon: '🎵', order: 2, tint: 'var(--pa-pal-warm)' },
  { id: 'stories', lane: 'read', zh: '故事', icon: '📖', order: 3, tint: 'var(--pa-pal-rose)' },

  // ---------- 玩一玩 ----------
  { id: 'numbers', lane: 'play', zh: '数数', icon: '🔢', order: 1, tint: 'var(--pa-pal-cream)' },
  { id: 'alphabet', lane: 'play', zh: 'ABC 乐园', icon: '🔤', order: 2, tint: 'var(--pa-pal-sky)' },
  { id: 'shapes', lane: 'play', zh: '图形', icon: '🔺', order: 3, tint: 'var(--pa-pal-sand)' },
  { id: 'colors', lane: 'play', zh: '颜色', icon: '🎨', order: 4, tint: 'var(--pa-pal-rose)' },
  { id: 'opposites', lane: 'play', zh: '比一比', icon: '⚖️', order: 5, tint: 'var(--pa-pal-sky)' },
  { id: 'quiz_shadow', lane: 'play', zh: '找影子', icon: '👤', order: 6, tint: 'var(--pa-pal-stone)' },
  { id: 'quiz_sound', lane: 'play', zh: '听声音', icon: '👂', order: 7, tint: 'var(--pa-pal-sky)' },
  { id: 'quiz_sort', lane: 'play', zh: '分一分', icon: '🧺', order: 8, tint: 'var(--pa-pal-cream)' },
  { id: 'tracing', lane: 'play', zh: '描一描', icon: '✏️', order: 9, tint: 'var(--pa-pal-mint)' },
  { id: 'peek', lane: 'play', zh: '猜一猜', icon: '🫣', order: 10, tint: 'var(--pa-pal-mint)' },
  { id: 'habit', lane: 'play', zh: '帮帮忙', icon: '🪥', order: 11, tint: 'var(--pa-pal-mint)' },
  { id: 'drawing', lane: 'play', zh: '画一画', icon: '🖍️', order: 12, tint: 'var(--pa-pal-sand)' },
];

export const SECTION_MAP: Record<string, SectionDef> = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));

/** 某个入口下的所有分区，按 order 排序 */
export function sectionsOfLane(lane: 'look' | 'read' | 'play'): SectionDef[] {
  return SECTIONS.filter((s) => s.lane === lane).sort((a, b) => a.order - b.order);
}

/** 三大入口的展示元信息 */
export const LANES = [
  {
    id: 'look' as const,
    zh: '认东西',
    icon: '🍎',
    desc: '水果 · 动物 · 动作 · 短语 · 家里',
    tint: 'var(--pa-pal-warm)',
  },
  {
    id: 'read' as const,
    zh: '读一读',
    icon: '📖',
    desc: '古诗 · 童谣 · 好习惯绘本',
    tint: 'var(--pa-pal-sky)',
  },
  {
    id: 'play' as const,
    zh: '玩一玩',
    icon: '🎨',
    desc: '数数 · ABC · 图形 · 颜色 · 益智',
    tint: 'var(--pa-pal-mint)',
  },
] as const;

/** 「按家里场景」聚合维度 */
export const HOME_SCENES = [
  { id: 'kitchen', zh: '厨房餐厅', icon: '🍳' },
  { id: 'living', zh: '温馨客厅', icon: '🛋️' },
  { id: 'bedroom', zh: '温暖卧室', icon: '🛏️' },
  { id: 'bath', zh: '洗漱浴室', icon: '🚿' },
  { id: 'study', zh: '书房办公', icon: '💻' },
  { id: 'outdoor', zh: '出门马路', icon: '🚗' },
] as const;
