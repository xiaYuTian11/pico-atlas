<script setup lang="ts">
/**
 * 分合小厨房（5 / 10 以内具象数量合与凑十，替代死背 99 加法表）。
 * 锁定滑动手势（gestureLock: true），无扣分无倒计时。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { awardStar, state } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { audioCountNum, audioCountEn, audioEnEncourage, audioEnPraise } from '@/content/media';
import { newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const maxSum = computed<5 | 10>(() => (props.card.mathMax === 10 ? 10 : 5));
const mode = ref<'combine' | 'make10'>('combine');
const lang = ref<'zh' | 'en'>(state.prefs.numberLang ?? 'zh');

const partA = ref(2);
const partB = ref(1);
const counted = ref<number[]>([]);
const filledExtra = ref(0);
const solved = ref(false);
const wrongOpt = ref<number | null>(null);
const roundCount = ref(0);

let wrongTimer: ReturnType<typeof setTimeout> | null = null;

const total = computed(() => partA.value + partB.value);
const targetAnswer = computed(() => (mode.value === 'make10' ? 10 - partA.value : total.value));

const options = computed(() => {
  const ans = targetAnswer.value;
  const maxOpt = mode.value === 'make10' ? 9 : maxSum.value;
  const set = new Set<number>([ans]);
  if (ans - 1 >= 1) set.add(ans - 1);
  if (ans + 1 <= maxOpt) set.add(ans + 1);
  for (let d = 2; set.size < 3 && d <= maxOpt; d++) {
    if (ans + d <= maxOpt) set.add(ans + d);
    else if (ans - d >= 1) set.add(ans - d);
  }
  const arr = [...set];
  const rot = (partA.value + roundCount.value) % arr.length;
  return [...arr.slice(rot), ...arr.slice(0, rot)];
});

function clearTimers(): void {
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
}

function nextRound(): void {
  clearTimers();
  roundCount.value++;
  counted.value = [];
  filledExtra.value = 0;
  solved.value = false;
  wrongOpt.value = null;

  if (mode.value === 'make10') {
    const a = 3 + Math.floor(Math.random() * 6); // 3..8
    partA.value = a;
    partB.value = 10 - a;
  } else if (maxSum.value === 5) {
    const a = 1 + Math.floor(Math.random() * 3); // 1..3
    const b = 1 + Math.floor(Math.random() * (5 - a)); // total <= 5
    partA.value = a;
    partB.value = b;
  } else {
    const a = 2 + Math.floor(Math.random() * 5); // 2..6
    const b = 1 + Math.floor(Math.random() * Math.min(4, 10 - a));
    partA.value = a;
    partB.value = b;
  }
}

function sayNum(n: number): void {
  const t = newSession();
  if (lang.value === 'en') {
    void speak({ url: audioCountEn(n), text: EN[n] ?? String(n), lang: 'en', ticket: t, rateKey: 'number' });
  } else {
    void speak({ url: audioCountNum(n), text: CN[n] ?? String(n), lang: 'zh', ticket: t, rateKey: 'number' });
  }
}

function tapCombineCell(idx: number): void {
  if (idx >= total.value || solved.value) return;
  if (counted.value.includes(idx)) {
    playSfx('soft');
    return;
  }
  counted.value = [...counted.value, idx];
  playSfx('pop');
  sayNum(counted.value.length);
}

function tapMake10Slot(idx: number): void {
  if (idx < partA.value || solved.value) return;
  const targetFilled = 10 - partA.value;
  if (filledExtra.value < idx - partA.value + 1) {
    filledExtra.value = Math.min(targetFilled, filledExtra.value + 1);
    playSfx(filledExtra.value === targetFilled ? 'chime' : 'pop');
    sayNum(partA.value + filledExtra.value);
  }
}

function toggleLang(): void {
  playSfx('soft');
  lang.value = lang.value === 'zh' ? 'en' : 'zh';
}

function switchMode(next: 'combine' | 'make10'): void {
  if (mode.value === next) return;
  playSfx('pop');
  mode.value = next;
  nextRound();
}

function pickOption(n: number): void {
  if (solved.value) return;
  if (n === targetAnswer.value) {
    solved.value = true;
    const reward = awardStar(1, props.card.id);
    emit('completeCard', props.card.id);
    const isMake10 = mode.value === 'make10';
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text:
        lang.value === 'en'
          ? isMake10
            ? `Awesome! ${partA.value} and ${partB.value} make 10!`
            : `Awesome! ${partA.value} and ${partB.value} make ${total.value}!`
          : isMake10
            ? `对啦！${partA.value} 和 ${partB.value} 凑成 10！`
            : `对啦！${partA.value} 和 ${partB.value} 合起来是 ${total.value}！`,
      emoji: '🧺',
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
    if (lang.value === 'en') {
      const idx = (roundCount.value % 4) + 1;
      const t = newSession();
      void speak({
        url: audioEnPraise(idx),
        text: isMake10
          ? `Great job! ${EN[partA.value]} and ${EN[partB.value]} make ten!`
          : `Great job! ${EN[partA.value]} and ${EN[partB.value]} make ${EN[total.value]}!`,
        lang: 'en',
        ticket: t,
        rateKey: 'number',
      });
    } else {
      void playPraise({
        text: isMake10
          ? `对啦！${CN[partA.value]}和${CN[partB.value]}凑成十！`
          : `对啦！合起来一共是${CN[total.value] ?? total.value}个！`,
      });
    }
    return;
  }
  wrongOpt.value = n;
  if (wrongTimer) clearTimeout(wrongTimer);
  wrongTimer = setTimeout(() => {
    wrongOpt.value = null;
  }, 380);
  if (lang.value === 'en') {
    const idx = (roundCount.value % 2) + 1;
    const t = newSession();
    void speak({
      url: audioEnEncourage(idx),
      text: 'Almost! Tap the fruit and count again.',
      lang: 'en',
      ticket: t,
      rateKey: 'number',
    });
  } else {
    void playEncourageRetry('再点一点盘子里的水果，数清楚哦');
  }
}

onMounted(() => nextRound());
onUnmounted(clearTimers);

watch(
  () => props.card.id,
  () => {
    mode.value = 'combine';
    lang.value = state.prefs.numberLang ?? 'zh';
    nextRound();
  },
);
</script>

<template>
  <div class="pa-mc">
    <div class="pa-mc__bar">
      <div class="pa-mc__tabs">
        <button
          type="button"
          class="pa-mc__tab"
          :class="{ 'is-active': mode === 'combine' }"
          @click.stop="switchMode('combine')"
        >
          合起来
        </button>
        <button
          v-if="maxSum === 10"
          type="button"
          class="pa-mc__tab"
          :class="{ 'is-active': mode === 'make10' }"
          @click.stop="switchMode('make10')"
        >
          凑满 10
        </button>
      </div>
      <button type="button" class="pa-mc__lang" @click.stop="toggleLang">
        {{ lang === 'zh' ? '中' : 'EN' }}
      </button>
    </div>

    <div class="pa-mc__story">
      <template v-if="mode === 'combine'">
        盘里有 <b>{{ partA }}</b> 个 🍎，小熊又放了 <b>{{ partB }}</b> 个 🍓，一共几个？
      </template>
      <template v-else>
        盒子里有 <b>{{ partA }}</b> 个 🍎，再放几个就装满 <b>10</b> 个啦？
      </template>
    </div>

    <!-- 视觉阵 -->
    <div v-if="mode === 'combine'" class="pa-mc__frame" :class="{ 'is-five': maxSum === 5 }">
      <button
        v-for="i in maxSum"
        :key="i - 1"
        type="button"
        class="pa-mc__cell"
        :class="{
          'is-a': i - 1 < partA,
          'is-b': i - 1 >= partA && i - 1 < total,
          'is-counted': counted.includes(i - 1),
        }"
        :disabled="i - 1 >= total"
        @click.stop="tapCombineCell(i - 1)"
      >
        <span v-if="i - 1 < partA" class="pa-mc__emoji">🍎</span>
        <span v-else-if="i - 1 < total" class="pa-mc__emoji">🍓</span>
        <span v-if="counted.includes(i - 1)" class="pa-mc__ord">{{ counted.indexOf(i - 1) + 1 }}</span>
      </button>
    </div>

    <div v-else class="pa-mc__frame">
      <button
        v-for="i in 10"
        :key="i - 1"
        type="button"
        class="pa-mc__cell"
        :class="{
          'is-a': i - 1 < partA,
          'is-b': i - 1 >= partA && i - 1 < partA + filledExtra,
          'is-slot': i - 1 >= partA + filledExtra,
        }"
        @click.stop="tapMake10Slot(i - 1)"
      >
        <span v-if="i - 1 < partA" class="pa-mc__emoji">🍎</span>
        <span v-else-if="i - 1 < partA + filledExtra" class="pa-mc__emoji">🍓</span>
        <span v-else class="pa-mc__plus">+</span>
      </button>
    </div>

    <!-- 算式提示（仅具象数字辅助，答对后揭晓） -->
    <div class="pa-mc__eq">
      <template v-if="mode === 'combine'">
        {{ partA }} + {{ partB }} = <b>{{ solved ? total : '?' }}</b>
      </template>
      <template v-else>
        {{ partA }} + <b>{{ solved ? partB : '?' }}</b> = 10
      </template>
    </div>

    <!-- 选项 -->
    <div v-if="!solved" class="pa-mc__opts">
      <button
        v-for="n in options"
        :key="n"
        type="button"
        class="pa-mc__opt"
        :class="{ 'is-wrong': wrongOpt === n }"
        @click.stop="pickOption(n)"
      >
        {{ n }}
      </button>
    </div>
    <div v-else class="pa-mc__win">
      <button type="button" class="pa-mc__btn" @click.stop="nextRound">再来一题</button>
      <button type="button" class="pa-mc__btn pa-mc__btn--primary" @click.stop="emit('nextCard')">
        下一关 →
      </button>
    </div>
  </div>
</template>

<style scoped>
.pa-mc {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: safe center;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 8px var(--pa-gutter) 16px;
  gap: clamp(8px, 2vh, 16px);
  overflow-y: auto;
}

.pa-mc__bar {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pa-mc__tabs {
  display: inline-flex;
  gap: 6px;
}

.pa-mc__tab,
.pa-mc__lang {
  min-height: 44px;
  padding: 6px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-paper);
  border: 2px solid var(--pa-line-strong);
  font-size: 15px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-mc__tab.is-active {
  background: var(--pa-accent);
  border-color: var(--pa-accent);
  color: #fff;
}

.pa-mc__story {
  font-size: clamp(16px, 4.2vw, 20px);
  font-weight: 700;
  color: var(--pa-ink);
  text-align: center;
  line-height: 1.45;
}

.pa-mc__story b {
  color: var(--pa-accent);
  font-size: 1.15em;
}

.pa-mc__frame {
  display: grid;
  grid-template-columns: repeat(5, minmax(52px, 1fr));
  gap: 8px;
  width: 100%;
  max-width: 390px;
  padding: 12px;
  border-radius: var(--pa-r-xl);
  background: var(--pa-paper);
  box-shadow: 0 8px 24px rgba(100, 80, 50, 0.12);
}

.pa-mc__frame.is-five {
  max-width: 360px;
}

.pa-mc__cell {
  position: relative;
  aspect-ratio: 1;
  min-height: 54px;
  border-radius: var(--pa-r-md);
  border: 2px dashed var(--pa-line-strong);
  background: var(--pa-bg);
  display: flex;
  align-items: center;
  justify-content: center;
}

.pa-mc__cell.is-a {
  border-style: solid;
  border-color: #f3b282;
  background: #fff5ea;
}

.pa-mc__cell.is-b {
  border-style: solid;
  border-color: #87c9b0;
  background: #edf9f4;
}

.pa-mc__cell.is-counted {
  transform: scale(0.95);
  box-shadow: inset 0 0 0 2px var(--pa-accent);
}

.pa-mc__emoji {
  font-size: clamp(24px, 6.2vw, 34px);
}

.pa-mc__plus {
  font-size: 22px;
  font-weight: 900;
  color: var(--pa-ink-muted);
}

.pa-mc__ord {
  position: absolute;
  right: 2px;
  bottom: 1px;
  font-size: 12px;
  font-weight: 900;
  color: var(--pa-accent);
  background: rgba(255, 255, 255, 0.9);
  border-radius: 999px;
  padding: 0 4px;
}

.pa-mc__eq {
  font-size: clamp(28px, 7vw, 38px);
  font-weight: 900;
  color: var(--pa-ink);
  letter-spacing: 2px;
}

.pa-mc__eq b {
  color: var(--pa-accent);
}

.pa-mc__opts {
  display: flex;
  gap: 14px;
  justify-content: center;
}

.pa-mc__opt {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-width: 72px;
  min-height: 72px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-paper);
  border: 3px solid var(--pa-line-strong);
  font-size: 30px;
  font-weight: 900;
  color: var(--pa-ink);
  box-shadow: var(--pa-shadow-sm);
}

.pa-mc__opt.is-wrong {
  animation: paMcWobble 0.36s ease;
  border-color: var(--pa-warm, #f29d4b);
}

@keyframes paMcWobble {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-6px);
  }
  75% {
    transform: translateX(6px);
  }
}

.pa-mc__win {
  display: flex;
  gap: 12px;
}

.pa-mc__btn {
  min-height: 54px;
  padding: 10px 22px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-paper);
  border: 2px solid var(--pa-line-strong);
  font-size: 17px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-mc__btn--primary {
  background: var(--pa-accent);
  border-color: var(--pa-accent);
  color: #fff;
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-mc {
    padding: 4px var(--pa-gutter) 8px;
    gap: 6px;
  }
  .pa-mc__frame {
    max-width: 340px;
    padding: 8px;
    gap: 6px;
  }
  .pa-mc__cell {
    min-height: 44px;
  }
  .pa-mc__opt {
    min-width: 62px;
    min-height: 54px;
    font-size: 26px;
  }
}
</style>
