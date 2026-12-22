"""主动叙事：主播闲下来时自己讲一段小故事。"""
from __future__ import annotations

import asyncio
import logging
import random
import re
import time
from typing import Awaitable, Callable

from . import narrative_config, vrmas
from .ai.llm import llm
from .ai.tts import synthesize

logger = logging.getLogger("narrator")

SENTENCE_END = re.compile(r"[。！？!?…]")
ACTION_TAG = re.compile(r"^\[([^\]]+)\]\s*")

NARRATIVE_STYLE = (
    "现在是直播间安静下来的时候，没有观众提问，由你主动开口。"
    "不要回应任何人，直接开讲，用五到十句短句把话题讲完，口语化、有画面感。\n\n"
    "【动作规则】\n"
    "1. 先判断意图：是聊天、讲故事、还是唱歌等\n"
    "2. 只在关键节点标注动作，不要每句都有动作，整段最多3个动作\n"
    "3. 动作格式：[肢体动作,表情动作]，如 [wave,emo_happy] 大家好呀！\n"
    "4. 没有动作的句子直接写文字，不要加方括号\n"
    "5. 动作要配合内容，自然穿插在开头、高潮、结尾处"
)

STORY_STYLE = (
    "现在是直播间安静下来的时候，由你给观众讲一个完整的长故事。"
    "用三十到四十句讲完，分三幕递进：第一幕交代人物和场景，"
    "第二幕出现冲突或意外、有具体对话和细节，第三幕转折后收尾并落到一个温暖或有意思的结局。"
    "要有具体的人名、地点、动作和对话，有起伏和悬念，不要写成总结或鸡汤。"
    "口语化，像面对面讲故事一样，不要回应任何人，直接开讲。\n\n"
    "【动作规则】\n"
    "1. 只在关键情节处标注动作，如开场、转折、结尾，整段最多3个动作\n"
    "2. 动作格式：[肢体动作,表情动作]，如 [heart,emo_laughing] 太搞笑了！\n"
    "3. 没有动作的句子直接写文字，不要加方括号"
)
STORY_MAX_TOKENS = 900

FALLBACK_STORY = (
    "今天想跟大家聊点轻松的。"
    "你们有没有那种明明困得不行还硬撑着看直播的时候？"
    "我有，而且经常。"
    "所以现在我都给自己定个小规矩，困了就眨眨眼，笑一下，再继续陪着你们。"
)


