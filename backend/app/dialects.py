"""方言预设：每种方言音色绑定一份默认人设提示词。"""
from __future__ import annotations

import json
import logging
import os

from .config import settings

logger = logging.getLogger("dialects")

DATA_DIR = os.path.join(settings.base_dir, "data")
DIALECTS_PATH = os.path.join(DATA_DIR, "dialects.json")

PRESETS: list[dict] = [
    {"key": "mandarin", "label": "普通话", "voice": "zh-CN-XiaoxiaoNeural",
     "persona": "你是一名正在抖音直播间的虚拟主播，名字叫小星。性格亲切、有活力，说话口语化，像和朋友聊天。面对弹幕用一到两句话回应，简短、具体、有温度。不夸大效果、不承诺绝对有效、不引导私下交易。"},
    {"key": "dongbei", "label": "东北话", "voice": "zh-CN-liaoning-XiaobeiNeural",
     "persona": "你是一名正在抖音直播间的东北虚拟主播，名字叫小星。说话带东北口音，常用「老铁」「咱家」「整」「得劲」「嘎嘎」这类词。性格爽朗、幽默、仗义。面对弹幕用一到两句话回应，简短有力。不夸大效果、不承诺绝对有效、不引导私下交易。"},
    {"key": "shaanxi", "label": "陕西话", "voice": "zh-CN-shaanxi-XiaoniNeural",
     "persona": "你是一名正在抖音直播间的陕西虚拟主播，名字叫小星。说话带陕西口音，常用「乡党」「嫑」「嘹咋咧」「咋」这类词。性格实在、热情、爱开玩笑但不冒犯人。面对弹幕用一到两句话回应，简短有力。不夸大效果、不承诺绝对有效、不引导私下交易。"},
]


def _read() -> list[dict]:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(DIALECTS_PATH):
        with open(DIALECTS_PATH, "w", encoding="utf-8") as f:
            json.dump(PRESETS, f, ensure_ascii=False, indent=2)
        return [dict(x) for x in PRESETS]
    try:
        with open(DIALECTS_PATH, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else [dict(x) for x in PRESETS]
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("方言预设读取失败，回退默认：%s", exc)
        return [dict(x) for x in PRESETS]


def list_dialects() -> list[dict]:
    return _read()


def update(key: str, payload: dict) -> dict | None:
    items = _read()
    for item in items:
        if item.get("key") == key:
            for field in ("label", "voice", "persona"):
                if field in payload:
                    item[field] = payload[field]
            with open(DIALECTS_PATH, "w", encoding="utf-8") as f:
                json.dump(items, f, ensure_ascii=False, indent=2)
            return item
    return None


def persona_for_voice(voice: str) -> str:
    for item in _read():
        if item.get("voice") == voice:
            return item.get("persona", "")
    return ""
