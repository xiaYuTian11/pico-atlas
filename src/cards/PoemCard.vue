<script setup lang="ts">
/**
 * 古诗 / 童谣卡 —— 全诗 4 句完整呈现 + 逐句高亮 + 「🎯 接一句」轻考验。
 */
import { computed, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { allCards } from '@/content';
import { awardStar, shouldShowPinyin, state, type PoemReadMode } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { audioPoemLine } from '@/content/media';
import { newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import { shuffleArray } from '@/cards/quiz/quizUtils';
import CardImage from './parts/CardImage.vue';

const props = defineProps<{
  card: Card;
  highlight: string | null;
  poemLineIndex?: number | null;
}>();

const emit = defineEmits<{
  replayPoem: [];
  nextCard: [];
  completeCard: [cardId: string];
}>();

const band = computed(() => state.ageBand ?? 'L1');
const lines = computed(() => props.card.lines ?? []);
const pinyinLines = computed(() => (shouldShowPinyin(band.value) ? (props.card.pinyinLines ?? []) : []));
const poemMode = computed(() => state.prefs.poemReadMode ?? 'full');

const quizActive = ref(false);
const quizPromptIdx = ref(0);
const quizSolved = ref(false);
const wrongOpt = ref<string | null>(null);
const quizOptions = ref<Array<{ text: string; isCorrect: boolean }>>([]);

const modes = computed<Array<{ id: PoemReadMode; icon: string; label: string }>>(() => {
  const list: Array<{ id: PoemReadMode; icon: string; label: string }> = [
    { id: 'full', icon: '🎧', label: '听全诗' },
    { id: 'follow', icon: '🎤', label: '跟读' },
  ];
  if (props.card.parentGuide?.explain) {
    list.push({ id: 'explain', icon: '💡', label: '讲诗' });
  }
  return list;
});

function buildPoemQuiz(): void {
  const lns = lines.value;
  if (lns.length < 2) {
    quizOptions.value = [];
    return;
  }
  quizSolved.value = false;
  wrongOpt.value = null;
  // 在第 1 句接第 2 句，或第 3 句接第 4 句之间轮换
  const pIdx = lns.length >= 4 && Math.random() < 0.5 ? 2 : 0;
  quizPromptIdx.value = pIdx;
  const answerText = lns[pIdx + 1]!;

  // 优先从其它诗句里挑干扰句，不够再用本诗不相邻句子
  const otherPoemLines = shuffleArray(
    allCards
      .filter((c) => c.type === 'poem' && c.id !== props.card.id && c.lines?.length)
      .flatMap((c) => c.lines ?? [])
      .filter((t) => t !== answerText && t !== lns[pIdx]),
  );
  const localDistractor = lns.filter((_, i) => i !== pIdx && i !== pIdx + 1);
  const distractors = [...otherPoemLines, ...localDistractor].slice(0, band.value === 'L1' ? 1 : 2);

  quizOptions.value = shuffleArray([
    { text: answerText, isCorrect: true },
    ...distractors.map((t) => ({ text: t, isCorrect: false })),
  ]);
}

function speakPromptLine(): void {
  const idx = quizPromptIdx.value;
  const txt = lines.value[idx] ?? '';
  if (!txt) return;
  const t = newSession();
  void speak({
    url: audioPoemLine(props.card.id, idx + 1),
    text: `${txt} 下一句是什么？`,
    lang: 'zh',
    ticket: t,
    rateKey: 'poem',
  });
}

function enterQuiz(): void {
  quizActive.value = true;
  buildPoemQuiz();
  playSfx('pop');
  speakPromptLine();
}

function setMode(m: PoemReadMode): void {
  quizActive.value = false;
  playSfx('soft');
  state.prefs.poemReadMode = m;
  emit('replayPoem');
}

function pickLineOption(opt: { text: string; isCorrect: boolean }): void {
  if (quizSolved.value) return;
  if (opt.isCorrect) {
    quizSolved.value = true;
    const reward = awardStar(1, props.card.id);
    emit('completeCard', props.card.id);
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text: '接上啦，真棒！',
      emoji: props.card.emoji,
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
    void playPraise({ kind: 'poem' });
  } else {
    wrongOpt.value = opt.text;
    setTimeout(() => {
      if (wrongOpt.value === opt.text) wrongOpt.value = null;
    }, 340);
    void playEncourageRetry('再听一遍上一句，猜猜下面接哪句呀');
  }
}

watch(
  () => props.card.id,
  () => {
    quizActive.value = false;
    quizSolved.value = false;
    wrongOpt.value = null;
  },
);

function lineState(i: number): string {
  if (props.highlight === 'poemLine' && props.poemLineIndex === i) return 'is-speaking';
  if (props.highlight === 'poemLine') return 'is-dimmed';
  return '';
}
</script>

<template>
  <div class="pa-poem">
    <div class="pa-poem__visual">
      <CardImage :card-id="card.id" :emoji="card.emoji" :alt="card.zh" />
    </div>

    <div class="pa-poem__content">
      <div class="pa-poem__modes" role="tablist" aria-label="诵读方式">
        <button
          v-for="m in modes"
          :key="m.id"
          type="button"
          role="tab"
          class="pa-poem__mode-btn"
          :class="{ 'is-active': !quizActive && poemMode === m.id }"
          :aria-selected="!quizActive && poemMode === m.id"
          @click.stop="setMode(m.id)"
        >
          <span>{{ m.icon }}</span>
          <span>{{ m.label }}</span>
        </button>
        <button
          v-if="lines.length >= 2"
          type="button"
          role="tab"
          class="pa-poem__mode-btn"
          :class="{ 'is-active': quizActive }"
          :aria-selected="quizActive"
          @click.stop="enterQuiz"
        >
          <span>🎯</span>
          <span>接一句</span>
        </button>
      </div>

      <button
        type="button"
        class="pa-poem__meta"
        :class="{ 'is-speaking': highlight === 'poemTitle' }"
        data-part="poemTitle"
      >
        {{ card.dynasty && card.author ? `${card.dynasty} · ${card.author}` : '童谣' }}《{{ card.zh }}》
      </button>

      <!-- 接一句挑战 -->
      <div v-if="quizActive" class="pa-poem__quiz">
        <button type="button" class="pa-poem__quiz-q" @click.stop="speakPromptLine">
          <span>{{ lines[quizPromptIdx] }}</span>
          <span class="pa-poem__quiz-blank">{{ quizSolved ? lines[quizPromptIdx + 1] : '______？🔊' }}</span>
        </button>

        <div class="pa-poem__quiz-opts">
          <button
            v-for="opt in quizOptions"
            :key="opt.text"
            type="button"
            class="pa-poem__quiz-opt"
            :class="{
              'is-right': quizSolved && opt.isCorrect,
              'is-wrong': wrongOpt === opt.text,
            }"
            @click.stop="pickLineOption(opt)"
          >
            {{ opt.text }}
          </button>
        </div>

        <div v-if="quizSolved" class="pa-poem__quiz-actions">
          <button type="button" class="pa-poem__quiz-btn" @click.stop="enterQuiz">再接一次</button>
          <button type="button" class="pa-poem__quiz-btn pa-poem__quiz-btn--primary" @click.stop="emit('nextCard')">
            下一关 →
          </button>
        </div>
      </div>

      <div
        v-else-if="poemMode === 'explain' && card.parentGuide?.explain"
        class="pa-poem__explain"
        :class="{ 'is-speaking': highlight === 'poemExplain' }"
      >
        {{ card.parentGuide.explain }}
      </div>

      <div v-else class="pa-poem__lines">
        <button
          v-for="(line, i) in lines"
          :key="i"
          type="button"
          class="pa-poem__line"
          :class="[lineState(i), { 'is-seven': line.length > 6 }]"
          :data-part="`poemLine:${i}`"
          :aria-label="`第 ${i + 1} 句：${line}`"
        >
          <span class="pa-poem__text">{{ line }}</span>
          <span v-if="pinyinLines[i]" class="pa-poem__py">{{ pinyinLines[i] }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-poem {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}

.pa-poem__modes {
  margin-top: 2px;
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  padding: 4px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  flex: 0 0 auto;
}

.pa-poem__mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 6px 12px;
  border-radius: var(--pa-r-pill);
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  min-height: 40px;
  transition: background var(--pa-dur-fast), color var(--pa-dur-fast);
}
.pa-poem__mode-btn.is-active {
  background: var(--pa-accent);
  color: #fff;
}

.pa-poem__explain {
  font-size: var(--pa-fs-sent);
  font-weight: 700;
  line-height: 1.5;
  color: var(--pa-ink);
  text-align: center;
  padding: 10px 14px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-glass);
  max-width: 96%;
  max-height: 34vh;
  overflow-y: auto;
  transition: transform var(--pa-dur-base), color var(--pa-dur-base);
}
.pa-poem__explain.is-speaking {
  color: var(--pa-accent-deep);
  transform: scale(1.02);
}

