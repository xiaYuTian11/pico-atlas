<script setup lang="ts">
/**
 * 舞台壳 —— 卡片流的核心。
 *
 * 修复与升级：
 *   1. autoReadVersion 防竞态：翻页落定前孩子先点卡片时自动作废延迟朗读，不再回头打断；
 *   2. suppressClick 残留修复（320ms 自动复位 + 切卡/卸载清零）；
 *   3. maybeGuide 跳过 number 卡，消除重复两遍引导语；
 *   4. 区分「看过 markSeen」与「完成/掌握 markDailyDone + 颁星鼓励」；
 *   5. 认东西连续浏览每 4 张自动穿插 1 道轻量迷你小考（可跳过）；
 *   6. 移除死代码 showNextHint。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, Lane } from '@/content/types';
import { CARD_RENDERERS, GESTURE_LOCKED_TYPES } from '@/cards';
import {
  state,
  awardStar,
  toggleFavorite,
  markSeen,
  markDailyDone,
  setLastId,
  saveSectionCard,
  isFavorite as isFav,
  type RateKey,
} from '@/state/store';
import {
  playSfx,
  stopAll,
  unlockAudio,
  newSession,
  alive,
  sleep,
  speak,
  preload,
} from '@/audio/engine';
import { playPraise } from '@/audio/praise';
import { engageListen, releaseListen, onStopRequested } from '@/audio/keepawake';
import {
  autoReadVersion,
  reading,
  playerStatus,
  followPromptActive,
  sessionReadRewarded,
  triggerCelebration,
  beginReading,
  endReading,
  waitModeAnnounceIfAny,
} from '@/state/runtime';
import {
  readCard,
  readPart,
  autoReadsOnFlip,
  rateKeyOf,
  TIMING,
  type HighlightTarget,
} from '@/audio/playback';
import {
  audioAlphabet,
  audioAlphabetPhonics,
  audioEn,
  audioGuide,
  audioPoemFull,
  audioSentEn,
  audioStory,
  audioZh,
} from '@/content/media';
import { getSection, storyGroup } from '@/content';
import BottomBar from '@/ui/BottomBar.vue';
import PaIcon from '@/ui/PaIcon.vue';
import ParentDrawer from '@/ui/ParentDrawer.vue';
import QuickChallengeModal from '@/ui/QuickChallengeModal.vue';

const props = defineProps<{
  cards: Card[];
  startIndex: number;
  lane: 'look' | 'read' | 'play' | 'favorites' | 'recent';
  sectionId?: string;
  returnToHome?: boolean;
}>();

const emit = defineEmits<{
  back: [activeCardId?: string];
  nextStory: [storyId?: string];
  cardChange: [cardId: string];
  toast: [msg: string];
}>();

const index = ref(props.startIndex);

const card = computed<Card | undefined>(() => props.cards[index.value]);
const section = computed(() => (props.sectionId ? getSection(props.sectionId) : undefined));
const progressLane: Lane = props.lane === 'favorites' || props.lane === 'recent' ? 'look' : props.lane;
const renderer = computed(() => (card.value ? CARD_RENDERERS[card.value.type] : null));

const highlight = ref<HighlightTarget>(null);
const poemLineIndex = ref<number | null>(null);
const drawerOpen = ref(false);

const canPrev = computed(() => index.value > 0);
const canNext = computed(() => index.value < props.cards.length - 1);
const favNow = computed(() => (card.value ? isFav(card.value.id) : false));
const gestureLocked = computed(
  () => !!card.value && (card.value.gestureLock === true || GESTURE_LOCKED_TYPES.has(card.value.type)),
);
const isStoryFlow = computed(() => card.value?.type === 'story' && props.cards.every((c) => c.type === 'story'));

/* ---------------- 识物连续浏览穿插迷你小考 ---------------- */
const recentViewedLook = ref<Card[]>([]);
const inlineQuizPool = ref<Card[]>([]);
const inlineQuizOpen = ref(false);
const quizzedBatches = new Set<number>();

function recordLookBrowse(c: Card): void {
  if (props.lane !== 'look' || props.returnToHome || props.cards.length < 4 || c.type !== 'object') return;
  if (!recentViewedLook.value.some((x) => x.id === c.id)) {
    recentViewedLook.value = [...recentViewedLook.value, c];
  }
  const n = recentViewedLook.value.length;
  if (state.prefs.autoChallenge && n >= 4 && n % 4 === 0 && !quizzedBatches.has(n)) {
    quizzedBatches.add(n);
    inlineQuizPool.value = recentViewedLook.value.slice(-4);
    stopPlayback();
    inlineQuizOpen.value = true;
  }
}

/* ---------------- 预加载相邻卡音频 ---------------- */

