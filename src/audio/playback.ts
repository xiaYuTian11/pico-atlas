import type { Card, QuizSoundPayload } from '@/content/types';
import {
  audioAlphabetPhonics,
  audioEn,
  audioPoemFull,
  audioPoemLine,
  audioSentEn,
  audioSentZh,
  audioStory,
  audioZh,
  audioQuiz,
  audioCountUi,
  audioGuide,
} from '@/content/media';
import poemTimingsRaw from '@/content/poem-timings.json';
import { state, type PlayMode, type RateKey } from '@/state/store';
import { followPromptActive } from '@/state/runtime';
import { alive, getCurrentAudioTimeMs, newSession, playSfx, sleep, speak, stopAll } from './engine';

export interface PoemTimingItem {
  titleEndMs: number;
  lines: Array<{ startMs: number; endMs: number }>;
  durationMs: number;
}

const POEM_TIMINGS = poemTimingsRaw as Record<string, PoemTimingItem>;

/** 卡片类型 → 语速分类（家长可以给古诗/故事单独调慢） */
export function rateKeyOf(card: Card): RateKey {
  switch (card.type) {
    case 'poem':
      return 'poem';
    case 'story':
      return 'story';
    case 'number':
    case 'hundred_board':
    case 'math_combine':
    case 'quiz_shadow':
    case 'quiz_sound':
    case 'quiz_sort':
    case 'tracing':
    case 'part_to_whole':
    case 'cause_habit':
      return 'number';
    default:
      return 'object';
  }
}

/**
 * 播放编排 —— 把"卡片 + 年龄档 + 播放模式"翻译成一条朗读时间轴。
 *
 * 所有时间常量集中在这里，与 docs/asset-pipeline-spec.md §1.3 对齐。
 * 改节奏只改这一个文件。
 */

export const TIMING = {
  /** 翻页落定 → 开始朗读的留白（视觉认知窗口） */
  flipSettleMs: 520,
  /** 中文播完 → 英文开始 */
  zhToEnMs: 750,
  /** 自动巡航：一张读完 → 翻下一张 */
  cruiseGapMs: 1200,
  /** 故事整本自动翻页停留（画面消化） */
  storyPageGapMs: 1150,
  /** 单卡循环：一轮结束 → 下一轮 */
  loopGapMs: 1400,
  /** 静音巡航：纯看图停留 */
  muteCruiseHoldMs: 3000,
  /** 逐句跟读模式下留白拍子 */
  followPauseMs: 1700,
} as const;

export type HighlightTarget =
  | 'zh'
  | 'en'
  | 'sentenceZh'
  | 'sentenceEn'
  | 'poemTitle'
  | 'poemLine'
  | 'poemExplain'
  | 'storyText'
  | null;

export interface ReadHooks {
  /** 高亮某段文本（null = 清除） */
  onHighlight(target: HighlightTarget, poemLineIndex?: number): void;
}

/** 取当前年龄档的文本深度 */
export function levelOf(card: Card, band: 'L1' | 'L2' | 'L3') {
  return card.levels?.[band] ?? {};
}

/** 读完后如开启跟读模式，留出跟读节奏并亮起小提示 */
async function maybeFollowPause(ticket: number): Promise<boolean> {
  if (!state.prefs.followReadPause) return alive(ticket);
  followPromptActive.value = true;
  const ok = await sleep(TIMING.followPauseMs, ticket);
  followPromptActive.value = false;
  return ok;
}

/**
 * 读一张卡片。返回 true = 完整读完；false = 被打断/全部失败。
 * 调用方负责在打断时不再继续后续动作。
 */
export async function readCard(card: Card, ticket: number, hooks: ReadHooks): Promise<boolean> {
  if (!alive(ticket)) return false;

  const mode = state.prefs.playMode;
  if (mode === 'quiet_mute') {
    hooks.onHighlight(null);
    return true;
  }

  switch (card.type) {
    case 'poem':
      return readPoem(card, ticket, hooks);
    case 'story':
      return readStory(card, ticket, hooks);
    case 'number':
      return readNumberPrompt(card, ticket, hooks);
    case 'alphabet':
      return readAlphabet(card, ticket, hooks);
    case 'hundred_board':
    case 'math_combine':
      return readQuizPrompt(card, ticket, hooks);
    case 'quiz_sound': {
      const ok = await readQuizPrompt(card, ticket, hooks);
      if (!ok || !alive(ticket)) return false;
      const cue = (card.quizPayload as QuizSoundPayload | undefined)?.soundCue;
      if (cue && (await sleep(280, ticket))) {
        playSfx(cue);
      }
      return alive(ticket);
    }
    case 'quiz_shadow':
    case 'quiz_sort':
    case 'tracing':
    case 'part_to_whole':
    case 'cause_habit':
      return readQuizPrompt(card, ticket, hooks);
    default:
      return readObject(card, ticket, hooks);
  }
}

