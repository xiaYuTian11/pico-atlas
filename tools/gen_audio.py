#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
语音批量生成（edge-tts，免费、离线可重跑、无需 key）。

为什么必须预烘焙、不能用 WebSpeech：
  1. WebSpeech 的韵律是系统 TTS，机械、断句差、声调常错；
  2. 每台设备音色不一样，孩子听到的"妈妈的声音"会变；
  3. 无网/飞行模式直接失声。

产物（与 src/content/media.ts 的查找规则一一对应）：
  media/audio/zh/<id>.mp3            中文主词
  media/audio/en/<id>.mp3            英文主词
  media/audio/sent/zh/<id>_<band>.mp3 中文短句（按年龄档）
  media/audio/sent/en/<id>_<band>.mp3 英文短句
  media/audio/poem/<id>.mp3          古诗整首
  media/audio/poem/<id>_<n>.mp3      古诗第 n 句（1..4）
  media/audio/story/<id>_<band>.mp3  故事单页正文
  media/audio/quiz/<id>.mp3          益智题面
  media/audio/ui/mode_<mode>.mp3     模式切换人声
  media/audio/ui/guide_<type>.mp3    进卡引导语（每类内容一句，只播一次）
  media/audio/ui/count_<key>.mp3     数数提示（提问 / 重数 / 答对）
  media/audio/count/total_<n>.mp3    数数总数确认（“一共有五个”）

韵律策略（解决"语调不对"）：
  - 古诗：整首放慢 22%，句间用"。"制造停顿；逐句单独生成，句尾自然降调
  - 故事：放慢 12%，逗号处留气口
  - 识物：主词 -6%，短句 -8%
  - 英文：en-US-JennyNeural -10%，比默认慢，3 岁能跟上

多音字：卡片可写 `tts.zh` / `tts.sentZh` 覆盖"读出来的字"（显示的仍是原字）。

用法：
  python tools/gen_audio.py --ids apple,banana
  python tools/gen_audio.py --types poem,story
  python tools/gen_audio.py --all --force
  python tools/gen_audio.py --ui            # 模式语音 + 数数提示语 + 分区报读
  python tools/gen_audio.py --count         # 数数卡的总数确认语音
  python tools/gen_audio.py --guide         # 四类内容的进卡引导语
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import sys
from pathlib import Path

os.environ.setdefault("PYTHONIOENCODING", "utf-8")

ROOT = Path(__file__).resolve().parent.parent
CARDS = ROOT / "src" / "content" / "cards.json"
CARDS_AUTO = ROOT / "src" / "content" / "cards-auto.json"
OUT = ROOT / "public" / "media" / "audio"
POEM_TIMINGS = ROOT / "src" / "content" / "poem-timings.json"

VOICE = {
    "zh_word": ("zh-CN-XiaoxiaoNeural", "-6%", "-1Hz"),
    "zh_sent": ("zh-CN-XiaoxiaoNeural", "-8%", "-1Hz"),
    "zh_poem": ("zh-CN-XiaoxiaoNeural", "-18%", "-2Hz"),
    "zh_story": ("zh-CN-XiaoxiaoNeural", "-10%", "-1Hz"),
    "zh_quiz": ("zh-CN-XiaoxiaoNeural", "-6%", "-1Hz"),
    "en_word": ("en-US-JennyNeural", "-10%", "+0Hz"),
    "en_sent": ("en-US-JennyNeural", "-8%", "+0Hz"),
}

MODE_LINES = {
    "flip": "翻一页，读一读",
    "loop": "这一页，再读一遍",
    "tap": "点一点，读一读",
    "mute": "安静看书，不出声音",
}

# 数数卡的「基数确认」环节：数完必须说总数，否则孩子只记住“念数歌”。
CN_NUM = {
    0: "零", 1: "一", 2: "二", 3: "三", 4: "四", 5: "五",
    6: "六", 7: "七", 8: "八", 9: "九", 10: "十",
    11: "十一", 12: "十二", 13: "十三", 14: "十四", 15: "十五",
    16: "十六", 17: "十七", 18: "十八", 19: "十九", 20: "二十",
}

