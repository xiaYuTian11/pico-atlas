<script setup lang="ts">
/**
 * 分类网格壳 —— 支持按年龄精选过滤 + 「🎯 考考你」听音小考 + 掌握星标 ★。
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type { Card, Lane, SectionDef } from '@/content/types';
import { cardsOfSection, cardsOfScene, getSection } from '@/content';
import { filterCardsByAge, hiddenLookSectionsCount, sectionsForAge } from '@/content/difficulty';
import { HOME_SCENES } from '@/content/sections';
import { getSavedPage, isMastered, saveGridState, state } from '@/state/store';
import { playSfx, speak, newSession } from '@/audio/engine';
import { sectionImage, audioSection, shadowImage } from '@/content/media';
import CardImage from '@/cards/parts/CardImage.vue';
import PaIcon from '@/ui/PaIcon.vue';
import QuickChallengeModal from '@/ui/QuickChallengeModal.vue';

const props = defineProps<{ lane: Lane; initialSection?: string; focusCardId?: string }>();
const emit = defineEmits<{ openCard: [sectionId: string, cardId: string]; back: [] }>();

const band = computed(() => state.ageBand ?? 'L1');
const strictAge = computed(() => state.prefs.ageFilterStrict ?? true);
const showAllLookSections = ref(false);
const challengeOpen = ref(false);

const isLook = computed(() => props.lane === 'look');
const viewMode = computed<'section' | 'scene'>(() =>
  isLook.value ? (state.nav.gridViewMode ?? 'section') : 'section',
);
const activeSceneId = ref<string>(state.nav.activeScene || HOME_SCENES[0].id);

const sections = computed(() =>
  sectionsForAge(props.lane, band.value, strictAge.value, showAllLookSections.value, {
    showHundredBoardForL2: state.prefs.showHundredBoardForL2,
  }),
);
const hiddenLookCount = computed(() =>
  isLook.value && !showAllLookSections.value ? hiddenLookSectionsCount(band.value, strictAge.value) : 0,
);

const activeSectionId = ref<string>(props.initialSection ?? sections.value[0]?.id ?? '');
// 若传入初始分区属于高龄隐藏分区，自动展开避免选项卡空白
if (props.initialSection && !sections.value.some((s) => s.id === props.initialSection)) {
  showAllLookSections.value = true;
}

const page = ref(0);
const tabsRef = ref<HTMLElement | null>(null);

const activeSection = computed<SectionDef | undefined>(() => getSection(activeSectionId.value));
const activeScene = computed(() => HOME_SCENES.find((s) => s.id === activeSceneId.value) ?? HOME_SCENES[0]);
const activeTabKey = computed(() =>
  viewMode.value === 'scene' ? `scene:${activeSceneId.value}` : activeSectionId.value,
);

const cards = computed<Card[]>(() => {
  if (viewMode.value === 'scene') {
    return cardsOfScene(activeSceneId.value);
  }
  const rawList = cardsOfSection(activeSectionId.value);
  const list = filterCardsByAge(rawList, band.value, strictAge.value, {
    showHundredBoardForL2: state.prefs.showHundredBoardForL2,
  });
  if (activeSectionId.value === 'stories') {
    const seenStory = new Set<string>();
    return list.filter((c) => {
      if (c.type !== 'story' || !c.storyId) return true;
      if (seenStory.has(c.storyId)) return false;
      seenStory.add(c.storyId);
      return true;
    });
  }
  return list;
});

const challengeableCount = computed(
  () =>
    cards.value.filter(
      (c) => c.type !== 'hundred_board' && c.type !== 'math_combine' && c.type !== 'drawing',
    ).length,
);

const canChallengeSection = computed(
  () =>
    challengeableCount.value >= 2 &&
    (props.lane === 'look' ||
      activeSectionId.value === 'shapes' ||
      activeSectionId.value === 'colors' ||
      activeSectionId.value === 'alphabet' ||
      activeSectionId.value === 'numbers'),
);

const LOOK_THEMES: Array<{ id: string; zh: string; icon: string }> = [
  { id: 'animals', zh: '动物', icon: '🐱' },
  { id: 'vehicle', zh: '车车', icon: '🚗' },
  { id: 'actions', zh: '动起来', icon: '🏃' },
  { id: 'phrases', zh: '开口说', icon: '💬' },
  { id: 'family', zh: '一家人', icon: '👨‍👩‍👧' },
];

function jumpTheme(sectionId: string): void {
  if (viewMode.value !== 'section') {
    state.nav.gridViewMode = 'section';
  }
  if (!sections.value.some((s) => s.id === sectionId)) {
    showAllLookSections.value = true;
  }
  pickSection(sectionId);
}

const masteredInView = computed(() => cards.value.filter((c) => isMastered(c.id)).length);

/** 每屏格子数：竖屏 6（2×3），横屏 9（3×3） */
const perPage = ref(6);
function detectPerPage(): number {
  const landscape = window.matchMedia('(orientation: landscape) and (min-width: 640px)').matches;
  return landscape ? 9 : 6;
}
perPage.value = detectPerPage();

