<script setup lang="ts">
/**
 * 轻量趣味小考弹窗 —— 给「认东西 / 图形 / 颜色 / 最近看过 / 浏览穿插」补全“学完即考”闭环。
 *
 * 特点：
 *   - 自动读题：「找一找，哪一个是【目标】呀？」（可点喇叭反复听）
 *   - L1 为 2 选 1，L2/L3 为 3 选 1（若题库不足则自动兜底）
 *   - 选项支持图片、颜色大色块、几何 SVG 图形、emoji
 *   - 绝无扣分、打叉或倒计时；答错轻晃+温和鼓励；答对撒花+星星+记掌握
 */
import { computed, onUnmounted, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { allCards } from '@/content';
import { awardStar, state } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { audioUi, audioZh, cardImage } from '@/content/media';
import { alive, newSession, speak, stopAll } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import { shuffleArray } from '@/cards/quiz/quizUtils';
import PaIcon from './PaIcon.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    pool: Card[];
    title?: string;
    questionCount?: number;
    allowSkip?: boolean;
  }>(),
  {
    title: '🎯 考考你：听音找一找',
    questionCount: 3,
    allowSkip: true,
  },
);

const emit = defineEmits<{ close: []; finished: [correctCount: number] }>();

interface QuizRound {
  target: Card;
  options: Card[];
}

const rounds = ref<QuizRound[]>([]);
const roundIndex = ref(0);
const answered = ref(false);
const wrongId = ref<string | null>(null);
const correctCount = ref(0);
const doneAll = ref(false);

let advanceTimer: ReturnType<typeof setTimeout> | null = null;
let wrongTimer: ReturnType<typeof setTimeout> | null = null;

const band = computed(() => state.ageBand ?? 'L1');
const optionLimit = computed(() => (band.value === 'L1' ? 2 : 3));
const currentRound = computed(() => rounds.value[roundIndex.value]);

function clearTimers(): void {
  if (advanceTimer) {
    clearTimeout(advanceTimer);
    advanceTimer = null;
  }
  if (wrongTimer) {
    clearTimeout(wrongTimer);
    wrongTimer = null;
  }
}

function buildRounds(): void {
  const valid = props.pool.filter((c) => !!c.zh);
  if (valid.length === 0) {
    rounds.value = [];
    return;
  }
  const uniqueMap = new Map<string, Card>();
  for (const c of valid) {
    if (!uniqueMap.has(c.id)) uniqueMap.set(c.id, c);
  }
  const unique = [...uniqueMap.values()];
  const count = Math.min(props.questionCount, unique.length);
  const targets = shuffleArray(unique).slice(0, count);

  const fallbackPool = allCards.filter((c) => c.lane === targets[0]!.lane && c.type === targets[0]!.type);

  rounds.value = targets.map((target) => {
    const sameTypePool = unique.filter((c) => c.id !== target.id && c.zh !== target.zh);
    const extraPool = fallbackPool.filter((c) => c.id !== target.id && c.zh !== target.zh && !sameTypePool.some((p) => p.id === c.id));
    const distractorCandidates = [...shuffleArray(sameTypePool), ...shuffleArray(extraPool)];
    const distractors = distractorCandidates.slice(0, Math.max(1, optionLimit.value - 1));
    return {
      target,
      options: shuffleArray([target, ...distractors]),
    };
  });
}

async function speakPrompt(): Promise<void> {
  const q = currentRound.value;
  if (!q) return;
  const t = newSession();
  const prefix = audioUi('quiz_find_prefix');
  if (prefix) {
    const ok = await speak({
      url: prefix,
      text: '找一找，哪一个是',
      lang: 'zh',
      ticket: t,
      rateKey: 'object',
      timeoutMs: 3500,
    });
    if (!ok || !alive(t)) return;
  }
  await speak({
    url: audioZh(q.target.id),
    text: prefix ? q.target.zh : `找一找，哪一个是${q.target.zh}`,
    lang: 'zh',
    ticket: t,
    rateKey: 'object',
    timeoutMs: 4500,
  });
}

function startChallenge(): void {
  clearTimers();
  buildRounds();
  roundIndex.value = 0;
  answered.value = false;
  wrongId.value = null;
  correctCount.value = 0;
  doneAll.value = false;
  if (rounds.value.length > 0) {
    void speakPrompt();
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      startChallenge();
    } else {
      clearTimers();
      stopAll();
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  clearTimers();
});