EN_NUM_0_20 = {
    0: "zero", 1: "one", 2: "two", 3: "three", 4: "four", 5: "five",
    6: "six", 7: "seven", 8: "eight", 9: "nine", 10: "ten",
    11: "eleven", 12: "twelve", 13: "thirteen", 14: "fourteen", 15: "fifteen",
    16: "sixteen", 17: "seventeen", 18: "eighteen", 19: "nineteen", 20: "twenty",
}

EN_TENS = {2: "twenty", 3: "thirty", 4: "forty", 5: "fifty", 6: "sixty", 7: "seventy", 8: "eighty", 9: "ninety"}


def zh_num_text(n: int) -> str:
    if n in CN_NUM:
        return CN_NUM[n]
    if n == 100:
        return "一百"
    t, o = divmod(n, 10)
    return f"{CN_NUM[t]}十{CN_NUM[o] if o else ''}"


def en_num_text(n: int) -> str:
    if n in EN_NUM_0_20:
        return EN_NUM_0_20[n]
    if n == 100:
        return "one hundred"
    t, o = divmod(n, 10)
    return f"{EN_TENS[t]} {EN_NUM_0_20[o]}" if o else EN_TENS[t]


COUNT_TOTAL_LINES = {
    0: "一个也没有，是零个",
    # 汉语习惯：1 用“一个”、2 用“两个”，其余用数字
    1: "一共有一个",
    2: "一共有两个",
    **{n: f"一共有{zh}个" for n, zh in CN_NUM.items() if n >= 3},
}

COUNT_TOTAL_EN_LINES = {
    0: "Zero! None left.",
    1: "There is one!",
    **{n: f"There are {en_num_text(n)}!" for n in range(2, 21)},
}

EN_UI_LINES = {
    "quiz_find_en_prefix": "Find the",
    "en_find_num_prefix": "Find",
    "en_count_prompt": "Let's tap and count together!",
    "en_count_ask": "How many altogether?",
    "en_praise_1": "Great job!",
    "en_praise_2": "Awesome!",
    "en_praise_3": "You did it!",
    "en_praise_4": "Yay! So smart!",
    "en_encourage_1": "Oops, try again!",
    "en_encourage_2": "Almost! Look closely and try again.",
}

# 数数交互与护眼提示语
COUNT_UI_LINES = {
    "count_ask": "一共几个呀？",
    "count_retry": "我们再数一次。",
    "count_yes": "对啦，你真棒！",
    "count_more": "还不够哦，再拿几个试试。",
    "count_less": "多拿了一点点，放回几个再数一数。",
    **{f"count_give_{n}": f"请帮小熊拿{CN_NUM[n]}个放进盘子里吧。" for n in range(1, 11)},
    **{
        f"count_real_{n}": f"对啦，一共有{CN_NUM[n]}个！快在家里找{CN_NUM[n]}个一样的东西数给家人听吧。"
        for n in range(1, 11)
    },
    "eye_rest_start": "小眼睛累啦，我们看看窗外最远的地方，一起眨眨眼吧。",
    "eye_rest_done": "休息好啦，记得坐端正哦。",
    "eye_soon": "再看一小会儿，小动物就要去睡觉啦。",
    "eye_posture": "坐端正，眼睛离屏幕远一点哦。",
    "quiz_find_prefix": "找一找，哪一个是",
    "praise_1": "哇，太棒啦！你真聪明！",
    "praise_2": "好厉害呀，答对啦！",
    "praise_3": "真聪明，一眼就找对啦！",
    "praise_4": "太厉害了，给你点个大大的赞！",
    "praise_5": "好棒好棒，继续加油哦！",
    "praise_6": "哇塞，小脑袋真灵光！",
    "praise_7": "答得又快又好，真棒！",
    "praise_8": "太棒啦，送你一颗闪亮亮的小星星！",
    "encourage_1": "没关系哦，我们再仔细看一看。",
    "encourage_2": "差一点点啦，再试一次吧！",
    "encourage_3": "慢慢想一想，你一定可以的！",
    "story_done": "太棒啦，你听完了一整本故事书，送你一颗小星星！",
    "poem_done": "读得真好听，给你鼓鼓掌！",
    "draw_saved": "哇，画得真好看，已经存进宝宝画廊啦！",
    "quest_all_done": "太厉害啦，今天的小冒险全部完成啦，送你一枚小贴纸！",
    "sticker_unlock": "哇，你获得了一枚新贴纸，快去贴纸屋看看吧！",
}

