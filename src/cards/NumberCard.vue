<script setup lang="ts">
/**
 * 数数卡 —— CPA 四阶数感与现实迁移重构版。
 *
 * 1. 取消顶部大数字剧透（十格/散乱未答对前显示 `?`，按数拿直接显示目标数 N）；
 * 2. 多样生活物品轮换，一键「换物品」；
 * 3. 三种递进练习模式：ordered（十格数）、scatter（散乱移物）、give（按数拿）；
 * 4. 彻底修复 finishCounting 被打断时的死锁（try/finally + runId 保证切入 asking）；
 * 5. L1 选项附小圆点提示且答错不清空已数进度，答对颁星庆祝并给「下一关 →」。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { awardStar, shouldShowPinyin, state } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import {
  audioCountEn,
  audioCountNum,
  audioCountTotal,
  audioCountTotalEn,
  audioCountUi,
  audioEnPraise,
} from '@/content/media';
import { alive, newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry } from '@/audio/praise';
import CardText from './parts/CardText.vue';
import HandGuide from '@/ui/HandGuide.vue';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const CN = [
  '零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
];
const EN_NUM = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
];

interface ItemTheme {
  emoji: string;
  zh: string;
}

const ITEM_THEMES: ItemTheme[] = [
  { emoji: '🍎', zh: '苹果' },
  { emoji: '🍓', zh: '草莓' },
  { emoji: '🚗', zh: '小汽车' },
  { emoji: '🥣', zh: '小碗' },
  { emoji: '🧦', zh: '小袜子' },
  { emoji: '🧸', zh: '小熊' },
  { emoji: '🍌', zh: '香蕉' },
  { emoji: '🌼', zh: '小花' },
  { emoji: '🎈', zh: '气球' },
  { emoji: '⭐', zh: '小星星' },
];

/** 散乱模式不规则坐标（百分比，避免重叠且不贴边） */
const SCATTER_SPOTS: Array<{ x: number; y: number; rot: number }> = [
  { x: 18, y: 22, rot: -10 },
  { x: 52, y: 18, rot: 8 },
  { x: 82, y: 26, rot: -6 },
  { x: 26, y: 50, rot: 12 },
  { x: 66, y: 46, rot: -9 },
  { x: 18, y: 76, rot: 6 },
  { x: 48, y: 76, rot: -12 },
  { x: 80, y: 72, rot: 10 },
  { x: 40, y: 34, rot: -5 },
  { x: 66, y: 68, rot: 7 },
];

type CountMode = 'ordered' | 'scatter' | 'give';
type Phase = 'counting' | 'total' | 'asking' | 'correct';

const band = computed(() => state.ageBand ?? 'L1');
const count = computed(() => props.card.count ?? 0);
const isZero = computed(() => count.value === 0);
const isBundle = computed(() => props.card.numberMode === 'bundle' && count.value > 10);
const isPair = computed(() => props.card.numberMode === 'pair' && count.value === 2);
const numLang = ref<'zh' | 'en'>(state.prefs.numberLang ?? 'zh');
const bundleBase = computed(() => (isBundle.value ? (count.value === 20 ? 20 : 10) : 0));
const bundleOnes = computed(() => (isBundle.value ? count.value - bundleBase.value : 0));
const bundleTenTapped = ref<number[]>([]);
const bundleOnesTapped = ref<number[]>([]);
const zeroTapped = ref(false);
const showPinyin = computed(() => shouldShowPinyin(band.value) && !!props.card.pinyin);
const cells = computed(() => Array.from({ length: 10 }, (_, i) => i));

const mode = ref<CountMode>('ordered');
const themeOffset = ref(0);
const currentItem = computed(() => {
  const base = count.value > 0 ? count.value - 1 : 0;
  const idx = (((base + themeOffset.value) % ITEM_THEMES.length) + ITEM_THEMES.length) % ITEM_THEMES.length;
  return ITEM_THEMES[idx]!;
});

const counted = ref<number[]>([]);
const basket = ref<number[]>([]);
const phase = ref<Phase>('counting');
const giveFeedback = ref('');
const wrongOpt = ref<number | null>(null);
const showGuide = ref(false);
let runId = 0;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let celebrateTimer: ReturnType<typeof setTimeout> | null = null;
let wrongTimer: ReturnType<typeof setTimeout> | null = null;
let bundleTimer: ReturnType<typeof setTimeout> | null = null;

/** 按数取物候选总数：比目标多 2~3 个（上限 10） */
const poolCount = computed(() => Math.min(10, Math.max(count.value + 2, 4)));
const poolItems = computed(() => Array.from({ length: poolCount.value }, (_, i) => i));

/** 隐藏答案：十格/散乱答对前遮掩；按数拿必须展示目标数 */
const revealed = computed(() => phase.value === 'correct');
const headerDigit = computed(() => (revealed.value || mode.value === 'give' ? String(count.value) : '?'));

