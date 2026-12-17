<script setup lang="ts">
/**
 * 故事卡 —— 连续叙事，单页一图一句。
 *
 * 终章页（page === pageCount）额外展开：
 *   1. 「四格缩略连环画」胶囊，点击任意格可跳回该页重看；
 *   2. 1 道温暖简单的小问答（L1 2 选 1，L2/L3 3 选 1），答对撒花+星星；
 *   3. 「从头再听」与「下一本故事 →」。
 */
import { computed, ref, watch } from 'vue';
import type { Card } from '@/content/types';
import { awardStar, state } from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { storyGroup } from '@/content';
import { STORY_QUIZZES, type StoryQuizOption } from '@/content/story-quizzes';
import { shuffleArray } from '@/cards/quiz/quizUtils';
import { newSession, playSfx, speak } from '@/audio/engine';
import { playEncourageRetry, playPraise } from '@/audio/praise';
import CardImage from './parts/CardImage.vue';

const props = defineProps<{
  card: Card;
  highlight: string | null;
}>();

const emit = defineEmits<{
  jumpToStoryPage: [page: number];
  nextStory: [];
  completeCard: [cardId: string];
}>();

const band = computed(() => state.ageBand ?? 'L1');
const text = computed(() => props.card.levels?.[band.value]?.text ?? props.card.zh);
const isFinal = computed(() => props.card.page === props.card.pageCount);
const group = computed(() => (props.card.storyId ? storyGroup(props.card.storyId) : []));
const quizDef = computed(() => (props.card.storyId ? STORY_QUIZZES[props.card.storyId] : undefined));

const quizOptions = ref<StoryQuizOption[]>([]);
const quizSolved = ref(false);
const wrongZh = ref<string | null>(null);

function refreshQuiz(): void {
  quizSolved.value = false;
  wrongZh.value = null;
  if (!quizDef.value) {
    quizOptions.value = [];
    return;
  }
  const all = quizDef.value.options;
  const correct = all.find((o) => o.isCorrect);
  const wrongs = shuffleArray(all.filter((o) => !o.isCorrect));
  const picked = band.value === 'L1' && correct ? [correct, ...wrongs.slice(0, 1)] : all;
  quizOptions.value = shuffleArray(picked);
}

watch(
  () => [props.card.id, band.value],
  () => {
    refreshQuiz();
  },
  { immediate: true },
);

function speakQuestion(): void {
  if (!quizDef.value) return;
  playSfx('soft');
  const t = newSession();
  void speak({ url: undefined, text: quizDef.value.question, lang: 'zh', ticket: t, rateKey: 'story' });
}

function chooseQuiz(opt: StoryQuizOption): void {
  if (quizSolved.value) return;
  if (opt.isCorrect) {
    quizSolved.value = true;
    const coverId = group.value[0]?.id ?? props.card.id;
    const reward = awardStar(1, coverId);
    emit('completeCard', coverId);
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text: `答对啦，${opt.zh}！`,
      emoji: opt.emoji,
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
    void playPraise({ text: `太棒啦，记得真清楚，就是${opt.zh}！` });
  } else {
    wrongZh.value = opt.zh;
    setTimeout(() => {
      if (wrongZh.value === opt.zh) wrongZh.value = null;
    }, 340);
    void playEncourageRetry('再想一想故事里发生的事哦');
  }
}
</script>

<template>
  <div class="pa-story">
    <div class="pa-story__badge" :class="{ 'is-speaking': highlight === 'poemTitle' }">
      {{ card.title }} · {{ card.page }} / {{ card.pageCount }}
    </div>

    <div class="pa-story__main">
      <div class="pa-story__visual">
        <CardImage :card-id="card.id" :emoji="card.emoji" :alt="card.zh" />
      </div>

      <div class="pa-story__content">
        <button
          type="button"
          class="pa-story__text"
          :class="{ 'is-speaking': highlight === 'storyText' }"
          data-part="storyText"
        >
          {{ text }}
        </button>

        <!-- 终章：小问答 + 四格画卷 + 再听一遍 / 下一本 -->
        <div v-if="isFinal && group.length" class="pa-story__final">
          <div v-if="quizDef && quizOptions.length" class="pa-story__quiz">
            <button type="button" class="pa-story__quiz-q" @click.stop="speakQuestion">
              <span>{{ quizSolved ? '⭐ 答对啦！' : '🤔 小问答：' }}</span>
              <b>{{ quizDef.question }}</b>
              <span>🔊</span>
            </button>
            <div class="pa-story__quiz-opts">
              <button
                v-for="opt in quizOptions"
                :key="opt.zh"
                type="button"
                class="pa-story__quiz-opt"
                :class="{
                  'is-right': quizSolved && opt.isCorrect,
                  'is-wrong': wrongZh === opt.zh,
                }"
                @click.stop="chooseQuiz(opt)"
              >
                <span class="pa-story__quiz-emoji">{{ opt.emoji }}</span>
                <span class="pa-story__quiz-zh">{{ opt.zh }}</span>
              </button>
            </div>
          </div>

          <div class="pa-story__recap">
            <button
              v-for="p in group"
              :key="p.id"
              type="button"
              class="pa-story__recap-item"
              :aria-label="`回到第 ${p.page} 页`"
              @click.stop="emit('jumpToStoryPage', p.page ?? 1)"
            >
              <CardImage :card-id="p.id" :emoji="p.emoji" :alt="p.zh" size="small" />
              <span class="pa-story__recap-num">{{ p.page }}</span>
            </button>
          </div>

          <div class="pa-story__actions">
            <button
              type="button"
              class="pa-story__action-btn"
              @click.stop="emit('jumpToStoryPage', 1)"
            >
              从头再听
            </button>
            <button
              type="button"
              class="pa-story__action-btn pa-story__action-btn--primary"
              @click.stop="emit('nextStory')"
            >
              下一本故事 →
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-story {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  position: relative;
}