function clampPage(raw: number, total: number, size: number): number {
  const maxPage = Math.max(0, Math.ceil(total / size) - 1);
  return Math.max(0, Math.min(raw, maxPage));
}

function listForKey(key: string): Card[] {
  if (key.startsWith('scene:')) return cardsOfScene(key.slice(6));
  const rawList = filterCardsByAge(cardsOfSection(key), band.value, strictAge.value, {
    showHundredBoardForL2: state.prefs.showHundredBoardForL2,
  });
  return key === 'stories'
    ? rawList.filter((c, i, arr) => !c.storyId || arr.findIndex((x) => x.storyId === c.storyId) === i)
    : rawList;
}

function restorePage(key: string, cardId?: string): void {
  const list = listForKey(key);
  if (cardId) {
    const targetStoryId = list.find((c) => c.id === cardId)?.storyId;
    const idx = list.findIndex((c) => c.id === cardId || (targetStoryId && c.storyId === targetStoryId));
    if (idx >= 0) {
      page.value = Math.floor(idx / perPage.value);
      return;
    }
  }
  page.value = clampPage(getSavedPage(key), list.length, perPage.value);
}

restorePage(activeTabKey.value, props.focusCardId);

function recomputePerPage(): void {
  const next = detectPerPage();
  if (next === perPage.value) return;
  const firstIdx = page.value * perPage.value;
  perPage.value = next;
  page.value = clampPage(Math.floor(firstIdx / next), cards.value.length, next);
  saveGridState(props.lane, activeTabKey.value, page.value);
}

function scrollActiveTabIntoView(): void {
  void nextTick(() => {
    const el = tabsRef.value?.querySelector('.pa-grid__tab.is-active') as HTMLElement | null;
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  });
}

onMounted(() => {
  window.addEventListener('resize', recomputePerPage);
  scrollActiveTabIntoView();
});
onUnmounted(() => window.removeEventListener('resize', recomputePerPage));

const totalPages = computed(() => Math.max(1, Math.ceil(cards.value.length / perPage.value)));
const visibleCards = computed(() =>
  cards.value.slice(page.value * perPage.value, (page.value + 1) * perPage.value),
);

watch(
  () => props.initialSection,
  (sec) => {
    if (sec && sec !== activeSectionId.value) {
      if (!sections.value.some((s) => s.id === sec)) showAllLookSections.value = true;
      activeSectionId.value = sec;
      restorePage(activeTabKey.value, props.focusCardId);
      scrollActiveTabIntoView();
    }
  },
);

watch(page, (p) => {
  saveGridState(props.lane, activeTabKey.value, p);
});

function toggleViewMode(): void {
  if (!isLook.value) return;
  playSfx('pop');
  state.nav.gridViewMode = viewMode.value === 'section' ? 'scene' : 'section';
  restorePage(activeTabKey.value);
  scrollActiveTabIntoView();
}

function expandMoreSections(): void {
  playSfx('pop');
  showAllLookSections.value = true;
  scrollActiveTabIntoView();
}