function preloadAdjacent(idx: number): void {
  const urls: Array<string | undefined> = [];
  const band = state.ageBand ?? 'L1';
  for (const pos of [idx, idx + 1]) {
    const c = props.cards[pos];
    if (!c) continue;
    if (c.type === 'poem') {
      urls.push(audioPoemFull(c.id), audioZh(c.id));
    } else if (c.type === 'story') {
      urls.push(audioStory(c.id, band));
    } else if (c.type === 'alphabet' && c.letter) {
      urls.push(audioAlphabetPhonics(c.letter), audioAlphabet(c.letter), audioEn(c.refCardId ?? c.id));
    } else {
      urls.push(audioZh(c.id), audioEn(c.id));
    }
  }
  preload(urls);
}

/* ---------------- 单一播放状态机 ---------------- */

let flipTimer: ReturnType<typeof setTimeout> | null = null;
let muteDoneTimer: ReturnType<typeof setTimeout> | null = null;
let suppressTimer: ReturnType<typeof setTimeout> | null = null;
let manualSeq = 0;
let autoSeq = 0;
let stageAlive = true;
let objLastCardId = '';
let objLastTapAt = 0;
let objTapCount = 0;

const INTERACTIVE_TYPES = new Set([
  'number',
  'alphabet',
  'hundred_board',
  'math_combine',
  'quiz_shadow',
  'quiz_sound',
  'quiz_sort',
  'tracing',
  'part_to_whole',
  'cause_habit',
  'drawing',
]);

function takeOverManual(): void {
  manualSeq++;
}

const hooks = {
  onHighlight(target: HighlightTarget, lineIdx?: number): void {
    highlight.value = target;
    poemLineIndex.value = target === 'poemLine' ? (lineIdx ?? 0) : null;
  },
};

function clearHighlight(): void {
  highlight.value = null;
  poemLineIndex.value = null;
}

const GUIDE_TEXT: Record<RateKey, string> = {
  object: '先看看图，再听我说。',
  poem: '听我读一遍，你也可以跟着读。',
  story: '我们来看一个小故事。',
  number: '点一点，数一数，一起数吧。',
};

async function maybeGuide(c: Card, ticket: number): Promise<void> {
  // 数数卡自身由 readNumberPrompt 播报引导语，避免连播两遍
  if (c.type === 'number') return;
  const key = rateKeyOf(c);
  if (state.prefs.guidedTypes?.includes(key)) return;
  const done = await speak({
    url: audioGuide(key),
    text: GUIDE_TEXT[key],
    lang: 'zh',
    ticket,
    rateKey: key,
    timeoutMs: 6000,
  });
  if (done && alive(ticket) && !state.prefs.guidedTypes?.includes(key)) {
    state.prefs.guidedTypes = [...(state.prefs.guidedTypes ?? []), key];
  }
}

/** 完成一张卡片的学习/阅读并记入今日任务 */
function onCardComplete(completedId: string): void {
  if (!completedId) return;
  markDailyDone(completedId);
}

/** 被动阅读卡完成朗读后，记录完成并在古诗/故事终章给予温柔星星鼓励 */
function handlePassiveReadFinish(c: Card, allowReward: boolean): void {
  if (INTERACTIVE_TYPES.has(c.type)) return;
  if (c.type === 'story') {
    const grp = c.storyId ? storyGroup(c.storyId) : [];
    const coverId = grp[0]?.id ?? c.id;
    const isFinalPage = !c.pageCount || c.page === c.pageCount;
    if (isFinalPage) {
      markDailyDone(coverId);
      if (allowReward && !sessionReadRewarded.has(coverId)) {
        sessionReadRewarded.add(coverId);
        const reward = awardStar(1, coverId);
        triggerCelebration({
          kind: reward.newSticker ? 'sticker' : 'star',
          text: '听完一整本故事啦！',
          emoji: c.emoji,
          starsAdded: reward.starsAdded,
          sticker: reward.newSticker,
        });
        void playPraise({ kind: 'story' });
      }
    }
    return;
  }

  markDailyDone(c.id);
  if (c.type === 'poem' && allowReward && !sessionReadRewarded.has(c.id)) {
    sessionReadRewarded.add(c.id);
    const reward = awardStar(1, c.id);
    triggerCelebration({
      kind: reward.newSticker ? 'sticker' : 'star',
      text: `读完《${c.zh}》啦！`,
      emoji: c.emoji,
      starsAdded: reward.starsAdded,
      sticker: reward.newSticker,
    });
    void playPraise({ kind: 'poem' });
  }
}

