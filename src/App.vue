<script setup lang="ts">
/**
 * 应用根组件 —— 三壳路由 + 全局浮层 + 庆祝/贴纸/复习闯关。
 */
import { onMounted, onUnmounted, ref, computed, watch, onErrorCaptured } from 'vue';
import { App as CapApp } from '@capacitor/app';
import type { AgeBand, Card, Lane } from '@/content/types';
import { cardsOfSection, cardsOfScene, getCard, storyGroup } from '@/content';
import { filterCardsByAge, sectionsForAge } from '@/content/difficulty';
import { dailyQuestCards, englishTreasureCards, ensureTodayQuest } from '@/content/daily';
import {
  initState,
  state,
  awardStar,
  markDailyRewarded,
  setAgeBand,
  startSessionTimer,
  stopSessionTimer,
  ackEyeRest,
  resetSession,
  getSavedSection,
  getSavedCard,
  saveGridState,
  saveSectionCard,
  effectiveEyeCare,
} from '@/state/store';
import { triggerCelebration } from '@/state/runtime';
import { newSession, speak, stopAll, unlockAudio } from '@/audio/engine';
import { playPraise } from '@/audio/praise';
import { audioEyeUi } from '@/content/media';
import AgeScreen from '@/shell/AgeScreen.vue';
import HomeShell from '@/shell/HomeShell.vue';
import AtlasGrid from '@/shell/AtlasGrid.vue';
import StageShell from '@/shell/StageShell.vue';
import ListenShell from '@/shell/ListenShell.vue';
import ParentGate from '@/ui/ParentGate.vue';
import ParentSettings from '@/ui/ParentSettings.vue';
import SleepRitual from '@/ui/SleepRitual.vue';
import EyeRestModal from '@/ui/EyeRestModal.vue';
import PostureToast from '@/ui/PostureToast.vue';
import PaToast from '@/ui/PaToast.vue';
import CelebrationOverlay from '@/ui/CelebrationOverlay.vue';
import StickerBookModal from '@/ui/StickerBookModal.vue';
import QuickChallengeModal from '@/ui/QuickChallengeModal.vue';

type Screen = 'age' | 'home' | 'grid' | 'stage' | 'listen';

const screen = ref<Screen>('home');
const ready = ref(false);

/* 网格上下文 */
const gridLane = ref<Lane>('look');
const gridSection = ref<string | undefined>(undefined);
const gridFocusCardId = ref<string | undefined>(undefined);

/* 舞台上下文 */
const stageCards = ref<Card[]>([]);
const stageIndex = ref(0);
const stageLane = ref<Lane | 'favorites' | 'recent'>('look');
const stageSection = ref<string | undefined>(undefined);
/** 从「今日推荐」或「今日冒险」直接打开的：退出时回首页 */
const stageFromDaily = ref(false);
const currentStageCardId = ref<string | undefined>(undefined);

/* 护眼状态同步到 html[data-eyecare] */
const eyeCareAttr = computed(() => effectiveEyeCare());

/* 浮层 */
const gateOpen = ref(false);
const settingsOpen = ref(false);
const sleepOpen = ref(false);
const eyeRestOpen = ref(false);
const stickerOpen = ref(false);
const recentQuizOpen = ref(false);
const enTreasureOpen = ref(false);
const enTreasurePool = ref<Card[]>([]);
const postureVisible = ref(false);
let postureTimer: ReturnType<typeof setTimeout> | null = null;

const recentCards = computed(() => state.recent.map((id) => getCard(id)).filter((c): c is Card => !!c));

function openEnTreasure(): void {
  enTreasurePool.value = englishTreasureCards(4);
  if (enTreasurePool.value.length === 0) return;
  enTreasureOpen.value = true;
}

function showPostureHint(): void {
  if (!state.prefs.postureReminder) return;
  if (postureTimer) clearTimeout(postureTimer);
  postureVisible.value = true;
  postureTimer = setTimeout(() => {
    postureVisible.value = false;
  }, 2600);
}

/* Toast */
const toastMsg = ref('');
const toastTrigger = ref(0);
function toast(msg: string): void {
  toastMsg.value = msg;
  toastTrigger.value++;
}

let backListener: { remove: () => Promise<void> } | null = null;

/* ---------------- 导航 ---------------- */

