/**
 * 运行期瞬时状态（不落盘）。
 *
 * 单一播放状态机真理源：
 *   - playerStatus 明确区分 idle / speaking / cruising / looping / story_auto / mode_announce
 *   - reading 保持为衍生兼容布尔值（非 idle 即为正在朗读流程）
 */
import { computed, ref } from 'vue';

export type PlayerStatus =
  | 'idle'
  | 'speaking'
  | 'cruising'
  | 'looping'
  | 'story_auto'
  | 'mode_announce';

export type ReadingSource = 'auto' | 'cruise' | 'loop' | 'manual' | 'story_auto' | 'mode';

export interface StickerInfo {
  id: string;
  zh: string;
  emoji: string;
}

export interface CelebrationPayload {
  id: number;
  kind: 'star' | 'sticker' | 'big';
  text: string;
  emoji?: string;
  starsAdded?: number;
  sticker?: StickerInfo;
}

/** 当前播放状态机态 */
export const playerStatus = ref<PlayerStatus>('idle');

/** 是否有朗读流程正在进行（含自动朗读、巡航、单卡循环、故事连读） */
export const reading = computed(() => playerStatus.value !== 'idle' && playerStatus.value !== 'mode_announce');

/** 巡航 / 故事连播 / 循环中（底栏播放键亮起） */
export const isContinuousPlaying = computed(
  () =>
    playerStatus.value === 'cruising' ||
    playerStatus.value === 'looping' ||
    playerStatus.value === 'story_auto' ||
    playerStatus.value === 'speaking',
);

/** 当前朗读的来源 */
export const readingSource = ref<ReadingSource | null>(null);

/** 跟读等待提示（识物/古诗跟读模式时亮起“轮到你读啦”） */
export const followPromptActive = ref(false);

/** 翻页自动朗读版本号：孩子抢先主动交互触发 newSession() 时递增，阻止延迟的翻页自动朗读回头打断 */
export const autoReadVersion = ref(0);

export function invalidateAutoRead(): void {
  autoReadVersion.value++;
}

/** 全局庆祝浮层事件 */
export const celebrationEvent = ref<CelebrationPayload | null>(null);
let celebrationSeq = 0;

export function triggerCelebration(payload: Omit<CelebrationPayload, 'id'>): void {
  celebrationEvent.value = {
    id: ++celebrationSeq,
    ...payload,
  };
}

export function clearCelebration(id?: number): void {
  if (!celebrationEvent.value) return;
  if (id === undefined || celebrationEvent.value.id === id) {
    celebrationEvent.value = null;
  }
}

/** 单次运行期已颁发过“阅读完成星”的卡 id，避免反复刷同一首诗/故事 */
export const sessionReadRewarded = new Set<string>();

/** 模式确认播报完成 Promise，防止切模式语音被立即新启动的朗读自杀掐断 */
let modeAnnouncePromise: Promise<void> | null = null;

export function setModeAnnouncePromise(p: Promise<void> | null): void {
  modeAnnouncePromise = p;
}

export async function waitModeAnnounceIfAny(): Promise<void> {
  if (modeAnnouncePromise) {
    try {
      await modeAnnouncePromise;
    } catch {
      /* ignore */
    }
  }
}

export function beginReading(source: ReadingSource): void {
  readingSource.value = source;
  if (source === 'cruise') playerStatus.value = 'cruising';
  else if (source === 'loop') playerStatus.value = 'looping';
  else if (source === 'story_auto') playerStatus.value = 'story_auto';
  else if (source === 'mode') playerStatus.value = 'mode_announce';
  else playerStatus.value = 'speaking';
}

export function endReading(): void {
  playerStatus.value = 'idle';
  readingSource.value = null;
  followPromptActive.value = false;
}
