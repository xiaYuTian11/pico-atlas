<script setup lang="ts">
/**
 * 家长设置面板 —— 分三大 Tab 清晰收纳，支持遮罩点击关闭、两步清空确认与真实语速试听。
 */
import { computed, ref, watch } from 'vue';
import type { AgeBand, Card } from '@/content/types';
import { DAILY_LANES, dailyPicks } from '@/content/daily';
import {
  PLAY_MODES,
  PLAY_MODE_META,
  RATE_GROUPS,
  SPEECH_RATES,
  STICKER_CATALOG,
  rateFor,
  state,
  sessionMinutes,
  resetSession,
  resetGuidedTypes,
  removeFromGallery,
  type RateKey,
  type EyeCareMode,
  type PinyinDisplayMode,
  type QuizLangMode,
  type NumberLangMode,
} from '@/state/store';
import { playSfx, speak, newSession } from '@/audio/engine';
import { audioCountTotal, audioPoemLine, audioStory, audioZh, cardImage } from '@/content/media';
import UpdatePanel from './UpdatePanel.vue';
import BackupPanel from './BackupPanel.vue';
import PaIcon from './PaIcon.vue';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: []; openCard: [sectionId: string, cardId: string] }>();

type TabId = 'basic' | 'audio' | 'data';
const activeTab = ref<TabId>('basic');
const confirmClearFav = ref(false);
const guideResetTip = ref(false);

const daily = ref<Record<'look' | 'read' | 'play', Card[]>>({ look: [], read: [], play: [] });
function refreshDaily(): void {
  daily.value = {
    look: dailyPicks('look'),
    read: dailyPicks('read'),
    play: dailyPicks('play'),
  };
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      refreshDaily();
      confirmClearFav.value = false;
      guideResetTip.value = false;
    }
  },
  { immediate: true },
);

function openDaily(c: Card): void {
  playSfx('pop');
  emit('openCard', c.section, c.id);
}

const AGE_OPTIONS: Array<{ id: AgeBand; zh: string; desc: string }> = [
  { id: 'L1', zh: '3–4 岁', desc: '精选日常词 + 基础数数 1–5 + 经典童谣' },
  { id: 'L2', zh: '4–5 岁', desc: '加拼音短句 + 数数 1–8 + 更多图形与故事' },
  { id: 'L3', zh: '5–6 岁', desc: '完整词库 + 小知识 + 全诗鉴赏与挑战' },
];

const usedMin = computed(() => sessionMinutes());
const limitMin = computed(() => state.prefs.limitMinutes);

function setTab(t: TabId): void {
  activeTab.value = t;
  playSfx('soft');
}

function setAge(id: AgeBand): void {
  state.ageBand = id;
  playSfx('soft');
}

function setMode(m: (typeof PLAY_MODES)[number]): void {
  state.prefs.playMode = m;
  playSfx('soft');
}

function toggleLock(): void {
  state.prefs.modeLocked = !state.prefs.modeLocked;
  playSfx('soft');
}

function setLimit(v: number): void {
  state.prefs.limitMinutes = v;
  playSfx('soft');
}

function toggleSound(): void {
  const turningOff = state.prefs.soundFx;
  playSfx('soft');
  state.prefs.soundFx = !turningOff;
}

function setRate(key: RateKey, v: number): void {
  state.prefs.speechRates = { ...state.prefs.speechRates, [key]: v };
  // 同步更新全局兜底语速，保证导航/模式提示音保持同等舒适节奏
  state.prefs.speechRate = v;
  playSfx('soft');
}