function openLane(lane: Lane): void {
  stageFromDaily.value = false;
  gridLane.value = lane;
  const band = state.ageBand ?? 'L1';
  const strict = state.prefs.ageFilterStrict ?? true;
  const secs = sectionsForAge(lane, band, strict, true, {
    showHundredBoardForL2: state.prefs.showHundredBoardForL2,
  });
  const coreSecs = sectionsForAge(lane, band, strict, false, {
    showHundredBoardForL2: state.prefs.showHundredBoardForL2,
  });
  const saved = getSavedSection(lane);
  const cleanSec = saved && saved.startsWith('scene:') ? coreSecs[0]?.id : saved;
  const resolved = secs.find((s) => s.id === cleanSec)?.id ?? coreSecs[0]?.id ?? secs[0]?.id;
  gridSection.value = resolved;
  gridFocusCardId.value = resolved ? getSavedCard(saved ?? resolved) : undefined;
  screen.value = 'grid';
}

function openCard(sectionId: string, cardId: string): void {
  const lane = gridLane.value;
  const target = getCard(cardId);
  const band = state.ageBand ?? 'L1';
  const strict = state.prefs.ageFilterStrict ?? true;
  const rawSectionCards = sectionId.startsWith('scene:')
    ? cardsOfScene(sectionId.slice(6))
    : cardsOfSection(sectionId);
  const filteredSectionCards = filterCardsByAge(rawSectionCards, band, strict, {
    showHundredBoardForL2: state.prefs.showHundredBoardForL2,
  });
  const sectionCards = filteredSectionCards.some((c) => c.id === cardId) ? filteredSectionCards : rawSectionCards;

  if (target?.type === 'story' && target.storyId) {
    stageCards.value = storyGroup(target.storyId);
    stageIndex.value = 0;
  } else {
    stageCards.value = sectionCards;
    stageIndex.value = Math.max(
      0,
      stageCards.value.findIndex((c) => c.id === cardId),
    );
  }
  stageLane.value = lane;
  stageSection.value = sectionId;
  currentStageCardId.value = stageCards.value[stageIndex.value]?.id ?? cardId;
  saveGridState(lane, sectionId, Math.floor(Math.max(0, sectionCards.findIndex((c) => c.id === cardId)) / 6));
  saveSectionCard(sectionId, currentStageCardId.value);
  screen.value = 'stage';
}

function openAdventure(): void {
  const quest = dailyQuestCards();
  if (quest.length === 0) return;
  const doneSet = new Set(state.dailyDone?.ids ?? []);
  const firstPending = quest.findIndex((c) => !doneSet.has(c.id));
  stageFromDaily.value = true;
  stageCards.value = quest;
  stageIndex.value = firstPending >= 0 ? firstPending : 0;
  stageLane.value = quest[stageIndex.value]?.lane ?? 'look';
  stageSection.value = undefined;
  currentStageCardId.value = quest[stageIndex.value]?.id;
  stopAll();
  screen.value = 'stage';
}

function openFavorites(): void {
  stageFromDaily.value = false;
  stageCards.value = state.favorites.map((id) => getCard(id)).filter((c): c is Card => !!c);
  if (stageCards.value.length === 0) {
    toast('还没有收藏的卡片');
    return;
  }
  const savedIdx = state.nav.lastSpecialIndex?.favorites ?? 0;
  stageIndex.value = Math.min(Math.max(0, savedIdx), stageCards.value.length - 1);
  stageLane.value = 'favorites';
  stageSection.value = undefined;
  currentStageCardId.value = stageCards.value[stageIndex.value]?.id;
  screen.value = 'stage';
}

/** 最近看过：按时间倒序复习 */
function openRecent(): void {
  stageFromDaily.value = false;
  stageCards.value = recentCards.value;
  if (stageCards.value.length === 0) {
    toast('还没有看过的卡片');
    return;
  }
  const savedIdx = state.nav.lastSpecialIndex?.recent ?? 0;
  stageIndex.value = Math.min(Math.max(0, savedIdx), stageCards.value.length - 1);
  stageLane.value = 'recent';
  stageSection.value = undefined;
  currentStageCardId.value = stageCards.value[stageIndex.value]?.id;
  screen.value = 'stage';
}

function openRecentQuiz(): void {
  if (recentCards.value.length < 2) {
    toast('先多看几张卡片再来考一考哦');
    return;
  }
  recentQuizOpen.value = true;
}

function backFromGrid(): void {
  stopAll();
  screen.value = 'home';
}

function openNextStory(currentStoryId?: string): void {
  const storyCards = cardsOfSection('stories');
  const storyIds: string[] = [];
  for (const c of storyCards) {
    if (c.storyId && !storyIds.includes(c.storyId)) storyIds.push(c.storyId);
  }
  if (storyIds.length === 0) return;
  const idx = currentStoryId ? storyIds.indexOf(currentStoryId) : -1;
  const nextId = storyIds[(idx + 1) % storyIds.length]!;
  const group = storyGroup(nextId);
  if (group.length === 0) return;
  stopAll();
  stageCards.value = group;
  stageIndex.value = 0;
  stageLane.value = 'read';
  stageSection.value = 'stories';
  currentStageCardId.value = group[0]!.id;
  saveSectionCard('stories', group[0]!.id);
}