/** 原子停止所有播放并复位状态机 */
function stopPlayback(): void {
  if (flipTimer) {
    clearTimeout(flipTimer);
    flipTimer = null;
  }
  if (muteDoneTimer) {
    clearTimeout(muteDoneTimer);
    muteDoneTimer = null;
  }
  autoSeq++;
  takeOverManual();
  stopAll();
  clearHighlight();
  endReading();
}

/** 翻页落定后的自动播放编排 */
function scheduleAutoRead(delayMs: number = TIMING.flipSettleMs): void {
  if (flipTimer) {
    clearTimeout(flipTimer);
    flipTimer = null;
  }
  if (muteDoneTimer) {
    clearTimeout(muteDoneTimer);
    muteDoneTimer = null;
  }
  if (!stageAlive || inlineQuizOpen.value) return;
  if (playerStatus.value === 'cruising' || playerStatus.value === 'story_auto') return;
  const myAuto = ++autoSeq;
  const myVersion = autoReadVersion.value;

  // 静音模式下，看静态图 1.5s 后同样点亮今日探索
  if (state.prefs.playMode === 'quiet_mute' && card.value && !INTERACTIVE_TYPES.has(card.value.type)) {
    const muteTarget = card.value;
    muteDoneTimer = setTimeout(() => {
      muteDoneTimer = null;
      if (stageAlive && myAuto === autoSeq && card.value?.id === muteTarget.id) {
        handlePassiveReadFinish(muteTarget, false);
      }
    }, 1500);
  }

  flipTimer = setTimeout(() => {
    flipTimer = null;
    void (async () => {
      if (!stageAlive || myAuto !== autoSeq || inlineQuizOpen.value) return;
      if (myVersion !== autoReadVersion.value) return;
      await waitModeAnnounceIfAny();
      if (!stageAlive || myAuto !== autoSeq || !card.value || inlineQuizOpen.value) return;
      if (myVersion !== autoReadVersion.value) return;
      const c = card.value;
      const currentMode = state.prefs.playMode;
      if (playerStatus.value === 'cruising' || playerStatus.value === 'story_auto') return;

      const ticket = newSession();
      preloadAdjacent(index.value);

      if (!autoReadsOnFlip(currentMode)) {
        if (currentMode === 'tap_to_read') {
          beginReading('auto');
          await maybeGuide(c, ticket);
          if (stageAlive && alive(ticket)) endReading();
        }
        return;
      }

      if (currentMode === 'single_loop') {
        await runLoop(ticket);
        return;
      }

      if (isStoryFlow.value) {
        await runStoryBook(ticket);
        return;
      }

      beginReading('auto');
      await maybeGuide(c, ticket);
      if (!stageAlive || !alive(ticket)) return;
      const ok = await readCard(c, ticket, hooks);
      if (!stageAlive || !alive(ticket)) return;
      clearHighlight();
      endReading();
      if (ok) {
        if (c.type === 'alphabet') markDailyDone(c.id);
        else handlePassiveReadFinish(c, true);
      }
    })();
  }, delayMs);
}

/** 诗卡内切换模式时立刻重播当前卡 */
function replayCurrentCard(): void {
  stopPlayback();
  scheduleAutoRead(80);
}

/** 单卡循环 */
async function runLoop(ticket: number): Promise<void> {
  beginReading('loop');
  if (card.value) {
    await maybeGuide(card.value, ticket);
    if (!alive(ticket)) return;
  }
  while (alive(ticket) && state.prefs.playMode === 'single_loop') {
    if (!card.value) break;
    const ok = await readCard(card.value, ticket, hooks);
    clearHighlight();
    if (!alive(ticket)) break;
    if (ok && card.value) handlePassiveReadFinish(card.value, false);
    if (!(await sleep(TIMING.loopGapMs, ticket))) break;
  }
  if (alive(ticket)) endReading();
}

/** 整本故事连续翻页朗读 */
async function runStoryBook(ticket: number): Promise<void> {
  beginReading('story_auto');
  if (card.value) {
    await maybeGuide(card.value, ticket);
    if (!alive(ticket)) return;
  }
  while (alive(ticket) && card.value) {
    const c = card.value;
    const ok = await readCard(c, ticket, hooks);
    clearHighlight();
    if (!alive(ticket) || !ok) break;
    handlePassiveReadFinish(c, !canNext.value);

    if (canNext.value && state.prefs.playMode !== 'single_loop') {
      if (!(await sleep(TIMING.storyPageGapMs, ticket))) break;
      if (!stageAlive || !alive(ticket)) break;
      goTo(index.value + 1, { silent: true });
      preloadAdjacent(index.value);
    } else {
      break;
    }
  }
  if (alive(ticket)) endReading();
}