/** 试听：用对应内容类型的真实音频试听，静音模式下也允许家长试听 */
function previewRate(key: RateKey): void {
  const ticket = newSession();
  const band = state.ageBand ?? 'L1';
  const map: Record<RateKey, { url?: string; text: string }> = {
    object: { url: audioZh('apple'), text: '苹果' },
    poem: { url: audioPoemLine('yonge', 1) ?? audioZh('yonge'), text: '鹅，鹅，鹅' },
    story: {
      url: audioStory('rabbit-1', band) ?? audioZh('rabbit'),
      text: '太阳升起来了，小兔子醒了。',
    },
    number: { url: audioCountTotal(3) ?? audioZh('count-3'), text: '一共有三个' },
  };
  const sample = map[key];
  void speak({
    url: sample.url,
    text: sample.text,
    lang: 'zh',
    ticket,
    timeoutMs: 6000,
    rate: rateFor(key),
    allowWhenMuted: true,
  });
}

function onClearFavClick(): void {
  if (!confirmClearFav.value) {
    confirmClearFav.value = true;
    playSfx('soft');
    return;
  }
  state.favorites.splice(0, state.favorites.length);
  confirmClearFav.value = false;
  playSfx('pop');
}

function onResetGuides(): void {
  resetGuidedTypes();
  guideResetTip.value = true;
  playSfx('soft');
}

function resetTimer(): void {
  resetSession();
  playSfx('chime');
}

const EYE_CARE_MODES: Array<{ id: EyeCareMode; zh: string }> = [
  { id: 'off', zh: '关闭' },
  { id: 'warm', zh: '纸感护眼' },
  { id: 'night', zh: '柔暖夜读' },
];

function setEyeCare(mode: EyeCareMode): void {
  state.prefs.eyeCare = mode;
  playSfx('soft');
}

function toggleEyeAutoNight(): void {
  state.prefs.eyeCareAutoNight = !state.prefs.eyeCareAutoNight;
  playSfx('soft');
}

function setRestInterval(min: number): void {
  state.prefs.restIntervalMinutes = min;
  state.session.sinceRestSeconds = 0;
  playSfx('soft');
}

function togglePosture(): void {
  state.prefs.postureReminder = !state.prefs.postureReminder;
  playSfx('soft');
}

function toggleFollowPause(): void {
  state.prefs.followReadPause = !state.prefs.followReadPause;
  playSfx('soft');
}

function toggleHandGuide(): void {
  state.prefs.showHandGuide = !state.prefs.showHandGuide;
  playSfx('soft');
}

function toggleAgeFilter(): void {
  state.prefs.ageFilterStrict = !state.prefs.ageFilterStrict;
  playSfx('soft');
}

function toggleAutoChallenge(): void {
  state.prefs.autoChallenge = !state.prefs.autoChallenge;
  playSfx('soft');
}

const PINYIN_OPTIONS: Array<{ id: PinyinDisplayMode; zh: string }> = [
  { id: 'auto', zh: '跟随年龄' },
  { id: 'always', zh: '始终显示' },
  { id: 'off', zh: '隐藏' },
];

const QUIZ_LANG_OPTIONS: Array<{ id: QuizLangMode; zh: string }> = [
  { id: 'zh', zh: '中文' },
  { id: 'en', zh: 'EN 英文' },
  { id: 'mix', zh: '中英混合' },
];

const NUMBER_LANG_OPTIONS: Array<{ id: NumberLangMode; zh: string }> = [
  { id: 'zh', zh: '中文' },
  { id: 'en', zh: 'EN 英文' },
];

function setPinyinDisplay(mode: PinyinDisplayMode): void {
  state.prefs.pinyinDisplay = mode;
  playSfx('soft');
}

function setQuizLang(mode: QuizLangMode): void {
  state.prefs.quizLang = mode;
  playSfx('soft');
}

function setNumberLang(mode: NumberLangMode): void {
  state.prefs.numberLang = mode;
  playSfx('soft');
}

function toggleEnglishBoost(): void {
  state.prefs.englishBoost = !state.prefs.englishBoost;
  playSfx('soft');
}

function toggleHundredForL2(): void {
  state.prefs.showHundredBoardForL2 = !state.prefs.showHundredBoardForL2;
  playSfx('soft');
}

function deletePainting(id: string): void {
  removeFromGallery(id);
  playSfx('soft');
}
</script>