.pa-story__badge {
  flex: 0 0 auto;
  align-self: center;
  margin: 6px 12px 0;
  font-size: var(--pa-fs-badge);
  font-weight: 700;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-glass);
  padding: 4px 12px;
  border-radius: var(--pa-r-pill);
  white-space: nowrap;
  max-width: 92%;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color var(--pa-dur-base), transform var(--pa-dur-base);
}
.pa-story__badge.is-speaking {
  color: var(--pa-accent-deep);
}

.pa-story__main {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.pa-story__visual {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px var(--pa-gutter) 4px;
}

.pa-story__content {
  flex: 0 0 auto;
  max-height: 62%;
  overflow-y: auto;
  padding: 2px var(--pa-gutter) 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.pa-story__text {
  font-size: var(--pa-fs-story);
  font-weight: 800;
  line-height: 1.4;
  letter-spacing: 0.6px;
  text-align: center;
  color: var(--pa-ink);
  max-width: 94%;
  min-height: 46px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    color var(--pa-dur-base) var(--pa-ease-out),
    transform var(--pa-dur-base) var(--pa-ease-out);
}

.pa-story__text.is-speaking {
  color: var(--pa-accent-deep);
  text-shadow: 0 0 18px rgba(245, 144, 74, 0.45);
  transform: scale(1.03);
}

.pa-story__final {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
}

/* ---------- 终章问答 ---------- */
.pa-story__quiz {
  width: 100%;
  max-width: 420px;
  background: var(--pa-surface-glass);
  border-radius: var(--pa-r-lg);
  padding: 8px 10px;
  box-shadow: var(--pa-shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pa-story__quiz-q {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-wrap: wrap;
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink);
  min-height: 36px;
  text-align: center;
}
.pa-story__quiz-q b {
  color: var(--pa-accent-deep);
}

.pa-story__quiz-opts {
  display: flex;
  gap: 8px;
  justify-content: center;
}

.pa-story__quiz-opt {
  flex: 1 1 0;
  min-height: 48px;
  padding: 5px 6px;
  border-radius: var(--pa-r-md);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  transition: transform 0.16s var(--pa-ease-spring);
}
.pa-story__quiz-opt:active {
  transform: scale(0.94);
}
.pa-story__quiz-opt.is-right {
  background: var(--pa-green-soft);
  box-shadow: 0 0 0 2px var(--pa-green);
}
.pa-story__quiz-opt.is-wrong {
  animation: paStoryJelly 0.34s var(--pa-ease-in-out);
}
@keyframes paStoryJelly {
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

.pa-story__quiz-emoji {
  font-size: 20px;
  line-height: 1;
}

.pa-story__quiz-zh {
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink);
}

.pa-story__actions {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}

.pa-story__action-btn {
  min-height: 44px;
  padding: 8px 16px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-btn);
  color: var(--pa-ink);
  font-size: 15px;
  font-weight: 800;
  box-shadow: var(--pa-shadow-sm);
}
.pa-story__action-btn--primary {
  background: var(--pa-accent);
  color: #fff;
  box-shadow: var(--pa-shadow-accent);
}

/* ---------- 终章四格画卷 ---------- */
.pa-story__recap {
  display: flex;
  gap: 8px;
  justify-content: center;
  width: 100%;
}

.pa-story__recap-item {
  position: relative;
  width: 56px;
  height: 56px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-glass);
  box-shadow: var(--pa-shadow-sm);
  overflow: hidden;
  flex: 0 0 56px;
}

.pa-story__recap-num {
  position: absolute;
  right: 3px;
  bottom: 2px;
  font-size: 11px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-glass);
  border-radius: 4px;
  padding: 0 3px;
  line-height: 1.4;
}

@media (max-height: 760px) and (orientation: portrait) {
  .pa-story__recap-item {
    width: 48px;
    height: 48px;
    flex-basis: 48px;
  }
  .pa-story__text {
    font-size: clamp(18px, 5vw, 22px);
    min-height: 40px;
  }
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-story__badge {
    margin: 4px 12px 0;
  }
  .pa-story__main {
    flex-direction: row;
    align-items: center;
  }
  .pa-story__visual {
    flex: 0 0 46%;
    min-width: 0;
    height: 100%;
    padding: 8px 10px;
    overflow: hidden;
  }
  .pa-story__content {
    flex: 1 1 54%;
    max-height: 100%;
    overflow-y: auto;
    justify-content: safe center;
    padding: 6px 14px;
    gap: 6px;
  }
  .pa-story__text {
    font-size: 15px;
    min-height: 0;
    padding: 2px 6px;
  }
  .pa-story__final {
    gap: 6px;
  }
  .pa-story__quiz {
    padding: 6px 10px;
    gap: 6px;
  }
  .pa-story__quiz-opt {
    min-height: 36px;
    padding: 4px 8px;
    font-size: 13px;
  }
  .pa-story__recap-item {
    width: 40px;
    height: 40px;
    flex-basis: 40px;
  }
  .pa-story__action-btn {
    min-height: 36px;
    padding: 5px 12px;
    font-size: 13px;
  }
}
</style>
