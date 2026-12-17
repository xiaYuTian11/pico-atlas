<script setup lang="ts">
/**
 * 视觉捉迷藏 —— 图里只露出一部分，猜整体是什么。
 *
 * 修复：
 *   1. 选项真洗牌；
 *   2. 统一 ID 查图，恢复后 3 题大写 ID 的水彩选项图；
 *   3. 点击谜面图片直接朗读线索（@click.stop 防止被 Stage 吞成 pop）；
 *   4. HandGuide 锚定在下方选项区；
 *   5. 答对颁星、撒花并展示「下一关 →」。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, PartToWholePayload, QuizOption } from '@/content/types';
import { awardStar } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import CardImage from '../parts/CardImage.vue';
import HandGuide from '@/ui/HandGuide.vue';
import { resolveQuizOptionImage, shuffleArray } from './quizUtils';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const payload = computed(() => props.card.quizPayload as PartToWholePayload);
const solved = ref(false);
const wrongId = ref<string | null>(null);
const showGuide = ref(false);
const shuffledOptions = ref<QuizOption[]>([]);

let guideTimer: ReturnType<typeof setTimeout> | null = null;
let wrongTimer: ReturnType<typeof setTimeout> | null = null;
let sparkleTimer: ReturnType<typeof setTimeout> | null = null;

function rawOptions(): QuizOption[] {
  if (payload.value.options?.length) return payload.value.options;
  return [
    {
      id: payload.value.wholeItem.id,
      zh: payload.value.wholeItem.zh,
      emoji: payload.value.wholeItem.emoji,
      isCorrect: true,
      sound: payload.value.wholeItem.sound,
    },
  ];
}

function refreshOptions(): void {
  shuffledOptions.value = shuffleArray(rawOptions());
}

function optImg(opt: QuizOption): string | undefined {
  return resolveQuizOptionImage(opt.id, opt.zh);
}

function clearTimers(): void {
  if (guideTimer) {
    clearTimeout(guideTimer);
    guideTimer = null;
  }
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  if (sparkleTimer) {
    clearTimeout(sparkleTimer);
    sparkleTimer = null;
  }
}

function startGuide(): void {
  if (guideTimer) clearTimeout(guideTimer);
  showGuide.value = false;
  guideTimer = setTimeout(() => {
    if (!solved.value) showGuide.value = true;
  }, 3400);
}

function speakClue(): void {
  if (!payload.value.partialClue) return;
  showGuide.value = false;
  playSfx('soft');
  const t = newSession();
  void speak({
    url: undefined,
    text: `${payload.value.partialClue}，猜猜是谁呀？`,
    lang: 'zh',
    ticket: t,
    rateKey: 'number',
  });
}

onMounted(() => {
  refreshOptions();
  startGuide();
});
onUnmounted(clearTimers);

watch(
  () => props.card.id,
  () => {
    clearTimers();
    solved.value = false;
    wrongId.value = null;
    refreshOptions();
    startGuide();
  },
);

function choose(opt: QuizOption): void {
  showGuide.value = false;
  if (solved.value) return;
  if (!opt.isCorrect) {
    wrongId.value = opt.id;
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = setTimeout(() => (wrongId.value = null), 340);
    void playEncourageRetry(`这不是${opt.zh}哦，再看看${payload.value.partialClue}`);
    return;
  }
  solved.value = true;
  const reward = awardStar(1, props.card.id);
  emit('completeCard', props.card.id);
  triggerCelebration({
    kind: reward.newSticker ? 'sticker' : 'star',
    text: `猜对啦，是${payload.value.wholeItem.zh}！`,
    emoji: payload.value.wholeItem.emoji,
    starsAdded: reward.starsAdded,
    sticker: reward.newSticker,
  });
  playSfx(opt.sound ?? 'chime');
  if (sparkleTimer) clearTimeout(sparkleTimer);
  sparkleTimer = setTimeout(() => playSfx('sparkle'), 180);
  void playPraise({ text: `猜对啦，原来是${payload.value.wholeItem.zh}！`, silentSfx: true });
}

function reset(): void {
  solved.value = false;
  wrongId.value = null;
  refreshOptions();
  playSfx('soft');
  startGuide();
}
</script>

<template>
  <div class="pa-peek" @pointerdown.capture="showGuide = false">
    <div class="pa-peek__visual">
      <div class="pa-peek__stage" :class="{ 'is-solved': solved }" @click.stop="speakClue">
        <CardImage
          :card-id="solved ? payload.wholeItem.id : card.id"
          :emoji="payload.wholeItem.emoji"
          :alt="card.zh"
        />
        <button v-if="!solved" type="button" class="pa-peek__clue" @click.stop="speakClue">
          {{ payload.partialClue }} 🔊
        </button>
        <div v-else class="pa-peek__answer">是{{ payload.wholeItem.zh }}呀！⭐</div>
      </div>

      <div v-if="shuffledOptions.length > 1 && !solved" class="pa-peek__options">
        <button
          v-for="opt in shuffledOptions"
          :key="opt.id"
          type="button"
          class="pa-peek__opt"
          :class="{ 'is-wrong': wrongId === opt.id }"
          :aria-label="opt.zh"
          @click.stop="choose(opt)"
        >
          <img v-if="optImg(opt)" :src="optImg(opt)" :alt="opt.zh" class="pa-peek__opt-img" />
          <span v-else class="pa-peek__opt-emoji">{{ opt.emoji }}</span>
          <span class="pa-peek__opt-zh">{{ opt.zh }}</span>
        </button>
        <HandGuide :visible="showGuide" mode="tap" placement="center" label="点出躲起来的谁" />
      </div>
    </div>

    <div class="pa-peek__content">
      <button
        type="button"
        class="pa-peek__prompt"
        :class="{ 'is-speaking': highlight === 'zh' }"
        data-part="zh"
      >
        {{ card.zh }}
      </button>
      <div v-if="solved" class="pa-peek__actions">
        <button type="button" class="pa-peek__reset" @click.stop="reset">再猜一次</button>
        <button type="button" class="pa-peek__next" @click.stop="emit('nextCard')">下一关 →</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-peek {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-peek__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(10px, 2.4vh, 20px);
  padding: 10px var(--pa-gutter) 6px;
  position: relative;
}

/* ---------- 谜面图 ---------- */
.pa-peek__stage {
  position: relative;
  width: 100%;
  max-width: min(84vw, 360px);
  flex: 1 1 auto;
  min-height: 0;
  border-radius: var(--pa-r-lg);
  overflow: hidden;
  background: var(--pa-paper);
  box-shadow: var(--pa-shadow-md);
  cursor: pointer;
  transition: transform var(--pa-dur-slow) var(--pa-ease-spring);
}
.pa-peek__stage.is-solved {
  transform: scale(1.03);
  box-shadow:
    var(--pa-shadow-md),
    0 0 0 4px var(--pa-green-soft);
}