<template>
  <div v-if="open" class="pa-settings" role="dialog" aria-modal="true" aria-label="家长设置" @click.self="emit('close')">
    <div class="pa-settings__sheet">
      <div class="pa-settings__header">
        <div class="pa-settings__title">家长设置</div>
        <button type="button" class="pa-settings__close pa-hit" aria-label="关闭" @click="emit('close')">
          <PaIcon name="close" />
        </button>
      </div>

      <!-- 三大分区 Tab -->
      <div class="pa-settings__tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="pa-settings__tab"
          :class="{ 'is-active': activeTab === 'basic' }"
          @click="setTab('basic')"
        >
          基础与护眼
        </button>
        <button
          type="button"
          role="tab"
          class="pa-settings__tab"
          :class="{ 'is-active': activeTab === 'audio' }"
          @click="setTab('audio')"
        >
          朗读与互动
        </button>
        <button
          type="button"
          role="tab"
          class="pa-settings__tab"
          :class="{ 'is-active': activeTab === 'data' }"
          @click="setTab('data')"
        >
          今日与数据
        </button>
      </div>

      <div class="pa-settings__body">
        <!-- Tab 1：基础与护眼 -->
        <template v-if="activeTab === 'basic'">
          <section class="pa-settings__group">
            <div class="pa-settings__label">年龄档</div>
            <div class="pa-settings__ages">
              <button
                v-for="a in AGE_OPTIONS"
                :key="a.id"
                type="button"
                class="pa-settings__age"
                :class="{ 'is-active': state.ageBand === a.id }"
                @click="setAge(a.id)"
              >
                <span class="pa-settings__age-zh">{{ a.zh }}</span>
                <span class="pa-settings__age-desc">{{ a.desc }}</span>
              </button>
            </div>
            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.ageFilterStrict }"
              @click="toggleAgeFilter"
            >
              <span class="pa-settings__switch-dot" />
              按年龄自动精选合适难度内容（可在分类页随时展开全部）
            </button>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">每次时长上限</div>
            <div class="pa-settings__limits">
              <button
                v-for="v in [10, 15, 20, 30, 0]"
                :key="v"
                type="button"
                class="pa-settings__limit"
                :class="{ 'is-active': limitMin === v }"
                @click="setLimit(v)"
              >
                {{ v === 0 ? '不限' : `${v} 分钟` }}
              </button>
            </div>
            <div class="pa-settings__stat">
              本次看屏 <b>{{ usedMin }}</b> 分钟 · 累计看屏
              <b>{{ Math.floor(state.stats.totalSeconds / 60) }}</b> 分钟 · 闭眼听书
              <b>{{ Math.floor((state.stats.listenSeconds ?? 0) / 60) }}</b> 分钟
              <button type="button" class="pa-settings__link" @click="resetTimer">重置本次</button>
            </div>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">
              护眼与习惯养成
              <span class="pa-settings__hint">（保护视力、养成远眺好习惯）</span>
            </div>

            <div class="pa-settings__limits">
              <button
                v-for="e in EYE_CARE_MODES"
                :key="e.id"
                type="button"
                class="pa-settings__limit"
                :class="{ 'is-active': state.prefs.eyeCare === e.id }"
                @click="setEyeCare(e.id)"
              >
                {{ e.zh }}
              </button>
            </div>

            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.eyeCareAutoNight }"
              @click="toggleEyeAutoNight"
            >
              <span class="pa-settings__switch-dot" />
              晚间（19:30–07:00）自动柔暖低蓝光
            </button>

            <div class="pa-settings__rate-row">
              <div class="pa-settings__rate-name">
                远眺微休息
                <span class="pa-settings__hint">每隔一段时间提醒看远方 20 秒</span>
              </div>
              <div class="pa-settings__limits">
                <button
                  v-for="m in [10, 15, 20, 0]"
                  :key="m"
                  type="button"
                  class="pa-settings__limit"
                  :class="{ 'is-active': (state.prefs.restIntervalMinutes ?? 10) === m }"
                  @click="setRestInterval(m)"
                >
                  {{ m === 0 ? '关闭' : `${m} 分钟` }}
                </button>
              </div>
            </div>

            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.postureReminder }"
              @click="togglePosture"
            >
              <span class="pa-settings__switch-dot" />
              开场坐姿与视距轻提醒
            </button>
          </section>
        </template>

        <!-- Tab 2：朗读与互动 -->
        <template v-else-if="activeTab === 'audio'">
          <section class="pa-settings__group">
            <div class="pa-settings__label">
              播放模式
              <span class="pa-settings__hint">（孩子端底栏点一下会按顺序切换）</span>
            </div>
            <div class="pa-settings__modes">
              <button
                v-for="m in PLAY_MODES"
                :key="m"
                type="button"
                class="pa-settings__mode"
                :class="{ 'is-active': state.prefs.playMode === m }"
                @click="setMode(m)"
              >
                {{ PLAY_MODE_META[m].zh }}
              </button>
            </div>
            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.modeLocked }"
              @click="toggleLock"
            >
              <span class="pa-settings__switch-dot" />
              锁定当前模式（孩子不能改）
            </button>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">互动与考验设置</div>
            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.autoChallenge }"
              @click="toggleAutoChallenge"
            >
              <span class="pa-settings__switch-dot" />
              识物连续看 4 张后自动穿插 1 道趣味小考
            </button>
            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.showHandGuide }"
              @click="toggleHandGuide"
            >
              <span class="pa-settings__switch-dot" />
              显示动态小手势操作示范
            </button>
            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.followReadPause }"
              @click="toggleFollowPause"
            >
              <span class="pa-settings__switch-dot" />
              识物读完留白 1.7 秒鼓励宝宝跟读
            </button>
            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.soundFx }"
              @click="toggleSound"
            >
              <span class="pa-settings__switch-dot" />
              点击反馈音效
            </button>
            <button type="button" class="pa-settings__subbtn" @click="onResetGuides">
              {{ guideResetTip ? '已重置，下次进卡会重新播引导语 ✓' : '重新开启各模块首次语音引导' }}
            </button>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">
              英语 · 拼音 · 数感拓展
              <span class="pa-settings__hint">（默认贴合 3–5 岁节奏）</span>
            </div>

            <div class="pa-settings__rate-row">
              <div class="pa-settings__rate-name">
                拼音注音
                <span class="pa-settings__hint">跟随年龄 = 3–4 岁隐藏，4–6 岁伴读（不做拼读课）</span>
              </div>
              <div class="pa-settings__limits">
                <button
                  v-for="p in PINYIN_OPTIONS"
                  :key="p.id"
                  type="button"
                  class="pa-settings__limit"
                  :class="{ 'is-active': (state.prefs.pinyinDisplay ?? 'auto') === p.id }"
                  @click="setPinyinDisplay(p.id)"
                >
                  {{ p.zh }}
                </button>
              </div>
            </div>

            <div class="pa-settings__rate-row">
              <div class="pa-settings__rate-name">
                趣味小考语言
                <span class="pa-settings__hint">弹窗顶部也可一键切换</span>
              </div>
              <div class="pa-settings__limits">
                <button
                  v-for="q in QUIZ_LANG_OPTIONS"
                  :key="q.id"
                  type="button"
                  class="pa-settings__limit"
                  :class="{ 'is-active': (state.prefs.quizLang ?? 'zh') === q.id }"
                  @click="setQuizLang(q.id)"
                >
                  {{ q.zh }}
                </button>
              </div>
            </div>

            <div class="pa-settings__rate-row">
              <div class="pa-settings__rate-name">
                数数默认报数
                <span class="pa-settings__hint">数数卡内也可随时切换</span>
              </div>
              <div class="pa-settings__limits">
                <button
                  v-for="n in NUMBER_LANG_OPTIONS"
                  :key="n.id"
                  type="button"
                  class="pa-settings__limit"
                  :class="{ 'is-active': (state.prefs.numberLang ?? 'zh') === n.id }"
                  @click="setNumberLang(n.id)"
                >
                  {{ n.zh }}
                </button>
              </div>
            </div>

            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.englishBoost }"
              @click="toggleEnglishBoost"
            >
              <span class="pa-settings__switch-dot" />
              英文强化浸泡（3–4 岁识物多读一遍英文词并开放短句点听）
            </button>

            <button
              type="button"
              class="pa-settings__switch"
              :class="{ 'is-on': state.prefs.showHundredBoardForL2 }"
              @click="toggleHundredForL2"
            >
              <span class="pa-settings__switch-dot" />
              为 4–5 岁提前开放「百数板 1–100 与凑十打包」
            </button>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">
              朗读语速
              <span class="pa-settings__hint">（按内容分别调，不变调）</span>
            </div>
            <div v-for="g in RATE_GROUPS" :key="g.key" class="pa-settings__rate-row">
              <div class="pa-settings__rate-name">
                {{ g.zh }}
                <span class="pa-settings__hint">{{ g.desc }}</span>
              </div>
              <div class="pa-settings__limits">
                <button
                  v-for="r in SPEECH_RATES"
                  :key="r.v"
                  type="button"
                  class="pa-settings__limit"
                  :class="{ 'is-active': rateFor(g.key) === r.v }"
                  @click="setRate(g.key, r.v)"
                >
                  {{ r.zh }}
                </button>
                <button type="button" class="pa-settings__link" @click="previewRate(g.key)">试听</button>
              </div>
            </div>
          </section>
        </template>

        <!-- Tab 3：今日与数据 -->
        <template v-else>
          <section class="pa-settings__group">
            <div class="pa-settings__label">学习成就概况</div>
            <div class="pa-settings__stat-grid">
              <div class="pa-settings__stat-card">
                <b>⭐ {{ state.rewards.stars }}</b>
                <span>累计小星星</span>
              </div>
              <div class="pa-settings__stat-card">
                <b>🏅 {{ state.rewards.stickers.length }}/{{ STICKER_CATALOG.length }}</b>
                <span>解锁贴纸</span>
              </div>
              <div class="pa-settings__stat-card">
                <b>🎯 {{ state.rewards.mastered.length }}</b>
                <span>已掌握卡片</span>
              </div>
            </div>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">
              今日推荐
              <span class="pa-settings__hint">（每类三张，点一下直接打开）</span>
            </div>
            <div v-for="l in DAILY_LANES" :key="l.id" class="pa-settings__rate-row">
              <div class="pa-settings__rate-name">{{ l.zh }}</div>
              <div class="pa-settings__daily">
                <button
                  v-for="c in daily[l.id]"
                  :key="c.id"
                  type="button"
                  class="pa-settings__daily-item"
                  @click="openDaily(c)"
                >
                  <span class="pa-settings__daily-emoji">
                    <img v-if="cardImage(c.id)" :src="cardImage(c.id)" alt="" />
                    <template v-else>{{ c.emoji }}</template>
                  </span>
                  <span class="pa-settings__daily-zh">{{ c.zh }}</span>
                </button>
              </div>
            </div>
          </section>

          <section v-if="state.gallery.length" class="pa-settings__group">
            <div class="pa-settings__label">
              宝宝画廊
              <span class="pa-settings__hint">（最近保存 {{ state.gallery.length }} 幅作品）</span>
            </div>
            <div class="pa-settings__gallery">
              <div v-for="g in state.gallery" :key="g.id" class="pa-settings__art">
                <img :src="g.dataUrl" :alt="g.title" />
                <div class="pa-settings__art-foot">
                  <span>{{ g.title }}</span>
                  <button type="button" class="pa-settings__art-del" @click="deletePainting(g.id)">删</button>
                </div>
              </div>
            </div>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">最爱管理</div>
            <div class="pa-settings__danger-row">
              <button
                type="button"
                class="pa-settings__danger"
                :class="{ 'is-confirm': confirmClearFav }"
                :disabled="state.favorites.length === 0"
                @click="onClearFavClick"
              >
                {{
                  confirmClearFav
                    ? `确认清空全部 ${state.favorites.length} 张最爱？（再点一次）`
                    : `清空「我的最爱」（当前 ${state.favorites.length} 张）`
                }}
              </button>
              <button
                v-if="confirmClearFav"
                type="button"
                class="pa-settings__subbtn"
                @click="confirmClearFav = false"
              >
                取消
              </button>
            </div>
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">
              存档备份
              <span class="pa-settings__hint">（换手机时用：收藏、进度、贴纸与设置）</span>
            </div>
            <BackupPanel />
          </section>

          <section class="pa-settings__group">
            <div class="pa-settings__label">关于与更新</div>
            <UpdatePanel />
          </section>
        </template>

        <div class="pa-settings__footer">
          <div class="pa-settings__meta">
            卡片已看过
            {{
              state.progress.look.seen.length +
              state.progress.read.seen.length +
              state.progress.play.seen.length
            }}
            张 · 已掌握 {{ state.rewards.mastered.length }} 张
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pa-settings {
  position: fixed;
  inset: 0;
  background: rgba(30, 26, 22, 0.5);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 1100;
}