/** 精确锚定动态小手到首个未点有效元素 */
const guideAnchor = computed<{ x: number; y: number }>(() => {
  const first = Array.from({ length: count.value }, (_, i) => i).find((i) => !counted.value.includes(i)) ?? 0;
  if (mode.value === 'scatter') {
    const spot = SCATTER_SPOTS[first % SCATTER_SPOTS.length]!;
    return { x: spot.x, y: spot.y };
  }
  const col = first % 5;
  const row = Math.floor(first / 5);
  return { x: col * 20 + 10, y: row * 50 + 25 };
});

const options = computed(() => {
  const c = count.value;
  const raw = c <= 1 ? [0, 1, 2] : c >= 20 ? [18, 19, 20] : c === 10 ? [8, 9, 10] : [c - 1, c, c + 1];
  const rot = c % 3;
  return [...raw.slice(rot), ...raw.slice(0, rot)];
});

const realMission = computed(() => {
  const n = count.value;
  const item = currentItem.value.zh;
  if (n === 0) return '找一找家里哪个空碗或空盒子，里面一个也没有（0 个）';
  if (isPair.value) return '找一找家里哪两只鞋、袜子或手套是一双（一对）';
  const missions: Record<number, string> = {
    1: `去家里找 1 个真的${item}或杯子指给妈妈看`,
    2: '找一找家里哪两只鞋或袜子是一对（2 只）',
    3: '从桌上数出 3 个小玩具排成一排吧',
    4: '数一数客厅里的椅子有几条腿（4 条）',
    5: '伸出一只小手，和爸爸妈妈一起拍 5 下手',
  };
  return missions[n] ?? `快在家里找 ${n} 个一样的东西，边拿边数给家人听！`;
});

function clearLocalTimers(): void {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  if (celebrateTimer) {
    clearTimeout(celebrateTimer);
    celebrateTimer = null;
  }
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  if (bundleTimer) {
    clearTimeout(bundleTimer);
    bundleTimer = null;
  }
}

function armGuideTimer(): void {
  if (idleTimer) clearTimeout(idleTimer);
  showGuide.value = false;
  idleTimer = setTimeout(() => {
    if (phase.value === 'counting' && counted.value.length === 0 && basket.value.length === 0) {
      showGuide.value = true;
    }
  }, 2800);
}

function resetState(): void {
  runId++;
  clearLocalTimers();
  counted.value = [];
  basket.value = [];
  bundleTenTapped.value = [];
  bundleOnesTapped.value = [];
  zeroTapped.value = false;
  phase.value = 'counting';
  giveFeedback.value = '';
  wrongOpt.value = null;
  armGuideTimer();
}

function toggleNumLang(): void {
  playSfx('soft');
  numLang.value = numLang.value === 'zh' ? 'en' : 'zh';
  // 未揭晓答案前不剧透目标数字，只轻柔切换报数引导
  if (revealed.value || isZero.value || mode.value === 'give') {
    void sayCount(count.value);
  } else if (numLang.value === 'en') {
    void speakCountEn(audioCountUi('en_count_prompt'), "Let's tap and count together!");
  } else {
    void speakCount(audioCountUi('guide_number'), '点一点，数一数，一起数吧。');
  }
}

function sayCount(n: number): Promise<boolean> {
  if (numLang.value === 'en') {
    return speakCountEn(audioCountEn(n), EN_NUM[n] ?? String(n));
  }
  return speakCount(audioCountNum(n), CN[n] ?? String(n));
}

function speakCountEn(url: string | undefined, text: string): Promise<boolean> {
  const ticket = newSession();
  return speak({ url, text, lang: 'en', ticket, rateKey: 'number', timeoutMs: 4200 });
}

function tapZeroPlate(): void {
  zeroTapped.value = true;
  playSfx('pop');
  void sayCount(0);
  if (phase.value !== 'correct') {
    celebrateCorrect();
  }
}

function tapBundleTen(boxIdx: number): void {
  if (phase.value !== 'counting') return;
  if (!bundleTenTapped.value.includes(boxIdx)) {
    bundleTenTapped.value = [...bundleTenTapped.value, boxIdx];
  }
  playSfx('chime');
  if (bundleBase.value === 20) {
    const litCount = bundleTenTapped.value.length;
    if (litCount >= 2) {
      const myRun = runId;
      void sayCount(20).then(() => {
        if (myRun === runId && phase.value === 'counting') {
          void finishCounting();
        }
      });
      return;
    }
    void sayCount(10);
    return;
  }
  void sayCount(10);
}

function tapBundleOne(i: number): void {
  if (phase.value !== 'counting') return;
  if (bundleTenTapped.value.length === 0) {
    bundleTenTapped.value = [1];
  }
  if (bundleOnesTapped.value.includes(i)) {
    playSfx('soft');
    return;
  }
  bundleOnesTapped.value = [...bundleOnesTapped.value, i];
  playSfx('pop');
  const nth = 10 + bundleOnesTapped.value.length;
  void sayCount(nth);
  if (nth === count.value) {
    const myRun = runId;
    if (bundleTimer) clearTimeout(bundleTimer);
    bundleTimer = setTimeout(() => {
      bundleTimer = null;
      if (myRun === runId && phase.value === 'counting') {
        void finishCounting();
      }
    }, 360);
  }
}

