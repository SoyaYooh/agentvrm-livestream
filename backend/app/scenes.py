"""直播场景管理。"""
from __future__ import annotations

import json
import logging
import os
import time
import uuid

from .config import settings

logger = logging.getLogger("scenes")

DATA_DIR = os.path.join(settings.base_dir, "data")
SCENES_PATH = os.path.join(DATA_DIR, "scenes.json")

BUILTIN: list[dict] = [
    {"id": "fashion", "name": "时尚服装", "template": "fashion", "tint": "#8b7bff", "desc": "衣架挂满成衣，暖光木质背景，适合服饰带货"},
    {"id": "bedroom", "name": "温馨卧室", "template": "bedroom", "tint": "#e8a06a", "desc": "暖光夜灯与柔软床铺，手办柜台和暖炉，适合睡前陪伴直播"},
    {"id": "beauty", "name": "美妆台", "template": "beauty", "tint": "#f06fa0", "desc": "环形补光镜与整排口红，粉金调，适合美妆护肤带货"},
    {"id": "gaming", "name": "电竞房", "template": "gaming", "tint": "#7c5cff", "desc": "双屏电竞桌与 RGB 氛围灯，适合游戏陪玩与数码直播"},
    {"id": "ktv", "name": "KTV", "template": "ktv", "tint": "#e0457b", "desc": "霓虹灯管与沙发卡座，暗紫氛围，适合娱乐唱歌互动"},
    {"id": "music", "name": "音乐现场", "template": "music", "tint": "#ff5fa2", "desc": "演出灯阵、律动均衡器与闪耀舞台，点歌时自动启用"},
    {"id": "electronics", "name": "电子产品", "template": "electronics", "tint": "#31d0c0", "desc": "展台与屏幕墙，冷蓝科技光，适合数码 3C 带货"},
    {"id": "outdoor", "name": "户外", "template": "outdoor", "tint": "#7cb342", "desc": "天空草地与帐篷木栅栏，自然光，适合户外运动装备"},
    {"id": "christmas", "name": "圣诞派对", "template": "christmas", "tint": "#c41e3a", "desc": "圣诞树、彩灯、礼物盒与飘雪，萌宠动物穿梭互动"},
    {"id": "hotel", "name": "酒店套房", "template": "hotel", "tint": "#8b1a3a", "desc": "昏暗烛光、酒红丝绸与玫瑰花瓣，浪漫私密氛围"},
]

SCHEMA_VERSION = 5
TEMPLATES = [{"key": b["template"], "name": b["name"], "tint": b["tint"]} for b in BUILTIN]


def _migrate(data: dict) -> dict:
    custom = [i for i in data.get("items", []) if not i.get("builtin")]
    items: list[dict] = []
    for builtin in BUILTIN:
        old = next((i for i in data.get("items", []) if i.get("builtin") and i["id"] == builtin["id"]), None)
        items.append(dict(old, **builtin, builtin=True) if old else dict(builtin, builtin=True))
    items.extend(custom)
    data["items"] = items
    ids = [i["id"] for i in items]
    if data.get("active") not in ids:
        data["active"] = ids[0] if ids else ""
    data["version"] = SCHEMA_VERSION
    return data


def _default() -> dict:
    return {"items": [dict(b, builtin=True) for b in BUILTIN], "active": "fashion", "version": SCHEMA_VERSION}


def _load() -> dict:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(SCENES_PATH):
        data = _default()
        _save(data)
        return data
    try:
        with open(SCENES_PATH, encoding="utf-8") as f:
            data = json.load(f)
        data.setdefault("items", [])
        data.setdefault("active", "")
        if data.get("version") != SCHEMA_VERSION:
            data = _migrate(data)
            _save(data)
        return data
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("场景配置读取失败，重建：%s", exc)
        data = _default()
        _save(data)
        return data


def _save(data: dict) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(SCENES_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def list_scenes() -> dict:
    return _load()


def active_scene() -> dict | None:
    data = _load()
    if not data.get("active"):
        return data["items"][0] if data["items"] else None
    return next((i for i in data["items"] if i["id"] == data["active"]), None)


def add_scene(name: str, template: str, tint: str) -> tuple[dict | None, str]:
    name = (name or "").strip()
    if not name:
        return None, "场景名称不能为空"
    if template not in [t["key"] for t in TEMPLATES]:
        return None, "模板不存在"
    item = {"id": uuid.uuid4().hex[:10], "name": name[:20], "template": template, "tint": tint or "#8b7bff", "desc": "自定义场景，基于「%s」模板" % template, "builtin": False, "created_at": time.strftime("%Y-%m-%d %H:%M")}
    data = _load()
    data["items"].append(item)
    _save(data)
    return item, ""


def delete_scene(scene_id: str) -> tuple[bool, str]:
    data = _load()
    target = next((i for i in data["items"] if i["id"] == scene_id), None)
    if not target:
        return False, "场景不存在"
    data["items"] = [i for i in data["items"] if i["id"] != scene_id]
    if data.get("active") == scene_id:
        data["active"] = data["items"][0]["id"] if data["items"] else ""
    _save(data)
    return True, ""


def set_active(scene_id: str) -> bool:
    data = _load()
    if not any(i["id"] == scene_id for i in data["items"]):
        return False
    data["active"] = scene_id
    _save(data)
    return True


def rename_scene(scene_id: str, name: str) -> bool:
    data = _load()
    for item in data["items"]:
        if item["id"] == scene_id:
            item["name"] = (name or "").strip()[:20] or item["name"]
            _save(data)
            return True
    return False