/* 提示：贴着图底部的一条小胶囊 */
.pa-peek__clue {
  position: absolute;
  left: 50%;
  bottom: 10px;
  transform: translateX(-50%);
  font-size: var(--pa-fs-fact);
  font-weight: 800;
  color: #fff;
  background: rgba(46, 42, 38, 0.58);
  padding: 8px 16px;
  min-height: 44px;
  border-radius: var(--pa-r-pill);
  backdrop-filter: blur(4px);
  white-space: nowrap;
  max-width: 92%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-peek__answer {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  font-size: var(--pa-fs-quiz);
  font-weight: 900;
  color: #fff;
  background: rgba(63, 155, 95, 0.92);
  padding: 8px 20px;
  border-radius: var(--pa-r-pill);
  box-shadow: 0 6px 18px rgba(63, 155, 95, 0.4);
  white-space: nowrap;
}

/* ---------- 三选一 ---------- */
.pa-peek__options {
  position: relative;
  display: flex;
  gap: clamp(8px, 2.4vw, 16px);
  justify-content: center;
  flex-wrap: wrap;
  flex: 0 0 auto;
}

.pa-peek__opt {
  width: clamp(80px, 23vw, 108px);
  min-height: clamp(80px, 23vw, 108px);
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-md);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 8px 4px;
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
}
.pa-peek__opt:active {
  transform: scale(0.94);
}
.pa-peek__opt.is-wrong {
  animation: paJelly4 0.34s var(--pa-ease-in-out);
}
.pa-peek__opt-img {
  width: 52px;
  height: 52px;
  object-fit: contain;
  border-radius: var(--pa-r-sm);
}

.pa-peek__prompt.is-speaking {
  color: var(--pa-accent-deep);
}

.pa-peek__opt-emoji {
  font-size: clamp(34px, 10vw, 50px);
  line-height: 1;
}
.pa-peek__opt-zh {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-ink-muted);
}

@keyframes paJelly4 {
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

.pa-peek__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-peek__prompt {
  font-size: var(--pa-fs-quiz);
  font-weight: 800;
  color: var(--pa-ink);
  text-align: center;
  min-height: 44px;
  padding: 4px 12px;
}

.pa-peek__actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}

.pa-peek__reset {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 10px 20px;
  border-radius: var(--pa-r-pill);
  min-height: 48px;
}

.pa-peek__next {
  font-size: 16px;
  font-weight: 900;
  color: #fff;
  background: var(--pa-accent);
  padding: 10px 22px;
  border-radius: var(--pa-r-pill);
  box-shadow: var(--pa-shadow-accent);
  min-height: 48px;
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-peek__opt {
    width: clamp(68px, 16vh, 92px);
    min-height: clamp(68px, 16vh, 92px);
  }
  .pa-peek__opt-img {
    width: 38px;
    height: 38px;
  }
  .pa-peek__opt-zh {
    font-size: 14px;
  }
}
</style>
