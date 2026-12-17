/**
 * 音频引擎 —— 会话作废机制（全项目最关键的一段）。
 *
 * 问题：3 岁孩子会在朗读过程中疯狂点击/翻页。如果只用 setTimeout + audio.play，
 * 会出现"幽灵播放"：上一张卡片的朗读在翻页后才冒出来。
 *
 * 解法：全局递增 playSessionId。每次朗读流程持有一个票据，
 * 任何打断动作（翻页/暂停/返回/切模式/切后台）都把票据作废。
 * 所有 await 点回来后第一件事就是检查票据是否还有效。
 *
 * 音频来源优先级：
 *   1. 预烘焙 mp3（public/media/audio/**）
 *   2. Web Speech（仅开发期兜底，上线禁止依赖，见 PRD 红线）
 *
 * 关键：Audio 实例池化复用。绝不每次 new Audio —— 狂点场景下会造成解码风暴。
 */

import { audioSfx } from '@/content/media';
import { invalidateAutoRead } from '@/state/runtime';
import { rateFor, state, type RateKey } from '@/state/store';

let sessionId = 0;
let playAttemptSeq = 0;
let currentTrack: HTMLAudioElement | null = null;
let activeCancel: (() => void) | null = null;
let speakSeq = 0;

/** 全局唯一人声/朗读音频通道：物理杜绝两首诗或两段故事同时出声 */
const speechEl = new Audio();
speechEl.preload = 'auto';
let speechMetaCleanup: (() => void) | null = null;

/** 音效池：仅用于短促点击/动物拟声，独立于人声主轨 */
const MAX_SFX_POOL = 24;
const sfxPool = new Map<string, HTMLAudioElement>();
const preloadedUrls = new Set<string>();

function acquireSfx(url: string): HTMLAudioElement {
  let el = sfxPool.get(url);
  if (el) {
    sfxPool.delete(url);
    sfxPool.set(url, el);
    return el;
  }
  if (sfxPool.size >= MAX_SFX_POOL) {
    const firstKey = sfxPool.keys().next().value;
    if (firstKey) {
      const old = sfxPool.get(firstKey);
      try {
        old?.pause();
        old?.removeAttribute('src');
        old?.load();
      } catch {
        /* ignore */
      }
      sfxPool.delete(firstKey);
    }
  }
  el = new Audio();
  el.preload = 'auto';
  el.src = url;
  sfxPool.set(url, el);
  return el;
}

/** 当前正在播放音轨的已播放毫秒数（用于古诗/故事单时钟同步高亮） */
export function getCurrentAudioTimeMs(): number {
  if (!currentTrack || currentTrack.paused) return -1;
  const sec = currentTrack.currentTime;
  return Number.isFinite(sec) ? Math.max(0, sec * 1000) : 0;
}

export function getCurrentTrack(): HTMLAudioElement | null {
  return currentTrack;
}

/** 预热缓存一组 URL（只拉网络/磁盘缓存，绝不占用或启动多余音频解码器） */
export function preload(urls: Array<string | undefined>): void {
  if (preloadedUrls.size > 160) preloadedUrls.clear();
  for (const u of urls) {
    if (!u || preloadedUrls.has(u)) continue;
    preloadedUrls.add(u);
    void fetch(u, { cache: 'force-cache' }).catch(() => {
      preloadedUrls.delete(u);
    });
  }
}

/** 当前会话票据 */
export function currentSession(): number {
  return sessionId;
}

/** 清空正在发声的通道并立即唤醒所有悬空 Promise */
function cancelCurrentTrack(): void {
  playAttemptSeq++;
  if (activeCancel) {
    const fn = activeCancel;
    activeCancel = null;
    fn();
  }
  if (speechMetaCleanup) {
    speechMetaCleanup();
    speechMetaCleanup = null;
  }
  speechEl.onended = null;
  speechEl.onerror = null;
  try {
    speechEl.pause();
    if (speechEl.readyState > 0) speechEl.currentTime = 0;
  } catch {
    /* ignore */
  }
  currentTrack = null;
  if ('speechSynthesis' in window) {
    try {
      speechSynthesis.cancel();
    } catch {
      /* 无 TTS 环境 */
    }
  }
}

