"""主播能力库：前端建模器可枚举的能力标签。"""
from __future__ import annotations

import json
import logging
import os

from .config import settings

logger = logging.getLogger("abilities")

DATA_DIR = os.path.join(settings.base_dir, "data")
PATH = os.path.join(DATA_DIR, "abilities.json")

PRESETS: list[dict] = [
    {"key": "chat", "label": "闲聊互动", "icon": "chat"},
    {"key": "dance", "label": "跳舞", "icon": "music"},
    {"key": "sing", "label": "唱歌", "icon": "music"},
    {"key": "sell", "label": "带货讲解", "icon": "cart"},
    {"key": "story", "label": "讲故事", "icon": "book"},
    {"key": "game", "label": "游戏陪玩", "icon": "game"},
]


def _read() -> list[dict]:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(PATH):
        with open(PATH, "w", encoding="utf-8") as f:
            json.dump(PRESETS, f, ensure_ascii=False, indent=2)
        return [dict(x) for x in PRESETS]
    try:
        with open(PATH, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else [dict(x) for x in PRESETS]
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("能力库读取失败，回退默认：%s", exc)
        return [dict(x) for x in PRESETS]


def list_abilities() -> list[dict]:
    return _read()
