<script setup lang="ts">
/**
 * 闭眼听一听电台（无屏护眼听书模式）。
 *
 * 特点：
 *   - 暗暖护眼低刺激背景 + 大呼吸月亮，不伤眼；
 *   - 支持 4 个频道：古诗连播 / 童谣儿歌 / 温暖故事（整本顺序）/ 我的最爱；
 *   - 进入即暂停视屏护眼计时，自动联动 Android KeepAwakeAudio 支持息屏放床头听。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { Card } from '@/content/types';
import { cardsOfSection, getCard } from '@/content';
import { state } from '@/state/store';
import { readCard } from '@/audio/playback';
import { alive, newSession, playSfx, sleep, stopAll, unlockAudio } from '@/audio/engine';
import { engageListen, releaseListen, onStopRequested } from '@/audio/keepawake';
import PaIcon from '@/ui/PaIcon.vue';

const emit = defineEmits<{ close: [] }>();

type ChannelId = 'poems' | 'rhymes' | 'stories' | 'favorites';

const CHANNELS: Array<{ id: ChannelId; zh: string; icon: string }> = [
  { id: 'poems', zh: '古诗', icon: '📜' },
  { id: 'rhymes', zh: '童谣', icon: '🎵' },
  { id: 'stories', zh: '故事', icon: '📖' },
  { id: 'favorites', zh: '最爱', icon: '❤️' },
];

const channel = ref<ChannelId>('stories');
const idx = ref(0);
const playing = ref(false);
const activeHint = ref('');

const playlist = computed<Card[]>(() => {
  if (channel.value === 'poems') return cardsOfSection('poems');
  if (channel.value === 'rhymes') return cardsOfSection('rhymes');
  if (channel.value === 'stories') return cardsOfSection('stories');
  return state.favorites.map((id) => getCard(id)).filter((c): c is Card => !!c);
});

const currentCard = computed<Card | undefined>(() => playlist.value[idx.value]);
const displayTitle = computed(() => {
  const c = currentCard.value;
  if (!c) return '暂无内容';
  if (c.type === 'story' && c.title) return `${c.title} · 第 ${c.page}/${c.pageCount} 页`;
  return c.zh;
});

const hooks = {
  onHighlight() {
    /* 听书模式闭眼听，不需要闪烁高亮 */
  },
};

let listenAlive = true;

function stopPlay(): void {
  playing.value = false;
  stopAll();
  activeHint.value = '';
}

async function runPlay(): Promise<void> {
  unlockAudio();
  if (playlist.value.length === 0) {
    activeHint.value = '这个频道还没有卡片哦';
    return;
  }
  stopAll();
  if (!listenAlive) return;
  playing.value = true;
  const ticket = newSession();
  void engageListen(`小图鉴听书中 · ${CHANNELS.find((c) => c.id === channel.value)?.zh ?? ''}`);

  while (playing.value && alive(ticket) && listenAlive) {
    const c = playlist.value[idx.value];
    if (!c) break;
    activeHint.value = c.type === 'story' ? (c.levels?.[state.ageBand ?? 'L1']?.text ?? '') : '';
    const ok = await readCard(c, ticket, hooks);
    if (!listenAlive || !playing.value || !alive(ticket) || !ok) break;
    if (!(await sleep(1100, ticket))) break;
    if (!listenAlive || !alive(ticket)) break;
    idx.value = (idx.value + 1) % playlist.value.length;
  }
  if (alive(ticket) && listenAlive) {
    playing.value = false;
    if (document.hidden) void releaseListen();
  }
}

function togglePlay(): void {
  playSfx('pop');
  if (playing.value) {
    stopPlay();
    void releaseListen();
  } else {
    void runPlay();
  }
}

function selectChannel(id: ChannelId): void {
  if (id === channel.value) return;
  playSfx('pop');
  stopPlay();
  channel.value = id;
  idx.value = 0;
  void runPlay();
}

function stepTrack(delta: number): void {
  if (playlist.value.length === 0) return;
  playSfx('soft');
  const len = playlist.value.length;
  idx.value = (idx.value + delta + len) % len;
  if (playing.value) {
    stopPlay();
    void runPlay();
  }
}

function back(): void {
  stopPlay();
  void releaseListen();
  emit('close');
}

let stopSub: { remove: () => void } | null = null;

onMounted(() => {
  listenAlive = true;
  void onStopRequested(() => {
    stopPlay();
    void releaseListen();
  }).then((s) => (stopSub = s));
  void runPlay();
});

onUnmounted(() => {
  listenAlive = false;
  stopPlay();
  void releaseListen();
  void stopSub?.remove();
});
</script>

