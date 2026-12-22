"""主播技能库：每个技能 = 关键词 + 意图 + 提示词 + 可选知识库。"""
from __future__ import annotations

import json
import logging
import os
import re
import uuid

from .config import settings

logger = logging.getLogger("skills")

DATA_DIR = os.path.join(settings.base_dir, "data")
SKILLS_PATH = os.path.join(DATA_DIR, "skills.json")
CONTEXT_DIR = os.path.join(DATA_DIR, "skill_contexts")
os.makedirs(CONTEXT_DIR, exist_ok=True)

PRESETS: list[dict] = [
    {
        "id": "sk_intro",
        "name": "自我介绍",
        "keywords": ["你是谁", "叫什么", "介绍一下"],
        "intent": "companion",
        "prompt": "用一两句话简短介绍自己：名字叫小星，是正在抖音直播的虚拟主播，性格活泼俏皮。",
    },
    {
        "id": "sk_price",
        "name": "报价引导",
        "keywords": ["多少钱", "价格", "链接", "怎么买"],
        "intent": "sales",
        "prompt": "不报具体价格，引导观众看购物车或私信客服。语气热情但不催促。",
    },
]


def _read() -> list[dict]:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(SKILLS_PATH):
        with open(SKILLS_PATH, "w", encoding="utf-8") as f:
            json.dump(PRESETS, f, ensure_ascii=False, indent=2)
        return [dict(x) for x in PRESETS]
    try:
        with open(SKILLS_PATH, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else [dict(x) for x in PRESETS]
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("技能库读取失败，回退默认：%s", exc)
        return [dict(x) for x in PRESETS]


def _save(items: list[dict]) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(SKILLS_PATH, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)


def list_skills() -> list[dict]:
    return _read()


def add_skill(name: str, keywords: list[str], intent: str, prompt: str) -> dict:
    item = {
        "id": f"sk_{uuid.uuid4().hex[:8]}",
        "name": (name or "").strip()[:20] or "新技能",
        "keywords": [k.strip() for k in keywords if k.strip()],
        "intent": intent or "general",
        "prompt": (prompt or "").strip(),
    }
    items = _read()
    items.append(item)
    _save(items)
    return item


def update_skill(skill_id: str, payload: dict) -> dict | None:
    items = _read()
    for item in items:
        if item["id"] == skill_id:
            for field in ("name", "keywords", "intent", "prompt"):
                if field in payload:
                    item[field] = payload[field]
            _save(items)
            return item
    return None


def delete_skill(skill_id: str) -> bool:
    items = _read()
    new_items = [i for i in items if i["id"] != skill_id]
    if len(new_items) == len(items):
        return False
    _save(new_items)
    # 同时删除知识库
    ctx_path = os.path.join(CONTEXT_DIR, f"{skill_id}.txt")
    if os.path.exists(ctx_path):
        os.remove(ctx_path)
    return True


def match(text: str, intent: str) -> dict | None:
    """按关键词或意图匹配技能。"""
    items = _read()
    for item in items:
        for kw in item.get("keywords", []):
            if kw and kw in text:
                return item
    for item in items:
        if item.get("intent") == intent:
            return item
    return None


def load_context(skill_id: str) -> str:
    path = os.path.join(CONTEXT_DIR, f"{skill_id}.txt")
    if not os.path.exists(path):
        return ""
    try:
        with open(path, encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return ""


def save_context(skill_id: str, content: str) -> None:
    path = os.path.join(CONTEXT_DIR, f"{skill_id}.txt")
    if content.strip():
        with open(path, "w", encoding="utf-8") as f:
            f.write(content.strip())
    elif os.path.exists(path):
        os.remove(path)
