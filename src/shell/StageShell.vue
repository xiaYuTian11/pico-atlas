<script setup lang="ts">
/**
 * 舞台壳 —— 卡片流的核心。
 *
 * 职责：
 *   1. 渲染卡片（通过注册表，无 if-else）
 *   2. 手势（弧形低门槛滑动 + 掌压过滤 + 滑动后抑制 click）
 *   3. 五种播放模式的编排
 *   4. 强打断（翻页/返回/暂停/切模式/切后台）
 *   5. 收藏、亲子抽屉入口
 *
 * 横屏时自动变成左右分栏（左图右文）。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, Lane } from '@/content/types';
import { CARD_RENDERERS, GESTURE_LOCKED_TYPES } from '@/cards';
import {
  state,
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
import { engageListen, releaseListen, onStopRequested } from '@/audio/keepawake';
import {
  reading,
  playerStatus,
  followPromptActive,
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
import { audioGuide, audioPoemFull, audioStory, audioZh, audioEn } from '@/content/media';
import { getSection } from '@/content';
import BottomBar from '@/ui/BottomBar.vue';
import PaIcon from '@/ui/PaIcon.vue';
import ParentDrawer from '@/ui/ParentDrawer.vue';

const props = defineProps<{
  cards: Card[];
  startIndex: number;
  lane: 'look' | 'read' | 'play' | 'favorites' | 'recent';
  /** 从哪个分区进来（用于返回） */
  sectionId?: string;
  /** true = 返回首页；false = 返回分类网格 */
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
/** 收藏/最近看过 不属于任何 lane，进度记到 look */
const progressLane: Lane = props.lane === 'favorites' || props.lane === 'recent' ? 'look' : props.lane;
const renderer = computed(() => (card.value ? CARD_RENDERERS[card.value.type] : null));

const highlight = ref<HighlightTarget>(null);
const poemLineIndex = ref<number | null>(null);
const drawerOpen = ref(false);
const showNextHint = ref(false);

const canPrev = computed(() => index.value > 0);
const canNext = computed(() => index.value < props.cards.length - 1);
const favNow = computed(() => (card.value ? isFav(card.value.id) : false));
const gestureLocked = computed(
  () => !!card.value && (card.value.gestureLock === true || GESTURE_LOCKED_TYPES.has(card.value.type)),
);
const isStoryFlow = computed(() => card.value?.type === 'story' && props.cards.every((c) => c.type === 'story'));

/* ---------------- 预加载相邻卡音频（消灭切页切句断层） ---------------- */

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
    } else {
      urls.push(audioZh(c.id), audioEn(c.id));
    }
  }
  preload(urls);
}

/* ---------------- 单一播放状态机（无重入冲突、无裸定时器） ---------------- */

let flipTimer: ReturnType<typeof setTimeout> | null = null;
let manualSeq = 0;
let autoSeq = 0;
let stageAlive = true;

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

