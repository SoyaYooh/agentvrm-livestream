"""主动叙事配置：开关、空闲间隔与闲聊话题。"""
from __future__ import annotations

import json
import logging
import os
import threading
import uuid

from .config import settings

logger = logging.getLogger("narrative")

DATA_DIR = os.path.join(settings.base_dir, "data")
NARRATIVE_PATH = os.path.join(DATA_DIR, "narrative.json")
_lock = threading.Lock()

DEFAULT_TOPICS: list[dict] = [
    {"id": "story", "name": "故事", "enabled": True, "prompt": "给直播间的观众讲一个完整的长故事。要求：有具体的人物、地点和时间，开头先立住人物和场景；中间制造一个意外或冲突，写出人物的反应和具体对话；结尾来一个转折，再收束成一个温暖或有回味的结局。故事要有细节和画面感，比如天气、声音、动作，情节一波三折，避免平铺直叙和说教。"},
    {"id": "news", "name": "新闻", "enabled": True, "prompt": "主动跟观众聊一条最近的轻松新闻或热点话题，用聊天的口吻讲清楚来龙去脉，五到八句话，不要念稿子。"},
    {"id": "science", "name": "科学", "enabled": True, "prompt": "主动跟观众分享一个有趣的科学小知识，用大白话解释，带一点小惊讶感，五到八句话。"},
    {"id": "mood", "name": "心情", "enabled": True, "prompt": "主动跟观众分享你最近的一点小心情或小发现，语气真诚，五到八句话，像跟朋友闲聊。"},
    {"id": "life", "name": "生活", "enabled": True, "prompt": "主动跟观众聊一个轻松的生活话题，比如天气、音乐、深夜心情，五到八句话，结尾可以带点俏皮。"},
]


def _default_config() -> dict:
    return {"enabled": settings.narrative_enabled, "idle": settings.narrative_idle, "topics": json.loads(json.dumps(DEFAULT_TOPICS, ensure_ascii=False))}


def _normalize_topic(raw: dict, index: int) -> dict | None:
    if not isinstance(raw, dict):
        return None
    name = str(raw.get("name") or "").strip()
    prompt = str(raw.get("prompt") or "").strip()
    if not name or not prompt:
        return None
    topic_id = str(raw.get("id") or "").strip() or f"t{uuid.uuid4().hex[:8]}_{index}"
    return {"id": topic_id, "name": name[:20], "enabled": raw.get("enabled", True) is not False, "prompt": prompt}


def _normalize(data: dict) -> dict:
    topics: list[dict] = []
    seen: set[str] = set()
    for index, raw in enumerate(data.get("topics") or []):
        topic = _normalize_topic(raw, index)
        if not topic or topic["id"] in seen:
            continue
        seen.add(topic["id"])
        topics.append(topic)
    if not topics:
        topics = json.loads(json.dumps(DEFAULT_TOPICS, ensure_ascii=False))
    try:
        idle = float(data.get("idle", settings.narrative_idle))
    except (TypeError, ValueError):
        idle = settings.narrative_idle
    return {"enabled": bool(data.get("enabled", True)), "idle": max(5.0, min(600.0, idle)), "topics": topics}


_cache: dict = {"data": None, "mtime": 0.0}


def load() -> dict:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(NARRATIVE_PATH):
        save(_default_config())
    try:
        mtime = os.path.getmtime(NARRATIVE_PATH)
    except OSError:
        mtime = 0.0
    if _cache["data"] is not None and mtime == _cache["mtime"]:
        return _cache["data"]
    try:
        with open(NARRATIVE_PATH, encoding="utf-8") as f:
            data = _normalize(json.load(f))
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("叙事配置读取失败，回退默认：%s", exc)
        data = _normalize({})
    _cache["data"] = data
    _cache["mtime"] = mtime
    return data


def save(payload: dict) -> dict:
    data = _normalize(payload)
    os.makedirs(DATA_DIR, exist_ok=True)
    with _lock:
        with open(NARRATIVE_PATH, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    _cache["data"] = None
    return load()


def enabled_topics() -> list[dict]:
    return [t for t in load()["topics"] if t["enabled"]]