/** 作废所有进行中的播放（原子打断） */
export function stopAll(): void {
  sessionId++;
  speakSeq++;
  cancelCurrentTrack();
}

/** 新开一个朗读会话：先强制停净上一条，再发新票据 */
export function newSession(): number {
  sessionId++;
  speakSeq++;
  invalidateAutoRead();
  cancelCurrentTrack();
  return sessionId;
}

/** 票据是否还有效 */
export function alive(ticket: number): boolean {
  return ticket === sessionId;
}

/**
 * 会话安全 sleep：期间若被作废，立即返回 false 终止流程。
 * 替代裸 setTimeout，是消灭幽灵播放的核心。
 */
export function sleep(ms: number, ticket: number): Promise<boolean> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(alive(ticket)), ms);
    // 被打断时也要尽快释放，不等到超时
    const check = setInterval(() => {
      if (!alive(ticket)) {
        clearTimeout(t);
        clearInterval(check);
        resolve(false);
      }
    }, 60);
    setTimeout(() => clearInterval(check), ms + 10);
  });
}

interface SpeakOptions {
  /** 预烘焙音频 URL；没有则走 WebSpeech */
  url?: string;
  /** WebSpeech 兜底文本 */
  text: string;
  lang?: 'zh' | 'en';
  ticket: number;
  /** 超时保护（毫秒），防止卡死 */
  timeoutMs?: number;
  /** 内容类别，用于取分类语速（缺省用全局档） */
  rateKey?: RateKey;
  /** 临时覆盖语速（引导语、报数等不想跟随家长档位时用） */
  rate?: number;
  /** 仅用于模式切换语音提示等，允许在切换为静音时说完当前这句 */
  allowWhenMuted?: boolean;
}

/**
 * 播一段音频，等它播完（或被打断）。
 * 返回 true = 正常播完；false = 被打断 / 失败。
 */
type AudioOutcome = 'ok' | 'cancelled' | 'error';

export async function speak(opts: SpeakOptions): Promise<boolean> {
  const { url, text, lang = 'zh', ticket, timeoutMs = 8000, allowWhenMuted = false } = opts;
  const rate = opts.rate && opts.rate > 0 ? opts.rate : rateFor(opts.rateKey);

  if (!alive(ticket)) return false;
  if (!allowWhenMuted && state.prefs.playMode === 'quiet_mute') {
    // 静音模式下不发声，但仍走完节奏（由调用方决定是否 sleep）
    return true;
  }

  // 打断上一段（同一时刻只允许一段，且立刻 resolve 上一段的 Promise 不留悬挂）
  cancelCurrentTrack();
  if (!alive(ticket)) return false;

  if (url) {
    const res = await speakAudio(url, ticket, timeoutMs, rate);
    if (res === 'ok') return alive(ticket);
    // 只有在没被打断且文件真正加载/播放失败时，才安全回退 WebSpeech
    if (res === 'error' && alive(ticket) && text) {
      return speakWebSpeech(text, lang, ticket, timeoutMs, rate);
    }
    return false;
  }
  return speakWebSpeech(text, lang, ticket, timeoutMs, rate);
}