.pa-settings__sheet {
  background: var(--pa-bg-elevated);
  width: 100%;
  max-width: var(--pa-content-max);
  max-height: 88vh;
  border-radius: var(--pa-r-xl) var(--pa-r-xl) 0 0;
  display: flex;
  flex-direction: column;
  box-shadow: 0 -10px 40px rgba(0, 0, 0, 0.22);
  padding-bottom: env(safe-area-inset-bottom);
}

.pa-settings__header {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px 10px;
}

.pa-settings__title {
  font-size: var(--pa-fs-parent-title);
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-settings__close {
  width: 44px;
  height: 44px;
  color: var(--pa-ink-muted);
  padding: 10px;
}

.pa-settings__tabs {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding: 0 20px 12px;
  border-bottom: 1px solid var(--pa-line);
}

.pa-settings__tab {
  min-height: 40px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-surface-muted);
  color: var(--pa-ink-muted);
  font-size: 13px;
  font-weight: 800;
  text-align: center;
  transition: background var(--pa-dur-fast), color var(--pa-dur-fast);
}
.pa-settings__tab.is-active {
  background: var(--pa-accent);
  color: #fff;
}

.pa-settings__body {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 16px 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  -webkit-overflow-scrolling: touch;
}

.pa-settings__group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pa-settings__label {
  font-size: var(--pa-fs-parent);
  font-weight: 800;
  color: var(--pa-ink-muted);
  letter-spacing: 0.5px;
}