# 进卡引导语：每类内容第一次进入时播一句，之后不再重复
GUIDE_LINES = {
    "object": "先看看图，再听我说。",
    "poem": "听我读一遍，你也可以跟着读。",
    "story": "我们来看一个小故事。",
    "number": "点一点，数一数，一起数吧。",
}


def section_lines() -> list[tuple[str, str]]:
    """从 sections.ts 里抽出分区 id/中文名（避免两处维护）。"""
    text = (ROOT / "src" / "content" / "sections.ts").read_text(encoding="utf-8")
    pairs = re.findall(r"id:\s*'([a-z0-9_]+)'.*?zh:\s*'([^']+)'", text)
    return [(i, zh) for i, zh in pairs]


SECTION_LINES = section_lines()

BANDS = ("L1", "L2", "L3")


def load_cards() -> list[dict]:
    """手写版 + 词库版合并（同 id 以手写版为准）。"""
    merged: dict[str, dict] = {}
    if CARDS_AUTO.exists():
        for c in json.loads(CARDS_AUTO.read_text(encoding="utf-8")):
            merged[c["id"]] = c
    for c in json.loads(CARDS.read_text(encoding="utf-8")):
        merged[c["id"]] = c
    return list(merged.values())


def jobs_for(card: dict) -> list[tuple[Path, str, str]]:
    """返回 [(目标文件, 文本, 音色键), ...]"""
    out: list[tuple[Path, str, str]] = []
    tts = card.get("tts") or {}
    cid = card["id"]
    ctype = card.get("type", "object")
    levels = card.get("levels") or {}

    if ctype == "poem":
        lines = card.get("lines") or []
        for i, line in enumerate(lines, 1):
            out.append((OUT / "poem" / f"{cid}_{i}.mp3", line, "zh_poem"))
        if card.get("zh"):
            out.append((OUT / "zh" / f"{cid}.mp3", card["zh"], "zh_word"))
        return out

    if ctype == "story":
        for band in BANDS:
            text = (levels.get(band) or {}).get("text")
            if text:
                out.append((OUT / "story" / f"{cid}_{band}.mp3", text, "zh_story"))
        return out

    if ctype == "alphabet":
        letter = str(card.get("letter") or "").lower()
        if letter:
            out.append((OUT / "alphabet" / f"{letter}.mp3", card["letter"], "en_word"))
            phonics_text = card.get("phonicsText") or f"{card['letter']}, {card.get('en', '')}"
            out.append((OUT / "alphabet" / f"{letter}_phonics.mp3", phonics_text, "en_sent"))
        for band in ("L2",):
            lv = levels.get(band) or {}
            if lv.get("sentence_zh"):
                out.append(
                    (OUT / "sent" / "zh" / f"{cid}_{band}.mp3", lv["sentence_zh"], "zh_sent")
                )
            if lv.get("sentence_en"):
                out.append(
                    (OUT / "sent" / "en" / f"{cid}_{band}.mp3", lv["sentence_en"], "en_sent")
                )
        return out

    if ctype in {
        "quiz_shadow",
        "quiz_sound",
        "quiz_sort",
        "tracing",
        "part_to_whole",
        "cause_habit",
        "hundred_board",
        "math_combine",
    }:
        out.append((OUT / "quiz" / f"{cid}.mp3", tts.get("zh") or card.get("zh", ""), "zh_quiz"))
        return out

    # 识物 / 数数 / 图形 / 颜色 / 对比 / 画板
    out.append((OUT / "zh" / f"{cid}.mp3", tts.get("zh") or card.get("zh", ""), "zh_word"))
    if card.get("en"):
        out.append((OUT / "en" / f"{cid}.mp3", tts.get("en") or card["en"], "en_word"))
    for band in BANDS:
        lv = levels.get(band) or {}
        if lv.get("sentence_zh"):
            out.append(
                (OUT / "sent" / "zh" / f"{cid}_{band}.mp3", lv["sentence_zh"], "zh_sent")
            )
        if lv.get("sentence_en"):
            out.append(
                (OUT / "sent" / "en" / f"{cid}_{band}.mp3", lv["sentence_en"], "en_sent")
            )
    return out