function openListen(): void {
  stopAll();
  screen.value = 'listen';
}

function closeListen(): void {
  stopAll();
  screen.value = 'home';
}

function openContinue(): void {
  const id = state.nav.lastOpenedCardId ?? state.recent[0];
  if (!id) return;
  const card = getCard(id);
  if (!card) return;
  gridLane.value = card.lane;
  stageFromDaily.value = true;
  stopAll();
  openCard(card.section, card.id);
}

function openDailyCard(sectionId: string, cardId: string): void {
  settingsOpen.value = false;
  const card = getCard(cardId);
  if (!card) return;
  gridLane.value = card.lane;
  stageFromDaily.value = true;
  stopAll();
  openCard(sectionId, cardId);
}

function backFromStage(activeCardId?: string): void {
  stopAll();
  const focusId = activeCardId ?? currentStageCardId.value;
  if (stageFromDaily.value) {
    stageFromDaily.value = false;
    screen.value = 'home';
    return;
  }
  if (stageLane.value === 'favorites' || stageLane.value === 'recent') {
    screen.value = 'home';
  } else {
    if (stageSection.value && !stageSection.value.startsWith('scene:')) {
      gridSection.value = stageSection.value;
    }
    gridFocusCardId.value = focusId;
    if (stageSection.value && focusId) {
      saveSectionCard(stageSection.value, focusId);
    }
    screen.value = 'grid';
  }
}

/* ---------------- 年龄 ---------------- */

function pickAge(band: AgeBand): void {
  setAgeBand(band);
  ensureTodayQuest(true);
  screen.value = 'home';
}

/* ---------------- 今日探索全达成奖励 ---------------- */

watch(
  () => state.dailyDone.ids.length,
  () => {
    if (!ready.value || state.dailyDone.rewarded) return;
    const quest = dailyQuestCards();
    if (quest.length === 0) return;
    const doneSet = new Set(state.dailyDone.ids);
    const allDone = quest.every((c) => doneSet.has(c.id));
    if (allDone) {
      markDailyRewarded();
      const res = awardStar(3);
      triggerCelebration({
        kind: 'big',
        text: '今日 4 关全部完成！',
        emoji: '🏆',
        starsAdded: res.starsAdded,
        sticker: res.newSticker,
      });
      void playPraise({ kind: 'quest' });
    }
  },
);

watch(
  () => state.ageBand,
  (next, prev) => {
    if (ready.value && next && prev && next !== prev && state.dailyDone.ids.length === 0) {
      ensureTodayQuest(true);
    }
  },
);

/* ---------------- 家长层 ---------------- */

function openGate(): void {
  stopAll();
  gateOpen.value = true;
}

function onGateUnlock(): void {
  gateOpen.value = false;
  settingsOpen.value = true;
}

/* ---------------- 护眼与晚安 ---------------- */

function onReachLimit(): void {
  stopAll();
  eyeRestOpen.value = false;
  sleepOpen.value = true;
}

function onLimitSoon(): void {
  toast('再看两分钟，小动物就要盖被子睡觉啦 🌙');
  const t = newSession();
  void speak({
    url: audioEyeUi('eye_soon'),
    text: '再看一小会儿，小动物就要去睡觉啦。',
    lang: 'zh',
    ticket: t,
    rateKey: 'story',
  });
}

function onRestNeeded(): void {
  if (sleepOpen.value || screen.value === 'listen' || screen.value === 'age') return;
  stopAll();
  eyeRestOpen.value = true;
}

function onEyeRestDone(): void {
  eyeRestOpen.value = false;
  ackEyeRest();
  showPostureHint();
}

function onSleepClose(): void {
  sleepOpen.value = false;
  resetSession();
  screen.value = 'home';
}

/* ---------------- 生命周期 ---------------- */

function onFirstGesture(): void {
  unlockAudio();
  window.removeEventListener('pointerdown', onFirstGesture);
  window.removeEventListener('touchstart', onFirstGesture);
}

watch(
  eyeCareAttr,
  (v) => {
    document.documentElement.setAttribute('data-eyecare', v);
  },
  { immediate: true },
);

