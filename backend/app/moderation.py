"""本地关键词黑名单与封禁记录。

词库在 data/moderation.json，可由管理端按分类增删；命中后在进入主链路前拦截。
封禁记录存 data/blacklist.json，长期粉丝档案只保留 blocked 标记。
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import threading
import time

from .config import settings
from .memory import memory
from .models import Event

logger = logging.getLogger("moderation")

DATA_DIR = os.path.join(settings.base_dir, "data")
WORDS_PATH = os.path.join(DATA_DIR, "moderation.json")
BLACKLIST_PATH = os.path.join(DATA_DIR, "blacklist.json")
_lock = threading.Lock()

DEFAULT_CATEGORIES = [
    {"key": "insult", "label": "辱骂", "enabled": True, "words": []},
    {"key": "ad", "label": "广告", "enabled": True, "words": []},
    {"key": "violence", "label": "暴力", "enabled": True, "words": []},
    {"key": "gore", "label": "血腥", "enabled": True, "words": []},
    {"key": "politics", "label": "政治", "enabled": True, "words": []},
    {"key": "porn", "label": "色情", "enabled": True, "words": []},
]

_word_cache: dict = {"mtime": -1.0, "data": None}


def load_word_config() -> dict:
    """按文件 mtime 缓存词库，正常事件检查只需一次 stat。"""
    try:
        mtime = os.path.getmtime(WORDS_PATH)
    except OSError:
        mtime = 0.0
    if _word_cache["data"] is not None and mtime == _word_cache["mtime"]:
        return _word_cache["data"]
    if not os.path.exists(WORDS_PATH):
        data = {"categories": json.loads(json.dumps(DEFAULT_CATEGORIES))}
    else:
        try:
            with open(WORDS_PATH, encoding="utf-8") as f:
                raw = json.load(f)
            data = raw if isinstance(raw.get("categories"), list) else {"categories": DEFAULT_CATEGORIES}
        except (OSError, json.JSONDecodeError, AttributeError) as exc:
            logger.warning("敏感词库读取失败，回退默认：%s", exc)
            data = {"categories": json.loads(json.dumps(DEFAULT_CATEGORIES))}
    _word_cache.update(data=data, mtime=mtime)
    return data


def save_word_config(payload: dict) -> dict:
    """管理端按分类整体提交，空词库表示该分类暂不匹配。"""
    current = load_word_config()
    submitted = {x.get("key"): x for x in payload.get("categories", []) if isinstance(x, dict)}
    categories = []
    for old in current["categories"]:
        new = submitted.get(old.get("key"), {})
        words = new.get("words", old.get("words", []))
        if not isinstance(words, list):
            words = old.get("words", [])
        clean_words = list(dict.fromkeys(
            str(word).strip()[:50] for word in words if str(word).strip()
        ))[:200]
        categories.append({
            "key": old["key"],
            "label": old["label"],
            "enabled": bool(new.get("enabled", old.get("enabled", True))),
            "words": clean_words,
        })
    updated = {"categories": categories}
    if updated != current:
        os.makedirs(DATA_DIR, exist_ok=True)
        with open(WORDS_PATH, "w", encoding="utf-8") as f:
            json.dump(updated, f, ensure_ascii=False, indent=2)
        _word_cache.update(data=updated, mtime=os.path.getmtime(WORDS_PATH))
    return updated


def check(event: Event) -> str | None:
    """返回命中的分类 key；使用子串匹配，避免单个「死」等字误伤。"""
    text = (event.content or "").lower()
    if not text:
        return None
    for category in load_word_config()["categories"]:
        if not category.get("enabled", True):
            continue
        if any(str(word).lower() in text for word in category.get("words", []) if word):
            return str(category["key"])
    return None


def category_label(key: str) -> str:
    for category in load_word_config()["categories"]:
        if category["key"] == key:
            return str(category["label"])
    return key


def list_blocked() -> list[dict]:
    entries = _read_blacklist()
    return sorted(entries, key=lambda x: x.get("triggered_at", 0), reverse=True)


async def block(event: Event, category: str) -> None:
    user_id = memory.user_id_for(event)
    if memory.is_blocked(user_id):
        return
    memory.set_blocked(user_id, event.user_name, True)
    entry = {
        "user_id": user_id,
        "display_name": event.user_name or user_id,
        "reason": f"本地关键词（{category_label(category)}）",
        "category": category,
        "triggered_event_id": str(event.raw.get("event_id") or f"{event.ts:.6f}"),
        "triggered_at": time.time(),
        "evidence": (event.content or "")[:100],
        "auto_expire_at": None,
        "expires": False,
    }
    entries = [x for x in _read_blacklist() if x.get("user_id") != user_id]
    entries.append(entry)
    await asyncio.to_thread(_write_blacklist, entries)
    await memory.persist()
    logger.info("已拉黑 %s（%s）：%s", entry["display_name"], category, entry["evidence"])


async def unblock(user_id: str) -> bool:
    entries = _read_blacklist()
    remain = [x for x in entries if x.get("user_id") != user_id]
    was_blocked = memory.is_blocked(user_id)
    if len(remain) == len(entries) and not was_blocked:
        return False
    memory.set_blocked(user_id, "", False)
    if len(remain) != len(entries):
        await asyncio.to_thread(_write_blacklist, remain)
    if was_blocked:
        await memory.persist()
    logger.info("已移出黑名单：%s", user_id)
    return True


def _read_blacklist() -> list[dict]:
    if not os.path.exists(BLACKLIST_PATH):
        return []
    try:
        with open(BLACKLIST_PATH, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError) as exc:
        logger.warning("黑名单读取失败：%s", exc)
        return []


def _write_blacklist(entries: list[dict]) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    with _lock:
        with open(BLACKLIST_PATH, "w", encoding="utf-8") as f:
            json.dump(entries, f, ensure_ascii=False, indent=2)