async def synth(text: str, voice_key: str, dst: Path) -> None:
    import edge_tts

    voice, rate, pitch = VOICE[voice_key]
    dst.parent.mkdir(parents=True, exist_ok=True)
    # 单句古诗若末尾原本是逗号，或中文单词本身不带标点，不再强塞句号（防止 edge-tts XiaoxiaoNeural 拒绝返回音频）
    if voice_key == "zh_word":
        speak_text = text.rstrip("。")
    elif voice_key == "zh_poem" and text.endswith(("，", ",", "、")):
        speak_text = text
    else:
        speak_text = text if text.endswith(("。", "！", "？", ".", "!", "?")) else text + "。"

    # 原子落盘：先写临时文件并校验体积 >= 800 字节，杜绝 0 字节损坏 mp3 污染产物目录
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    candidates = [speak_text]
    if voice_key == "zh_word" and not speak_text.endswith("。"):
        candidates.append(speak_text + "。")

    last_err: Exception | None = None
    for cand in candidates:
        try:
            if tmp.exists():
                tmp.unlink()
            comm = edge_tts.Communicate(cand, voice, rate=rate, pitch=pitch)
            await asyncio.wait_for(comm.save(str(tmp)), timeout=25)
            if tmp.exists() and tmp.stat().st_size >= 800:
                tmp.replace(dst)
                return
            size = tmp.stat().st_size if tmp.exists() else 0
            last_err = RuntimeError(f"audio too small ({size}B) for {cand!r}")
        except Exception as exc:
            last_err = exc
        finally:
            if tmp.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
    raise last_err or RuntimeError(f"failed to synth {dst.name}")


def _norm_chars(s: str) -> str:
    return re.sub(r"[，。！？、；：·,.!?;:\s]", "", s)