.pa-settings__hint {
  font-weight: 500;
  color: var(--pa-ink-faint);
}

/* ---------- 年龄 ---------- */
.pa-settings__ages {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pa-settings__age {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 12px 16px;
  border-radius: var(--pa-r-md);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  border: 2px solid transparent;
  transition: border-color var(--pa-dur-base);
  text-align: left;
}
.pa-settings__age.is-active {
  border-color: var(--pa-accent);
  background: var(--pa-accent-soft);
}

.pa-settings__age-zh {
  font-size: var(--pa-fs-parent-title);
  font-weight: 900;
  color: var(--pa-ink);
}

.pa-settings__age-desc {
  font-size: 13px;
  color: var(--pa-ink-muted);
}

/* ---------- 模式 ---------- */
.pa-settings__modes {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.pa-settings__mode {
  padding: 12px 10px;
  border-radius: var(--pa-r-md);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  font-size: var(--pa-fs-parent);
  font-weight: 700;
  color: var(--pa-ink);
  border: 2px solid transparent;
  min-height: 52px;
  text-align: center;
}
.pa-settings__mode.is-active {
  border-color: var(--pa-accent);
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
}

/* ---------- 开关 ---------- */
.pa-settings__switch {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: var(--pa-r-md);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  font-size: var(--pa-fs-parent);
  font-weight: 700;
  color: var(--pa-ink);
  min-height: 50px;
  text-align: left;
}

.pa-settings__switch-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--pa-line-strong);
  flex: 0 0 22px;
  transition: background var(--pa-dur-base);
}
.pa-settings__switch.is-on .pa-settings__switch-dot {
  background: var(--pa-green);
  box-shadow: 0 0 0 4px var(--pa-green-soft);
}

