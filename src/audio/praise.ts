/**
 * 正向鼓励与温和引导语音池。
 *
 * 彻底告别机械默认 TTS，优先播预烘焙温和女声 praise_1..8 / encourage_1..3，
 * 同时配合清脆音效与可重入票据。
 */
import { audioEncourage, audioPraise, audioUi } from '@/content/media';
import { newSession, playSfx, speak } from './engine';

export const PRAISE_LINES = [
  '哇，太棒啦！你真聪明！',
  '好厉害呀，答对啦！',
  '真聪明，一眼就找对啦！',
  '太厉害了，给你点个大大的赞！',
  '好棒好棒，继续加油哦！',
  '哇塞，小脑袋真灵光！',
  '答得又快又好，真棒！',
  '太棒啦，送你一颗闪亮亮的小星星！',
] as const;

export const ENCOURAGE_LINES = [
  '没关系哦，我们再仔细看一看。',
  '差一点点啦，再试一次吧！',
  '慢慢想一想，你一定可以的！',
] as const;

export type PraiseKind = 'quiz' | 'story' | 'poem' | 'draw' | 'quest' | 'sticker';

const KIND_AUDIO: Partial<Record<PraiseKind, { key: string; text: string }>> = {
  story: { key: 'story_done', text: '太棒啦，你听完了一整本故事书，送你一颗小星星！' },
  poem: { key: 'poem_done', text: '读得真好听，给你鼓鼓掌！' },
  draw: { key: 'draw_saved', text: '哇，画得真好看，已经存进宝宝画廊啦！' },
  quest: { key: 'quest_all_done', text: '太厉害啦，今天的小冒险全部完成啦，送你一枚小贴纸！' },
  sticker: { key: 'sticker_unlock', text: '哇，你获得了一枚新贴纸，快去贴纸屋看看吧！' },
};

let praiseCursor = Math.floor(Math.random() * PRAISE_LINES.length);
let encourageCursor = 0;

export function pickPraiseText(): { index: number; text: string } {
  praiseCursor = (praiseCursor + 1) % PRAISE_LINES.length;
  return { index: praiseCursor + 1, text: PRAISE_LINES[praiseCursor]! };
}

export async function playPraise(opts?: {
  text?: string;
  kind?: PraiseKind;
  ticket?: number;
  silentSfx?: boolean;
}): Promise<boolean> {
  const kind = opts?.kind;
  if (!opts?.silentSfx) {
    playSfx(kind === 'sticker' || kind === 'quest' ? 'fanfare' : 'chime');
    setTimeout(() => playSfx(kind === 'poem' || kind === 'story' ? 'applause' : 'sparkle'), 180);
  }

  const ticket = opts?.ticket ?? newSession();
  const special = kind ? KIND_AUDIO[kind] : undefined;
  if (special) {
    return speak({
      url: audioUi(special.key),
      text: opts?.text ?? special.text,
      lang: 'zh',
      ticket,
      rateKey: 'object',
      timeoutMs: 8000,
    });
  }

  const { index, text } = pickPraiseText();
  return speak({
    url: audioPraise(index),
    text: opts?.text ?? text,
    lang: 'zh',
    ticket,
    rateKey: 'number',
    timeoutMs: 6000,
  });
}

export async function playEncourageRetry(customText?: string, ticket?: number): Promise<boolean> {
  playSfx('soft');
  encourageCursor = (encourageCursor + 1) % ENCOURAGE_LINES.length;
  const idx = encourageCursor + 1;
  const t = ticket ?? newSession();
  return speak({
    url: audioEncourage(idx),
    text: customText ?? ENCOURAGE_LINES[encourageCursor]!,
    lang: 'zh',
    ticket: t,
    rateKey: 'number',
    timeoutMs: 5000,
  });
}
