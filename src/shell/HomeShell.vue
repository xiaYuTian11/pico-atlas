<script setup lang="ts">
/**
 * 首页壳 —— 4 张大卡，一屏一事。
 *
 * 孩子不识字，所以每张卡都是「大图标 + 中文 + 一句话」，
 * 整块可点，高度 ≥110px。
 */
import { computed } from 'vue';
import { LANES } from '@/content/sections';
import { getCard, laneCounts } from '@/content';
import { dailyQuestCards } from '@/content/daily';
import { effectiveEyeCare, state } from '@/state/store';
import { cardImage, sectionImage } from '@/content/media';
import type { Card } from '@/content/types';
import PaIcon from '@/ui/PaIcon.vue';
import { playSfx } from '@/audio/engine';

const emit = defineEmits<{
  openLane: [lane: 'look' | 'read' | 'play'];
  openFavorites: [];
  openRecent: [];
  openListen: [];
  openContinue: [];
  openCard: [sectionId: string, cardId: string];
  openGate: [];
}>();

const counts = computed(() => laneCounts());

const favCount = computed(() => state.favorites.length);
const recentCount = computed(() => state.recent.length);
const lastCard = computed(() => {
  const id = state.nav.lastOpenedCardId ?? state.recent[0];
  return id ? getCard(id) : undefined;
});
const questCards = computed(() => dailyQuestCards());
const questDoneIds = computed(() => new Set(state.dailyDone?.ids ?? []));
const questCompletedCount = computed(() => questCards.value.filter((c) => questDoneIds.value.has(c.id)).length);
const eyeCareLabel = computed(() => {
  const mode = effectiveEyeCare();
  if (mode === 'off') return '';
  return mode === 'night' ? '柔暖夜读' : '护眼纸感';
});

function go(lane: 'look' | 'read' | 'play'): void {
  playSfx('pop');
  emit('openLane', lane);
}

function goFav(): void {
  playSfx('pop');
  emit('openFavorites');
}

function goRecent(): void {
  playSfx('pop');
  emit('openRecent');
}

function goListen(): void {
  playSfx('pop');
  emit('openListen');
}

function goContinue(): void {
  playSfx('pop');
  emit('openContinue');
}

function goQuestCard(c: Card): void {
  playSfx('pop');
  emit('openCard', c.section, c.id);
}

function openGate(): void {
  playSfx('soft');
  emit('openGate');
}

/** 分区图标图（有真图用真图） */
function laneImage(lane: string): string | undefined {
  return sectionImage(lane);
}
</script>