.pa-poem__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px var(--pa-gutter);
}

.pa-poem__content {
  flex: 0 0 auto;
  padding: 2px var(--pa-gutter) 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  max-height: 64%;
  overflow-y: auto;
}

.pa-poem__lines {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  align-items: center;
}

.pa-poem__line {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  width: 100%;
  min-height: 44px;
  padding: 4px 10px;
  border-radius: var(--pa-r-sm);
  transition:
    color var(--pa-dur-base) var(--pa-ease-out),
    transform var(--pa-dur-base) var(--pa-ease-out),
    opacity var(--pa-dur-base) var(--pa-ease-out);
}

.pa-poem__text {
  font-size: var(--pa-fs-poem);
  font-weight: 800;
  letter-spacing: 3px;
  line-height: 1.25;
  color: var(--pa-ink);
  max-width: 100%;
  text-align: center;
}

.pa-poem__line.is-seven .pa-poem__text {
  font-size: clamp(20px, 5.4vw, 28px);
  letter-spacing: 1px;
}

.pa-poem__py {
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.2px;
  color: var(--pa-ink-muted);
  line-height: 1.15;
}

.pa-poem__line.is-speaking .pa-poem__text {
  color: var(--pa-accent-deep);
  text-shadow: 0 0 20px rgba(245, 144, 74, 0.55);
  transform: scale(1.06);
}