function pickOption(opt: Card): void {
  const q = currentRound.value;
  if (!q || answered.value || doneAll.value) return;

  if (opt.id !== q.target.id) {
    wrongId.value = opt.id;
    if (wrongTimer) clearTimeout(wrongTimer);
    wrongTimer = setTimeout(() => (wrongId.value = null), 360);
    void playEncourageRetry(`这个是${opt.zh}，我们要找的是${q.target.zh}哦`);
    return;
  }

  answered.value = true;
  correctCount.value++;
  const reward = awardStar(1, q.target.id);
  triggerCelebration({
    kind: reward.newSticker ? 'sticker' : 'star',
    text: `对啦，就是${q.target.zh}！`,
    emoji: q.target.emoji,
    starsAdded: reward.starsAdded,
    sticker: reward.newSticker,
  });
  void playPraise({ text: `对啦，这就是${q.target.zh}！` });

  if (advanceTimer) clearTimeout(advanceTimer);
  advanceTimer = setTimeout(() => {
    if (!props.open) return;
    if (roundIndex.value < rounds.value.length - 1) {
      roundIndex.value++;
      answered.value = false;
      wrongId.value = null;
      void speakPrompt();
    } else {
      doneAll.value = true;
      emit('finished', correctCount.value);
    }
  }, 1150);
}

function closeModal(): void {
  clearTimers();
  stopAll();
  emit('close');
}
</script>

<template>
  <div v-if="open" class="pa-qc" role="dialog" aria-modal="true" :aria-label="title" @click.self="closeModal">
    <div class="pa-qc__card">
      <header class="pa-qc__head">
        <div class="pa-qc__title">{{ title }}</div>
        <button type="button" class="pa-qc__close pa-hit" :aria-label="allowSkip ? '跳过' : '关闭'" @click="closeModal">
          <PaIcon name="close" />
        </button>
      </header>

      <template v-if="!doneAll && currentRound">
        <div class="pa-qc__progress">第 {{ roundIndex + 1 }} / {{ rounds.length }} 题</div>

        <button type="button" class="pa-qc__ask" @click="speakPrompt">
          <span class="pa-qc__ask-icon">🔊</span>
          <span>找一找：<b>{{ currentRound.target.zh }}</b></span>
        </button>

        <div class="pa-qc__opts" :style="{ '--cols': currentRound.options.length }">
          <button
            v-for="opt in currentRound.options"
            :key="opt.id"
            type="button"
            class="pa-qc__opt"
            :class="{
              'is-wrong': wrongId === opt.id,
              'is-right': answered && opt.id === currentRound.target.id,
            }"
            :aria-label="opt.zh"
            @click="pickOption(opt)"
          >
            <div v-if="opt.type === 'color' && opt.colorHex" class="pa-qc__swatch" :style="{ background: opt.colorHex }" />
            <svg v-else-if="opt.type === 'shape'" viewBox="0 0 100 100" class="pa-qc__shape" aria-hidden="true">
              <circle v-if="opt.shape === 'round'" cx="50" cy="50" r="38" fill="#F5904A" />
              <rect v-else-if="opt.shape === 'square'" x="14" y="14" width="72" height="72" rx="10" fill="#4FA88B" />
              <rect v-else-if="opt.shape === 'rectangle'" x="10" y="26" width="80" height="48" rx="10" fill="#8B7BC7" />
              <polygon v-else-if="opt.shape === 'triangle'" points="50,14 86,84 14,84" fill="#5B8FD6" />
              <polygon v-else-if="opt.shape === 'trapezoid'" points="26,22 74,22 90,82 10,82" fill="#E8A33D" />
              <polygon v-else-if="opt.shape === 'diamond'" points="50,12 86,50 50,88 14,50" fill="#A87FD4" />
              <polygon v-else-if="opt.shape === 'pentagon'" points="50,12 86,38 72,84 28,84 14,38" fill="#4FA88B" />
              <ellipse v-else cx="50" cy="50" rx="42" ry="28" fill="#E87D7A" />
            </svg>
            <img v-else-if="cardImage(opt.id)" :src="cardImage(opt.id)" :alt="opt.zh" class="pa-qc__img" />
            <span v-else class="pa-qc__emoji">{{ opt.emoji || '🖼️' }}</span>

            <span v-if="answered && opt.id === currentRound.target.id" class="pa-qc__opt-label">
              {{ opt.zh }} ✓
            </span>
          </button>
        </div>

        <button v-if="allowSkip" type="button" class="pa-qc__skip" @click="closeModal">
          先继续看卡片 →
        </button>
      </template>

      <div v-else class="pa-qc__win">
        <div class="pa-qc__win-trophy">🏆</div>
        <div class="pa-qc__win-title">太棒啦，全部找对！</div>
        <div class="pa-qc__win-sub">本次收获 {{ correctCount }} 颗小星星 ⭐</div>
        <div class="pa-qc__win-actions">
          <button type="button" class="pa-qc__btn" @click="startChallenge">再考一组</button>
          <button type="button" class="pa-qc__btn pa-qc__btn--primary" @click="closeModal">完成返回 ✓</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-qc {
  position: fixed;
  inset: 0;
  z-index: 1180;
  background: rgba(30, 26, 22, 0.56);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.pa-qc__card {
  width: 100%;
  max-width: 440px;
  background: var(--pa-bg-elevated);
  border-radius: var(--pa-r-xl);
  padding: 16px 18px 20px;
  box-shadow: var(--pa-shadow-lg);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.pa-qc__head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.pa-qc__title {
  font-size: 18px;
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-qc__close {
  width: 44px;
  height: 44px;
  padding: 10px;
  color: var(--pa-ink-muted);
}

.pa-qc__progress {
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-pill);
  padding: 3px 12px;
  border-radius: var(--pa-r-pill);
}

.pa-qc__ask {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 50px;
  padding: 8px 20px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent-soft);
  color: var(--pa-ink);
  font-size: 20px;
  font-weight: 800;
  box-shadow: var(--pa-shadow-sm);
}
.pa-qc__ask b {
  color: var(--pa-accent-deep);
  font-weight: 900;
}
.pa-qc__ask-icon {
  font-size: 24px;
}

.pa-qc__opts {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr));
  gap: 12px;
  padding: 4px 0;
}