class Narrator:
    def __init__(self, broadcast: Callable[[dict], Awaitable[None]]) -> None:
        self.broadcast = broadcast
        self._watch_task: asyncio.Task | None = None
        self._run_task: asyncio.Task | None = None
        self._pending: list[tuple[str, list[str]]] = []
        self._active = False
        self._paused = False
        self._last_activity = time.monotonic()
        self._action_list = ""
        self._action_names: set[str] = set()
        self._rebuild_actions()

    async def start(self) -> None:
        self._watch_task = asyncio.create_task(self._watch())

    async def stop(self) -> None:
        for task in (self._run_task, self._watch_task):
            if task:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass

    def _rebuild_actions(self) -> None:
        presets = vrmas.list_presets()
        self._action_names = {str(p["action"]) for p in presets}
        lines = [f"- {p['action']}（{p.get('name') or p['action']}）" for p in presets]
        self._action_list = "\n".join(lines)

    def touch(self) -> None:
        self._last_activity = time.monotonic()

    @property
    def active(self) -> bool:
        return self._active

    async def interrupt(self) -> None:
        if not self._active and not self._run_task:
            return
        self._active = False
        self._paused = True
        if self._run_task:
            self._run_task.cancel()
            self._run_task = None
        await self.broadcast({"type": "narrative", "state": "interrupt"})
        logger.info("叙事被打断，剩余 %d 句", len(self._pending))

    def resume(self) -> None:
        if not self._paused:
            return
        self._paused = False
        if self._pending and not self._run_task:
            self._run_task = asyncio.create_task(self._resume())

    async def _watch(self) -> None:
        while True:
            await asyncio.sleep(1)
            if self._active or self._paused or self._run_task:
                continue
            cfg = narrative_config.load()
            if not cfg["enabled"]:
                continue
            if time.monotonic() - self._last_activity < cfg["idle"]:
                continue
            self._run_task = asyncio.create_task(self._play())

    async def _play(self) -> None:
        self._active = True
        try:
            cfg = narrative_config.load()
            topics = [t for t in cfg["topics"] if t["enabled"]]
            if not topics and not self._pending:
                return
            topic = random.choice(topics) if topics else None
            logger.info("空闲 %.0fs，开始主动叙事%s", cfg["idle"], f"（{topic['name']}）" if topic else "")
            await self.broadcast({"type": "narrative", "state": "start", "topic": topic["name"] if topic else ""})
            if not self._pending:
                await self._generate(topic)
            await self._drain()
            logger.info("主动叙事结束")
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("主动叙事失败")
        finally:
            self._active = False
            self._run_task = None
            self.touch()

    async def _resume(self) -> None:
        self._active = True
        try:
            await self._drain()
        except asyncio.CancelledError:
            raise
        finally:
            self._active = False
            self._run_task = None
            self.touch()

    async def _generate(self, topic: dict | None) -> None:
        if not llm.enabled or not topic:
            for s in _split_sentences(FALLBACK_STORY):
                self._pending.append((s, ["talk"]))
            return

        buffer = ""
        full_content = ""
        action_count = 0
        is_story = topic["id"] == "story"
        style = STORY_STYLE if is_story else NARRATIVE_STYLE
        action_hint = f"\n\n【可用动作】\n{self._action_list}\n动作名必须精确匹配上面的列表。"
        async for chunk in llm.stream_reply(topic["prompt"], extra_system=style + action_hint, max_tokens=STORY_MAX_TOKENS if is_story else 320):
            buffer += chunk
            full_content += chunk
            while True:
                m = SENTENCE_END.search(buffer)
                if not m:
                    break
                sentence = buffer[: m.end()].strip()
                buffer = buffer[m.end():]
                if len(sentence) >= 2:
                    actions, text = _parse_action_tag(sentence, self._action_names)
                    if actions:
                        action_count += 1
                        logger.info("叙事动作 #%d: %s → %s", action_count, actions, text)
                    self._pending.append((text, actions))
            await self._drain()
        rest = buffer.strip()
        if rest:
            actions, text = _parse_action_tag(rest, self._action_names)
            if actions:
                action_count += 1
                logger.info("叙事动作 #%d: %s → %s", action_count, actions, text)
            self._pending.append((text, actions))
        logger.info("叙事完整内容（共 %d 个动作节点）:\n%s", action_count, full_content)

    async def _drain(self) -> None:
        while self._pending and self._active:
            text, actions = self._pending[0]
            audio = await synthesize(text)
            if not self._active:
                return
            self._pending.pop(0)
            final_actions = actions if actions else ["talk"]
            await self.broadcast({"type": "speak", "text": text, "audio": audio, "actions": final_actions, "emotion": "relaxed", "user_name": "", "source_type": "narrative", "narrative": True})


def _parse_action_tag(sentence: str, valid_actions: set[str]) -> tuple[list[str], str]:
    m = ACTION_TAG.match(sentence)
    if m:
        raw = m.group(1)
        text = sentence[m.end():]
        parts = [p.strip() for p in raw.split(",") if p.strip()]
        valid = [p for p in parts if p in valid_actions]
        if valid:
            return valid, text
        return [], text
    return [], sentence


def _split_sentences(text: str) -> list[str]:
    parts: list[str] = []
    buffer = ""
    for ch in text:
        buffer += ch
        if SENTENCE_END.match(ch):
            if buffer.strip():
                parts.append(buffer.strip())
            buffer = ""
    if buffer.strip():
        parts.append(buffer.strip())
    return parts
