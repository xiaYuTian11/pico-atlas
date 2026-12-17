<script setup lang="ts">
/**
 * 听声辨物 —— 中央大喇叭（带声波扩散），下方随机排列三选一。
 *
 * 修复：
 *   1. 选项真洗牌，消灭所有正确项固定在第 1 格的假考验；
 *   2. 统一 ID + 中文查图，恢复中文 ID 选项的水彩插画；
 *   3. 补全柔和引导 + 星星奖励 + 撒花庆祝 + 「下一关 →」。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, QuizSoundPayload, QuizOption } from '@/content/types';
import { awardStar } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { playSfx } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import HandGuide from '@/ui/HandGuide.vue';
import { resolveQuizOptionImage, shuffleArray } from './quizUtils';

const props = defineProps<{ card: Card; highlight: string | null }>();
const emit = defineEmits<{ nextCard: []; completeCard: [cardId: string] }>();

const payload = computed(() => props.card.quizPayload as QuizSoundPayload);
const solved = ref(false);
const wrongId = ref<string | null>(null);
const correctId = ref<string | null>(null);
const pulsing = ref(false);
const showGuide = ref(false);
const shuffledOptions = ref<QuizOption[]>([]);

let pulseTimer: ReturnType<typeof setTimeout> | null = null;
let wrongTimer: ReturnType<typeof setTimeout> | null = null;
let sparkleTimer: ReturnType<typeof setTimeout> | null = null;
let replayTimer: ReturnType<typeof setTimeout> | null = null;
let guideTimer: ReturnType<typeof setTimeout> | null = null;

function refreshOptions(): void {
  shuffledOptions.value = shuffleArray(payload.value.options);
}

function clearTimers(): void {
  if (pulseTimer) {
    clearTimeout(pulseTimer);
    pulseTimer = null;
  }
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
  if (sparkleTimer) {
    clearTimeout(sparkleTimer);
    sparkleTimer = null;
  }
  if (replayTimer) {
    clearTimeout(replayTimer);
    replayTimer = null;
  }
  if (guideTimer) {
    clearTimeout(guideTimer);
    guideTimer = null;
  }
}

function armGuide(): void {
  if (guideTimer) clearTimeout(guideTimer);
  showGuide.value = false;
  guideTimer = setTimeout(() => {
    if (!solved.value) showGuide.value = true;
  }, 3400);
}

function optionImage(opt: QuizOption): string | undefined {
  return resolveQuizOptionImage(opt.id, opt.zh);
}

function playCue(): void {
  showGuide.value = false;
  pulsing.value = true;
  if (pulseTimer) clearTimeout(pulseTimer);
  pulseTimer = setTimeout(() => (pulsing.value = false), 900);
  playSfx(payload.value.soundCue);
}

onMounted(() => {
  refreshOptions();
  armGuide();
});
onUnmounted(clearTimers);

watch(
  () => props.card.id,
  () => {
    clearTimers();
    solved.value = false;
    correctId.value = null;
    wrongId.value = null;
    pulsing.value = false;
    refreshOptions();
    armGuide();
  },
);

function choose(opt: QuizOption): void {
  showGuide.value = false;
  if (solved.value) return;
  if (opt.isCorrect) {
    solved.value = true;
    correctId.value = opt.id;
    const reward = awardStar(1, props.card.id);
    emit('completeCard', props.card.id);
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text: `听出来啦，是${opt.zh}！`,
      emoji: opt.emoji,
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
    playSfx('chime');
    if (sparkleTimer) clearTimeout(sparkleTimer);
    sparkleTimer = setTimeout(() => playSfx('sparkle'), 180);
    void playPraise({ text: `对啦，这就是${opt.zh}的声音！`, silentSfx: true });
  } else {
    wrongId.value = opt.id;
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = setTimeout(() => (wrongId.value = null), 340);
    void playEncourageRetry(`不是${opt.zh}哦，再点一次喇叭听一听`);
  }
}

function replay(): void {
  solved.value = false;
  correctId.value = null;
  wrongId.value = null;
  refreshOptions();
  playSfx('soft');
  if (replayTimer) clearTimeout(replayTimer);
  replayTimer = setTimeout(playCue, 240);
  armGuide();
}
</script>

<template>
  <div class="pa-quiz-sound" @pointerdown.capture="showGuide = false">
    <div class="pa-quiz-sound__visual">
      <button
        type="button"
        class="pa-quiz-sound__speaker"
        :class="{ 'is-pulsing': pulsing }"
        aria-label="点一下听声音"
        @click.stop="playCue"
      >
        <span class="pa-quiz-sound__icon">🔊</span>
        <span class="pa-quiz-sound__ring" aria-hidden="true" />
      </button>

      <div v-if="payload.soundLabel" class="pa-quiz-sound__label">
        {{ payload.soundLabel }}
      </div>
      <div class="pa-quiz-sound__hint">点上面的大喇叭，听声音选一选</div>

      <div class="pa-quiz-sound__options">
        <button
          v-for="opt in shuffledOptions"
          :key="opt.id"
          type="button"
          class="pa-quiz-sound__opt"
          :class="{ 'is-correct': correctId === opt.id, 'is-wrong': wrongId === opt.id }"
          :aria-label="opt.zh"
          @click.stop="choose(opt)"
        >
          <img v-if="optionImage(opt)" :src="optionImage(opt)" :alt="opt.zh" class="pa-quiz-sound__opt-img" />
          <span v-else class="pa-quiz-sound__opt-emoji">{{ opt.emoji }}</span>
          <span class="pa-quiz-sound__opt-zh">{{ opt.zh }}</span>
        </button>
        <HandGuide :visible="showGuide" mode="tap" placement="center" label="点出谁的声音" />
      </div>
    </div>

    <div class="pa-quiz-sound__content">
      <button
        type="button"
        class="pa-quiz-sound__prompt"
        :class="{ 'is-speaking': highlight === 'zh' }"
        data-part="zh"
      >
        {{ solved ? '真棒，听出来啦！⭐' : card.zh }}
      </button>
      <div v-if="solved" class="pa-quiz-sound__actions">
        <button type="button" class="pa-quiz-sound__replay" @click.stop="replay">再玩一次</button>
        <button type="button" class="pa-quiz-sound__next" @click.stop="emit('nextCard')">下一关 →</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-quiz-sound {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.pa-quiz-sound__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 2vh, 16px);
  padding: 10px var(--pa-gutter);
}

/* ---------- 喇叭 ---------- */
.pa-quiz-sound__speaker {
  position: relative;
  width: clamp(84px, 24vw, 118px);
  height: clamp(84px, 24vw, 118px);
  border-radius: 50%;
  background: var(--pa-accent);
  box-shadow: var(--pa-shadow-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--pa-dur-fast) var(--pa-ease-spring);
}
.pa-quiz-sound__speaker:active {
  transform: scale(0.9);
}