/** 原子停止所有播放并复位状态机 */
function stopPlayback(): void {
  if (flipTimer) {
    clearTimeout(flipTimer);
    flipTimer = null;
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
  if (!stageAlive) return;
  if (playerStatus.value === 'cruising' || playerStatus.value === 'story_auto') return;
  const myAuto = ++autoSeq;

  flipTimer = setTimeout(() => {
    flipTimer = null;
    void (async () => {
      if (!stageAlive || myAuto !== autoSeq) return;
      // 若正在播切换模式确认语，耐心等它说完再接管，不再自杀掐断！
      await waitModeAnnounceIfAny();
      if (!stageAlive || myAuto !== autoSeq || !card.value) return;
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

      // 整本故事：翻页即读模式下自动连播本故事后续页直到终章！
      if (isStoryFlow.value) {
        await runStoryBook(ticket);
        return;
      }

      beginReading('auto');
      await maybeGuide(c, ticket);
      if (!stageAlive || !alive(ticket)) return;
      await readCard(c, ticket, hooks);
      if (!stageAlive || !alive(ticket)) return;
      clearHighlight();
      endReading();
    })();
  }, delayMs);
}

/** 诗卡内切换「整首 / 跟读 / 讲诗」时立刻重播当前卡，绝不和上一条撞车 */
function replayCurrentCard(): void {
  stopPlayback();
  scheduleAutoRead(80);
}

/** 单卡循环：仅通过会话安全的 sleep 循环，无裸定时器 */
async function runLoop(ticket: number): Promise<void> {
  beginReading('loop');
  if (card.value) {
    await maybeGuide(card.value, ticket);
    if (!alive(ticket)) return;
  }
  while (alive(ticket) && state.prefs.playMode === 'single_loop') {
    if (!card.value) break;
    await readCard(card.value, ticket, hooks);
    clearHighlight();
    if (!alive(ticket)) break;
    if (!(await sleep(TIMING.loopGapMs, ticket))) break;
  }
  if (alive(ticket)) endReading();
}

/** 整本故事连续翻页朗读（到终章自然停住并提示互动问题） */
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

/** 底栏中心主播放键：根据当前模式与运行态执行最直觉的动作 */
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

  // 点读模式下点主 ▶：只完整读一遍当前页（不把页面自动翻走）
  if (mode === 'tap_to_read') {
    beginReading('manual');
    await readCard(card.value, ticket, hooks);
    if (alive(ticket)) {
      clearHighlight();
      endReading();
    }
    return;
  }

  // 单页循环模式下点主 ▶：恢复循环朗读这一页
  if (mode === 'single_loop') {
    await runLoop(ticket);
    return;
  }

  // 翻页即读下的故事卡：从当前页连读完本故事
  if (isStoryFlow.value && mode !== 'quiet_mute') {
    await runStoryBook(ticket);
    return;
  }

  // 其他情况：自动巡航（或静音自动翻页看图）
  beginReading('cruise');
  while (alive(ticket) && playerStatus.value === 'cruising') {
    if (!card.value) break;
    if (mode === 'quiet_mute') {
      if (!(await sleep(TIMING.muteCruiseHoldMs, ticket))) break;
    } else {
      const ok = await readCard(card.value, ticket, hooks);
      clearHighlight();
      if (!alive(ticket) || !ok) break;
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

function goTo(next: number, opts: GoOpts = {}): void {
  if (next < 0 || next >= props.cards.length) return;
  showNextHint.value = false;
  if (!opts.silent) {
    stopPlayback();
  } else {
    clearHighlight();
  }
  index.value = next;
  const c = props.cards[next];
  if (c) {
    markSeen(progressLane, c.id);
    markDailyDone(c.id);
    setLastId(props.lane, c.id, next);
    if (props.sectionId) saveSectionCard(props.sectionId, c.id);
    emit('cardChange', c.id);
  }
  if (!opts.silent) scheduleAutoRead();
}

function step(delta: number): void {
  playSfx('pop');
  showNextHint.value = false;
  goTo(index.value + delta);
}

function back(): void {
  stopPlayback();
  emit('back', card.value?.id);
}

/* ---------------- 点击卡片 ---------------- */

let lastTapAt = 0;

function onCardTap(e: MouseEvent): void {
  const target = e.target as HTMLElement | null;
  if (!target || !card.value) return;

  // 滑动刚结束时抑制 click（避免"翻完就乱响"）
  if (suppressClick) {
    suppressClick = false;
    return;
  }

  // 节流：狂点场景 260ms 最小间隔
  const now = Date.now();
  if (now - lastTapAt < 260) return;
  lastTapAt = now;

  unlockAudio();

  const partEl = target.closest('[data-part]') as HTMLElement | null;
  const part = partEl?.dataset.part;

  // 静音态：只给视觉反馈，绝不静默
  if (state.prefs.playMode === 'quiet_mute') {
    playSfx('soft');
    pulse(target);
    return;
  }

  if (part) {
    stopPlayback();
    takeOverManual();
    const seq = manualSeq;
    if (part.startsWith('poemLine:')) {
      const i = Number(part.split(':')[1]);
      poemLineIndex.value = i;
      highlight.value = 'poemLine';
      beginReading('manual');
      void readPart(card.value!, 'poemLine', i).then(() => {
        if (seq !== manualSeq) return;
        clearHighlight();
        endReading();
      });
      return;
    }
    highlight.value = part as HighlightTarget;
    beginReading('manual');
    void readPart(card.value!, part as HighlightTarget).then(() => {
      if (seq !== manualSeq) return;
      clearHighlight();
      endReading();
    });
    pulse(target);
    return;
  }

  // 点主图：若非 pop 拟声则先播拟声，并读中文词（古诗/故事点图则重读整首/本页正文）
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
      void readCard(c, t, hooks).then(() => {
        if (seq !== manualSeq || !alive(t)) return;
        clearHighlight();
        endReading();
      });
    } else if (c.type === 'object') {
      const delay = sfx !== 'pop' ? 420 : 80;
      const t = newSession();
      beginReading('manual');
      void (async () => {
        if (!(await sleep(delay, t))) return;
        highlight.value = 'zh';
        await speak({ url: audioZh(c.id), text: c.zh, lang: 'zh', ticket: t, rateKey: rateKeyOf(c) });
        if (seq !== manualSeq || !alive(t)) return;
        clearHighlight();
        endReading();
      })();
    }
    return;
  }

  // 点空白：轻反馈，不沉默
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
  // 掌压过滤：触点半径过大
  const anyT = t as Touch & { radiusX?: number; radiusY?: number };
  if ((anyT.radiusX && anyT.radiusX > PALM_RADIUS) || (anyT.radiusY && anyT.radiusY > PALM_RADIUS)) {
    tracking = false;
    return;
  }
  // 贴边握持过滤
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
    suppressClick = true;
    stopPlayback();
    playSfx('pop');
    if (dx < 0 && canNext.value) goTo(index.value + 1);
    else if (dx > 0 && canPrev.value) goTo(index.value - 1);
    else dragX.value = 0;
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
    // 取消收藏用"消解音"，不是 pop（语义要对）
    playSfx('soft');
    emit('toast', '已从最爱中移除');
  }
}