function pickScene(id: string): void {
  if (id === activeSceneId.value) return;
  activeSceneId.value = id;
  state.nav.activeScene = id;
  restorePage(`scene:${id}`);
  saveGridState(props.lane, `scene:${id}`, page.value);
  scrollActiveTabIntoView();
  playSfx('pop');
  const sc = HOME_SCENES.find((s) => s.id === id);
  if (sc) {
    const ticket = newSession();
    void speak({ url: undefined, text: sc.zh, lang: 'zh', ticket, timeoutMs: 1600, rateKey: 'object' });
  }
}

function pickSection(id: string): void {
  if (id === activeSectionId.value) return;
  activeSectionId.value = id;
  restorePage(id);
  saveGridState(props.lane, id, page.value);
  scrollActiveTabIntoView();
  playSfx('pop');
  const sec = getSection(id);
  if (sec) {
    const ticket = newSession();
    void speak({
      url: audioSection(id),
      text: sec.zh,
      lang: 'zh',
      ticket,
      timeoutMs: 1600,
      rateKey: 'object',
    });
  }
}

function openCard(card: Card): void {
  saveGridState(props.lane, activeTabKey.value, page.value);
  playSfx('pop');
  emit('openCard', viewMode.value === 'scene' ? `scene:${activeSceneId.value}` : activeSectionId.value, card.id);
}

function startSectionQuiz(): void {
  playSfx('pop');
  challengeOpen.value = true;
}

function nextPage(d: number): void {
  const p = page.value + d;
  if (p < 0 || p >= totalPages.value) return;
  page.value = p;
  playSfx('soft');
}

function setPage(p: number): void {
  page.value = clampPage(p, cards.value.length, perPage.value);
  playSfx('soft');
}

function cellTitle(c: Card, idxInPage: number): string {
  if (c.type === 'story' && c.title) {
    return c.title;
  }
  if (c.type === 'quiz_sound') {
    const payload = c.quizPayload as { soundLabel?: string } | undefined;
    return payload?.soundLabel || c.zh;
  }
  if (c.type === 'quiz_shadow') {
    const globalIdx = page.value * perPage.value + idxInPage + 1;
    const payload = c.quizPayload as { options?: Array<{ zh: string; isCorrect?: boolean }> } | undefined;
    const correct = payload?.options?.find((o) => o.isCorrect)?.zh;
    return correct ? `猜猜是谁 · ${globalIdx}` : c.zh;
  }
  return c.zh;
}

function cellSub(c: Card): string | undefined {
  if (c.type === 'story' && c.pageCount) return `绘本 · ${c.pageCount} 页`;
  return c.en;
}

function cellShadowUrl(c: Card): string | undefined {
  return c.type === 'quiz_shadow' ? shadowImage(c.id) : undefined;
}

function seenOf(id: string): boolean {
  const p = state.progress[props.lane];
  return p.seen.includes(id);
}

function sectionIcon(id: string, fallback: string): string | undefined {
  void fallback;
  return sectionImage(id);
}
</script>

