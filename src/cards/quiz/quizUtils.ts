import { cardImage } from '@/content/media';
import { allCards } from '@/content';

const ID_ALIAS: Record<string, string> = {
  plane: 'airplane',
  chick: 'chicken',
  rooster: 'chicken',
  grape: 'grapes',
};

const ZH_IMAGE_MAP: Record<string, string> = {
  小鸭子: 'duck',
  小鸭: 'duck',
  鸭子: 'duck',
  小鸡: 'chicken',
  大公鸡: 'chicken',
  小鹅: 'goose',
  小鸟: 'bird',
  下雨了: 'rain',
  刮大风: 'wind',
  敲小鼓: 'drum',
  小羊: 'sheep',
  小牛: 'cow',
  小猫: 'cat',
  小狗: 'dog',
  蜜蜂: 'bee',
  小猴: 'monkey',
  小猪: 'pig',
  小兔子: 'rabbit',
  西瓜: 'watermelon',
  苹果: 'apple',
  番茄: 'tomato',
  西红柿: 'tomato',
  小汽车: 'car',
  自行车: 'bicycle',
  火车: 'train',
};

const zhToId = new Map<string, string>();
for (const c of allCards) {
  if (c.lane === 'look' && c.zh && !zhToId.has(c.zh)) {
    zhToId.set(c.zh, c.id);
  }
}

/**
 * 统一解析益智选项/物品对应的水彩图路径：
 *   1. 原 id 查表
 *   2. 剥离前缀（opt-/big-/small-/f-/v-/sv-/ep-/dn-/sw-/rb-/bs- 等）+ 去末尾序号 + 转小写
 *   3. 英文常见别名映射（plane -> airplane, chick -> chicken, grape -> grapes）
 *   4. 按中文名称从已入库词条匹配真图
 */
export function resolveQuizOptionImage(id: string, zh?: string): string | undefined {
  const candidates: string[] = [];
  const clean = id.trim();
  if (clean) candidates.push(clean);

  const stripped = clean
    .replace(/^(opt|big|small|red|yellow|blue|sv|ep|dn|sw|rb|bs|f|v)-/i, '')
    .replace(/-\d+$/, '')
    .replace(/\d+$/, '')
    .toLowerCase();

  if (stripped) {
    candidates.push(stripped);
    if (ID_ALIAS[stripped]) candidates.push(ID_ALIAS[stripped]);
  }

  if (zh) {
    const cleanZh = zh.trim();
    if (ZH_IMAGE_MAP[cleanZh]) candidates.push(ZH_IMAGE_MAP[cleanZh]);
    if (zhToId.has(cleanZh)) candidates.push(zhToId.get(cleanZh)!);
    const noPrefixZh = cleanZh.replace(/^(小|大)/, '');
    if (zhToId.has(noPrefixZh)) candidates.push(zhToId.get(noPrefixZh)!);
  }

  for (const cand of candidates) {
    const url = cardImage(cand);
    if (url) return url;
  }
  return undefined;
}

/** Fisher-Yates 真洗牌：消灭选项永远固定在第一个的假考验 */
export function shuffleArray<T>(list: readonly T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}