async def synth_poem_full_with_timing(card: dict) -> dict:
    """生成「标题+作者+整首」单轨连贯音频并提取精准句级起止毫秒时间戳。"""
    import edge_tts

    cid = card["id"]
    lines = card.get("lines") or []
    clean_title = card["zh"].replace("·", "，")
    if card.get("dynasty") and card.get("author"):
        prefix = f"{clean_title}，{card['dynasty']}，{card['author']}。"
    else:
        prefix = f"{clean_title}。"
    full_text = prefix + "".join(lines)
    dst = OUT / "poem" / f"{cid}.mp3"
    dst.parent.mkdir(parents=True, exist_ok=True)

    voice, rate, pitch = VOICE["zh_poem"]
    comm = edge_tts.Communicate(full_text, voice, rate=rate, pitch=pitch, boundary="WordBoundary")

    audio_chunks: list[bytes] = []
    words: list[tuple[int, int, str]] = []
    async for ch in comm.stream():
        if ch["type"] == "audio":
            audio_chunks.append(ch["data"])
        elif ch["type"] == "WordBoundary":
            s_ms = round(ch["offset"] / 10000)
            e_ms = round((ch["offset"] + ch["duration"]) / 10000)
            words.append((s_ms, e_ms, _norm_chars(ch.get("text", ""))))

    dst.write_bytes(b"".join(audio_chunks))

    # 把 WordBoundary 偏移按去标点累计字符索引对齐到标题和 4 句
    prefix_len = len(_norm_chars(prefix))
    line_ranges: list[tuple[int, int]] = []
    cursor = prefix_len
    for line in lines:
        nlen = len(_norm_chars(line))
        line_ranges.append((cursor, cursor + nlen))
        cursor += nlen

    title_end_ms = 0
    line_timings = [{"startMs": 0, "endMs": 0} for _ in lines]
    pos = 0
    for s_ms, e_ms, wtxt in words:
        if not wtxt:
            continue
        w_start = pos
        w_end = pos + len(wtxt)
        if w_start < prefix_len:
            title_end_ms = max(title_end_ms, e_ms)
        for li, (ls, le) in enumerate(line_ranges):
            if w_end > ls and w_start < le:
                if line_timings[li]["startMs"] == 0:
                    line_timings[li]["startMs"] = s_ms
                line_timings[li]["endMs"] = max(line_timings[li]["endMs"], e_ms)
        pos = w_end

    last_end = words[-1][1] if words else 0
    if line_timings and line_timings[0]["startMs"] > 0:
        title_end_ms = min(title_end_ms or line_timings[0]["startMs"], line_timings[0]["startMs"])
    for i in range(len(line_timings)):
        if i > 0 and line_timings[i]["startMs"] < line_timings[i - 1]["startMs"] + 200:
            line_timings[i]["startMs"] = max(line_timings[i]["startMs"], line_timings[i - 1]["endMs"] + 10)
        if line_timings[i]["startMs"] == 0:
            line_timings[i]["startMs"] = title_end_ms if i == 0 else line_timings[i - 1]["endMs"]
    for i in range(len(line_timings)):
        if i + 1 < len(line_timings):
            # 严格不重叠、单调不倒退
            next_s = line_timings[i + 1]["startMs"]
            if next_s <= line_timings[i]["startMs"]:
                line_timings[i + 1]["startMs"] = line_timings[i]["startMs"] + 600
                next_s = line_timings[i + 1]["startMs"]
            line_timings[i]["endMs"] = max(line_timings[i]["startMs"] + 100, min(line_timings[i]["endMs"], next_s - 10))
            if line_timings[i]["endMs"] < next_s - 10:
                line_timings[i]["endMs"] = next_s - 10
        elif line_timings[i]["endMs"] <= line_timings[i]["startMs"]:
            line_timings[i]["endMs"] = max(last_end, line_timings[i]["startMs"] + 1200)

    return {
        "titleEndMs": title_end_ms,
        "lines": line_timings,
        "durationMs": last_end,
    }


