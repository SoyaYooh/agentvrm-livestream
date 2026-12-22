"""数字人形象管理：上传 VRM 文件，存 data/avatars/。"""
from __future__ import annotations

import json
import logging
import os
import time

from .config import settings

logger = logging.getLogger("avatars")

DATA_DIR = os.path.join(settings.base_dir, "data")
AVATAR_DIR = os.path.join(settings.base_dir, "data", "avatars")
PATH = os.path.join(DATA_DIR, "avatars.json")

os.makedirs(AVATAR_DIR, exist_ok=True)


def _read() -> list[dict]:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(PATH):
        return []
    try:
        with open(PATH, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, OSError):
        return []


def _save(items: list[dict]) -> None:
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(PATH, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)


def list_avatars() -> list[dict]:
    return _read()


def add_avatar(filename: str, name: str = "") -> dict:
    items = _read()
    item = {
        "id": f"avatar_{int(time.time())}",
        "name": name or filename,
        "filename": filename,
        "url": f"/avatar-assets/{filename}",
        "created_at": time.strftime("%Y-%m-%d %H:%M"),
    }
    items.append(item)
    _save(items)
    return item


def delete_avatar(avatar_id: str) -> bool:
    items = _read()
    new_items = [i for i in items if i.get("id") != avatar_id]
    if len(new_items) == len(items):
        return False
    _save(new_items)
    return True