<template>
  <div class="pa-home pa-screen">
    <header class="pa-home__top">
      <div class="pa-home__brand">
        小<span>图鉴</span>
        <span v-if="eyeCareLabel" class="pa-home__eye" title="护眼模式已开启">
          <PaIcon name="eye" class="pa-home__eye-icon" />
          {{ eyeCareLabel }}
        </span>
      </div>
      <div class="pa-home__top-actions">
        <button type="button" class="pa-home__listen pa-hit" aria-label="闭眼听一听电台" @click="goListen">
          <PaIcon name="moon" class="pa-home__gate-icon" />
          <span>听一听</span>
        </button>
        <button type="button" class="pa-home__gate pa-hit" aria-label="家长设置" @click="openGate">
          <PaIcon name="lock" class="pa-home__gate-icon" />
          <span>{{ state.ageBand === 'L1' ? '3–4 岁' : state.ageBand === 'L2' ? '4–5 岁' : '5–6 岁' }}</span>
        </button>
      </div>
    </header>

    <div class="pa-home__entries">
      <!-- 今日小探索：4 张有限闭环（无连续打卡压力） -->
      <div v-if="questCards.length" class="pa-home__quest">
        <div class="pa-home__quest-head">
          <span class="pa-home__quest-title">
            <PaIcon name="sparkle" class="pa-home__quest-icon" />
            今日小探索
          </span>
          <span class="pa-home__quest-stars">
            <span
              v-for="(c, idx) in questCards"
              :key="c.id"
              class="pa-home__star"
              :class="{ 'is-lit': questDoneIds.has(c.id) }"
              :aria-label="`第 ${idx + 1} 颗星`"
            >
              ★
            </span>
          </span>
        </div>

        <div class="pa-home__quest-row">
          <button
            v-for="c in questCards"
            :key="c.id"
            type="button"
            class="pa-home__quest-item"
            :class="{ 'is-done': questDoneIds.has(c.id) }"
            @click="goQuestCard(c)"
          >
            <img v-if="cardImage(c.id)" :src="cardImage(c.id)" :alt="c.zh" />
            <span v-else class="pa-home__quest-emoji">{{ c.emoji }}</span>
            <span class="pa-home__quest-zh">{{ c.type === 'story' ? c.title : c.zh }}</span>
          </button>
        </div>

        <div v-if="questCompletedCount >= questCards.length" class="pa-home__quest-done">
          今天看完啦！放下手机去家里找找它们吧 🌟
        </div>
      </div>

      <!-- 接着上次看（有记忆时出现） -->
      <button v-if="lastCard" type="button" class="pa-home__continue" @click="goContinue">
        <span class="pa-home__continue-tag">接着看</span>
        <span class="pa-home__continue-zh">{{ lastCard.type === 'story' && lastCard.title ? lastCard.title : lastCard.zh }}</span>
        <span class="pa-home__continue-go">→</span>
      </button>

      <button
        v-for="lane in LANES"
        :key="lane.id"
        type="button"
        class="pa-home__entry"
        :style="{ background: lane.tint }"
        :aria-label="`${lane.zh}，共 ${counts[lane.id]} 张卡片`"
        :data-lane="lane.id"
        @click="go(lane.id)"
      >
        <span class="pa-home__entry-icon">
          <img v-if="laneImage(lane.id)" :src="laneImage(lane.id)" :alt="lane.zh" />
          <span v-else>{{ lane.icon }}</span>
        </span>
        <span class="pa-home__entry-text">
          <span class="pa-home__entry-zh">{{ lane.zh }}</span>
          <span class="pa-home__entry-desc">{{ lane.desc }}</span>
        </span>
        <span class="pa-home__entry-count">{{ counts[lane.id] }}</span>
      </button>

      <button
        v-if="recentCount >= 3"
        type="button"
        class="pa-home__entry pa-home__entry--recent"
        :aria-label="`最近看过，共 ${recentCount} 张`"
        @click="goRecent"
      >
        <span class="pa-home__entry-icon">
          <PaIcon name="loop" class="pa-home__recent-icon" />
        </span>
        <span class="pa-home__entry-text">
          <span class="pa-home__entry-zh">最近看过</span>
          <span class="pa-home__entry-desc">复习一下刚才看过的</span>
        </span>
        <span class="pa-home__entry-count">{{ recentCount }}</span>
      </button>

      <button
        v-if="favCount > 0"
        type="button"
        class="pa-home__entry pa-home__entry--fav"
        :aria-label="`我的最爱，共 ${favCount} 张`"
        @click="goFav"
      >
        <span class="pa-home__entry-icon">
          <PaIcon name="heart-filled" class="pa-home__fav-icon" />
        </span>
        <span class="pa-home__entry-text">
          <span class="pa-home__entry-zh">我的最爱</span>
          <span class="pa-home__entry-desc">宝宝自己收藏的卡片</span>
        </span>
        <span class="pa-home__entry-count">{{ favCount }}</span>
      </button>
    </div>

    <footer class="pa-home__footer">
      <div class="pa-home__footer-text">一张图 · 一个词 · 一首诗 · 一个好习惯</div>
    </footer>
  </div>
</template>

<style scoped>
.pa-home {
  padding: 10px var(--pa-gutter) 18px;
}