onMounted(armGuideTimer);
onUnmounted(() => {
  runId++;
  clearLocalTimers();
});

watch(
  () => props.card.id,
  () => {
    themeOffset.value = 0;
    mode.value = 'ordered';
    numLang.value = state.prefs.numberLang ?? 'zh';
    resetState();
  },
);

function switchMode(next: CountMode): void {
  if (mode.value === next) return;
  playSfx('pop');
  mode.value = next;
  resetState();
  if (next === 'give') {
    void speakCount(
      audioCountUi(`count_give_${count.value}`) ?? undefined,
      `请帮小熊拿${CN[count.value] ?? count.value}个${currentItem.value.zh}放进盘子里吧！`,
    );
  } else if (next === 'scatter') {
    void speakCount(undefined, `点一个，移一个，把${currentItem.value.zh}放进盘子数一数`);
  }
}

function swapTheme(): void {
  playSfx('soft');
  themeOffset.value = (themeOffset.value + 1) % ITEM_THEMES.length;
  resetState();
}

function speakCount(url: string | undefined, text: string): Promise<boolean> {
  const ticket = newSession();
  return speak({ url, text, lang: 'zh', ticket, rateKey: 'number', timeoutMs: 4200 });
}

async function tapItem(i: number): Promise<void> {
  showGuide.value = false;
  if (i >= count.value) return;
  if (phase.value !== 'counting') return;
  if (counted.value.includes(i)) {
    playSfx('soft');
    return;
  }
  const myRun = runId;
  counted.value = [...counted.value, i];
  playSfx('pop');
  const nth = counted.value.length;
  const spoken = sayCount(nth);

  if (nth === count.value) {
    await spoken;
    if (myRun !== runId || phase.value !== 'counting') return;
    void finishCounting();
  }
}

async function finishCounting(): Promise<void> {
  const myRun = ++runId;
  phase.value = 'total';
  const ticket = newSession();
  playSfx('chime');
  try {
    if (numLang.value === 'en') {
      const enTotal =
        count.value === 1
          ? 'There is one!'
          : `There are ${EN_NUM[count.value] ?? count.value}!`;
      await speak({
        url: audioCountTotalEn(count.value),
        text: enTotal,
        lang: 'en',
        ticket,
        rateKey: 'number',
        timeoutMs: 6000,
      });
      if (myRun !== runId || !alive(ticket)) return;
      await speak({
        url: audioCountUi('en_count_ask'),
        text: 'How many altogether?',
        lang: 'en',
        ticket,
        rateKey: 'number',
        timeoutMs: 5000,
      });
    } else {
      const totalText = `一共有${CN[count.value] ?? count.value}个`;
      await speak({
        url: audioCountTotal(count.value),
        text: totalText,
        lang: 'zh',
        ticket,
        rateKey: 'number',
        timeoutMs: 6000,
      });
      if (myRun !== runId || !alive(ticket)) return;
      await speak({
        url: audioCountUi('count_ask'),
        text: '一共几个呀？',
        lang: 'zh',
        ticket,
        rateKey: 'number',
        timeoutMs: 6000,
      });
    }
  } finally {
    // 无论语音是否被切歌/外部打断，只要仍在同一轮计数，保证切入 asking 绝不死锁
    if (myRun === runId && phase.value === 'total') {
      phase.value = 'asking';
    }
  }
}

function answer(n: number): void {
  if (phase.value !== 'asking') return;
  if (n === count.value) {
    celebrateCorrect();
    return;
  }
  wrongOpt.value = n;
  if (wrongTimer) clearTimeout(wrongTimer);

  // L1（3–4 岁）答错不清空已数好的成果，直接温和鼓励再选；L2/L3 轻晃后再重数
  if (band.value === 'L1') {
    wrongTimer = setTimeout(() => {
      wrongOpt.value = null;
    }, 380);
    void playEncourageRetry(`再看看上面的${currentItem.value.zh}，选出正确的数字哦`);
    return;
  }

  playSfx('soft');
  const myRun = runId;
  wrongTimer = setTimeout(() => {
    wrongOpt.value = null;
    if (myRun !== runId) return;
    counted.value = [];
    bundleTenTapped.value = [];
    bundleOnesTapped.value = [];
    phase.value = 'counting';
    void speakCount(audioCountUi('count_retry'), '我们再数一次。');
  }, 420);
}

/* ---------------- 模式 3：按数取物 Give-N ---------------- */

function toggleGiveItem(i: number): void {
  showGuide.value = false;
  if (phase.value === 'correct') return;
  giveFeedback.value = '';
  const idx = basket.value.indexOf(i);
  if (idx >= 0) {
    basket.value = basket.value.filter((x) => x !== i);
    playSfx('soft');
    return;
  }
  basket.value = [...basket.value, i];
  playSfx('pop');
  const nth = basket.value.length;
  void sayCount(nth);
}