/* ---------------- 识物 / 图形 / 颜色 / 对比 / 画板 ---------------- */

async function readObject(card: Card, ticket: number, hooks: ReadHooks): Promise<boolean> {
  const band = state.ageBand ?? 'L1';
  const rateKey = rateKeyOf(card);

  // 1. 中文主词
  hooks.onHighlight('zh');
  const zhOk = await speak({
    url: audioZh(card.id),
    text: card.zh,
    lang: 'zh',
    ticket,
    rateKey,
  });
  if (!alive(ticket)) return false;
  hooks.onHighlight(null);
  if (!zhOk) return false;

  if (!(await maybeFollowPause(ticket))) return false;

  // 2. 中英之间的留白
  if (!(await sleep(TIMING.zhToEnMs, ticket))) return false;

  // 3. 英文主词
  if (card.en) {
    hooks.onHighlight('en');
    await speak({ url: audioEn(card.id), text: card.en, lang: 'en', ticket, rateKey });
    if (!alive(ticket)) return false;
    if (band === 'L1' && state.prefs.englishBoost) {
      if (!(await sleep(420, ticket))) return false;
      await speak({ url: audioEn(card.id), text: card.en, lang: 'en', ticket, rateKey });
      if (!alive(ticket)) return false;
    }
    hooks.onHighlight(null);
    if (!(await maybeFollowPause(ticket))) return false;
  }

  // 4. L2/L3 追加短句
  if (band !== 'L1') {
    const lv = levelOf(card, band);
    if (lv.sentence_zh) {
      if (!(await sleep(500, ticket))) return false;
      hooks.onHighlight('sentenceZh');
      await speak({ url: audioSentZh(card.id, band), text: lv.sentence_zh, lang: 'zh', ticket, rateKey });
      if (!alive(ticket)) return false;
      hooks.onHighlight(null);
    }
    if (lv.sentence_en) {
      if (!(await sleep(650, ticket))) return false;
      hooks.onHighlight('sentenceEn');
      await speak({ url: audioSentEn(card.id, band), text: lv.sentence_en, lang: 'en', ticket, rateKey });
      if (!alive(ticket)) return false;
      hooks.onHighlight(null);
    }
  }

  return true;
}

/* ---------------- ABC 字母卡：优先自然拼读音 ---------------- */

async function readAlphabet(card: Card, ticket: number, hooks: ReadHooks): Promise<boolean> {
  const letter = (card.letter ?? 'A').toUpperCase();
  hooks.onHighlight('en');
  const ok = await speak({
    url: audioAlphabetPhonics(letter),
    text: card.phonicsText ?? `${letter}, ${card.en ?? ''}`,
    lang: 'en',
    ticket,
    rateKey: 'object',
    timeoutMs: 5200,
  });
  hooks.onHighlight(null);
  return ok;
}

/* ---------------- 数数卡：进卡不剧透答案，只给温柔点数引导 ---------------- */

async function readNumberPrompt(card: Card, ticket: number, hooks: ReadHooks): Promise<boolean> {
  void card;
  hooks.onHighlight(null);
  if (state.prefs.numberLang === 'en') {
    return speak({
      url: audioCountUi('en_count_prompt'),
      text: "Let's tap and count together!",
      lang: 'en',
      ticket,
      rateKey: 'number',
    });
  }
  return speak({
    url: audioGuide('number') ?? audioCountUi('count_ask'),
    text: '点一点，数一数，一起数吧。',
    lang: 'zh',
    ticket,
    rateKey: 'number',
  });
}

/* ---------------- 古诗 / 童谣：三模式单轨连贯 + 精准时间戳同步 ---------------- */