.pa-settings__subbtn {
  padding: 10px 14px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-pill);
  color: var(--pa-ink);
  font-size: 13px;
  font-weight: 700;
  text-align: center;
  min-height: 44px;
}

/* ---------- 时长 ---------- */
.pa-settings__limits {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.pa-settings__limit {
  padding: 10px 16px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  font-size: var(--pa-fs-parent);
  font-weight: 700;
  color: var(--pa-ink);
  border: 2px solid transparent;
  min-height: 44px;
}
.pa-settings__limit.is-active {
  border-color: var(--pa-accent);
  background: var(--pa-accent-soft);
  color: var(--pa-accent-deep);
}

/* ---------- 语速（按内容分类） ---------- */
.pa-settings__rate-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 0;
}
.pa-settings__rate-row + .pa-settings__rate-row {
  border-top: 1px solid var(--pa-line);
}

.pa-settings__rate-name {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: var(--pa-fs-parent);
  font-weight: 800;
  color: var(--pa-ink);
}

/* ---------- 成就概况 ---------- */
.pa-settings__stat-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.pa-settings__stat-card {
  background: var(--pa-card);
  border-radius: var(--pa-r-md);
  padding: 10px 8px;
  box-shadow: var(--pa-shadow-sm);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.pa-settings__stat-card b {
  font-size: 16px;
  font-weight: 900;
  color: var(--pa-ink);
}
.pa-settings__stat-card span {
  font-size: 12px;
  font-weight: 600;
  color: var(--pa-ink-muted);
}

/* ---------- 今日推荐 ---------- */
.pa-settings__daily {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.pa-settings__daily-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 8px 14px;
  border-radius: var(--pa-r-pill);
  background: var(--pa-card);
  box-shadow: var(--pa-shadow-sm);
  font-size: var(--pa-fs-parent);
  font-weight: 700;
  color: var(--pa-ink);
}
.pa-settings__daily-item:active {
  transform: scale(0.96);
}

.pa-settings__daily-emoji {
  font-size: 20px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
}
.pa-settings__daily-emoji img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.pa-settings__stat {
  font-size: 13px;
  color: var(--pa-ink-muted);
  line-height: 1.6;
}

.pa-settings__link {
  font-size: 13px;
  font-weight: 700;
  color: var(--pa-accent-deep);
  text-decoration: underline;
  margin-left: 6px;
}

.pa-settings__gallery {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.pa-settings__art {
  background: var(--pa-card);
  border-radius: var(--pa-r-md);
  padding: 6px;
  box-shadow: var(--pa-shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pa-settings__art img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: contain;
  border-radius: var(--pa-r-sm);
  background: #fffdf8;
}
.pa-settings__art-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--pa-ink-muted);
}
.pa-settings__art-del {
  color: var(--pa-red);
  font-weight: 800;
  padding: 2px 6px;
}

.pa-settings__danger-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.pa-settings__danger {
  flex: 1 1 auto;
  padding: 12px 16px;
  border-radius: var(--pa-r-md);
  background: var(--pa-surface-danger);
  color: var(--pa-red);
  font-size: var(--pa-fs-parent);
  font-weight: 800;
  min-height: 50px;
  text-align: center;
}
.pa-settings__danger.is-confirm {
  background: var(--pa-red);
  color: #fff;
}
.pa-settings__danger:disabled {
  opacity: 0.45;
  pointer-events: none;
}

.pa-settings__footer {
  padding-top: 4px;
  border-top: 1px solid var(--pa-line);
}

.pa-settings__meta {
  font-size: 13px;
  color: var(--pa-ink-faint);
}
</style>