function confirmGive(): void {
  if (phase.value === 'correct') return;
  const got = basket.value.length;
  if (got === count.value) {
    celebrateCorrect();
  } else if (got < count.value) {
    playSfx('soft');
    const need = count.value - got;
    giveFeedback.value = `现在有 ${got} 个，还需要再拿 ${need} 个哦`;
    void speakCount(
      audioCountUi('count_more') ?? undefined,
      `现在有${CN[got] ?? got}个，还不够哦，再拿几个试试`,
    );
  } else {
    playSfx('soft');
    const extra = got - count.value;
    giveFeedback.value = `多拿了 ${extra} 个，点盘子里的放回去一点吧`;
    void speakCount(
      audioCountUi('count_less') ?? undefined,
      '多拿了一点点，放回几个再数一数',
    );
  }
}

function celebrateCorrect(): void {
  phase.value = 'correct';
  const reward = awardStar(1, props.card.id);
  emit('completeCard', props.card.id);
  const enWord = EN_NUM[count.value] ?? String(count.value);
  const zhWinText = isZero.value
    ? '对啦，空空的，是零个！'
    : isPair.value
      ? '对啦，左一只右一只，是一双！'
      : `对啦，一共有 ${count.value} 个！`;
  const enWinText = isZero.value
    ? 'Awesome! Empty plate — zero!'
    : isPair.value
      ? 'Awesome! Two matching socks make a pair!'
      : `Awesome! ${enWord}!`;
  triggerCelebration({
    kind: reward.newSticker ? 'sticker' : 'star',
    text: numLang.value === 'en' ? enWinText : zhWinText,
    emoji: isZero.value ? '🍽️' : isPair.value ? '🧦' : currentItem.value.emoji,
    starsAdded: reward.starsAdded,
    sticker: reward.newSticker,
  });
  playSfx('chime');
  if (celebrateTimer) clearTimeout(celebrateTimer);
  celebrateTimer = setTimeout(() => playSfx('sparkle'), 180);
  if (numLang.value === 'en') {
    const idx = (count.value % 4) + 1;
    void speakCountEn(audioEnPraise(idx), `Great job! ${enWinText}`);
    return;
  }
  if (isZero.value) {
    void speakCount(audioCountTotal(0) ?? audioCountUi('count_yes'), `一个也没有，是零个！${realMission.value}`);
    return;
  }
  if (isPair.value) {
    void speakCount(audioCountUi('count_yes'), `对啦，左一只右一只，是一双！${realMission.value}`);
    return;
  }
  void speakCount(
    audioCountUi(`count_real_${count.value}`) ?? audioCountUi('count_yes'),
    `对啦，一共有${CN[count.value] ?? count.value}个！${realMission.value}`,
  );
}
</script>