.pa-quiz-sound__icon {
  font-size: clamp(38px, 11vw, 52px);
  line-height: 1;
}

.pa-quiz-sound__ring {
  position: absolute;
  inset: -6px;
  border-radius: 50%;
  border: 3px solid var(--pa-accent);
  opacity: 0;
  pointer-events: none;
}

.pa-quiz-sound__speaker.is-pulsing .pa-quiz-sound__ring {
  animation: paSoundRing 0.9s var(--pa-ease-out) forwards;
}

@keyframes paSoundRing {
  0% {
    opacity: 0.85;
    transform: scale(1);
  }
  100% {
    opacity: 0;
    transform: scale(1.55);
  }
}

.pa-quiz-sound__label {
  font-size: var(--pa-fs-quiz);
  font-weight: 800;
  color: var(--pa-ink);
  letter-spacing: 1px;
}

.pa-quiz-sound__hint {
  font-size: 16px;
  font-weight: 700;
  color: var(--pa-ink-muted);
}

/* ---------- 三选一 ---------- */
.pa-quiz-sound__options {
  position: relative;
  display: flex;
  gap: clamp(10px, 3vw, 18px);
  justify-content: center;
  flex-wrap: wrap;
}

.pa-quiz-sound__opt {
  width: clamp(82px, 24vw, 108px);
  min-height: clamp(84px, 24vw, 108px);
  padding: 6px 4px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-md);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  transition:
    transform var(--pa-dur-fast) var(--pa-ease-spring),
    background var(--pa-dur-base);
}

.pa-quiz-sound__opt-img {
  width: 52px;
  height: 52px;
  object-fit: contain;
  border-radius: var(--pa-r-sm);
}

.pa-quiz-sound__opt-emoji {
  font-size: clamp(32px, 9vw, 44px);
  line-height: 1;
}

.pa-quiz-sound__opt-zh {
  font-size: 15px;
  font-weight: 800;
  color: var(--pa-ink-muted);
}

.pa-quiz-sound__prompt.is-speaking {
  color: var(--pa-accent-deep);
}

.pa-quiz-sound__opt.is-wrong {
  animation: paJelly2 0.34s var(--pa-ease-in-out);
}
.pa-quiz-sound__opt.is-correct {
  background: var(--pa-green-soft);
  box-shadow: 0 0 24px rgba(63, 155, 95, 0.45);
  transform: scale(1.08);
}

@keyframes paJelly2 {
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

.pa-quiz-sound__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.pa-quiz-sound__prompt {
  font-size: var(--pa-fs-quiz);
  font-weight: 800;
  color: var(--pa-ink);
  text-align: center;
  min-height: 44px;
  padding: 4px 12px;
}

.pa-quiz-sound__actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}

.pa-quiz-sound__replay {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 10px 20px;
  border-radius: var(--pa-r-pill);
  min-height: 48px;
}

.pa-quiz-sound__next {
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
  .pa-quiz-sound__speaker {
    width: clamp(64px, 16vh, 92px);
    height: clamp(64px, 16vh, 92px);
  }
  .pa-quiz-sound__opt {
    width: clamp(68px, 17vh, 90px);
    min-height: clamp(68px, 17vh, 90px);
  }
  .pa-quiz-sound__opt-img {
    width: 38px;
    height: 38px;
  }
  .pa-quiz-sound__opt-zh {
    font-size: 13px;
  }
}
</style>