async function readPoem(card: Card, ticket: number, hooks: ReadHooks): Promise<boolean> {
  const rateKey: RateKey = 'poem';
  const lines = card.lines ?? [];
  const poemMode = state.prefs.poemReadMode ?? 'full';

  // 模式 C：白话讲诗（家长浅释）
  if (poemMode === 'explain' && card.parentGuide?.explain) {
    hooks.onHighlight('poemExplain');
    const ok = await speak({
      url: undefined,
      text: `${card.zh}。${card.parentGuide.explain}`,
      lang: 'zh',
      ticket,
      rateKey,
      timeoutMs: 16000,
    });
    hooks.onHighlight(null);
    return ok;
  }

  // 模式 B：逐句跟读（逐句音频 + 停顿留白让孩子开口）
  if (poemMode === 'follow' || !audioPoemFull(card.id)) {
    hooks.onHighlight('poemTitle');
    await speak({ url: audioZh(card.id), text: card.zh, lang: 'zh', ticket, rateKey });
    if (!alive(ticket)) {
      hooks.onHighlight(null);
      return false;
    }
    if (!(await sleep(420, ticket))) return false;

    for (let i = 0; i < lines.length; i++) {
      if (!alive(ticket)) {
        hooks.onHighlight(null);
        return false;
      }
      hooks.onHighlight('poemLine', i);
      const lineAudio = audioPoemLine(card.id, i + 1);
      await speak({ url: lineAudio, text: lines[i], lang: 'zh', ticket, rateKey });
      if (!alive(ticket)) {
        hooks.onHighlight(null);
        return false;
      }
      followPromptActive.value = true;
      const stayed = await sleep(poemMode === 'follow' ? TIMING.followPauseMs : 450, ticket);
      followPromptActive.value = false;
      if (!stayed) {
        hooks.onHighlight(null);
        return false;
      }
    }
    hooks.onHighlight(null);
    return true;
  }

  // 模式 A（默认）：整首连贯单轨吟诵（先题名作者后整首，无句间硬断裂）
  const full = audioPoemFull(card.id)!;
  const timing = POEM_TIMINGS[card.id];
  const titlePrefix = card.dynasty && card.author ? `${card.zh}，${card.dynasty}，${card.author}。` : `${card.zh}。`;
  const fullText = titlePrefix + lines.join('');

  let rafId = 0;
  let fallbackTimer: ReturnType<typeof setInterval> | null = null;
  const stopSync = (): void => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (fallbackTimer) clearInterval(fallbackTimer);
    fallbackTimer = null;
  };

  if (timing && timing.lines.length > 0) {
    hooks.onHighlight('poemTitle');
    const syncLoop = (): void => {
      if (!alive(ticket)) {
        stopSync();
        return;
      }
      const ms = getCurrentAudioTimeMs();
      if (ms >= 0) {
        if (ms < timing.titleEndMs) {
          hooks.onHighlight('poemTitle');
        } else {
          let hit = timing.lines.length - 1;
          for (let i = 0; i < timing.lines.length; i++) {
            if (ms <= timing.lines[i]!.endMs) {
              hit = i;
              break;
            }
          }
          hooks.onHighlight('poemLine', hit);
        }
      }
      rafId = requestAnimationFrame(syncLoop);
    };
    rafId = requestAnimationFrame(syncLoop);
  } else {
    // 尚未生成时间戳时的优雅近似兜底
    const el = new Audio(full);
    const dur = await getDuration(el);
    if (!alive(ticket)) return false;
    const perLine = dur > 0 && lines.length > 0 ? (dur / (lines.length + 0.6)) * 1000 : 1800;
    let step = -1;
    hooks.onHighlight('poemTitle');
    fallbackTimer = setInterval(() => {
      if (!alive(ticket)) {
        stopSync();
        return;
      }
      step++;
      if (step < lines.length) hooks.onHighlight('poemLine', step);
    }, perLine);
  }

  const ok = await speak({ url: full, text: fullText, lang: 'zh', ticket, rateKey, timeoutMs: 35000 });
  stopSync();
  hooks.onHighlight(null);
  return ok;
}

function getDuration(el: HTMLAudioElement): Promise<number> {
  return new Promise((resolve) => {
    const finish = (v: number): void => {
      try {
        el.removeAttribute('src');
        el.load();
      } catch {
        /* ignore */
      }
      resolve(v);
    };
    if (Number.isFinite(el.duration) && el.duration > 0) {
      finish(el.duration);
      return;
    }
    const done = (): void => finish(el.duration || 0);
    el.addEventListener('loadedmetadata', done, { once: true });
    el.addEventListener('error', () => finish(0), { once: true });
    el.load();
    setTimeout(() => finish(el.duration || 0), 1200);
  });
}