<template>
  <div class="pa-number" @pointerdown.capture="showGuide = false">
    <div class="pa-number__visual">
      <!-- 顶部：模式切换 + 语言 + 换物品 -->
      <div class="pa-number__bar">
        <div v-if="!isZero && !isBundle && !isPair" class="pa-number__tabs" role="tablist">
          <button
            type="button"
            class="pa-number__tab"
            :class="{ 'is-active': mode === 'ordered' }"
            @click.stop="switchMode('ordered')"
          >
            十格数
          </button>
          <button
            type="button"
            class="pa-number__tab"
            :class="{ 'is-active': mode === 'scatter' }"
            @click.stop="switchMode('scatter')"
          >
            散乱数
          </button>
          <button
            type="button"
            class="pa-number__tab"
            :class="{ 'is-active': mode === 'give' }"
            @click.stop="switchMode('give')"
          >
            按数拿
          </button>
        </div>
        <div v-else class="pa-number__badge">
          {{ isZero ? '空空盘 · 0' : isPair ? '对称配对 · 一双' : '十格成捆 · 10+N' }}
        </div>

        <div class="pa-number__right-tools">
          <button type="button" class="pa-number__swap" aria-label="切换中文或英文报数" @click.stop="toggleNumLang">
            {{ numLang === 'zh' ? '中' : 'EN' }}
          </button>
          <button
            v-if="!isZero && !isPair"
            type="button"
            class="pa-number__swap"
            aria-label="换一种东西数一数"
            @click.stop="swapTheme"
          >
            {{ currentItem.emoji }} 换
          </button>
        </div>
      </div>

      <!-- 答案遮掩头 -->
      <div class="pa-number__head">
        <span class="pa-number__digit" :class="{ 'is-zoom': revealed || isZero, 'is-hidden': !revealed && mode !== 'give' && !isZero }">
          {{ isZero ? '0' : headerDigit }}
        </span>
        <span class="pa-number__zh">
          {{
            isZero
              ? '盘子空空的，一个也没有'
              : revealed
                ? isPair
                  ? '一双袜子'
                  : `${card.zh}个${currentItem.zh}`
                : isPair
                  ? '点一点两只小袜子配成一双'
                  : isBundle
                    ? `先点礼盒 10，再数散着的`
                    : mode === 'give'
                      ? `帮小熊拿 ${count} 个${currentItem.zh}`
                      : `有几个${currentItem.zh}？`
          }}
        </span>
        <span v-if="(revealed || isZero) && showPinyin" class="pa-number__py">{{ card.pinyin }}</span>
      </div>

      <!-- 特殊视图 0：空空果盘 -->
      <button v-if="isZero" type="button" class="pa-number__zero-plate" :class="{ 'is-tap': zeroTapped }" @click.stop="tapZeroPlate">
        <span class="pa-number__zero-icon">🍽️</span>
        <span class="pa-number__zero-tip">点一点空盘子：0（zero）</span>
      </button>

      <!-- 特殊视图 pair：一双/一对 -->
      <div v-else-if="isPair" class="pa-number__pair">
        <button
          v-for="i in [0, 1]"
          :key="i"
          type="button"
          class="pa-number__pair-item"
          :class="{ 'is-counted': counted.includes(i) }"
          @click.stop="tapItem(i)"
        >
          <span>🧦</span>
          <small>{{ i === 0 ? '左' : '右' }}</small>
          <span v-if="counted.includes(i)" class="pa-number__ord">{{ counted.indexOf(i) + 1 }}</span>
        </button>
      </div>

      <!-- 特殊视图 bundle：11–20 十格成捆（个位/十位直觉） -->
      <div v-else-if="isBundle" class="pa-number__bundle">
        <div class="pa-number__bundle-boxes">
          <button
            v-for="b in (count === 20 ? 2 : 1)"
            :key="b"
            type="button"
            class="pa-number__gift-box"
            :class="{ 'is-lit': bundleTenTapped.includes(b) }"
            @click.stop="tapBundleTen(b)"
          >
            <span class="pa-number__gift-emoji">🎁</span>
            <span class="pa-number__gift-lbl">{{ count === 20 ? `第 ${b} 盒 = 10` : '1 盒 = 10' }}</span>
          </button>
        </div>
        <div v-if="bundleOnes > 0" class="pa-number__bundle-ones">
          <button
            v-for="i in bundleOnes"
            :key="i - 1"
            type="button"
            class="pa-number__bundle-one"
            :class="{ 'is-counted': bundleOnesTapped.includes(i - 1) }"
            @click.stop="tapBundleOne(i - 1)"
          >
            <span>{{ currentItem.emoji }}</span>
            <span v-if="bundleOnesTapped.includes(i - 1)" class="pa-number__ord">{{ 10 + bundleOnesTapped.indexOf(i - 1) + 1 }}</span>
          </button>
        </div>
      </div>

      <!-- 模式 1：有序十格阵 -->
      <div v-else-if="mode === 'ordered'" class="pa-number__frame" :class="{ 'is-done': phase !== 'counting' }">
        <button
          v-for="i in cells"
          :key="i"
          type="button"
          class="pa-number__cell"
          :class="{
            'is-filled': i < count,
            'is-counted': counted.includes(i),
          }"
          :disabled="i >= count"
          :aria-label="i < count ? `第 ${i + 1} 个 ${currentItem.zh}` : '空格子'"
          @click.stop="tapItem(i)"
        >
          <template v-if="i < count">
            <span class="pa-number__emoji">{{ currentItem.emoji }}</span>
            <span v-if="counted.includes(i)" class="pa-number__ord">{{ counted.indexOf(i) + 1 }}</span>
          </template>
          <span v-else class="pa-number__empty" aria-hidden="true" />
        </button>
        <HandGuide
          :visible="showGuide && phase === 'counting'"
          mode="tap"
          placement="point"
          :x="guideAnchor.x"
          :y="guideAnchor.y"
          label="点我"
        />
      </div>

      <!-- 模式 2：散乱移物计数 -->
      <div v-else-if="mode === 'scatter'" class="pa-number__scatter-wrap">
        <div class="pa-number__tray">
          <span class="pa-number__tray-label">已数：</span>
          <span v-for="(itemIdx, ordIdx) in counted" :key="itemIdx" class="pa-number__tray-item">
            <span>{{ currentItem.emoji }}</span>
            <b>{{ ordIdx + 1 }}</b>
          </span>
          <span v-if="counted.length === 0" class="pa-number__tray-empty">点下面的放进来</span>
        </div>

        <div class="pa-number__scatter">
          <button
            v-for="i in count"
            :key="i - 1"
            type="button"
            class="pa-number__scatter-item"
            :class="{ 'is-picked': counted.includes(i - 1) }"
            :style="{
              left: `${SCATTER_SPOTS[(i - 1) % SCATTER_SPOTS.length]!.x}%`,
              top: `${SCATTER_SPOTS[(i - 1) % SCATTER_SPOTS.length]!.y}%`,
              transform: `translate(-50%, -50%) rotate(${SCATTER_SPOTS[(i - 1) % SCATTER_SPOTS.length]!.rot}deg)`,
            }"
            @click.stop="tapItem(i - 1)"
          >
            {{ currentItem.emoji }}
          </button>
          <HandGuide
            :visible="showGuide && phase === 'counting'"
            mode="tap"
            placement="point"
            :x="guideAnchor.x"
            :y="guideAnchor.y"
            label="点我"
          />
        </div>
      </div>

      <!-- 模式 3：按数取物（Give-N） -->
      <div v-else class="pa-number__give">
        <div class="pa-number__plate" :class="{ 'is-win': phase === 'correct' }">
          <div class="pa-number__plate-title">🐻 小熊的盘子（已拿 {{ basket.length }} 个）</div>
          <div class="pa-number__plate-items">
            <button
              v-for="itemIdx in basket"
              :key="itemIdx"
              type="button"
              class="pa-number__plate-chip"
              aria-label="放回一个"
              @click.stop="toggleGiveItem(itemIdx)"
            >
              {{ currentItem.emoji }}
            </button>
            <span v-if="basket.length === 0" class="pa-number__tray-empty">点下面放到盘子里</span>
          </div>
        </div>

        <div class="pa-number__pool">
          <button
            v-for="i in poolItems"
            :key="i"
            type="button"
            class="pa-number__pool-item"
            :class="{ 'is-taken': basket.includes(i) }"
            :disabled="basket.includes(i) || phase === 'correct'"
            @click.stop="toggleGiveItem(i)"
          >
            {{ currentItem.emoji }}
          </button>
          <HandGuide
            :visible="showGuide && phase !== 'correct'"
            mode="tap"
            placement="center"
            :label="`点下面拿 ${count} 个`"
          />
        </div>

        <div v-if="giveFeedback" class="pa-number__give-tip">{{ giveFeedback }}</div>

        <button
          v-if="phase !== 'correct'"
          type="button"
          class="pa-number__confirm"
          @click.stop="confirmGive"
        >
          拿好啦 ✓
        </button>
      </div>

      <!-- 基数确认 / 过关后现实生活迁移任务 -->
      <div v-if="phase !== 'counting'" class="pa-number__ask">
        <div v-if="phase !== 'correct'" class="pa-number__ask-label">刚才一共数了几个？</div>
        <div v-else class="pa-number__mission">
          <div class="pa-number__ask-label pa-number__ask-label--win">对啦，{{ count }} 个！⭐</div>
          <div class="pa-number__mission-text">🏠 现实小任务：{{ realMission }}</div>
          <div class="pa-number__win-actions">
            <button type="button" class="pa-number__again" @click.stop="resetState">再玩一次</button>
            <button type="button" class="pa-number__next" @click.stop="emit('nextCard')">下一关 →</button>
          </div>
        </div>
        <div v-if="phase === 'asking'" class="pa-number__opts">
          <button
            v-for="n in options"
            :key="n"
            type="button"
            class="pa-number__opt"
            :class="{ 'is-wrong': wrongOpt === n }"
            @click.stop="answer(n)"
          >
            <span>{{ n }}</span>
            <span v-if="band === 'L1'" class="pa-number__opt-dots" aria-hidden="true">
              <i v-for="d in n" :key="d" />
            </span>
          </button>
        </div>
      </div>
    </div>

    <div v-if="revealed" class="pa-number__content">
      <CardText :card="card" :highlight="highlight" hide-zh />
    </div>
  </div>