onMounted(async () => {
  await initState();
  ensureTodayQuest();
  ready.value = true;
  screen.value = state.ageBand ? 'home' : 'age';
  if (state.ageBand) showPostureHint();

  startSessionTimer({
    onReachLimit,
    onLimitSoon,
    onRestNeeded,
    isListening: () => screen.value === 'listen',
    isPaused: () =>
      gateOpen.value ||
      settingsOpen.value ||
      eyeRestOpen.value ||
      sleepOpen.value ||
      stickerOpen.value ||
      recentQuizOpen.value ||
      screen.value === 'age',
  });

  window.addEventListener('pointerdown', onFirstGesture, { once: true });
  window.addEventListener('touchstart', onFirstGesture, { once: true });

  try {
    backListener = await CapApp.addListener('backButton', () => {
      if (sleepOpen.value || eyeRestOpen.value) return;
      if (settingsOpen.value) {
        settingsOpen.value = false;
        return;
      }
      if (gateOpen.value) {
        gateOpen.value = false;
        return;
      }
      if (stickerOpen.value) {
        stickerOpen.value = false;
        return;
      }
      if (recentQuizOpen.value) {
        recentQuizOpen.value = false;
        return;
      }
      if (screen.value === 'listen') {
        closeListen();
        return;
      }
      if (screen.value === 'stage') {
        backFromStage();
        return;
      }
      if (screen.value === 'grid') {
        backFromGrid();
        return;
      }
      if (screen.value === 'age') return;
      void CapApp.minimizeApp();
    });
  } catch {
    /* 浏览器里没有插件，忽略 */
  }
});

onErrorCaptured((err) => {
  console.error('[pico-atlas] 组件异常', err);
  toast('这一页打不开，换一张试试');
  screen.value = 'home';
  return false;
});

onUnmounted(() => {
  if (postureTimer) clearTimeout(postureTimer);
  stopSessionTimer();
  stopAll();
  void backListener?.remove();
});
</script>

<template>
  <div class="pa-app">
    <template v-if="ready">
      <AgeScreen v-if="screen === 'age'" @pick="pickAge" />

      <HomeShell
        v-else-if="screen === 'home'"
        @open-lane="openLane"
        @open-favorites="openFavorites"
        @open-recent="openRecent"
        @open-recent-quiz="openRecentQuiz"
        @open-listen="openListen"
        @open-continue="openContinue"
        @open-adventure="openAdventure"
        @open-en-treasure="openEnTreasure"
        @open-stickers="stickerOpen = true"
        @open-card="openDailyCard"
        @open-gate="openGate"
      />

      <ListenShell v-else-if="screen === 'listen'" @close="closeListen" />

      <AtlasGrid
        v-else-if="screen === 'grid'"
        :lane="gridLane"
        :initial-section="gridSection"
        :focus-card-id="gridFocusCardId"
        @open-card="openCard"
        @back="backFromGrid"
      />

      <StageShell
        v-else-if="screen === 'stage'"
        :cards="stageCards"
        :start-index="stageIndex"
        :lane="stageLane"
        :section-id="stageSection"
        :return-to-home="stageFromDaily || stageLane === 'favorites' || stageLane === 'recent'"
        @back="backFromStage"
        @next-story="openNextStory"
        @card-change="(id: string) => (currentStageCardId = id)"
        @toast="toast"
      />

      <!-- 护眼薄雾层（pointer-events: none） -->
      <div class="pa-eyecare-veil" :data-eyecare="eyeCareAttr" aria-hidden="true" />

      <!-- 浮层 -->
      <StickerBookModal :open="stickerOpen" @close="stickerOpen = false" />
      <QuickChallengeModal
        :open="recentQuizOpen"
        :pool="recentCards"
        title="🎯 最近看过 · 复习小闯关"
        :question-count="Math.min(4, recentCards.length)"
        @close="recentQuizOpen = false"
      />
      <QuickChallengeModal
        :open="enTreasureOpen"
        :pool="enTreasurePool"
        title="🌍 英文听音寻宝"
        :question-count="Math.min(4, enTreasurePool.length)"
        initial-lang="en"
        @close="enTreasureOpen = false"
      />
      <ParentGate :open="gateOpen" @unlock="onGateUnlock" @close="gateOpen = false" />
      <ParentSettings
        :open="settingsOpen"
        @close="settingsOpen = false"
        @open-card="openDailyCard"
      />
      <EyeRestModal :open="eyeRestOpen" @done="onEyeRestDone" />
      <SleepRitual :open="sleepOpen" @close="onSleepClose" />
      <PostureToast :visible="postureVisible" />
      <CelebrationOverlay />
      <PaToast :message="toastMsg" :trigger="toastTrigger" />
    </template>
  </div>
</template>

<style scoped>
.pa-app {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
</style>