<template>
  <div class="pa-grid pa-screen">
    <!-- 顶栏 -->
    <header class="pa-grid__top">
      <button type="button" class="pa-grid__back pa-hit" aria-label="返回首页" data-back @click="emit('back')">
        <PaIcon name="home" />
      </button>
      <div class="pa-grid__title">
        {{ viewMode === 'scene' ? activeScene.zh : activeSection?.zh ?? '' }}
      </div>
      <button
        v-if="canChallengeSection"
        type="button"
        class="pa-grid__quiz-btn"
        aria-label="本组小测验"
        @click="startSectionQuiz"
      >
        🎯 考考你
      </button>
      <button
        v-if="isLook"
        type="button"
        class="pa-grid__mode-toggle"
        :class="{ 'is-scene': viewMode === 'scene' }"
        @click="toggleViewMode"
      >
        <PaIcon name="grid" class="pa-grid__mode-icon" />
        <span>{{ viewMode === 'scene' ? '分类' : '房间' }}</span>
      </button>
      <div class="pa-grid__count">
        <template v-if="masteredInView > 0">★{{ masteredInView }}/</template>{{ cards.length }}
      </div>
    </header>

    <!-- 分区/场景胶囊条 -->
    <div ref="tabsRef" class="pa-grid__tabs" role="tablist">
      <template v-if="viewMode === 'scene'">
        <button
          v-for="sc in HOME_SCENES"
          :key="sc.id"
          type="button"
          role="tab"
          class="pa-grid__tab"
          :class="{ 'is-active': sc.id === activeSceneId }"
          :aria-selected="sc.id === activeSceneId"
          :aria-label="sc.zh"
          :data-scene="sc.id"
          @click="pickScene(sc.id)"
        >
          <span class="pa-grid__tab-icon"><span>{{ sc.icon }}</span></span>
          <span class="pa-grid__tab-zh">{{ sc.zh }}</span>
        </button>
      </template>
      <template v-else>
        <button
          v-for="s in sections"
          :key="s.id"
          type="button"
          role="tab"
          class="pa-grid__tab"
          :class="{ 'is-active': s.id === activeSectionId }"
          :aria-selected="s.id === activeSectionId"
          :aria-label="s.zh"
          :data-section="s.id"
          @click="pickSection(s.id)"
        >
          <span class="pa-grid__tab-icon">
            <img v-if="sectionIcon(s.id, s.icon)" :src="sectionIcon(s.id, s.icon)" :alt="s.zh" />
            <span v-else>{{ s.icon }}</span>
          </span>
          <span class="pa-grid__tab-zh">{{ s.zh }}</span>
        </button>
        <button
          v-if="hiddenLookCount > 0"
          type="button"
          class="pa-grid__tab pa-grid__tab--more"
          @click="expandMoreSections"
        >
          <span>+{{ hiddenLookCount }} 更多</span>
        </button>
      </template>
    </div>

    <!-- 认东西高兴趣主题快选条 -->
    <div v-if="isLook && viewMode === 'section'" class="pa-grid__themes">
      <button
        v-for="th in LOOK_THEMES"
        :key="th.id"
        type="button"
        class="pa-grid__theme"
        :class="{ 'is-active': activeSectionId === th.id }"
        @click="jumpTheme(th.id)"
      >
        <span>{{ th.icon }}</span>
        <span>{{ th.zh }}</span>
      </button>
    </div>

    <!-- 卡片网格 -->
    <div class="pa-grid__cells" :style="{ '--cols': perPage === 9 ? 3 : 2 }">
      <button
        v-for="(c, idx) in visibleCards"
        :key="c.id"
        type="button"
        class="pa-grid__cell"
        :class="{ 'is-seen': seenOf(c.id), 'is-mastered': isMastered(c.id) }"
        :data-card="c.id"
        :style="{ background: c.palette ?? 'var(--pa-card)' }"
        :aria-label="cellTitle(c, idx)"
        @click="openCard(c)"
      >
        <span class="pa-grid__cell-visual">
          <span v-if="c.type === 'number'" class="pa-grid__cell-num">{{ c.count }}</span>
          <span v-else-if="c.type === 'alphabet'" class="pa-grid__cell-num">{{ c.letter }}</span>
          <img
            v-else-if="cellShadowUrl(c)"
            :src="cellShadowUrl(c)"
            :alt="cellTitle(c, idx)"
            class="pa-grid__cell-shadow"
          />
          <CardImage v-else :card-id="c.refCardId ?? c.id" :emoji="c.emoji" :alt="c.zh" size="small" />
        </span>
        <span class="pa-grid__cell-zh">{{ cellTitle(c, idx) }}</span>
        <span v-if="cellSub(c)" class="pa-grid__cell-en">{{ cellSub(c) }}</span>
        <span v-if="isMastered(c.id)" class="pa-grid__cell-star" aria-hidden="true">★</span>
        <span v-else-if="seenOf(c.id)" class="pa-grid__cell-seen" aria-hidden="true">✓</span>
      </button>
    </div>

    <!-- 分页 -->
    <div v-if="totalPages > 1" class="pa-grid__pager">
      <button
        type="button"
        class="pa-grid__pager-btn pa-hit"
        :disabled="page === 0"
        aria-label="上一页"
        @click="nextPage(-1)"
      >
        <PaIcon name="chevron-left" />
      </button>

      <div class="pa-grid__dots">
        <button
          v-for="n in totalPages"
          :key="n"
          type="button"
          class="pa-grid__dot pa-hit"
          :class="{ 'is-active': page === n - 1 }"
          :aria-label="`第 ${n} 页`"
          @click="setPage(n - 1)"
        />
      </div>

      <button
        type="button"
        class="pa-grid__pager-btn pa-hit"
        :disabled="page >= totalPages - 1"
        aria-label="下一页"
        @click="nextPage(1)"
      >
        <PaIcon name="chevron-right" />
      </button>
    </div>

    <!-- 分区趣味小测 -->
    <QuickChallengeModal
      :open="challengeOpen"
      :pool="cards"
      :title="`🎯 ${viewMode === 'scene' ? activeScene.zh : activeSection?.zh ?? ''}小测验`"
      :question-count="Math.min(4, challengeableCount)"
      @close="challengeOpen = false"
    />
  </div>