</template>

<style scoped>
.pa-number {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-number__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  gap: clamp(6px, 1.4vh, 12px);
  padding: 4px var(--pa-gutter) 8px;
  position: relative;
  overflow-y: auto;
}

.pa-number__bar {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.pa-number__tabs {
  display: inline-flex;
  gap: 4px;
  background: var(--pa-surface-glass);
  padding: 3px;
  border-radius: var(--pa-r-pill);
  box-shadow: var(--pa-shadow-sm);
}

.pa-number__right-tools {
  display: inline-flex;
  gap: 6px;
}

.pa-number__badge {
  padding: 5px 12px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-pal-cream);
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-accent);
}

.pa-number__zero-plate {
  width: min(78vw, 270px);
  min-height: min(50vw, 196px);
  padding: 18px 20px;
  border-radius: 50%;
  background: var(--pa-paper);
  border: 4px dashed var(--pa-line-strong);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-shadow: inset 0 4px 16px rgba(120, 100, 80, 0.1);
}

.pa-number__zero-icon {
  font-size: 64px;
  line-height: 1;
}

.pa-number__zero-tip {
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  text-align: center;
}

.pa-number__pair {
  display: flex;
  gap: 20px;
  justify-content: center;
  padding: 16px;
}

.pa-number__pair-item {
  position: relative;
  width: 112px;
  height: 124px;
  border-radius: var(--pa-r-xl);
  background: var(--pa-paper);
  border: 3px solid var(--pa-line-strong);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 56px;
  box-shadow: var(--pa-shadow-sm);
}

.pa-number__pair-item small {
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink-muted);
}

.pa-number__pair-item.is-counted {
  border-color: var(--pa-accent);
  background: var(--pa-pal-warm);
}

.pa-number__bundle {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: 100%;
  max-width: 390px;
}

.pa-number__bundle-boxes {
  display: flex;
  gap: 14px;
  justify-content: center;
}

.pa-number__gift-box {
  min-width: 120px;
  min-height: 92px;
  padding: 10px 18px;
  border-radius: var(--pa-r-xl);
  background: var(--pa-pal-cream);
  border: 3px solid var(--pa-accent);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  box-shadow: var(--pa-shadow-sm);
}