/** 底栏中心主播放键 */
async function togglePlayPrimary(): Promise<void> {
  unlockAudio();
  if (reading.value) {
    stopPlayback();
    return;
  }
  if (!card.value) return;

  const mode = state.prefs.playMode;
  const ticket = newSession();
  preloadAdjacent(index.value);

  if (mode === 'tap_to_read') {
    beginReading('manual');
    const c = card.value;
    const ok = await readCard(c, ticket, hooks);
    if (alive(ticket)) {
      clearHighlight();
      endReading();
      if (ok) handlePassiveReadFinish(c, true);
    }
    return;
  }

  if (mode === 'single_loop') {
    await runLoop(ticket);
    return;
  }

  if (isStoryFlow.value && mode !== 'quiet_mute') {
    await runStoryBook(ticket);
    return;
  }

  beginReading('cruise');
  while (alive(ticket) && playerStatus.value === 'cruising') {
    if (!card.value) break;
    const c = card.value;
    if (mode === 'quiet_mute') {
      if (!(await sleep(TIMING.muteCruiseHoldMs, ticket))) break;
      handlePassiveReadFinish(c, false);
    } else {
      const ok = await readCard(c, ticket, hooks);
      clearHighlight();
      if (!alive(ticket) || !ok) break;
      handlePassiveReadFinish(c, false);
      if (!(await sleep(state.prefs.cruiseHoldMs, ticket))) break;
    }
    if (!alive(ticket)) break;
    if (index.value < props.cards.length - 1) {
      goTo(index.value + 1, { silent: true });
      preloadAdjacent(index.value);
    } else {
      emit('toast', '这一组看完啦 ⭐');
      break;
    }
  }
  if (alive(ticket)) endReading();
}

/* ---------------- 导航 ---------------- */

interface GoOpts {
  silent?: boolean;
}

function clearSuppressClick(): void {
  suppressClick = false;
  if (suppressTimer) {
    clearTimeout(suppressTimer);
    suppressTimer = null;
  }
}

function armSuppressClick(): void {
  clearSuppressClick();
  suppressClick = true;
  suppressTimer = setTimeout(() => {
    suppressClick = false;
    suppressTimer = null;
  }, 320);
}

function goTo(next: number, opts: GoOpts = {}): void {
  if (next < 0 || next >= props.cards.length) return;
  if (!opts.silent) {
    stopPlayback();
    clearSuppressClick();
  } else {
    clearHighlight();
  }
  index.value = next;
  objLastCardId = '';
  objLastTapAt = 0;
  objTapCount = 0;
  const c = props.cards[next];
  if (c) {
    markSeen(progressLane, c.id);
    setLastId(props.lane, c.id, next);
    if (props.sectionId) saveSectionCard(props.sectionId, c.id);
    emit('cardChange', c.id);
    if (!opts.silent) recordLookBrowse(c);
  }
  if (!opts.silent && !inlineQuizOpen.value) scheduleAutoRead();
}

function step(delta: number): void {
  playSfx('pop');
  goTo(index.value + delta);
}

function back(): void {
  clearSuppressClick();
  stopPlayback();
  emit('back', card.value?.id);
}

/* ---------------- 点击卡片 ---------------- */

let lastTapAt = 0;