.pa-poem__line.is-dimmed {
  opacity: 0.42;
}

.pa-poem__meta {
  font-size: var(--pa-fs-fact);
  font-weight: 700;
  color: var(--pa-ink-muted);
  letter-spacing: 1px;
  margin-bottom: 2px;
  padding: 4px 12px;
  min-height: 36px;
  border-radius: var(--pa-r-pill);
  transition: color var(--pa-dur-base), transform var(--pa-dur-base);
}
.pa-poem__meta.is-speaking {
  color: var(--pa-accent-deep);
  transform: scale(1.05);
}

/* ---------- 接一句 ---------- */
.pa-poem__quiz {
  width: 100%;
  max-width: 400px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.pa-poem__quiz-q {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 14px;
  border-radius: var(--pa-r-lg);
  background: var(--pa-surface-glass);
  font-size: 18px;
  font-weight: 900;
  color: var(--pa-ink);
  min-height: 52px;
}
.pa-poem__quiz-blank {
  color: var(--pa-accent-deep);
}
.pa-poem__quiz-opts {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pa-poem__quiz-opt {
  width: 100%;
  min-height: 46px;
  padding: 8px 12px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-btn);
  box-shadow: var(--pa-shadow-sm);
  font-size: 17px;
  font-weight: 800;
  color: var(--pa-ink);
  text-align: center;
}
.pa-poem__quiz-opt.is-right {
  background: var(--pa-green-soft);
  box-shadow: 0 0 0 2px var(--pa-green);
  color: var(--pa-green);
}
.pa-poem__quiz-opt.is-wrong {
  animation: paPoemJelly 0.34s var(--pa-ease-in-out);
}
@keyframes paPoemJelly {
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
.pa-poem__quiz-actions {
  display: flex;
  gap: 10px;
}
.pa-poem__quiz-btn {
  min-height: 44px;
  padding: 8px 18px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
  font-size: 15px;
  font-weight: 800;
}
.pa-poem__quiz-btn--primary {
  background: var(--pa-accent);
  color: #fff;
  box-shadow: var(--pa-shadow-accent);
}

@media (max-height: 760px) and (orientation: portrait) {
  .pa-poem__line {
    min-height: 36px;
    padding: 2px 6px;
  }
  .pa-poem__text {
    font-size: clamp(20px, 5.6vw, 26px);
  }
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-poem__content {
    max-height: 100%;
    justify-content: safe center;
    gap: 4px;
  }
  .pa-poem__modes {
    margin-top: 0;
    padding: 2px;
  }
  .pa-poem__mode-btn {
    min-height: 32px;
    padding: 3px 9px;
    font-size: 12px;
  }
  .pa-poem__meta {
    font-size: 14px;
    padding: 2px 8px;
    min-height: 28px;
    margin-bottom: 0;
  }
  .pa-poem__lines {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px 10px;
  }
  .pa-poem__line {
    min-height: 34px;
    padding: 2px 4px;
  }
  .pa-poem__text {
    font-size: clamp(16px, 2.2vw, 22px);
    letter-spacing: 1px;
  }
  .pa-poem__line.is-seven .pa-poem__text {
    font-size: clamp(14px, 1.9vw, 18px);
    letter-spacing: 0.5px;
  }
  .pa-poem__py {
    font-size: 11px;
  }
}
</style>
