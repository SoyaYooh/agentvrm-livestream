"""编排引擎：把直播间事件翻译成数字人行为。"""
import asyncio
import heapq
import itertools
import logging
from typing import Awaitable, Callable

from . import actions, moderation
from .ai import safety
from .ai.agent import FALLBACK_LINE, agent
from .ai.tts import cleanup, synthesize
from .config import settings
from .memory import memory
from .models import Event, EventType
from .music import music
from .narrator import Narrator

logger = logging.getLogger("orchestrator")
LIKE_THRESHOLD = 100
Broadcaster = Callable[[dict], Awaitable[None]]


class Orchestrator:
    def __init__(self, broadcast: Broadcaster) -> None:
        self.broadcast = broadcast
        self._heap: list[tuple[int, int, actions.Reaction]] = []
        self._event = asyncio.Event()
        self._lock = asyncio.Lock()
        self._seq = itertools.count()
        self._worker_task: asyncio.Task | None = None
        self._like_acc = 0
        self._spoken = 0
        self.narrator = Narrator(broadcast)

    async def start(self) -> None:
        await memory.start()
        self._worker_task = asyncio.create_task(self._worker())
        await self.narrator.start()
        logger.info("编排引擎已启动")

    async def stop(self) -> None:
        await self.narrator.stop()
        if self._worker_task:
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass
        await memory.stop()

    async def handle(self, event: Event) -> None:
        user_id = memory.user_id_for(event)
        category = moderation.check(event)
        if category or memory.is_blocked(user_id):
            if category:
                await moderation.block(event, category)
            logger.info("黑名单拦截：%s（%s）", event.user_name, category or "已封禁")
            await self.broadcast({"type": "skip", "reason": "blocked", "category": category or "blocked", "event": event.to_dict()})
            return

        self.narrator.touch()
        await self.broadcast({"type": "event", "event": event.to_dict()})
        known_fan = memory.user_id_for(event) in memory.fans
        memory.on_event(event)

        if event.type == EventType.LIKE:
            self._like_acc += event.like_count
            if self._like_acc >= LIKE_THRESHOLD:
                self._like_acc = 0
                reaction = actions.build_reaction(event)
                if reaction:
                    await self._enqueue(reaction)
            return

        if event.type == EventType.COMMENT:
            ok, reason = safety.should_reply(event.content)
            if not ok:
                await self.broadcast({"type": "skip", "reason": reason, "event": event.to_dict()})
                return
            if music.is_request(event.content):
                await self.narrator.interrupt()
                try:
                    await music.handle_comment(event, known_fan)
                finally:
                    self.narrator.resume()
                return

        reaction = actions.build_reaction(event)
        if reaction:
            await self._enqueue(reaction)

    async def _enqueue(self, reaction: actions.Reaction) -> None:
        async with self._lock:
            heapq.heappush(self._heap, (-reaction.priority, next(self._seq), reaction))
            if len(self._heap) > settings.max_queue:
                dropped = len(self._heap) - settings.max_queue
                self._heap = heapq.nsmallest(settings.max_queue, self._heap)
                heapq.heapify(self._heap)
                logger.debug("事件积压，淘汰 %d 条低优先级待办", dropped)
                await self.broadcast({"type": "warn", "msg": "事件过多，已跳过部分普通弹幕"})
            self._event.set()

    async def _worker(self) -> None:
        while True:
            await self._event.wait()
            async with self._lock:
                if not self._heap:
                    self._event.clear()
                    continue
                _, _, reaction = heapq.heappop(self._heap)
                if not self._heap:
                    self._event.clear()
            try:
                await self._execute(reaction)
            except Exception:
                logger.exception("执行反应失败：%s", reaction.summary())
            if self._spoken and self._spoken % 20 == 0:
                cleanup()

    async def _execute(self, r: actions.Reaction) -> None:
        await self.narrator.interrupt()
        try:
            await self._run_reaction(r)
        finally:
            self.narrator.resume()

    async def _run_reaction(self, r: actions.Reaction) -> None:
        if r.kind in ("act", "emote"):
            await self.broadcast({"type": "act", "action": r.action, "emotion": r.emotion})
            return

        skill_name = ""
        text = r.text
        decision = None
        voice = None
        if not text and r.prompt and r.event:
            decision = await agent.decide(r.event)
            if decision:
                text = decision.reply
                if decision.skills:
                    r.action = decision.skills[0]
                    skill_name = decision.skills[0]
                r.emotion = decision.emotion
                voice = decision.voice_persona
            if not text:
                text = r.text or FALLBACK_LINE
        elif not text and r.prompt:
            text, skill_name = await agent.respond(r.prompt, r.user_name, r.prompt)

        text = safety.sanitize_reply(text)
        if not text:
            if r.action and r.action != "idle":
                await self.broadcast({"type": "act", "action": r.action, "emotion": r.emotion})
                logger.info("播出[%s]：动作 %s", r.source_type or "-", r.action)
            return

        if decision and r.event:
            decision.reply = text
            asyncio.create_task(memory.after_decision(r.event, decision))
        audio_url = await synthesize(text, voice=voice)
        self._spoken += 1

        await self.broadcast({
            "type": "speak",
            "text": text,
            "audio": audio_url,
            "action": r.action,
            "emotion": r.emotion,
            "user_name": r.user_name,
            "source_type": r.source_type,
            "skill": skill_name,
        })
        logger.info("播出[%s]：%s", r.source_type or "-", text)