function onCardTap(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (!target || !card.value) return;

  if (suppressClick) {
    clearSuppressClick();
    return;
  }

  const now = Date.now();
  if (now - lastTapAt < 240) return;
  lastTapAt = now;

  unlockAudio();

  const partEl = target.closest('[data-part]') as HTMLElement | null;
  const part = partEl?.dataset.part;

  if (state.prefs.playMode === 'quiet_mute') {
    playSfx('soft');
    pulse(target);
    if (!INTERACTIVE_TYPES.has(card.value.type)) handlePassiveReadFinish(card.value, false);
    return;
  }

  if (part) {
    const c = card.value;
    stopPlayback();
    takeOverManual();
    const seq = manualSeq;
    if (part.startsWith('poemLine:')) {
      const i = Number(part.split(':')[1]);
      poemLineIndex.value = i;
      highlight.value = 'poemLine';
      beginReading('manual');
      void readPart(c, 'poemLine', i).then(() => {
        if (seq !== manualSeq) return;
        clearHighlight();
        endReading();
        handlePassiveReadFinish(c, false);
      });
      return;
    }
    highlight.value = part as HighlightTarget;
    beginReading('manual');
    void readPart(c, part as HighlightTarget).then((ok) => {
      if (seq !== manualSeq) return;
      clearHighlight();
      endReading();
      if (ok && (part === 'zh' || part === 'storyText')) {
        handlePassiveReadFinish(c, part === 'storyText');
      } else if (ok && c.type === 'alphabet' && (part === 'en' || part === 'sentenceEn' || part === 'sentenceZh')) {
        markDailyDone(c.id);
      }
    });
    pulse(target);
    return;
  }

  if (target.closest('.pa-card-visual') || target.closest('.pa-hero')) {
    const c = card.value;
    stopPlayback();
    takeOverManual();
    const seq = manualSeq;
    const sfx = c.sound ?? 'pop';
    playSfx(sfx);
    pulse(target);

    if (c.type === 'poem' || c.type === 'story') {
      const t = newSession();
      beginReading('manual');
      void readCard(c, t, hooks).then((ok) => {
        if (seq !== manualSeq || !alive(t)) return;
        clearHighlight();
        endReading();
        if (ok) handlePassiveReadFinish(c, true);
      });
    } else if (c.type === 'object') {
      const tapNow = Date.now();
      const isSecondTap = objLastCardId === c.id && tapNow - objLastTapAt < 5500 && objTapCount % 2 === 1;
      objLastCardId = c.id;
      objLastTapAt = tapNow;
      objTapCount = isSecondTap ? objTapCount + 1 : 1;

      const delay = sfx !== 'pop' ? 420 : 80;
      const t = newSession();
      beginReading('manual');
      void (async () => {
        if (!(await sleep(delay, t))) return;
        if (isSecondTap && c.en) {
          // 二击彩蛋：切英文单词 + 自然短句（与 ObjectCard 气泡联动）
          playSfx('sparkle');
          highlight.value = 'en';
          const enOk = await speak({ url: audioEn(c.id), text: c.en, lang: 'en', ticket: t, rateKey: rateKeyOf(c) });
          if (seq !== manualSeq || !alive(t)) return;
          const targetBand = state.ageBand === 'L3' && c.levels?.L3?.sentence_en ? 'L3' : 'L2';
          const sentEn = c.levels?.[targetBand]?.sentence_en ?? c.levels?.L2?.sentence_en;
          if (enOk && sentEn) {
            if (!(await sleep(320, t))) return;
            highlight.value = 'sentenceEn';
            await speak({
              url: audioSentEn(c.id, targetBand),
              text: sentEn,
              lang: 'en',
              ticket: t,
              rateKey: rateKeyOf(c),
            });
          }
          if (seq !== manualSeq || !alive(t)) return;
          clearHighlight();
          endReading();
          handlePassiveReadFinish(c, false);
          return;
        }
        highlight.value = 'zh';
        const ok = await speak({ url: audioZh(c.id), text: c.zh, lang: 'zh', ticket: t, rateKey: rateKeyOf(c) });
        if (seq !== manualSeq || !alive(t)) return;
        clearHighlight();
        endReading();
        if (ok) handlePassiveReadFinish(c, false);
      })();
    }
    return;
  }

  playSfx('soft');
}

function pulse(el: HTMLElement): void {
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.94)' }, { transform: 'scale(1)' }], {
    duration: 200,
    easing: 'cubic-bezier(.34,1.56,.64,1)',
  });
}

/* ---------------- 手势引擎 ---------------- */

const stageEl = ref<HTMLElement | null>(null);
const dragX = ref(0);
let suppressClick = false;

let startX = 0;
let startY = 0;
let startT = 0;
let tracking = false;

const SWIPE_MIN_DX = 35;
const SWIPE_MAX_MS = 650;
const SWIPE_ANGLE_RATIO = 0.8;
const DRAG_DAMP = 0.65;
const PALM_RADIUS = 28;
const EDGE_MARGIN = 12;

function onTouchStart(e: TouchEvent): void {
  onTwoFingerStart(e);
  if (gestureLocked.value) return;
  if (e.touches.length > 1) {
    tracking = false;
    return;
  }
  const t = e.touches[0];
  const anyT = t as Touch & { radiusX?: number; radiusY?: number };
  if ((anyT.radiusX && anyT.radiusX > PALM_RADIUS) || (anyT.radiusY && anyT.radiusY > PALM_RADIUS)) {
    tracking = false;
    return;
  }
  if (t.clientX < EDGE_MARGIN || t.clientX > window.innerWidth - EDGE_MARGIN) {
    tracking = false;
    return;
  }

  tracking = true;
  startX = t.clientX;
  startY = t.clientY;
  startT = Date.now();
  dragX.value = 0;
}

function onTouchMove(e: TouchEvent): void {
  onTwoFingerMove(e);
  if (!tracking || gestureLocked.value) return;
  const t = e.touches[0];
  const dx = t.clientX - startX;
  const dy = t.clientY - startY;
  if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 0.7) {
    dragX.value = dx * DRAG_DAMP;
  }
}