function speakAudio(url: string, ticket: number, timeoutMs: number, rate: number): Promise<AudioOutcome> {
  return new Promise((resolve) => {
    if (!alive(ticket)) {
      resolve('cancelled');
      return;
    }
    const attempt = ++playAttemptSeq;
    const el = speechEl;
    currentTrack = el;

    let settled = false;
    let guard: ReturnType<typeof setTimeout> | undefined;
    const onMeta = (): void => {
      const dur = el.duration;
      if (Number.isFinite(dur) && dur > 0) {
        armGuard(Math.max(timeoutMs, (dur / rate) * 1000 + 3000));
      }
    };
    const finish = (outcome: AudioOutcome): void => {
      if (settled) return;
      settled = true;
      if (activeCancel === onCancel) activeCancel = null;
      if (guard !== undefined) clearTimeout(guard);
      el.removeEventListener('loadedmetadata', onMeta);
      if (speechMetaCleanup === cleanupMeta) speechMetaCleanup = null;
      el.onended = null;
      el.onerror = null;
      if (outcome !== 'ok') {
        try {
          el.pause();
        } catch {
          /* ignore */
        }
        if (currentTrack === el) currentTrack = null;
      } else {
        try {
          el.pause();
        } catch {
          /* ignore */
        }
        if (currentTrack === el) currentTrack = null;
      }
      resolve(outcome);
    };
    const cleanupMeta = (): void => el.removeEventListener('loadedmetadata', onMeta);
    speechMetaCleanup = cleanupMeta;

    const onCancel = (): void => finish('cancelled');
    activeCancel = onCancel;

    const armGuard = (ms: number): void => {
      if (settled) return;
      if (guard !== undefined) clearTimeout(guard);
      guard = setTimeout(() => {
        finish(alive(ticket) ? 'ok' : 'cancelled');
      }, ms);
    };

    try {
      el.pause();
    } catch {
      /* ignore */
    }
    if (el.getAttribute('src') !== url) {
      el.setAttribute('src', url);
    } else {
      try {
        el.currentTime = 0;
      } catch {
        /* ignore */
      }
    }

    // 语速：家长可在设置里按内容类型分别调慢。preservesPitch 保证变速不变调。
    el.preservesPitch = true;
    (el as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
    el.playbackRate = rate;
    el.defaultPlaybackRate = rate;

    el.addEventListener('loadedmetadata', onMeta);
    armGuard(timeoutMs);
    onMeta();

    el.onended = () => {
      finish(alive(ticket) ? 'ok' : 'cancelled');
    };
    el.onerror = () => {
      finish(alive(ticket) ? 'error' : 'cancelled');
    };

    try {
      el.currentTime = 0;
    } catch {
      /* 等待 metadata */
    }
    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (settled || !alive(ticket) || attempt !== playAttemptSeq) {
          finish('cancelled');
        }
      }).catch((err: unknown) => {
        const name = (err as { name?: string })?.name;
        if (!alive(ticket) || attempt !== playAttemptSeq || name === 'AbortError') {
          finish('cancelled');
        } else {
          finish('error');
        }
      });
    }
  });
}

function speakWebSpeech(
  text: string,
  lang: 'zh' | 'en',
  ticket: number,
  timeoutMs: number,
  rate: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window) || !text) {
      resolve(false);
      return;
    }
    const seq = ++speakSeq;
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      if (activeCancel === onCancel) activeCancel = null;
      clearTimeout(guard);
      resolve(ok);
    };
    const onCancel = (): void => finish(false);
    activeCancel = onCancel;

    // 按字数估个说话时长来定超时：短句 8 秒够，故事整段就不够了。
    const estimatedMs = ((lang === 'en' ? 80 : 240) * text.length) / Math.min(2, 0.75 * rate);
    const guard = setTimeout(() => finish(alive(ticket)), Math.max(timeoutMs, estimatedMs + 1500));

    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'en' ? 'en-US' : 'zh-CN';
      u.rate = Math.min(2, (lang === 'en' ? 0.78 : 0.72) * rate);
      u.pitch = 1.05;
      u.onend = () => {
        if (seq === speakSeq) finish(alive(ticket));
      };
      u.onerror = () => finish(false);
      speechSynthesis.speak(u);
    } catch {
      finish(false);
    }
  });
}

/* ---------------- 合成音效（Web Audio，零素材） ---------------- */

let audioCtx: AudioContext | null = null;

function ctx(): AudioContext | null {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    return audioCtx;
  }
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  audioCtx = new AC();
  return audioCtx;
}

/** 首次用户手势时调用，解锁 iOS 音频 */
export function unlockAudio(): void {
  const c = ctx();
  if (c && c.state === 'suspended') void c.resume();
}