.pa-qc__opt {
  position: relative;
  min-height: 126px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-md);
  padding: 10px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: transform 0.16s var(--pa-ease-spring), box-shadow 0.2s;
}
.pa-qc__opt:active {
  transform: scale(0.94);
}
.pa-qc__opt.is-right {
  background: var(--pa-green-soft);
  box-shadow: 0 0 0 3px var(--pa-green), var(--pa-shadow-md);
  transform: scale(1.04);
}
.pa-qc__opt.is-wrong {
  animation: paQcJelly 0.34s var(--pa-ease-in-out);
}
@keyframes paQcJelly {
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

.pa-qc__img {
  width: 82px;
  height: 82px;
  object-fit: contain;
  border-radius: var(--pa-r-md);
}

.pa-qc__emoji {
  font-size: 56px;
  line-height: 1;
}

.pa-qc__swatch {
  width: 72px;
  height: 72px;
  border-radius: var(--pa-r-lg);
  box-shadow: var(--pa-shadow-sm);
}

.pa-qc__shape {
  width: 72px;
  height: 72px;
}

.pa-qc__opt-label {
  font-size: 16px;
  font-weight: 900;
  color: var(--pa-green);
}

.pa-qc__skip {
  min-height: 44px;
  padding: 6px 14px;
  font-size: 14px;
  font-weight: 700;
  color: var(--pa-ink-muted);
}

.pa-qc__win {
  padding: 12px 6px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}
.pa-qc__win-trophy {
  font-size: 64px;
  line-height: 1;
}
.pa-qc__win-title {
  font-size: 22px;
  font-weight: 900;
  color: var(--pa-ink);
}
.pa-qc__win-sub {
  font-size: 16px;
  font-weight: 800;
  color: var(--pa-accent-deep);
}
.pa-qc__win-actions {
  display: flex;
  gap: 10px;
  margin-top: 6px;
}
.pa-qc__btn {
  min-height: 48px;
  padding: 10px 20px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-pill);
  color: var(--pa-ink);
  font-size: 16px;
  font-weight: 800;
}
.pa-qc__btn--primary {
  background: var(--pa-accent);
  color: #fff;
  box-shadow: var(--pa-shadow-accent);
}
</style>