function onTouchEnd(e: TouchEvent): void {
  if (!tracking || gestureLocked.value) return;
  tracking = false;

  const t = e.changedTouches[0];
  const dx = t.clientX - startX;
  const dy = t.clientY - startY;
  const dt = Date.now() - startT;

  const isSwipe =
    Math.abs(dx) >= SWIPE_MIN_DX && Math.abs(dx) > Math.abs(dy) * SWIPE_ANGLE_RATIO && dt < SWIPE_MAX_MS;

  if (isSwipe) {
    stopPlayback();
    playSfx('pop');
    if (dx < 0 && canNext.value) {
      armSuppressClick();
      goTo(index.value + 1);
    } else if (dx > 0 && canPrev.value) {
      armSuppressClick();
      goTo(index.value - 1);
    } else {
      dragX.value = 0;
    }
  } else {
    dragX.value = 0;
  }
}

/* ---------------- 收藏 ---------------- */

function onToggleFav(): void {
  if (!card.value) return;
  const added = toggleFavorite(card.value.id);
  if (added) {
    playSfx('chime');
    emit('toast', '加入我的最爱 ❤️');
  } else {
    playSfx('soft');
    emit('toast', '已从最爱中移除');
  }
}

/* ---------------- 生命周期 ---------------- */

function onVisibility(): void {
  if (document.hidden) {
    if (reading.value) {
      void engageListen();
      return;
    }
    stopPlayback();
  } else {
    void releaseListen();
  }
}

function onKey(e: KeyboardEvent): void {
  if (drawerOpen.value) {
    if (e.key === 'Escape') drawerOpen.value = false;
    return;
  }
  if (inlineQuizOpen.value) {
    if (e.key === 'Escape') inlineQuizOpen.value = false;
    return;
  }
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === ' ') {
    e.preventDefault();
    void togglePlayPrimary();
  }
  if (e.key === 'Escape') back();
}

let twoFingerY = 0;
function onTwoFingerStart(e: TouchEvent): void {
  if (e.touches.length === 2) twoFingerY = e.touches[0].clientY;
}
function onTwoFingerMove(e: TouchEvent): void {
  if (e.touches.length !== 2) return;
  const dy = e.touches[0].clientY - twoFingerY;
  if (dy < -60 && card.value?.parentGuide) {
    drawerOpen.value = true;
    twoFingerY = 99999;
  }
}

let stopSub: { remove: () => void } | null = null;

watch(reading, (r) => {
  if (!r && document.hidden) {
    void releaseListen();
  }
});

onMounted(() => {
  stageAlive = true;
  unlockAudio();
  if (card.value) {
    markSeen(progressLane, card.value.id);
    setLastId(props.lane, card.value.id, index.value);
    if (props.sectionId) saveSectionCard(props.sectionId, card.value.id);
    emit('cardChange', card.value.id);
    if (card.value.type === 'object') recentViewedLook.value = [card.value];
  }
  preloadAdjacent(index.value);
  scheduleAutoRead();
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('keydown', onKey);

  void onStopRequested(() => {
    stopPlayback();
    void releaseListen();
  }).then((sub) => {
    stopSub = sub;
  });
});

onUnmounted(() => {
  stageAlive = false;
  clearSuppressClick();
  stopPlayback();
  document.removeEventListener('visibilitychange', onVisibility);
  document.removeEventListener('keydown', onKey);
  void stopSub?.remove();
});

watch(
  () => props.cards,
  (nextCards) => {
    index.value = Math.min(Math.max(0, props.startIndex), Math.max(0, nextCards.length - 1));
    clearSuppressClick();
    stopPlayback();
    if (card.value) {
      markSeen(progressLane, card.value.id);
      setLastId(props.lane, card.value.id, index.value);
      if (props.sectionId) saveSectionCard(props.sectionId, card.value.id);
      emit('cardChange', card.value.id);
    }
    preloadAdjacent(index.value);
    scheduleAutoRead();
  },
);

watch(
  () => state.prefs.playMode,
  (m) => {
    if (flipTimer) {
      clearTimeout(flipTimer);
      flipTimer = null;
    }
    if (muteDoneTimer) {
      clearTimeout(muteDoneTimer);
      muteDoneTimer = null;
    }
    autoSeq++;
    takeOverManual();
    clearHighlight();
    endReading();
    if (m === 'quiet_mute') return;
    scheduleAutoRead();
  },
);
</script>