/* ---------------- 故事：单页预烘焙连贯正文（不再叠一层浏览器 TTS 报题） ---------------- */

async function readStory(card: Card, ticket: number, hooks: ReadHooks): Promise<boolean> {
  const band = state.ageBand ?? 'L1';
  const lv = levelOf(card, band);
  const text = lv.text ?? card.zh;

  hooks.onHighlight('storyText');
  const ok = await speak({
    url: audioStory(card.id, band),
    text,
    lang: 'zh',
    ticket,
    rateKey: 'story',
    timeoutMs: 25000,
  });
  hooks.onHighlight(null);
  return ok;
}

/* ---------------- 益智：读题面 ---------------- */

async function readQuizPrompt(card: Card, ticket: number, hooks: ReadHooks): Promise<boolean> {
  hooks.onHighlight('zh');
  const ok = await speak({
    url: audioQuiz(card.id) ?? audioZh(card.id),
    text: card.zh,
    lang: 'zh',
    ticket,
    rateKey: rateKeyOf(card),
  });
  hooks.onHighlight(null);
  return ok;
}

/* ---------------- 单卡点击：点哪读哪 ---------------- */

export async function readPart(card: Card, part: HighlightTarget, poemLineIndex?: number): Promise<boolean> {
  const mode = state.prefs.playMode;
  const rateKey = rateKeyOf(card);

  stopAll();
  const t = newSession();

  if (mode === 'quiet_mute') {
    return true;
  }

  switch (part) {
    case 'zh': {
      playSfx(card.sound ?? 'pop');
      if (card.type === 'alphabet') {
        const letter = (card.letter ?? 'A').toUpperCase();
        return speak({
          url: audioAlphabetPhonics(letter),
          text: card.phonicsText ?? `${letter}, ${card.en ?? ''}`,
          lang: 'en',
          ticket: t,
          rateKey,
        });
      }
      return speak({ url: audioZh(card.id), text: card.zh, lang: 'zh', ticket: t, rateKey });
    }
    case 'en': {
      const enId = card.refCardId ?? card.id;
      return speak({ url: audioEn(enId) ?? audioEn(card.id), text: card.en ?? '', lang: 'en', ticket: t, rateKey });
    }
    case 'sentenceZh': {
      const band = state.ageBand ?? 'L1';
      const lv = levelOf(card, band);
      const sentBand = card.type === 'alphabet' && band === 'L3' ? 'L2' : band;
      return speak({
        url: audioSentZh(card.id, sentBand) ?? audioSentZh(card.id, band),
        text: lv.sentence_zh ?? '',
        lang: 'zh',
        ticket: t,
        rateKey,
      });
    }
    case 'sentenceEn': {
      const band = state.ageBand ?? 'L1';
      const lv = levelOf(card, band);
      const effectiveBand =
        lv.sentence_en
          ? card.type === 'alphabet' && band === 'L3'
            ? 'L2'
            : band
          : band === 'L1' && state.prefs.englishBoost
            ? 'L2'
            : band;
      const effText = lv.sentence_en ?? (effectiveBand === 'L2' ? levelOf(card, 'L2').sentence_en : undefined);
      return speak({
        url: audioSentEn(card.id, effectiveBand) ?? audioSentEn(card.id, band),
        text: effText ?? '',
        lang: 'en',
        ticket: t,
        rateKey,
      });
    }
    case 'poemTitle':
      return speak({ url: audioZh(card.id), text: card.zh, lang: 'zh', ticket: t, rateKey });
    case 'poemLine': {
      const lines = card.lines ?? [];
      const i = poemLineIndex ?? 0;
      return speak({
        url: audioPoemLine(card.id, i + 1),
        text: lines[i] ?? '',
        lang: 'zh',
        ticket: t,
        rateKey,
      });
    }
    case 'storyText': {
      const band = state.ageBand ?? 'L1';
      const lv = levelOf(card, band);
      return speak({
        url: audioStory(card.id, band),
        text: lv.text ?? card.zh,
        lang: 'zh',
        ticket: t,
        rateKey,
        timeoutMs: 18000,
      });
    }
    default:
      return true;
  }
}

/** 当前模式是否会自动朗读（翻页即读 / 单卡循环） */
export function autoReadsOnFlip(mode: PlayMode = state.prefs.playMode): boolean {
  return mode === 'flip_and_read' || mode === 'single_loop';
}