</template>

<style scoped>
.pa-grid {
  padding: 8px 0 12px;
}

.pa-grid__themes {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 0 var(--pa-gutter) 6px;
  flex: 0 0 auto;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.pa-grid__themes::-webkit-scrollbar {
  display: none;
}

.pa-grid__theme {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  padding: 4px 12px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-paper);
  border: 1.5px solid var(--pa-line-strong);
  font-size: 13px;
  font-weight: 800;
  color: var(--pa-ink-muted);
}

.pa-grid__theme.is-active {
  background: var(--pa-accent);
  border-color: var(--pa-accent);
  color: #fff;
}

/* ---------- 顶栏 ---------- */
.pa-grid__top {
  flex: 0 0 auto;
  height: 52px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 var(--pa-gutter);
}

.pa-grid__back {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--pa-surface-btn);
  color: var(--pa-ink-muted);
  box-shadow: var(--pa-shadow-sm);
  padding: 11px;
  flex: 0 0 44px;
}

.pa-grid__title {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 17px;
  font-weight: 900;
  letter-spacing: 0.5px;
  color: var(--pa-ink);
  text-align: left;
}

.pa-grid__quiz-btn {
  flex: 0 0 auto;
  min-height: 40px;
  padding: 6px 12px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-accent);
  color: #fff;
  font-size: 13px;
  font-weight: 900;
  box-shadow: var(--pa-shadow-accent);
  white-space: nowrap;
}

.pa-grid__count {
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 800;
  color: var(--pa-ink-muted);
  background: var(--pa-surface-pill);
  padding: 5px 9px;
  border-radius: var(--pa-r-sm);
  white-space: nowrap;
}

.pa-grid__mode-toggle {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 40px;
  padding: 5px 10px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-btn);
  color: var(--pa-ink);
  font-size: 13px;
  font-weight: 800;
  box-shadow: var(--pa-shadow-sm);
}
.pa-grid__mode-toggle.is-scene {
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
}
.pa-grid__mode-icon {
  width: 15px;
  height: 15px;
}

/* ---------- 分区胶囊条 ---------- */
.pa-grid__tabs {
  flex: 0 0 auto;
  display: flex;
  gap: 8px;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 6px var(--pa-gutter) 10px;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  scroll-snap-type: x proximity;
}
.pa-grid__tabs::-webkit-scrollbar {
  display: none;
}

.pa-grid__tab {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 8px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-tab);
  box-shadow: var(--pa-shadow-sm);
  min-height: 48px;
  scroll-snap-align: start;
  transition:
    background var(--pa-dur-base),
    transform var(--pa-dur-fast) var(--pa-ease-out);
}
.pa-grid__tab:active {
  transform: scale(0.95);
}

.pa-grid__tab.is-active {
  background: var(--pa-accent);
  box-shadow: var(--pa-shadow-accent);
}
.pa-grid__tab.is-active .pa-grid__tab-zh {
  color: #fff;
}
.pa-grid__tab--more {
  border: 2px dashed var(--pa-accent);
  color: var(--pa-accent-deep);
  font-size: 13px;
  font-weight: 800;
}