.pa-number__gift-box.is-lit {
  background: #ffe8c2;
  transform: scale(1.04);
}

.pa-number__gift-emoji {
  font-size: 40px;
}

.pa-number__gift-lbl {
  font-size: 14px;
  font-weight: 900;
  color: var(--pa-accent);
}

.pa-number__bundle-ones {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 10px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-paper);
}

.pa-number__bundle-one {
  position: relative;
  width: 56px;
  height: 56px;
  border-radius: var(--pa-r-md);
  background: var(--pa-bg);
  border: 2px solid var(--pa-line-strong);
  font-size: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pa-number__bundle-one.is-counted {
  border-color: var(--pa-accent);
  background: var(--pa-pal-warm);
}

.pa-number__tab {
  min-height: 40px;
  padding: 6px 12px;
  border-radius: var(--pa-r-pill);
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink-muted);
}
.pa-number__tab.is-active {
  background: var(--pa-accent);
  color: #fff;
}

.pa-number__swap {
  min-height: 40px;
  padding: 6px 12px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-sm);
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-number__head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.pa-number__digit {
  font-size: clamp(50px, 15vw, 86px);
  font-weight: 900;
  line-height: 0.92;
  color: var(--pa-accent);
  text-shadow: 0 8px 26px rgba(245, 144, 74, 0.28);
  transition: transform var(--pa-dur-base) var(--pa-ease-spring);
}
.pa-number__digit.is-hidden {
  color: var(--pa-ink-faint);
  opacity: 0.55;
}
.pa-number__digit.is-zoom {
  transform: scale(1.1);
}

.pa-number__zh {
  font-size: clamp(18px, 4.8vw, 24px);
  font-weight: 900;
  color: var(--pa-ink);
  letter-spacing: 1px;
  line-height: 1.2;
  text-align: center;
}

.pa-number__py {
  font-size: 15px;
  font-weight: 600;
  color: var(--pa-ink-muted);
}

/* ---------- 十格阵 ---------- */
.pa-number__frame {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: clamp(4px, 1.4vw, 8px);
  width: min(86vw, 340px);
  padding: clamp(6px, 2vw, 10px);
  border-radius: var(--pa-r-lg);
  background: var(--pa-surface-tab);
  box-shadow: var(--pa-shadow-sm);
}
.pa-number__frame.is-done {
  animation: paCountDone 0.7s var(--pa-ease-spring);
}

@keyframes paCountDone {
  0%,
  100% {
    transform: scale(1);
  }
  45% {
    transform: scale(1.06);
  }
}

.pa-number__cell {
  position: relative;
  aspect-ratio: 1;
  border-radius: clamp(8px, 2vw, 12px);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
}
.pa-number__cell.is-filled {
  background: var(--pa-surface-glass);
  box-shadow: inset 0 0 0 2px rgba(245, 144, 74, 0.28);
}
.pa-number__cell.is-filled:active {
  transform: scale(0.9);
}
.pa-number__cell.is-counted {
  box-shadow: inset 0 0 0 3px var(--pa-green);
}

.pa-number__emoji {
  font-size: clamp(22px, 6.4vw, 34px);
  line-height: 1;
}

.pa-number__empty {
  width: 22%;
  height: 22%;
  border-radius: 50%;
  background: var(--pa-surface-empty-dot);
}