async def run_poem_sync(cards: list[dict], force: bool = False) -> None:
    timings: dict[str, dict] = {}
    if POEM_TIMINGS.exists():
        try:
            timings = json.loads(POEM_TIMINGS.read_text(encoding="utf-8"))
        except Exception:
            timings = {}

    poems = [c for c in cards if c.get("type") == "poem"]
    todo = [
        c
        for c in poems
        if force
        or c["id"] not in timings
        or not (OUT / "poem" / f"{c['id']}.mp3").exists()
    ]
    if not todo:
        print("古诗/童谣整首时间轴已全部存在")
        return

    print(f"同步生成 {len(todo)} 首古诗/童谣整首音频 + 时间戳...")
    sem = asyncio.Semaphore(4)
    done = 0

    async def one(c: dict) -> None:
        nonlocal done
        async with sem:
            try:
                res = await synth_poem_full_with_timing(c)
            except Exception:
                await asyncio.sleep(1.5)
                res = await synth_poem_full_with_timing(c)
            timings[c["id"]] = res
            done += 1
            if done % 5 == 0 or done == len(todo):
                print(f"  poem-sync {done}/{len(todo)}", flush=True)

    await asyncio.gather(*(one(c) for c in todo))
    POEM_TIMINGS.write_text(json.dumps(timings, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"已写入时间轴 → {POEM_TIMINGS}")


async def run(jobs: list[tuple[Path, str, str]], force: bool, jobs_parallel: int = 4) -> None:
    todo = [(p, t, v) for (p, t, v) in jobs if force or not p.exists() or p.stat().st_size < 800]
    if not todo:
        print("没有需要生成的语音（都已存在）")
        return
    print(f"待生成 {len(todo)} 条语音")

    sem = asyncio.Semaphore(jobs_parallel)
    done = 0
    failed: list[str] = []

    async def one(p: Path, t: str, v: str) -> None:
        nonlocal done
        async with sem:
            last_exc: Exception | None = None
            for attempt in range(3):
                try:
                    await synth(t, v, p)
                    done += 1
                    if done % 10 == 0 or done == len(todo):
                        print(f"  {done}/{len(todo)}", flush=True)
                    return
                except Exception as exc:  # 网络抖动/限流退避重试
                    last_exc = exc
                    await asyncio.sleep(1.2 * (attempt + 1))
            failed.append(f"{p.name}: {last_exc}")

    await asyncio.gather(*(one(p, t, v) for p, t, v in todo))
    if failed:
        print("失败：\n  " + "\n  ".join(failed))
        sys.exit(1)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ids", default="")
    ap.add_argument("--types", default="")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--ui", action="store_true", help="只生成模式切换与数数提示人声")
    ap.add_argument("--count", action="store_true", help="只生成数数卡的总数确认与 0–20 中英报数语音")
    ap.add_argument("--hundred", action="store_true", help="生成百数板 21–100 中英文语音（160 条）")
    ap.add_argument("--alphabet", action="store_true", help="生成 ABC 26 字母名与自然拼读语音")
    ap.add_argument("--guide", action="store_true", help="只生成四类内容的进卡引导语")
    ap.add_argument("--poem-sync", action="store_true", help="生成古诗/童谣整首连贯音频与时间戳")
    ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if args.poem_sync:
        asyncio.run(run_poem_sync(load_cards(), force=args.force))
        return 0

    jobs: list[tuple[Path, str, str]] = []

    if args.ui:
        for key, line in MODE_LINES.items():
            jobs.append((OUT / "ui" / f"mode_{key}.mp3", line, "zh_sent"))
        for key, line in SECTION_LINES:
            jobs.append((OUT / "section" / f"{key}.mp3", line, "zh_sent"))
        for key, line in COUNT_UI_LINES.items():
            jobs.append((OUT / "ui" / f"{key}.mp3", line, "zh_sent"))
        for key, line in EN_UI_LINES.items():
            jobs.append((OUT / "ui" / f"{key}.mp3", line, "en_sent"))
    elif args.count:
        for n, line in COUNT_TOTAL_LINES.items():
            jobs.append((OUT / "count" / f"total_{n}.mp3", line, "zh_sent"))
        for n, line in COUNT_TOTAL_EN_LINES.items():
            jobs.append((OUT / "count" / f"total_en_{n}.mp3", line, "en_sent"))
        for n in range(0, 21):
            jobs.append((OUT / "count" / f"zh_{n}.mp3", zh_num_text(n), "zh_word"))
            jobs.append((OUT / "count" / f"en_{n}.mp3", en_num_text(n), "en_word"))
    elif args.hundred:
        for n in range(21, 101):
            jobs.append((OUT / "hundred" / f"zh_{n}.mp3", zh_num_text(n), "zh_word"))
            jobs.append((OUT / "hundred" / f"en_{n}.mp3", en_num_text(n), "en_word"))
    elif args.alphabet:
        for card in load_cards():
            if card.get("type") == "alphabet":
                jobs.extend(jobs_for(card))
    elif args.guide:
        for key, line in GUIDE_LINES.items():
            jobs.append((OUT / "ui" / f"guide_{key}.mp3", line, "zh_sent"))
    else:
        ids = {s.strip() for s in args.ids.split(",") if s.strip()}
        types = {s.strip() for s in args.types.split(",") if s.strip()}
        for card in load_cards():
            if ids and card["id"] not in ids:
                continue
            if types and card.get("type") not in types:
                continue
            jobs.extend(jobs_for(card))

    if args.dry_run:
        for p, t, v in jobs:
            print(f"{p.relative_to(ROOT)}  [{v}]  {t}")
        return 0

    asyncio.run(run(jobs, args.force, jobs_parallel=args.jobs))
    return 0


if __name__ == "__main__":
    sys.exit(main())