.pa-grid__tab-icon {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19px;
  line-height: 1;
  flex: 0 0 24px;
}
.pa-grid__tab-icon img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.pa-grid__tab-zh {
  font-size: 14px;
  font-weight: 800;
  color: var(--pa-ink);
  white-space: nowrap;
}

/* ---------- 卡片网格 ---------- */
.pa-grid__cells {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(var(--cols, 2), 1fr);
  gap: clamp(8px, 2.4vw, 14px);
  padding: 0 var(--pa-gutter);
  align-content: start;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.pa-grid__cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-radius: var(--pa-r-lg);
  box-shadow: var(--pa-shadow-sm);
  padding: 10px 6px 8px;
  min-height: clamp(110px, 26vw, 170px);
  transition:
    transform var(--pa-dur-fast) var(--pa-ease-out),
    box-shadow var(--pa-dur-base);
  overflow: hidden;
}
.pa-grid__cell:active {
  transform: scale(0.965);
  box-shadow: var(--pa-shadow-sm);
}

.pa-grid__cell-visual {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pa-grid__cell-shadow {
  max-width: 82%;
  max-height: 82%;
  object-fit: contain;
  border-radius: var(--pa-r-md);
}

.pa-grid__cell-num {
  font-size: clamp(42px, 13vw, 64px);
  font-weight: 900;
  line-height: 1;
  color: var(--pa-accent);
  text-shadow: 0 6px 18px rgba(245, 144, 74, 0.25);
}

.pa-grid__cell-zh {
  font-size: clamp(16px, 4.4vw, 20px);
  font-weight: 900;
  color: var(--pa-ink);
  letter-spacing: 0.5px;
  line-height: 1.2;
  margin-top: 2px;
}

.pa-grid__cell-en {
  font-size: 13px;
  font-weight: 700;
  color: var(--pa-blue);
  line-height: 1.2;
}

.pa-grid__cell-seen {
  position: absolute;
  top: 6px;
  right: 8px;
  font-size: 13px;
  font-weight: 900;
  color: var(--pa-green);
  opacity: 0.85;
}

.pa-grid__cell-star {
  position: absolute;
  top: 5px;
  right: 7px;
  font-size: 15px;
  color: var(--pa-accent);
}

.pa-grid__cell.is-mastered {
  box-shadow:
    inset 0 0 0 2px rgba(245, 144, 74, 0.45),
    var(--pa-shadow-sm);
}

/* ---------- 分页 ---------- */
.pa-grid__pager {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 10px var(--pa-gutter) 2px;
}

.pa-grid__pager-btn {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--pa-surface-btn);
  color: var(--pa-ink-muted);
  box-shadow: var(--pa-shadow-sm);
  padding: 11px;
}
.pa-grid__pager-btn:disabled {
  opacity: 0.24;
  pointer-events: none;
}

.pa-grid__dots {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pa-grid__dot {
  width: 11px;
  height: 11px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-line-strong);
  transition:
    width var(--pa-dur-base) var(--pa-ease-out),
    background var(--pa-dur-base);
}
.pa-grid__dot.is-active {
  width: 24px;
  background: var(--pa-accent);
}
.pa-grid__dots :deep(.pa-hit::before) {
  width: 36px;
  height: 44px;
}

@media (orientation: landscape) and (min-width: 640px) {
  .pa-grid__tabs {
    padding: 2px var(--pa-gutter) 6px;
  }
  .pa-grid__cells {
    gap: 8px;
  }
  .pa-grid__cell {
    min-height: 92px;
    padding: 6px 6px 5px;
  }
  .pa-grid__cell-visual {
    height: 64px;
    max-height: 64px;
    overflow: hidden;
  }
  .pa-grid__cell-visual :deep(.pa-hero) {
    width: 100%;
    height: 100%;
    max-height: 64px;
  }
  .pa-grid__cell-visual :deep(img) {
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    object-fit: contain;
  }
  .pa-grid__cell-zh {
    font-size: 14px;
  }
  .pa-grid__cell-en {
    font-size: 11px;
  }
  .pa-grid__pager {
    padding: 4px var(--pa-gutter) 0;
  }
}
</style>