/* ---------------- 生命周期 ---------------- */

function onVisibility(): void {
  if (document.hidden) {
    // 息屏时正在读 → 进入听书态：唤醒锁让 WebView 计时器与音频继续跑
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
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === ' ') {
    e.preventDefault();
    void togglePlayPrimary();
  }
  if (e.key === 'Escape') back();
}

/** 双指上滑打开亲子抽屉（家长用） */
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

// 息屏态下，如果播放完毕，自动释放前台服务和 WakeLock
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
    markDailyDone(card.value.id);
    setLastId(props.lane, card.value.id, index.value);
    if (props.sectionId) saveSectionCard(props.sectionId, card.value.id);
    emit('cardChange', card.value.id);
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
  stopPlayback();
  document.removeEventListener('visibilitychange', onVisibility);
  document.removeEventListener('keydown', onKey);
  void stopSub?.remove();
});

watch(
  () => props.cards,
  (nextCards) => {
    index.value = Math.min(Math.max(0, props.startIndex), Math.max(0, nextCards.length - 1));
    stopPlayback();
    if (card.value) {
      markSeen(progressLane, card.value.id);
      markDailyDone(card.value.id);
      setLastId(props.lane, card.value.id, index.value);
      if (props.sectionId) saveSectionCard(props.sectionId, card.value.id);
      emit('cardChange', card.value.id);
    }
    preloadAdjacent(index.value);
    scheduleAutoRead();
  },
);

/* 模式切换后协调执行：先清空待触发流程，等模式确认音播完再启动新模式 */
watch(
  () => state.prefs.playMode,
  (m) => {
    if (flipTimer) {
      clearTimeout(flipTimer);
      flipTimer = null;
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
        :class="{ 'is-locked': gestureLocked, 'has-next': showNextHint }"
        :style="{
          background: card.palette ?? 'var(--pa-card)',
          transform: `translateX(${dragX}px)`,
          transition: dragX ? 'none' : 'transform 0.22s cubic-bezier(.34,1.56,.64,1)',
        }"
      >
        <!-- 流式卡片头部条：角标 + 跟读提示，正常占流绝不悬浮遮挡插画/文字 -->
        <div v-if="card.type !== 'story' || followPromptActive" class="pa-stage__card-bar">
          <div v-if="card.type !== 'story'" class="pa-card-badge">
            <span v-if="card.type === 'poem' && card.dynasty && card.author">{{ card.dynasty }} · {{ card.author }}</span>
            <span v-else-if="card.type === 'poem'">童谣 · {{ card.zh }}</span>
            <span v-else-if="card.gestureLock" class="pa-card-badge-lock">✋ 手绘卡片</span>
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
            @next-story="() => emit('nextStory', card?.storyId)"
            @jump-to-story-page="
              (p: number) => {
                const target = cards.findIndex((c) => c.storyId === card?.storyId && c.page === p);
                if (target >= 0) goTo(target);
              }
            "
          />
        </div>
        <!-- 故事翻页提示 -->
        <Transition name="pa-next-hint">
          <button v-if="showNextHint" type="button" class="pa-stage__next pa-hit" @click.stop="step(1)">
            下一页 →
          </button>
        </Transition>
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
  /* 上下结构：头部流式条 + 卡片主体 */
}

/* 手势锁定卡片：给个视觉暗示 */
.pa-stage__card.is-locked {
  box-shadow:
    0 0 0 3px var(--pa-accent-soft),
    var(--pa-shadow-lg);
}

/* ---------- 卡片角标 ---------- */
/* ---------- 故事翻页提示 ---------- */
.pa-stage__next {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: 5;
  padding: 12px 22px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 15px;
  font-weight: 900;
  letter-spacing: 0.5px;
  box-shadow: var(--pa-shadow-accent);
  animation: paNextBob 1.6s var(--pa-ease-in-out) infinite;
}
.pa-stage__next:active {
  transform: translateX(-50%) scale(0.94);
}

/* 提示出现时给正文腾位置，避免盖住文字 */
.pa-stage__card.has-next :deep(.pa-story__content) {
  padding-bottom: 74px;
}

@keyframes paNextBob {
  0%,
  100% {
    transform: translateX(-50%) translateX(0);
  }
  50% {
    transform: translateX(-50%) translateX(6px);
  }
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
  transform: translateX(-50%) translateY(10px);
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

  /* 横屏时覆盖卡片双栏布局（Number / Sort 在各自组件内单独适配多区域布局） */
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