<template>
  <div class="pa-listen pa-screen">
    <header class="pa-listen__top">
      <button type="button" class="pa-listen__back pa-hit" aria-label="返回首页" @click="back">
        <PaIcon name="home" />
      </button>
      <div class="pa-listen__head">闭眼听一听 · 护眼电台</div>
      <div class="pa-listen__count">{{ playlist.length ? `${idx + 1}/${playlist.length}` : '0' }}</div>
    </header>

    <div class="pa-listen__channels" role="tablist">
      <button
        v-for="ch in CHANNELS"
        :key="ch.id"
        type="button"
        role="tab"
        class="pa-listen__ch"
        :class="{ 'is-active': channel === ch.id }"
        @click="selectChannel(ch.id)"
      >
        <span>{{ ch.icon }}</span>
        <span>{{ ch.zh }}</span>
      </button>
    </div>

    <div class="pa-listen__center">
      <div class="pa-listen__disc" :class="{ 'is-playing': playing }">
        <span class="pa-listen__moon" aria-hidden="true">{{ currentCard?.emoji || '🌙' }}</span>
      </div>
      <div class="pa-listen__title">{{ displayTitle }}</div>
      <div class="pa-listen__sub">
        {{ activeHint || '闭上眼睛慢慢听，可以锁屏放在枕边哦' }}
      </div>
    </div>

    <div class="pa-listen__controls">
      <button type="button" class="pa-listen__nav pa-hit" aria-label="上一首" @click="stepTrack(-1)">
        <PaIcon name="chevron-left" />
      </button>
      <button type="button" class="pa-listen__play pa-hit" :aria-label="playing ? '暂停' : '播放'" @click="togglePlay">
        <PaIcon :name="playing ? 'pause' : 'play'" />
      </button>
      <button type="button" class="pa-listen__nav pa-hit" aria-label="下一首" @click="stepTrack(1)">
        <PaIcon name="chevron-right" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.pa-listen {
  background: radial-gradient(circle at 50% 35%, #26221c 0%, #14120f 75%);
  color: #f4ece1;
  padding: 10px var(--pa-gutter) calc(18px + env(safe-area-inset-bottom));
}

.pa-listen__top {
  flex: 0 0 auto;
  height: 52px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.pa-listen__back {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  color: #f4ece1;
  padding: 11px;
  flex: 0 0 44px;
}

.pa-listen__head {
  flex: 1 1 auto;
  text-align: center;
  font-size: 17px;
  font-weight: 800;
  color: #ffe3b8;
}

.pa-listen__count {
  flex: 0 0 auto;
  font-size: 13px;
  font-weight: 700;
  color: #c7bba9;
}

.pa-listen__channels {
  flex: 0 0 auto;
  display: flex;
  justify-content: center;
  gap: 8px;
  padding: 8px 0;
  flex-wrap: wrap;
}

.pa-listen__ch {
  min-height: 44px;
  padding: 8px 14px;
  border-radius: var(--pa-r-pill);
  background: rgba(255, 255, 255, 0.08);
  color: #dcd0c0;
  font-size: 15px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.pa-listen__ch.is-active {
  background: var(--pa-accent);
  color: #fff;
}

.pa-listen__center {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  text-align: center;
}

.pa-listen__disc {
  width: min(50vw, 196px);
  height: min(50vw, 196px);
  border-radius: 50%;
  background: rgba(255, 224, 168, 0.08);
  border: 2px solid rgba(255, 224, 168, 0.25);
  display: flex;
  align-items: center;
  justify-content: center;
}
.pa-listen__disc.is-playing {
  animation: paListenBreath 3s ease-in-out infinite;
}

@keyframes paListenBreath {
  0%,
  100% {
    transform: scale(1);
    box-shadow: 0 0 24px rgba(245, 144, 74, 0.16);
  }
  50% {
    transform: scale(1.06);
    box-shadow: 0 0 42px rgba(245, 144, 74, 0.34);
  }
}

.pa-listen__moon {
  font-size: clamp(64px, 18vw, 90px);
  line-height: 1;
}

.pa-listen__title {
  font-size: clamp(22px, 6vw, 28px);
  font-weight: 900;
  color: #fff2dc;
}

.pa-listen__sub {
  font-size: 16px;
  font-weight: 600;
  color: #bcae9b;
  max-width: 86%;
  line-height: 1.5;
}

.pa-listen__controls {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 24px;
  padding: 10px 0 8px;
}

.pa-listen__nav {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
  color: #f4ece1;
  padding: 13px;
}

.pa-listen__play {
  width: 78px;
  height: 78px;
  border-radius: 50%;
  background: var(--pa-accent);
  color: #fff;
  padding: 20px;
  box-shadow: var(--pa-shadow-accent);
}
</style>
