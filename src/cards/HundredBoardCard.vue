<script setup lang="ts">
/**
 * 百数板（1–100 点读 + 凑十打包个/十/百 + 找数字捉迷藏）。
 * 严守 3–5 岁认知边界：止步于「百」，不做千/万，不做 99 加法表背诵。
 * 竖屏按 20 格分页保障大触控区；锁定滑动手势（gestureLock: true）。
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { awardStar, state } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { audioEnEncourage, audioEnPraise, audioHundred, audioUi } from '@/content/media';
import { alive, newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ completeCard: [cardId: string] }>();

type Mode = 'board' | 'bundle' | 'find';

const mode = ref<Mode>('board');
const lang = ref<'zh' | 'en'>(state.prefs.numberLang ?? 'zh');
const sliceIdx = ref(0); // 0..4 => 1-20, 21-40, 41-60, 61-80, 81-100
const activeNum = ref<number | null>(null);

// 凑十打包（个 / 十 / 百）
const bundleTotal = ref(0);
const showHundredCrate = ref(false);
const celebratedTens = new Set<number>();
const tens = computed(() => Math.floor(bundleTotal.value / 10));
const ones = computed(() => bundleTotal.value % 10);

// 捉迷藏
const targetNum = ref(10);
const solvedFind = ref(false);
const wrongNum = ref<number | null>(null);
let wrongTimer: ReturnType<typeof setTimeout> | null = null;

const sliceStart = computed(() => sliceIdx.value * 20 + 1);
const sliceNums = computed(() => Array.from({ length: 20 }, (_, i) => sliceStart.value + i));
const sliceLabels = ['1–20', '21–40', '41–60', '61–80', '81–100'];
const tensRow = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

const CN_ONES = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
function zhNumber(n: number): string {
  if (n === 0) return '零';
  if (n === 100) return '一百';
  if (n < 10) return CN_ONES[n] ?? String(n);
  if (n < 20) return n === 10 ? '十' : `十${CN_ONES[n % 10]}`;
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${CN_ONES[t]}十${o ? CN_ONES[o] : ''}`;
}

function sayNumber(n: number): void {
  const t = newSession();
  void speak({
    url: audioHundred(lang.value, n),
    text: lang.value === 'en' ? String(n) : zhNumber(n),
    lang: lang.value,
    ticket: t,
    rateKey: 'number',
    timeoutMs: 3600,
  });
}

function tapBoardNum(n: number): void {
  activeNum.value = n;
  playSfx(n % 10 === 0 ? 'chime' : 'pop');
  sayNumber(n);

  if (mode.value === 'find' && !solvedFind.value) {
    if (n === targetNum.value) {
      solvedFind.value = true;
      const reward = awardStar(1, props.card.id);
      emit('completeCard', props.card.id);
      triggerCelebration({
        kind: reward.newSticker ? 'sticker' : 'star',
        text: lang.value === 'en' ? `Found it! ${n}!` : `找到啦！就是 ${n}！`,
        emoji: '💯',
        starsAdded: reward.starsAdded,
        sticker: reward.newSticker,
      });
      if (lang.value === 'en') {
        const idx = (n % 4) + 1;
        const t = newSession();
        void speak({
          url: audioEnPraise(idx),
          text: `Great job! That is ${n}!`,
          lang: 'en',
          ticket: t,
          rateKey: 'number',
        });
      } else {
        void playPraise({ text: `找到啦，就是${zhNumber(n)}！` });
      }
    } else {
      wrongNum.value = n;
      if (wrongTimer) clearTimeout(wrongTimer);
      wrongTimer = setTimeout(() => {
        wrongNum.value = null;
      }, 360);
      if (lang.value === 'en') {
        const idx = (n % 2) + 1;
        const t = newSession();
        void speak({
          url: audioEnEncourage(idx),
          text: `That's ${n}. Let's find ${targetNum.value}!`,
          lang: 'en',
          ticket: t,
          rateKey: 'number',
        });
      } else {
        void playEncourageRetry(`这是${zhNumber(n)}，我们要找${zhNumber(targetNum.value)}哦`);
      }
    }
  }
}

function jumpTen(n: number): void {
  sliceIdx.value = Math.min(4, Math.floor((n - 1) / 20));
  tapBoardNum(n);
}

function toggleLang(): void {
  playSfx('soft');
  lang.value = lang.value === 'zh' ? 'en' : 'zh';
}

function switchMode(next: Mode): void {
  if (mode.value === next) return;
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  playSfx('pop');
  mode.value = next;
  if (next === 'find') {
    newFindRound();
  }
}

async function speakFindPrompt(pick: number): Promise<void> {
  const t = newSession();
  if (lang.value === 'en') {
    const prefix = audioUi('en_find_num_prefix');
    if (prefix) {
      const ok = await speak({
        url: prefix,
        text: 'Find',
        lang: 'en',
        ticket: t,
        rateKey: 'number',
        timeoutMs: 2600,
      });
      if (!ok || !alive(t)) return;
    }
    await speak({
      url: audioHundred('en', pick),
      text: prefix ? String(pick) : `Find ${pick}!`,
      lang: 'en',
      ticket: t,
      rateKey: 'number',
      timeoutMs: 3600,
    });
    return;
  }
  const prefix = audioUi('quiz_find_prefix');
  if (prefix) {
    const ok = await speak({
      url: prefix,
      text: '找一找，哪一个是',
      lang: 'zh',
      ticket: t,
      rateKey: 'number',
      timeoutMs: 3200,
    });
    if (!ok || !alive(t)) return;
  }
  await speak({
    url: audioHundred('zh', pick),
    text: prefix ? zhNumber(pick) : `找一找，${zhNumber(pick)} 在哪里？`,
    lang: 'zh',
    ticket: t,
    rateKey: 'number',
    timeoutMs: 3600,
  });
}

function newFindRound(): void {
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  solvedFind.value = false;
  wrongNum.value = null;
  // 幼儿友好：优先考整十数与 1..30 常见数
  const pool = [...tensRow, 1, 2, 3, 5, 7, 8, 9, 12, 15, 18, 25, 35, 50, 66, 88, 99];
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? 10;
  targetNum.value = pick;
  sliceIdx.value = Math.min(4, Math.floor((pick - 1) / 20));
  activeNum.value = null;
  void speakFindPrompt(pick);
}

function celebrateBundleMilestone(next: number): void {
  if (next === 100) {
    showHundredCrate.value = true;
    playSfx('sparkle');
    emit('completeCard', props.card.id);
    if (!celebratedTens.has(100)) {
      celebratedTens.add(100);
      const reward = awardStar(1, props.card.id);
      triggerCelebration({
        kind: reward.newSticker ? 'sticker' : 'star',
        text: lang.value === 'en' ? '10 boxes make 1 big crate = 100!' : '10 个礼盒装满 1 大箱 = 一百！',
        emoji: '🎁',
        starsAdded: reward.starsAdded,
        sticker: reward.newSticker,
      });
    }
    sayNumber(100);
    return;
  }
  playSfx('chime');
  if (next % 10 === 0 && !celebratedTens.has(next)) {
    celebratedTens.add(next);
    const reward = awardStar(1, props.card.id);
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text: lang.value === 'en' ? `Full box of 10! Now ${next}!` : `满 10 颗打包成 1 礼盒！现在是 ${next}`,
      emoji: '🎁',
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
  }
  sayNumber(next);
}

function addOne(): void {
  if (bundleTotal.value >= 100) {
    playSfx('chime');
    showHundredCrate.value = true;
    return;
  }
  bundleTotal.value++;
  if (bundleTotal.value % 10 === 0) {
    celebrateBundleMilestone(bundleTotal.value);
  } else {
    playSfx('pop');
    sayNumber(bundleTotal.value);
  }
}

function addTen(): void {
  if (bundleTotal.value >= 100) {
    playSfx('chime');
    showHundredCrate.value = true;
    return;
  }
  const next = Math.min(100, bundleTotal.value + 10);
  bundleTotal.value = next;
  if (next === 100) {
    celebrateBundleMilestone(100);
  } else {
    playSfx('chime');
    sayNumber(next);
  }
}

function resetBundle(): void {
  playSfx('soft');
  bundleTotal.value = 0;
  showHundredCrate.value = false;
}

onUnmounted(() => {
  if (wrongTimer) clearTimeout(wrongTimer);
});

watch(
  () => props.card.id,
  () => {
    if (wrongTimer) {
      clearTimeout(wrongTimer);
      wrongTimer = null;
    }
    mode.value = 'board';
    sliceIdx.value = 0;
    activeNum.value = null;
    bundleTotal.value = 0;
    showHundredCrate.value = false;
    solvedFind.value = false;
    wrongNum.value = null;
    lang.value = state.prefs.numberLang ?? 'zh';
  },
);
</script>

<template>
  <div class="pa-hb">
    <div class="pa-hb__bar">
      <div class="pa-hb__tabs">
        <button
          type="button"
          class="pa-hb__tab"
          :class="{ 'is-active': mode === 'board' }"
          @click.stop="switchMode('board')"
        >
          点读 1–100
        </button>
        <button
          type="button"
          class="pa-hb__tab"
          :class="{ 'is-active': mode === 'bundle' }"
          @click.stop="switchMode('bundle')"
        >
          个·十·百
        </button>
        <button
          type="button"
          class="pa-hb__tab"
          :class="{ 'is-active': mode === 'find' }"
          @click.stop="switchMode('find')"
        >
          捉迷藏
        </button>
      </div>
      <button type="button" class="pa-hb__lang" @click.stop="toggleLang">
        {{ lang === 'zh' ? '中' : 'EN' }}
      </button>
    </div>

    <!-- 模式 1 & 3：百数板 / 找数字捉迷藏 -->
    <template v-if="mode !== 'bundle'">
      <div v-if="mode === 'find'" class="pa-hb__prompt">
        <button type="button" class="pa-hb__ask" @click.stop="speakFindPrompt(targetNum)">
          🔊 找一找：<b>{{ targetNum }}</b>
        </button>
        <button v-if="solvedFind" type="button" class="pa-hb__next" @click.stop="newFindRound">
          再找一个 →
        </button>
      </div>
      <div v-else class="pa-hb__tens">
        <button
          v-for="t in tensRow"
          :key="t"
          type="button"
          class="pa-hb__ten-btn"
          :class="{ 'is-active': activeNum === t }"
          @click.stop="jumpTen(t)"
        >
          {{ t }}
        </button>
      </div>

      <div class="pa-hb__slices">
        <button
          v-for="(lbl, idx) in sliceLabels"
          :key="lbl"
          type="button"
          class="pa-hb__slice"
          :class="{ 'is-active': sliceIdx === idx }"
          @click.stop="sliceIdx = idx"
        >
          {{ lbl }}
        </button>
      </div>

      <div class="pa-hb__grid">
        <button
          v-for="n in sliceNums"
          :key="n"
          type="button"
          class="pa-hb__cell"
          :class="{
            'is-ten': n % 10 === 0,
            'is-active': activeNum === n,
            'is-wrong': wrongNum === n,
            'is-win': mode === 'find' && solvedFind && n === targetNum,
          }"
          @click.stop="tapBoardNum(n)"
        >
          {{ n }}
        </button>
      </div>
    </template>

    <!-- 模式 2：凑十打包机（个 · 十 · 百） -->
    <div v-else class="pa-hb__bundle">
      <div class="pa-hb__summary">
        <div class="pa-hb__place">
          <span class="pa-hb__place-val">{{ showHundredCrate && bundleTotal === 100 ? 1 : 0 }}</span>
          <span class="pa-hb__place-lbl">百（大箱）</span>
        </div>
        <div class="pa-hb__place">
          <span class="pa-hb__place-val">{{ bundleTotal === 100 ? 0 : tens }}</span>
          <span class="pa-hb__place-lbl">十（礼盒）</span>
        </div>
        <div class="pa-hb__place">
          <span class="pa-hb__place-val">{{ ones }}</span>
          <span class="pa-hb__place-lbl">个（单颗）</span>
        </div>
      </div>

      <div class="pa-hb__stage">
        <div v-if="bundleTotal === 100 && showHundredCrate" class="pa-hb__crate">
          <span class="pa-hb__crate-icon">📦</span>
          <span>10 个礼盒 = 1 大箱（100）</span>
        </div>
        <template v-else>
          <div class="pa-hb__boxes">
            <span v-for="i in tens" :key="i" class="pa-hb__box" aria-label="一盒十个">🎁<small>10</small></span>
            <span v-if="tens === 0" class="pa-hb__hint">攒满 10 颗就会变成 1 个礼盒！</span>
          </div>
          <div class="pa-hb__ones">
            <span v-for="i in ones" :key="i" class="pa-hb__one">🍎</span>
            <span v-if="ones === 0 && tens === 0" class="pa-hb__hint">点下面放苹果 👇</span>
          </div>
        </template>
      </div>

      <div class="pa-hb__actions">
        <button type="button" class="pa-hb__act pa-hb__act--primary" @click.stop="addOne">
          +1 颗（个）
        </button>
        <button type="button" class="pa-hb__act" @click.stop="addTen">
          +1 盒（十）
        </button>
        <button type="button" class="pa-hb__act pa-hb__act--reset" @click.stop="resetBundle">
          清空
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-hb {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 6px var(--pa-gutter) 12px;
  gap: 8px;
  overflow-y: auto;
}

.pa-hb__bar {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.pa-hb__tabs {
  display: inline-flex;
  gap: 4px;
  flex-wrap: wrap;
}

.pa-hb__tab,
.pa-hb__lang {
  min-height: 44px;
  padding: 5px 11px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-paper);
  border: 2px solid var(--pa-line-strong);
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-hb__tab.is-active {
  background: var(--pa-blue);
  border-color: var(--pa-blue);
  color: #fff;
}

.pa-hb__tens {
  display: flex;
  gap: 5px;
  overflow-x: auto;
  width: 100%;
  padding-bottom: 2px;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.pa-hb__tens::-webkit-scrollbar {
  display: none;
}

.pa-hb__ten-btn {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 40px;
  padding: 4px 10px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-pal-cream);
  font-size: 13px;
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-hb__ten-btn.is-active {
  background: var(--pa-accent);
  color: #fff;
}

.pa-hb__prompt {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pa-hb__ask {
  min-height: 48px;
  padding: 6px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-pal-cream);
  border: 2px solid var(--pa-accent);
  font-size: 18px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-hb__next {
  min-height: 48px;
  padding: 6px 16px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 16px;
  font-weight: 800;
}

.pa-hb__slices {
  display: flex;
  gap: 5px;
  width: 100%;
  justify-content: center;
  overflow-x: auto;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.pa-hb__slices::-webkit-scrollbar {
  display: none;
}

.pa-hb__slice {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 4px 9px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-paper);
  font-size: 12px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  white-space: nowrap;
}

.pa-hb__slice.is-active {
  background: var(--pa-ink);
  color: #fff;
}

.pa-hb__grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(48px, 1fr));
  gap: 8px;
  width: 100%;
  max-width: 420px;
  flex: 1 1 auto;
  align-content: start;
}

.pa-hb__cell {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  aspect-ratio: 1;
  min-height: 52px;
  border-radius: var(--pa-r-md);
  background: var(--pa-paper);
  border: 2px solid var(--pa-line-strong);
  font-size: clamp(18px, 4.8vw, 24px);
  font-weight: 900;
  color: var(--pa-ink);
  box-shadow: var(--pa-shadow-sm);
}

.pa-hb__cell.is-ten {
  background: var(--pa-pal-cream);
  border-color: var(--pa-accent);
  color: var(--pa-accent);
}

.pa-hb__cell.is-active,
.pa-hb__cell.is-win {
  background: var(--pa-accent);
  border-color: var(--pa-accent);
  color: #fff;
  transform: scale(1.06);
}

.pa-hb__cell.is-wrong {
  animation: paHbWobble 0.35s ease;
}

@keyframes paHbWobble {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-5px);
  }
  75% {
    transform: translateX(5px);
  }
}

.pa-hb__bundle {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  gap: 12px;
  flex: 1 1 auto;
}

.pa-hb__summary {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  width: 100%;
  max-width: 390px;
}

.pa-hb__place {
  display: flex;
  flex-direction: column;
  align-items: center;
  background: var(--pa-paper);
  padding: 10px 6px;
  border-radius: var(--pa-r-lg);
  box-shadow: var(--pa-shadow-sm);
}

.pa-hb__place-val {
  font-size: 32px;
  font-weight: 900;
  color: var(--pa-accent);
  line-height: 1.1;
}

.pa-hb__place-lbl {
  font-size: 13px;
  font-weight: 700;
  color: var(--pa-ink-muted);
}

.pa-hb__stage {
  width: 100%;
  max-width: 400px;
  min-height: 160px;
  background: var(--pa-paper);
  border-radius: var(--pa-r-xl);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  justify-content: center;
  box-shadow: 0 8px 22px rgba(100, 80, 50, 0.12);
}

.pa-hb__boxes,
.pa-hb__ones {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  align-items: center;
  min-height: 44px;
}

.pa-hb__box {
  position: relative;
  font-size: 32px;
  padding: 2px 6px;
  border-radius: var(--pa-r-md);
  background: var(--pa-pal-cream);
}

.pa-hb__box small {
  position: absolute;
  right: 1px;
  bottom: 0;
  font-size: 10px;
  font-weight: 900;
  color: var(--pa-accent);
}

.pa-hb__one {
  font-size: 28px;
}

.pa-hb__crate {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font-size: 18px;
  font-weight: 900;
  color: var(--pa-accent);
}

.pa-hb__crate-icon {
  font-size: 72px;
}

.pa-hb__hint {
  font-size: 14px;
  color: var(--pa-ink-muted);
  font-weight: 600;
}

.pa-hb__actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.pa-hb__act {
  min-height: 58px;
  padding: 10px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-paper);
  border: 2px solid var(--pa-line-strong);
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-hb__act--primary {
  background: var(--pa-accent);
  border-color: var(--pa-accent);
  color: #fff;
}

.pa-hb__act--reset {
  color: var(--pa-ink-muted);
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-hb {
    gap: 5px;
    padding: 4px var(--pa-gutter) 8px;
  }
  .pa-hb__grid {
    grid-template-columns: repeat(10, minmax(40px, 1fr));
    max-width: 620px;
    gap: 6px;
  }
  .pa-hb__cell {
    min-height: 44px;
    font-size: 18px;
  }
  .pa-hb__stage {
    min-height: 108px;
    padding: 8px 12px;
  }
  .pa-hb__act {
    min-height: 46px;
    padding: 6px 16px;
  }
}
</style>