type SfxName =
  | 'pop'
  | 'chime'
  | 'meow'
  | 'bark'
  | 'didi'
  | 'train'
  | 'water'
  | 'yawn'
  | 'sparkle'
  | 'soft'
  | 'duck'
  | 'rooster'
  | 'rain'
  | 'sheep'
  | 'bird'
  | 'cow'
  | 'pig'
  | 'frog'
  | 'lion'
  | 'elephant'
  | 'siren'
  | 'airplane'
  | 'wind'
  | 'thunder'
  | 'drum'
  | 'bell'
  | 'eat'
  | 'applause'
  | 'fanfare';

/**
 * 播一个音效。
 * 优先用 public/media/audio/sfx/<name>.mp3（真实录音）；
 * 没有则用 Web Audio 合成，保证"任何点击都有声音反馈"。
 */
export function playSfx(name: string): void {
  if (!state.prefs.soundFx) return;
  const real = audioSfx(name);
  if (real) {
    const el = acquireSfx(real);
    el.currentTime = 0;
    void el.play().catch(() => synth(name as SfxName));
    return;
  }
  synth(name as SfxName);
}

/**
 * 合成音效（无素材时的兜底）。
 *
 * 原则：**宁可"像"，不可"响"**。
 * 3 岁对声音的辨识比成人敏感 —— 一声假猫叫会立刻被识破，
 * 所以这里用"基频滑移 + 共振峰滤波 + 噪声气息"三层叠加，
 * 而不是一个正弦音敷衍过去。
 *
 * 想更真实：把真实录音放进 public/media/audio/sfx/<name>.mp3，
 * playSfx 会优先用它，这里就自动退居兜底。
 */