/* ---------- 顶栏 ---------- */
.pa-home__top {
  flex: 0 0 auto;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.pa-home__brand {
  font-size: 21px;
  font-weight: 900;
  letter-spacing: 0.5px;
  color: var(--pa-ink);
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.pa-home__brand span {
  color: var(--pa-accent);
}

.pa-home__brand em {
  font-size: 11px;
  font-weight: 600;
  font-style: normal;
  color: var(--pa-ink-faint);
  letter-spacing: 0.4px;
}

.pa-home__eye {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  font-weight: 800;
  color: var(--pa-green);
  background: var(--pa-green-soft);
  padding: 2px 8px;
  border-radius: var(--pa-r-pill);
}
.pa-home__eye-icon {
  width: 13px;
  height: 13px;
}

.pa-home__top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.pa-home__listen {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-accent-deep);
  background: var(--pa-accent-soft);
  padding: 8px 12px;
  border-radius: var(--pa-r-pill);
  min-height: 44px;
}

/* ---------- 今日小探索 & 接着看 ---------- */
.pa-home__quest {
  flex: 0 0 auto;
  border-radius: var(--pa-r-lg);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pa-home__quest-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.pa-home__quest-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 15px;
  font-weight: 900;
  color: var(--pa-ink);
}
.pa-home__quest-icon {
  width: 16px;
  height: 16px;
  color: var(--pa-accent);
}
.pa-home__quest-stars {
  display: flex;
  gap: 3px;
}
.pa-home__star {
  font-size: 16px;
  color: var(--pa-line-strong);
}
.pa-home__star.is-lit {
  color: var(--pa-accent);
}

.pa-home__quest-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.pa-home__quest-item {
  min-width: 0;
  overflow: hidden;
  border-radius: var(--pa-r-md);
  background: var(--pa-bg);
  padding: 6px 4px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  min-height: 66px;
  position: relative;
}
.pa-home__quest-item.is-done {
  opacity: 0.72;
  box-shadow: inset 0 0 0 2px var(--pa-green);
}
.pa-home__quest-item img {
  width: 34px;
  height: 34px;
  object-fit: contain;
  border-radius: 6px;
}
.pa-home__quest-emoji {
  font-size: 26px;
  line-height: 1.2;
}
.pa-home__quest-zh {
  font-size: 12px;
  font-weight: 800;
  color: var(--pa-ink);
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pa-home__quest-done {
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-green);
  text-align: center;
}

.pa-home__continue {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  min-height: 44px;
}
.pa-home__continue-tag {
  font-size: 12px;
  font-weight: 900;
  color: #fff;
  background: var(--pa-accent);
  padding: 2px 8px;
  border-radius: var(--pa-r-pill);
}
.pa-home__continue-zh {
  flex: 1 1 auto;
  font-size: 15px;
  font-weight: 800;
  color: var(--pa-ink);
  text-align: left;
}
.pa-home__continue-go {
  font-size: 16px;
  font-weight: 900;
  color: var(--pa-accent-deep);
}

.pa-home__gate {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-pill);
  padding: 8px 12px;
  border-radius: var(--pa-r-pill);
  min-height: 44px;
}

.pa-home__gate-icon {
  width: 14px;
  height: 14px;
}

/* ---------- 四张大卡 ---------- */
.pa-home__entries {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  justify-content: safe center;
  overflow-y: auto;
  scrollbar-width: none;
  padding: 2px 0;
}
.pa-home__entries::-webkit-scrollbar {
  display: none;
}

.pa-home__entry {
  flex: 1 1 auto;
  min-height: 84px;
  max-height: 118px;
  border-radius: var(--pa-r-lg);
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 18px;
  box-shadow: var(--pa-shadow-md);
  transition:
    transform var(--pa-dur-fast) var(--pa-ease-out),
    box-shadow var(--pa-dur-base);
  text-align: left;
}
.pa-home__entry:active {
  transform: scale(0.975);
  box-shadow: var(--pa-shadow-sm);
}

.pa-home__entry-icon {
  flex: 0 0 auto;
  width: 52px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 38px;
  line-height: 1;
}

.pa-home__entry-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 4px 10px rgba(120, 90, 60, 0.18));
}

.pa-home__fav-icon {
  width: 38px;
  height: 38px;
  color: var(--pa-red);
}

.pa-home__entry-text {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pa-home__entry-zh {
  font-size: clamp(20px, 5.6vw, 26px);
  font-weight: 900;
  letter-spacing: 1.5px;
  color: var(--pa-ink);
  line-height: 1.2;
}

.pa-home__entry-desc {
  font-size: 13px;
  font-weight: 600;
  color: var(--pa-ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-home__entry-count {
  flex: 0 0 auto;
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-glass);
  padding: 5px 10px;
  border-radius: var(--pa-r-sm);
}

.pa-home__entry--fav {
  background: var(--pa-surface-fav);
  border: 2px dashed var(--pa-border-fav);
}

.pa-home__entry--recent {
  background: var(--pa-surface-recent);
  border: 2px dashed var(--pa-border-recent);
}

.pa-home__recent-icon {
  width: 38px;
  height: 38px;
  color: var(--pa-blue, #5b8fd6);
}

/* ---------- 底注 ---------- */
.pa-home__footer {
  flex: 0 0 auto;
  padding-top: 12px;
  text-align: center;
}

.pa-home__footer-text {
  font-size: 12px;
  font-weight: 600;
  color: var(--pa-ink-faint);
  letter-spacing: 0.5px;
}

/* 横屏：改为两列 */
@media (orientation: landscape) and (min-width: 640px) {
  .pa-home__entries {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    align-content: center;
  }
  .pa-home__entry {
    max-height: none;
  }
}
</style>