.pa-number__ord {
  position: absolute;
  right: -2px;
  top: -2px;
  min-width: 18px;
  height: 18px;
  padding: 0 3px;
  border-radius: 999px;
  background: var(--pa-green);
  color: #fff;
  font-size: 11px;
  font-weight: 900;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ---------- 散乱移物计数 ---------- */
.pa-number__scatter-wrap {
  width: min(90vw, 380px);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pa-number__tray {
  min-height: 46px;
  padding: 6px 10px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pa-number__tray-label {
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink-muted);
}
.pa-number__tray-empty {
  font-size: 14px;
  font-weight: 600;
  color: var(--pa-ink-faint);
}
.pa-number__tray-item {
  position: relative;
  font-size: 24px;
  line-height: 1;
}
.pa-number__tray-item b {
  font-size: 11px;
  color: var(--pa-green);
  vertical-align: super;
}

.pa-number__scatter {
  position: relative;
  height: clamp(170px, 28vh, 230px);
  border-radius: var(--pa-r-lg);
  background: var(--pa-surface-tab);
  box-shadow: inset 0 2px 10px rgba(120, 90, 60, 0.08);
}

.pa-number__scatter-item {
  position: absolute;
  width: 58px;
  height: 58px;
  font-size: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-sm);
  transition: opacity 0.25s ease, transform 0.25s var(--pa-ease-spring);
}
.pa-number__scatter-item.is-picked {
  opacity: 0.18;
  pointer-events: none;
  transform: translate(-50%, -50%) scale(0.75) !important;
}

/* ---------- 按数取物 Give-N ---------- */
.pa-number__give {
  position: relative;
  width: min(90vw, 380px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-number__plate {
  width: 100%;
  min-height: 82px;
  padding: 8px 12px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-surface-glass);
  border: 3px dashed var(--pa-accent);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.pa-number__plate.is-win {
  border-style: solid;
  border-color: var(--pa-green);
  background: var(--pa-green-soft);
}
.pa-number__plate-title {
  font-size: 15px;
  font-weight: 800;
  color: var(--pa-ink-muted);
}
.pa-number__plate-items {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}
.pa-number__plate-chip {
  min-width: 44px;
  min-height: 44px;
  font-size: 28px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pa-number__pool {
  position: relative;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}
.pa-number__pool-item {
  width: 58px;
  height: 58px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-sm);
  font-size: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.2s, transform 0.2s;
}
.pa-number__pool-item.is-taken {
  opacity: 0.22;
  transform: scale(0.85);
}

.pa-number__give-tip {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-accent-deep);
  text-align: center;
}

.pa-number__confirm {
  min-height: 54px;
  padding: 10px 28px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 18px;
  font-weight: 900;
  box-shadow: var(--pa-shadow-accent);
}

/* ---------- 基数确认与现实迁移 ---------- */
.pa-number__ask {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.pa-number__ask-label {
  font-size: clamp(18px, 5vw, 22px);
  font-weight: 900;
  color: var(--pa-ink);
}
.pa-number__ask-label--win {
  color: var(--pa-green);
  font-size: clamp(22px, 6.4vw, 30px);
}

.pa-number__mission {
  width: min(90vw, 380px);
  padding: 10px 14px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-green-soft);
  border: 2px solid var(--pa-green);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
}
.pa-number__mission-text {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-ink);
  line-height: 1.4;
}
.pa-number__win-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}
.pa-number__again {
  min-height: 46px;
  padding: 8px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-btn);
  color: var(--pa-accent-deep);
  font-size: 16px;
  font-weight: 800;
}
.pa-number__next {
  min-height: 46px;
  padding: 8px 20px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 16px;
  font-weight: 900;
  box-shadow: var(--pa-shadow-accent);
}

.pa-number__opts {
  display: flex;
  gap: clamp(10px, 3vw, 18px);
}

.pa-number__opt {
  min-width: 68px;
  min-height: 68px;
  padding: 6px 16px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-md);
  font-size: clamp(26px, 7vw, 34px);
  font-weight: 900;
  color: var(--pa-ink);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
}
.pa-number__opt:active {
  transform: scale(0.92);
}
.pa-number__opt.is-wrong {
  animation: paNumJelly 0.34s var(--pa-ease-in-out);
}
.pa-number__opt-dots {
  display: flex;
  gap: 3px;
  flex-wrap: wrap;
  justify-content: center;
  max-width: 44px;
}
.pa-number__opt-dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--pa-accent);
  display: block;
}

@keyframes paNumJelly {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-7px);
  }
  75% {
    transform: translateX(7px);
  }
}

.pa-number__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 10px;
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-number__visual {
    display: grid;
    grid-template-columns: 1.08fr 0.92fr;
    grid-template-rows: auto 1fr;
    align-items: center;
    justify-items: center;
    gap: 4px 12px;
    padding: 4px var(--pa-gutter);
    overflow: hidden;
  }
  .pa-number__bar {
    grid-column: 1;
    grid-row: 1;
    flex-wrap: nowrap;
    gap: 6px;
  }
  .pa-number__tab,
  .pa-number__swap {
    min-height: 34px;
    padding: 4px 9px;
    font-size: 12px;
    white-space: nowrap;
  }
  .pa-number__frame,
  .pa-number__scatter-wrap,
  .pa-number__give,
  .pa-number__zero-plate,
  .pa-number__pair,
  .pa-number__bundle {
    grid-column: 1;
    grid-row: 2;
    width: 100%;
    max-width: 300px;
    gap: 6px;
    padding: 6px;
  }
  .pa-number__gift-box {
    min-width: 96px;
    min-height: 62px;
    padding: 6px 12px;
  }
  .pa-number__gift-emoji {
    font-size: 28px;
  }
  .pa-number__bundle-ones {
    padding: 6px;
    gap: 6px;
  }
  .pa-number__bundle-one {
    width: 42px;
    height: 42px;
    font-size: 22px;
  }
  .pa-number__head {
    grid-column: 2;
    grid-row: 1;
  }
  .pa-number__digit {
    font-size: clamp(32px, 5vw, 46px);
  }
  .pa-number__ask {
    grid-column: 2;
    grid-row: 2;
    gap: 4px;
  }
  .pa-number__opt {
    min-width: 56px;
    min-height: 54px;
  }
  .pa-number__scatter {
    height: 112px;
  }
  .pa-number__scatter-item {
    width: 44px;
    height: 44px;
    font-size: 26px;
  }
  .pa-number__plate {
    min-height: 58px;
    padding: 4px 8px;
  }
  .pa-number__pool-item {
    width: 44px;
    height: 44px;
    font-size: 24px;
  }
  .pa-number__confirm {
    min-height: 42px;
    padding: 6px 18px;
    font-size: 15px;
  }
}
</style>
