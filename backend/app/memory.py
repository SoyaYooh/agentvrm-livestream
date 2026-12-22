"""三层记忆：长期粉丝档案、当前会话记忆、全局直播氛围。"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import random
import time
from dataclasses import asdict, dataclass, field

from .config import settings
from .models import Event, EventType

logger = logging.getLogger("memory")

DATA_DIR = os.path.join(settings.base_dir, "data")
MEMORY_PATH = os.path.join(DATA_DIR, "memory.json")
MEMORY_CONFIG_PATH = os.path.join(DATA_DIR, "memory_config.json")
SNAPSHOT_CHAR_BUDGET = 700
DEFAULT_MEMORY_CONFIG = {"enabled": True, "fan_min_comment_length": 8, "session_ttl_minutes": 10, "max_key_memories": 8}


def load_memory_config() -> dict:
    try:
        with open(MEMORY_CONFIG_PATH, encoding="utf-8") as f:
            saved = json.load(f)
    except (OSError, json.JSONDecodeError):
        saved = {}
    return {**DEFAULT_MEMORY_CONFIG, **saved}


def save_memory_config(payload: dict) -> dict:
    current = load_memory_config()
    updated = dict(current)
    if "enabled" in payload:
        updated["enabled"] = bool(payload["enabled"])
    limits = {"fan_min_comment_length": (2, 100), "session_ttl_minutes": (1, 120), "max_key_memories": (1, 20)}
    for key, (minimum, maximum) in limits.items():
        if key not in payload:
            continue
        try:
            updated[key] = max(minimum, min(maximum, int(payload[key])))
        except (TypeError, ValueError):
            pass
    if updated != current:
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(MEMORY_CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(updated, f, ensure_ascii=False, indent=2)
    return updated


def _memory_id() -> str:
    return f"{time.time_ns()}_{random.randrange(16 ** 4):04x}"


@dataclass
class MemoryItem:
    text: str
    kind: str
    id: str = field(default_factory=_memory_id)
    weight: float = 1.0
    timestamp: float = field(default_factory=time.time)
    decay_factor: float = 0.995


@dataclass
class FanProfile:
    user_id: str
    display_name: str
    gift_total: int = 0
    gift_count: int = 0
    interaction_count: int = 0
    rank: int = 0
    tags: list[str] = field(default_factory=list)
    known_topics: list[str] = field(default_factory=list)
    key_memories: list[MemoryItem] = field(default_factory=list)
    blocked: bool = False
    first_seen: float = field(default_factory=time.time)
    last_seen: float = field(default_factory=time.time)

    @property
    def contribution(self) -> float:
        return self.gift_total + self.gift_count * 2 + self.interaction_count + len(self.known_topics) * 5


@dataclass
class SessionMemory:
    recent_messages: list[dict] = field(default_factory=list)
    agent_replies_to_them: list[dict] = field(default_factory=list)
    agent_mentioned_by_name: bool = False
    current_topic_mentioned: str = ""
    last_seen_in_session: float = field(default_factory=time.time)

    @property
    def is_active_now(self) -> bool:
        return time.time() - self.last_seen_in_session <= 30


class MemoryHub:
    def __init__(self) -> None:
        self.fans: dict[str, FanProfile] = {}
        self.sessions: dict[str, SessionMemory] = {}
        self._comments: list[tuple[float, str]] = []
        self._gifts: list[float] = []
        self._non_fan_recent: list[dict] = []
        self._recent_users: dict[str, float] = {}
        self._tick_task: asyncio.Task | None = None
        self._persist_lock = asyncio.Lock()
        self._last_decay = time.time()
        self._snapshot_key: tuple[str, int] | None = None
        self._snapshot = ""
        self._load()

    @staticmethod
    def user_id_for(event: Event) -> str:
        return str(event.user_id or event.user_name or "匿名观众")

    async def start(self) -> None:
        if not self._tick_task:
            self._tick_task = asyncio.create_task(self._tick())
        await self.persist()

    async def stop(self) -> None:
        if self._tick_task:
            self._tick_task.cancel()
            try:
                await self._tick_task
            except asyncio.CancelledError:
                pass
            self._tick_task = None
        await self.persist()

    def is_blocked(self, user_id: str) -> bool:
        profile = self.fans.get(user_id)
        return bool(profile and profile.blocked)

    def set_blocked(self, user_id: str, display_name: str, blocked: bool) -> FanProfile | None:
        profile = self.fans.get(user_id)
        if profile is None and blocked:
            profile = FanProfile(user_id=user_id, display_name=display_name or user_id)
            self.fans[user_id] = profile
        if profile is None:
            return None
        profile.blocked = blocked
        if display_name:
            profile.display_name = display_name
        if blocked:
            self.sessions.pop(user_id, None)
        self._refresh_ranks()
        self._snapshot_key = None
        return profile

    def seed_test_profile(self, user_id: str, display_name: str, baseline: dict) -> bool:
        profile = self.fans.get(user_id)
        changed = profile is None
        if profile is None:
            profile = FanProfile(user_id=user_id, display_name=display_name or user_id)
            self.fans[user_id] = profile
        if profile.blocked:
            return False
        profile.display_name = display_name or profile.display_name
        for field_name in ("gift_total", "gift_count", "interaction_count"):
            baseline_value = max(0, int(baseline.get(field_name, 0)))
            if getattr(profile, field_name) < baseline_value:
                setattr(profile, field_name, baseline_value)
                changed = True
        for topic in baseline.get("known_topics", []):
            if topic not in profile.known_topics:
                profile.known_topics.append(str(topic))
                changed = True
        profile.known_topics = profile.known_topics[-10:]
        self._refresh_ranks()
        self._snapshot_key = None
        return changed

    def on_event(self, event: Event) -> None:
        config = load_memory_config()
        if not config["enabled"]:
            return
        now = time.time()
        user_id = self.user_id_for(event)
        self._recent_users[user_id] = now
        if event.type == EventType.COMMENT:
            self._comments.append((now, event.content))
        elif event.type == EventType.GIFT:
            self._gifts.append(now)
        self._trim_atmosphere(now)
        profile = self.fans.get(user_id)
        is_fan = bool(profile and not profile.blocked)
        if not is_fan and self._qualifies_as_fan(event, config["fan_min_comment_length"]):
            profile = FanProfile(user_id=user_id, display_name=event.user_name or user_id)
            self.fans[user_id] = profile
            is_fan = True
        if not is_fan or profile is None:
            if event.type == EventType.COMMENT:
                self._non_fan_recent.append({"text": event.content[:50], "ts": now})
                self._non_fan_recent = self._non_fan_recent[-5:]
            return
        profile.display_name = event.user_name or profile.display_name
        profile.last_seen = now
        session = self.sessions.setdefault(user_id, SessionMemory())
        session.last_seen_in_session = now
        if event.type == EventType.COMMENT:
            profile.interaction_count += 1
            session.recent_messages.append({"text": event.content[:80], "ts": now})
            session.recent_messages = session.recent_messages[-6:]
            topic = self._topic_for(event.content)
            if topic:
                session.current_topic_mentioned = topic
                if topic not in profile.known_topics:
                    profile.known_topics.append(topic)
                    profile.known_topics = profile.known_topics[-10:]
        elif event.type == EventType.GIFT:
            profile.gift_total += max(0, event.gift_value)
            profile.gift_count += max(1, event.gift_count)
            profile.key_memories.append(MemoryItem(text=f"送出{event.gift_name or '礼物'}×{max(1, event.gift_count)}（{event.gift_value}钻）", kind="gift", timestamp=now))
            profile.key_memories = profile.key_memories[-config["max_key_memories"]:]
        self._refresh_ranks()

    async def after_decision(self, event: Event, decision: object) -> None:
        if not load_memory_config()["enabled"]:
            return
        user_id = self.user_id_for(event)
        profile = self.fans.get(user_id)
        if not profile or profile.blocked:
            return
        session = self.sessions.setdefault(user_id, SessionMemory())
        reply = str(getattr(decision, "reply", "") or "")[:30]
        if reply:
            session.agent_replies_to_them.append({"text": reply, "ts": time.time()})
            session.agent_replies_to_them = session.agent_replies_to_them[-4:]
        if profile.display_name and profile.display_name in reply:
            session.agent_mentioned_by_name = True
        session.last_seen_in_session = time.time()
        self._snapshot_key = None

    def build_snapshot(self, event: Event) -> str:
        if not load_memory_config()["enabled"]:
            return "记忆功能已关闭。"
        now = time.time()
        user_id = self.user_id_for(event)
        cache_key = (user_id, int(now // 3))
        if cache_key == self._snapshot_key:
            return self._snapshot
        self._trim_atmosphere(now)
        atmosphere = self.atmosphere()
        atmosphere_text = f"氛围：{atmosphere['level']}，在线约 {atmosphere['online']} 人，近10秒弹幕{atmosphere['comment_density']}条，近30秒礼物{atmosphere['gift_density']}份"
        ranked = self._ranked()
        core_lines = []
        for profile in ranked[:5]:
            tags = "/".join(profile.tags[:2]) or "粉丝"
            topics = "、".join(profile.known_topics[:3]) or "暂未记录"
            last_memory = profile.key_memories[-1].text[:16] if profile.key_memories else "暂无"
            core_lines.append(f"{profile.rank}. {tags}「{profile.display_name[:12]}」（礼物{profile.gift_total}钻/互动{profile.interaction_count}次），常聊：{topics}；上次：{last_memory}")
        profile = self.fans.get(user_id)
        current_full = ""
        current_compact = ""
        active_text = ""
        if profile and not profile.blocked:
            session = self.sessions.get(user_id, SessionMemory())
            current_full = self._current_text(profile, session, compact=False)
            current_compact = self._current_text(profile, session, compact=True)
            active = [self.fans[uid].display_name[:10] for uid, item in self.sessions.items() if item.is_active_now and uid != user_id and uid in self.fans and not self.fans[uid].blocked][:8]
            if active:
                active_text = "正在活跃的粉丝：" + "、".join(active)

        def compose(top_count: int, current: str, with_atmosphere: bool, with_active: bool) -> str:
            parts = []
            if with_atmosphere:
                parts.append(atmosphere_text)
            if core_lines and top_count:
                parts.append("核心观众（优先回应）：\n" + "\n".join(core_lines[:top_count]))
            if current:
                parts.append(current)
            if with_active and active_text:
                parts.append(active_text)
            return "\n\n".join(parts)

        candidates = [compose(5, current_full, True, True), compose(5, current_full, True, False), compose(3, current_full, True, False), compose(3, current_compact, True, False), compose(3, current_compact, False, False)]
        snapshot = next((x for x in candidates if len(x) <= SNAPSHOT_CHAR_BUDGET), candidates[-1])
        self._snapshot_key = cache_key
        self._snapshot = snapshot[:SNAPSHOT_CHAR_BUDGET]
        return self._snapshot

    def top(self, limit: int = 20) -> list[dict]:
        out = []
        for profile in self._ranked()[:limit]:
            uid = profile.user_id
            masked = uid if len(uid) <= 2 else f"{uid[:2]}***{uid[-2:]}"
            out.append({"user_id": masked, "display_name": profile.display_name, "rank": profile.rank, "contribution": round(profile.contribution, 2), "tags": profile.tags, "gift_total": profile.gift_total, "gift_count": profile.gift_count, "interaction_count": profile.interaction_count, "known_topics": profile.known_topics, "last_seen": profile.last_seen})
        return out

    def atmosphere(self) -> dict:
        self._trim_atmosphere()
        recent_text = " ".join(text for _, text in self._comments[-5:])
        if any(word in recent_text for word in ("假货", "骗人", "太贵", "退货", "差评", "垃圾")):
            level = "质疑"
        elif len(self._comments) >= 5 or len(self._gifts) >= 2:
            level = "热闹"
        elif not self._comments and not self._gifts:
            level = "冷清"
        else:
            level = "正常"
        return {"level": level, "online": len(self._recent_users), "comment_density": len(self._comments), "gift_density": len(self._gifts), "non_fan_recent": list(self._non_fan_recent)}

    def _ranked(self) -> list[FanProfile]:
        return sorted((p for p in self.fans.values() if not p.blocked), key=lambda p: (-p.contribution, p.first_seen))

    def _refresh_ranks(self) -> None:
        for profile in self.fans.values():
            profile.rank = 0
            profile.tags = []
        for rank, profile in enumerate(self._ranked(), 1):
            profile.rank = rank
            tags = []
            if rank == 1:
                tags.append("金主")
            if rank <= 3:
                tags.append("铁粉")
            if profile.gift_total >= 10000:
                tags.append("土豪")
            if profile.interaction_count >= 50:
                tags.append("话痨")
            if profile.gift_count >= 5:
                tags.append("点歌王")
            if profile.interaction_count <= 3 and profile.gift_count == 0:
                tags.append("新人")
            profile.tags = tags

    @staticmethod
    def _qualifies_as_fan(event: Event, min_comment_length: int) -> bool:
        if event.type in (EventType.GIFT, EventType.FOLLOW):
            return True
        return event.type == EventType.COMMENT and len(event.content.strip()) >= min_comment_length

    @staticmethod
    def _topic_for(text: str) -> str:
        rules = (("跳舞", ("跳舞", "跳个", "舞蹈")), ("唱歌", ("唱歌", "唱首", "点歌")), ("商品", ("多少钱", "价格", "链接", "怎么买")), ("知识问答", ("为什么", "是什么", "怎么用", "原理")), ("东北话题", ("东北", "老铁")), ("陕西话题", ("陕西", "西安", "乡党")), ("日常问候", ("早安", "晚安", "你好")))
        return next((topic for topic, words in rules if any(w in text for w in words)), "")

    @staticmethod
    def _current_text(profile: FanProfile, session: SessionMemory, compact: bool) -> str:
        messages = session.recent_messages[-2 if compact else -3:]
        dialogue = " → ".join(f"[{time.strftime('%H:%M', time.localtime(m['ts']))}]{m['text'][:30]}" for m in messages) or "暂无"
        lines = [f"👉 当前互动对象：{profile.display_name}", f"最近对话：{dialogue}"]
        if not compact and session.agent_replies_to_them:
            replies = " | ".join(x["text"] for x in session.agent_replies_to_them[-2:])
            lines.append(f"我对他说过：{replies}")
        if not compact and session.agent_mentioned_by_name:
            lines.append("（本轮会话已点名过他，不必重复）")
        if profile.rank <= 3:
            lines.append("（VIP 策略：必须点名；语气更亲近；如果他之前点过歌/舞，主动问要不要再来）")
        return "\n".join(lines)

    def _trim_atmosphere(self, now: float | None = None) -> None:
        now = now or time.time()
        self._comments = [(ts, text) for ts, text in self._comments if now - ts <= 10]
        self._gifts = [ts for ts in self._gifts if now - ts <= 30]
        self._non_fan_recent = [x for x in self._non_fan_recent if now - x["ts"] <= 300][-5:]
        self._recent_users = {uid: ts for uid, ts in self._recent_users.items() if now - ts <= 300}

    def _decay(self) -> None:
        now = time.time()
        max_items = load_memory_config()["max_key_memories"]
        for profile in self.fans.values():
            kept = []
            for item in profile.key_memories:
                days = max(0.0, (now - item.timestamp) / 86400)
                item.weight *= item.decay_factor ** days
                item.timestamp = now
                if item.weight >= 0.1:
                    kept.append(item)
            profile.key_memories = kept[-max_items:]

    async def _tick(self) -> None:
        while True:
            await asyncio.sleep(1)
            now = time.time()
            config = load_memory_config()
            self._trim_atmosphere(now)
            self.sessions = {uid: session for uid, session in self.sessions.items() if now - session.last_seen_in_session <= config["session_ttl_minutes"] * 60}
            if now - self._last_decay >= 300:
                self._decay()
                self._last_decay = now
                await self.persist()

    async def persist(self) -> None:
        async with self._persist_lock:
            payload = {"version": 1, "fans": [asdict(p) for p in self.fans.values()]}
            await asyncio.to_thread(self._write, payload)

    @staticmethod
    def _write(payload: dict) -> None:
        os.makedirs(DATA_DIR, exist_ok=True)
        temp_path = MEMORY_PATH + ".tmp"
        with open(temp_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        os.replace(temp_path, MEMORY_PATH)

    def _load(self) -> None:
        if not os.path.exists(MEMORY_PATH):
            return
        try:
            with open(MEMORY_PATH, encoding="utf-8") as f:
                payload = json.load(f)
            for raw in payload.get("fans", []):
                fields = {k: v for k, v in raw.items() if k in FanProfile.__dataclass_fields__}
                memories = fields.pop("key_memories", [])
                profile = FanProfile(**fields)
                profile.key_memories = [MemoryItem(**{k: v for k, v in item.items() if k in MemoryItem.__dataclass_fields__}) for item in memories]
                self.fans[profile.user_id] = profile
            self._refresh_ranks()
        except (OSError, ValueError, TypeError, json.JSONDecodeError) as exc:
            logger.warning("记忆文件读取失败，使用空记忆：%s", exc)


memory = MemoryHub()