function synth(name: SfxName): void {
  const c = ctx();
  if (!c) return;
  const t = c.currentTime;
  const master = c.createGain();
  master.gain.value = 1;
  master.connect(c.destination);

  /** 单音：可给起点/终点频率做滑音 */
  const tone = (
    freq: number,
    type: OscillatorType,
    dur: number,
    peak: number,
    delay = 0,
    endFreq?: number,
  ): void => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t + delay);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + delay + dur);
    gain.gain.setValueAtTime(peak, t + delay);
    gain.gain.exponentialRampToValueAtTime(0.004, t + delay + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t + delay);
    osc.stop(t + delay + dur + 0.02);
  };

  /** 噪声：气息、水、脚步、火车都靠它 */
  const noise = (
    dur: number,
    type: BiquadFilterType,
    freq: number,
    q: number,
    peak: number,
    delay = 0,
    endFreq?: number,
  ): void => {
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = type;
    filt.Q.value = q;
    filt.frequency.setValueAtTime(freq, t + delay);
    if (endFreq) filt.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), t + delay + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(peak, t + delay);
    g.gain.exponentialRampToValueAtTime(0.002, t + delay + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(master);
    src.start(t + delay);
    src.stop(t + delay + dur + 0.02);
  };

  /** 滑音 + 颤音：猫叫、羊叫这类"活物"的声音（delay 可选，支持多声连叫） */
  const voice = (
    startFreq: number,
    midFreq: number,
    endFreq: number,
    dur: number,
    peak: number,
    vibratoHz = 6,
    delay = 0,
  ): void => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startFreq, t + delay);
    osc.frequency.linearRampToValueAtTime(midFreq, t + delay + dur * 0.45);
    osc.frequency.linearRampToValueAtTime(endFreq, t + delay + dur);

    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    lfo.frequency.value = vibratoHz;
    lfoGain.gain.value = midFreq * 0.03;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const formant = c.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(midFreq * 2.4, t + delay);
    formant.Q.value = 1.6;

    gain.gain.setValueAtTime(0.001, t + delay);
    gain.gain.linearRampToValueAtTime(peak, t + delay + 0.06);
    gain.gain.setValueAtTime(peak, t + delay + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.002, t + delay + dur);

    osc.connect(formant);
    formant.connect(gain);
    gain.connect(master);
    osc.start(t + delay);
    osc.stop(t + delay + dur + 0.02);
    lfo.start(t + delay);
    lfo.stop(t + delay + dur + 0.02);
  };

  switch (name) {
    case 'chime':
      tone(523.25, 'sine', 0.42, 0.2, 0);
      tone(659.25, 'sine', 0.42, 0.18, 0.06);
      tone(783.99, 'sine', 0.45, 0.16, 0.12);
      break;

    case 'sparkle':
      [880, 1100, 1320, 1540].forEach((f, i) => tone(f, 'sine', 0.22, 0.13, i * 0.05));
      noise(0.3, 'highpass', 6000, 0.7, 0.05, 0);
      break;

    case 'meow':
      voice(430, 780, 520, 0.46, 0.16, 7);
      noise(0.18, 'bandpass', 1400, 1.4, 0.05, 0.04);
      break;

    case 'bark':
      noise(0.12, 'bandpass', 900, 1.1, 0.34, 0, 420);
      tone(190, 'square', 0.1, 0.12, 0, 120);
      noise(0.12, 'bandpass', 900, 1.1, 0.3, 0.16, 420);
      tone(190, 'square', 0.1, 0.11, 0.16, 120);
      break;

    case 'didi':
      tone(330, 'square', 0.22, 0.14, 0);
      tone(392, 'square', 0.22, 0.12, 0.26);
      break;

    case 'train':
      tone(220, 'sawtooth', 1.15, 0.14, 0);
      tone(277, 'sawtooth', 1.15, 0.12, 0);
      noise(1.0, 'lowpass', 700, 0.8, 0.06, 0);
      [0, 0.18, 0.36, 0.54, 0.72].forEach((d) => tone(90, 'sine', 0.1, 0.1, d, 70));
      break;

    case 'water':
      noise(0.55, 'bandpass', 1500, 0.7, 0.1, 0, 900);
      [0, 0.09, 0.17, 0.26].forEach((d, i) => tone(600 + i * 160, 'sine', 0.11, 0.1, d, 900 + i * 180));
      break;

    case 'yawn':
      tone(320, 'sine', 0.95, 0.14, 0, 190);
      noise(0.5, 'bandpass', 800, 0.9, 0.04, 0.15);
      break;

    case 'soft':
      tone(300, 'sine', 0.13, 0.09);
      break;

    case 'duck':
      // 嘎嘎：三声短促的哑嗓音，带鼻腔共振峰
      voice(310, 520, 350, 0.14, 0.22, 11);
      voice(295, 500, 340, 0.14, 0.2, 11, 0.18);
      voice(305, 515, 345, 0.16, 0.18, 11, 0.36);
      break;

    case 'rooster':
      // 喔喔喔：四段明亮打鸣（喔-喔-喔-喔~~）
      voice(430, 660, 540, 0.16, 0.18, 6);
      voice(520, 820, 720, 0.2, 0.18, 6, 0.2);
      voice(560, 940, 780, 0.26, 0.17, 6, 0.44);
      voice(540, 760, 420, 0.42, 0.15, 5, 0.74);
      break;

    case 'rain':
      // 哗哗：宽频噪声从高空洒下，高频渐软 + 轻水滴
      noise(1.3, 'highpass', 1800, 0.4, 0.16, 0, 900);
      noise(1.3, 'bandpass', 700, 0.5, 0.12);
      [0.12, 0.38, 0.68].forEach((d) => tone(920, 'sine', 0.08, 0.06, d, 1380));
      break;

    case 'sheep':
      // 咩：颤音明显的鼻音嗓，抖动感更强
      voice(520, 450, 340, 0.62, 0.19, 14);
      noise(0.55, 'bandpass', 950, 1.2, 0.035, 0.05);
      break;

    case 'bird':
      // 叽叽喳喳：高频短音多连跳跃
      tone(2500, 'sine', 0.07, 0.11, 0, 3250);
      tone(2850, 'sine', 0.06, 0.1, 0.1, 2400);
      tone(2550, 'sine', 0.07, 0.09, 0.19, 3350);
      tone(3100, 'sine', 0.06, 0.08, 0.28, 2600);
      tone(2700, 'sine', 0.08, 0.09, 0.39, 3400);
      break;

    case 'cow':
      // 哞：低沉厚实的长音
      voice(125, 165, 118, 0.72, 0.22, 4);
      noise(0.45, 'lowpass', 380, 0.8, 0.05, 0.08);
      break;

    case 'pig':
      // 哼哼：两声短促鼻音呼噜
      noise(0.14, 'bandpass', 420, 2.2, 0.24, 0, 260);
      tone(145, 'sawtooth', 0.13, 0.12, 0, 115);
      noise(0.16, 'bandpass', 440, 2.2, 0.22, 0.2, 270);
      tone(155, 'sawtooth', 0.15, 0.11, 0.2, 120);
      break;

    case 'frog':
      // 呱呱：两声清脆弹跳咕呱
      voice(260, 460, 280, 0.12, 0.2, 18);
      voice(280, 510, 300, 0.13, 0.19, 18, 0.2);
      break;

    case 'lion':
      // 吼呜：低频嘶吼带气声
      noise(0.55, 'bandpass', 480, 0.7, 0.26, 0, 220);
      voice(190, 240, 130, 0.52, 0.18, 9);
      break;

    case 'elephant':
      // 嘟——帕：上扬小号般的象鸣
      voice(320, 680, 540, 0.56, 0.19, 6);
      noise(0.35, 'bandpass', 1100, 0.9, 0.07, 0.05);
      break;

    case 'siren':
      // 嘀嘟嘀嘟：警车/救护车温和双音
      tone(660, 'sine', 0.22, 0.14, 0, 820);
      tone(520, 'sine', 0.22, 0.14, 0.24, 480);
      tone(660, 'sine', 0.22, 0.12, 0.48, 820);
      break;

    case 'airplane':
      // 呼呼飞行滑过
      noise(0.75, 'bandpass', 520, 0.7, 0.14, 0, 260);
      tone(160, 'triangle', 0.65, 0.09, 0, 110);
      break;

    case 'wind':
      // 呼呼风声
      noise(0.95, 'bandpass', 620, 1.5, 0.15, 0, 340);
      break;

    case 'thunder':
      // 轰隆隆
      noise(0.85, 'lowpass', 260, 0.6, 0.28, 0, 90);
      tone(72, 'sine', 0.45, 0.16, 0.05, 42);
      break;

    case 'drum':
      // 咚咚敲小鼓
      tone(150, 'sine', 0.16, 0.28, 0, 68);
      noise(0.08, 'lowpass', 600, 0.8, 0.14, 0);
      tone(155, 'sine', 0.16, 0.24, 0.2, 70);
      break;

    case 'bell':
      // 叮铃铃
      tone(1046, 'sine', 0.25, 0.15, 0);
      tone(1318, 'sine', 0.25, 0.13, 0.09);
      tone(1568, 'sine', 0.35, 0.12, 0.18);
      break;

    case 'eat':
      // 咔嚓咔嚓咬一口
      noise(0.09, 'bandpass', 1700, 1.2, 0.22, 0, 800);
      noise(0.09, 'bandpass', 1900, 1.2, 0.2, 0.14, 900);
      break;

    case 'applause':
      // 轻轻鼓掌拍手（6 次清脆掌声）
      [0, 0.08, 0.16, 0.24, 0.33, 0.42].forEach((d) =>
        noise(0.07, 'bandpass', 1800, 0.8, 0.16, d, 900),
      );
      break;

    case 'fanfare':
      // 过关小号四连音
      tone(523.25, 'triangle', 0.14, 0.16, 0);
      tone(659.25, 'triangle', 0.14, 0.16, 0.11);
      tone(783.99, 'triangle', 0.16, 0.17, 0.22);
      tone(1046.5, 'triangle', 0.42, 0.19, 0.34);
      break;

    case 'pop':
    default:
      tone(520, 'sine', 0.1, 0.22, 0, 260);
      noise(0.05, 'bandpass', 1200, 0.9, 0.04);
      break;
  }
}