<template>
  <div class="pa-stage-screen pa-screen">
    <!-- 顶栏 -->
    <header class="pa-stage__top">
      <button
        type="button"
        class="pa-stage__home pa-hit"
        :aria-label="returnToHome ? '返回首页' : '返回列表'"
        data-back
        @click="back"
      >
        <PaIcon :name="returnToHome ? 'home' : 'back'" />
      </button>

      <div class="pa-stage__progress">
        <div class="pa-stage__bar">
          <span class="pa-stage__bar-fill" :style="{ width: `${((index + 1) / cards.length) * 100}%` }" />
        </div>
        <div class="pa-stage__counter">{{ index + 1 }} / {{ cards.length }}</div>
      </div>

      <button
        v-if="card?.parentGuide"
        type="button"
        class="pa-stage__guide pa-hit"
        aria-label="亲子共读锦囊"
        @click.stop="drawerOpen = true"
      >
        <PaIcon name="bulb" />
      </button>
    </header>

    <!-- 卡片舞台 -->
    <div
      ref="stageEl"
      class="pa-stage__area"
      @touchstart="onTouchStart"
      @touchmove="onTouchMove"
      @touchend="onTouchEnd"
      @click="onCardTap"
    >
      <div
        v-if="card"
        class="pa-stage__card"
        :class="{ 'is-locked': gestureLocked }"
        :style="{
          background: card.palette ?? 'var(--pa-card)',
          transform: `translateX(${dragX}px)`,
          transition: dragX ? 'none' : 'transform 0.22s cubic-bezier(.34,1.56,.64,1)',
        }"
      >
        <!-- 流式卡片头部条 -->
        <div v-if="card.type !== 'story' || followPromptActive" class="pa-stage__card-bar">
          <div v-if="card.type !== 'story'" class="pa-card-badge">
            <span v-if="card.type === 'poem' && card.dynasty && card.author">{{ card.dynasty }} · {{ card.author }}</span>
            <span v-else-if="card.type === 'poem'">童谣 · {{ card.zh }}</span>
            <span v-else-if="card.type === 'drawing'" class="pa-card-badge-lock">✋ 手绘卡片</span>
            <span v-else-if="gestureLocked" class="pa-card-badge-lock">✋ 互动卡片</span>
            <span v-else-if="section?.zh">{{ section.zh }}</span>
          </div>
          <span v-else />

          <Transition name="pa-next-hint">
            <div v-if="followPromptActive" class="pa-follow-chip" role="status">
              <PaIcon name="mic" class="pa-follow-chip__icon" />
              <span>轮到你读啦</span>
            </div>
          </Transition>
        </div>

        <!-- 卡片主体：注册表渲染 -->
        <div class="pa-stage__body">
          <component
            :is="renderer"
            v-if="renderer && card"
            :key="card.id"
            :card="card"
            :highlight="highlight"
            :poem-line-index="poemLineIndex"
            @replay-poem="replayCurrentCard"
            @next-card="step(1)"
            @complete-card="onCardComplete"
            @next-story="() => emit('nextStory', card?.storyId)"
            @jump-to-story-page="
              (p: number) => {
                const target = cards.findIndex((c) => c.storyId === card?.storyId && c.page === p);
                if (target >= 0) goTo(target);
              }
            "
          />
        </div>
      </div>
    </div>

    <!-- 底栏 -->
    <BottomBar
      :can-prev="canPrev"
      :can-next="canNext"
      :is-playing="reading"
      :is-favorite="favNow"
      :index="index"
      :total="cards.length"
      @prev="step(-1)"
      @next="step(1)"
      @toggle-play="togglePlayPrimary"
      @toggle-favorite="onToggleFav"
    />

    <!-- 亲子抽屉 -->
    <ParentDrawer :open="drawerOpen" :card="card ?? null" @close="drawerOpen = false" />

    <!-- 认东西每看 4 张自动穿插的 1 题迷你小考 -->
    <QuickChallengeModal
      :open="inlineQuizOpen"
      :pool="inlineQuizPool"
      title="🌟 小挑战：刚才看过哪个呀？"
      :question-count="1"
      :allow-skip="true"
      @close="inlineQuizOpen = false"
    />
  </div>
</template>

<style scoped>
.pa-stage-screen {
  background: var(--pa-bg);
}

/* ---------- 顶栏 ---------- */
.pa-stage__top {
  flex: 0 0 auto;
  height: var(--pa-topbar-h);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 var(--pa-gutter);
  z-index: 10;
}

.pa-stage__home {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--pa-surface-btn);
  color: var(--pa-ink-muted);
  box-shadow: var(--pa-shadow-sm);
  padding: 11px;
  flex: 0 0 44px;
}

.pa-stage__progress {
  flex: 1 1 auto;
  min-width: 0;
}

.pa-stage__bar {
  height: 6px;
  background: var(--pa-line);
  border-radius: 999px;
  overflow: hidden;
}

.pa-stage__bar-fill {
  display: block;
  height: 100%;
  background: var(--pa-accent);
  border-radius: 999px;
  transition: width var(--pa-dur-slow) var(--pa-ease-out);
}

.pa-stage__counter {
  font-size: 12px;
  font-weight: 800;
  color: var(--pa-ink-faint);
  text-align: right;
  margin-top: 3px;
}

.pa-stage__guide {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--pa-surface-glass);
  color: var(--pa-accent);
  box-shadow: var(--pa-shadow-sm);
  padding: 11px;
  flex: 0 0 44px;
}

/* ---------- 舞台区 ---------- */
.pa-stage__area {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: stretch;
  justify-content: center;
  padding: 4px var(--pa-gutter) 6px;
  position: relative;
  overflow: hidden;
}

.pa-stage__card {
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
  max-height: 100%;
  border-radius: var(--pa-r-xl);
  overflow: hidden;
  box-shadow: var(--pa-shadow-lg);
  display: flex;
  flex-direction: column;
  position: relative;
  will-change: transform;
}

.pa-stage__card.is-locked {
  box-shadow:
    0 0 0 3px var(--pa-accent-soft),
    var(--pa-shadow-lg);
}

.pa-next-hint-enter-active,
.pa-next-hint-leave-active {
  transition:
    opacity 0.2s var(--pa-ease-out),
    transform 0.2s var(--pa-ease-spring);
}
.pa-next-hint-enter-from,
.pa-next-hint-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.pa-stage__card-bar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 0;
  min-height: 36px;
}

.pa-stage__body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  width: 100%;
  overflow: hidden;
}

.pa-follow-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-green);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
  box-shadow: var(--pa-shadow-sm);
  pointer-events: none;
  margin-left: auto;
}
.pa-follow-chip__icon {
  width: 16px;
  height: 16px;
}

.pa-card-badge {
  font-size: 12px;
  font-weight: 700;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-glass);
  padding: 4px 10px;
  border-radius: var(--pa-r-pill);
  white-space: nowrap;
  pointer-events: none;
  max-width: 65%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-card-badge-lock {
  color: var(--pa-accent-deep);
}

/* ---------- 横屏左右分栏 ---------- */
@media (orientation: landscape) and (min-width: 640px) {
  .pa-stage__area {
    padding: 4px var(--pa-gutter) 4px;
  }

  .pa-stage__card-bar {
    padding: 6px 12px 0;
    min-height: 30px;
  }

  .pa-stage__body > :deep(.pa-object),
  .pa-stage__body > :deep(.pa-poem),
  .pa-stage__body > :deep(.pa-shape),
  .pa-stage__body > :deep(.pa-color),
  .pa-stage__body > :deep(.pa-opp),
  .pa-stage__body > :deep(.pa-quiz-shadow),
  .pa-stage__body > :deep(.pa-quiz-sound),
  .pa-stage__body > :deep(.pa-tracing),
  .pa-stage__body > :deep(.pa-peek),
  .pa-stage__body > :deep(.pa-habit),
  .pa-stage__body > :deep(.pa-draw) {
    flex-direction: row;
    align-items: center;
  }

  .pa-stage__body :deep(.pa-object__visual),
  .pa-stage__body :deep(.pa-poem__visual),
  .pa-stage__body :deep(.pa-shape__visual),
  .pa-stage__body :deep(.pa-color__visual),
  .pa-stage__body :deep(.pa-opp__visual),
  .pa-stage__body :deep(.pa-quiz-shadow__visual),
  .pa-stage__body :deep(.pa-quiz-sound__visual),
  .pa-stage__body :deep(.pa-tracing__visual),
  .pa-stage__body :deep(.pa-peek__visual),
  .pa-stage__body :deep(.pa-habit__visual),
  .pa-stage__body :deep(.pa-draw__visual) {
    flex: 0 0 50%;
    min-width: 0;
    height: 100%;
    padding: 8px 10px;
    overflow: hidden;
  }

  .pa-stage__body :deep(.pa-object__content),
  .pa-stage__body :deep(.pa-poem__content),
  .pa-stage__body :deep(.pa-shape__content),
  .pa-stage__body :deep(.pa-color__content),
  .pa-stage__body :deep(.pa-opp__side-panel),
  .pa-stage__body :deep(.pa-quiz-shadow__content),
  .pa-stage__body :deep(.pa-quiz-sound__content),
  .pa-stage__body :deep(.pa-tracing__content),
  .pa-stage__body :deep(.pa-peek__content),
  .pa-stage__body :deep(.pa-habit__content),
  .pa-stage__body :deep(.pa-draw__side) {
    flex: 1 1 50%;
    max-height: 100%;
    overflow-y: auto;
    justify-content: safe center;
    padding: 8px 16px;
  }
}
</style>
