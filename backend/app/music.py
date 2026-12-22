"""点歌歌库与 IDLE/SINGING 队列。"""
from __future__ import annotations

import json
import logging
import os
import re
import time
import uuid
from typing import Awaitable, Callable

from .ai.tts import synthesize
from .config import settings
from .memory import memory
from .models import Event

logger = logging.getLogger("music")

DATA_DIR = os.path.join(settings.base_dir, "data")
MUSIC_DIR = os.path.join(DATA_DIR, "music")
SONGS_PATH = os.path.join(DATA_DIR, "songs.json")
CATEGORIES_PATH = os.path.join(DATA_DIR, "music_categories.json")
CONFIG_PATH = os.path.join(DATA_DIR, "music_config.json")
os.makedirs(MUSIC_DIR, exist_ok=True)

DEFAULT_CONFIG = {"enabled": True, "fan_only": True, "max_queue": 20, "auto_stop_after": 50}
DEFAULT_CATEGORIES = [{"id": "default", "name": "默认分类"}]
DEFAULT_SONGS = [
    {"id": "monkeys", "title": "Monkeys Spinning Monkeys", "artist": "Kevin MacLeod", "filename": "monkeys-spinning-monkeys.mp3", "enabled": True, "duration": 125, "lyrics": "[00:00.00]Monkeys Spinning Monkeys\n[00:04.00]纯音乐 · 跟着节奏一起摇摆\n[00:32.00]♪ 快乐节拍，轻松一下 ♪\n[01:04.00]♪ 和小星一起享受此刻 ♪", "credit": "Monkeys Spinning Monkeys — Kevin MacLeod (incompetech.com)", "license": "CC BY 4.0（需署名）", "license_url": "https://creativecommons.org/licenses/by/4.0/", "source": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Monkeys%20Spinning%20Monkeys.mp3"},
    {"id": "carefree", "title": "Carefree", "artist": "Kevin MacLeod", "filename": "carefree.mp3", "enabled": True, "duration": 164, "lyrics": "[00:00.00]Carefree\n[00:04.00]纯音乐 · 悠闲的旋律\n[00:36.00]♪ 今天也要轻轻松松 ♪\n[01:12.00]♪ 和小星一起享受此刻 ♪", "credit": "Carefree — Kevin MacLeod (incompetech.com)", "license": "CC BY 4.0（需署名）", "license_url": "https://creativecommons.org/licenses/by/4.0/", "source": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Carefree.mp3"},
    {"id": "auld-lang-syne", "title": "Auld Lang Syne", "artist": "United States Marine Band", "filename": "auld-lang-syne.mp3", "enabled": True, "duration": 136, "lyrics": "[00:00.00]Auld Lang Syne\n[00:08.00]Should old acquaintance be forgot\n[00:16.00]and never brought to mind?\n[00:24.00]Should old acquaintance be forgot\n[00:32.00]and days of auld lang syne?", "credit": "Auld Lang Syne — United States Marine Band", "license": "Public Domain Mark 1.0", "license_url": "https://creativecommons.org/publicdomain/mark/1.0/", "source": "https://freemusicarchive.org/music/United_States_Marine_Band/Holiday_Music_Selections/auld_lang_syne_1993/"},
]


def parse_lrc(text: str) -> list[dict]:
    lines: list[dict] = []
    previous = 0.0
    for raw in (text or "").splitlines():
        raw = raw.strip()
        if not raw:
            continue
        stamps = list(re.finditer(r"\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\]", raw))
        if not stamps:
            if re.match(r"\[(ti|ar|al|by|offset):", raw, re.I):
                continue
            previous += 4.0
            lines.append({"time": previous, "text": raw[:120]})
            continue
        content = re.sub(r"\[[^]]+\]", "", raw).strip()
        if not content:
            continue
        for stamp in stamps:
            seconds = int(stamp.group(1)) * 60 + float(stamp.group(2))
            lines.append({"time": seconds, "text": content[:120]})
            previous = seconds
    return sorted(lines, key=lambda item: item["time"])


def load_config() -> dict:
    try:
        with open(CONFIG_PATH, encoding="utf-8") as f:
            saved = json.load(f)
    except (OSError, json.JSONDecodeError):
        saved = {}
    return {**DEFAULT_CONFIG, **saved}


def save_config(payload: dict) -> dict:
    current = load_config()
    updated = dict(current)
    for key in ("enabled", "fan_only"):
        if key in payload:
            updated[key] = bool(payload[key])
    for key, maximum in (("max_queue", 50), ("auto_stop_after", 200)):
        if key in payload:
            try:
                updated[key] = max(1, min(maximum, int(payload[key])))
            except (TypeError, ValueError):
                pass
    if updated != current:
        with open(CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(updated, f, ensure_ascii=False, indent=2)
    return updated


def load_categories() -> list[dict]:
    try:
        with open(CATEGORIES_PATH, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list) and data:
            return [{"id": str(x.get("id")), "name": str(x.get("name"))[:24]} for x in data if x.get("id")]
    except (OSError, json.JSONDecodeError, AttributeError):
        pass
    return [dict(item) for item in DEFAULT_CATEGORIES]


def _save_categories(categories: list[dict]) -> None:
    with open(CATEGORIES_PATH, "w", encoding="utf-8") as f:
        json.dump(categories, f, ensure_ascii=False, indent=2)


def add_category(name: str) -> dict | None:
    name = name.strip()[:24]
    if not name:
        return None
    categories = load_categories()
    if any(item["name"] == name for item in categories):
        return None
    category = {"id": uuid.uuid4().hex[:8], "name": name}
    categories.append(category)
    _save_categories(categories)
    return category


def remove_category(category_id: str) -> tuple[bool, str]:
    categories = load_categories()
    if len(categories) <= 1:
        return False, "至少保留一个分类"
    if not any(item["id"] == category_id for item in categories):
        return False, "分类不存在"
    remain = [item for item in categories if item["id"] != category_id]
    songs = _load_songs()
    for song in songs:
        if song.get("category") == category_id:
            song["category"] = remain[0]["id"]
    _save_songs(songs)
    _save_categories(remain)
    return True, ""


def _load_songs() -> list[dict]:
    if not os.path.exists(SONGS_PATH):
        with open(SONGS_PATH, "w", encoding="utf-8") as f:
            json.dump(DEFAULT_SONGS, f, ensure_ascii=False, indent=2)
    try:
        with open(SONGS_PATH, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, json.JSONDecodeError) as exc:
        logger.warning("曲库读取失败：%s", exc)
        return []
    songs = data if isinstance(data, list) else []
    categories = load_categories()
    valid = {item["id"] for item in categories}
    fallback = categories[0]["id"]
    for song in songs:
        if song.get("category") not in valid:
            song["category"] = fallback
    return songs


def _save_songs(songs: list[dict]) -> None:
    with open(SONGS_PATH, "w", encoding="utf-8") as f:
        json.dump(songs, f, ensure_ascii=False, indent=2)


def _public(song: dict) -> dict:
    filename = os.path.basename(str(song.get("filename", "")))
    return {**song, "filename": filename, "url": f"/music/{filename}", "lines": parse_lrc(str(song.get("lyrics", ""))), "exists": bool(filename and os.path.exists(os.path.join(MUSIC_DIR, filename)))}


def list_songs() -> list[dict]:
    return [_public(song) for song in _load_songs()]


def get_song(song_id: str) -> dict | None:
    song = next((item for item in _load_songs() if item.get("id") == song_id), None)
    return _public(song) if song else None


def save_song(song_id: str, payload: dict) -> dict | None:
    songs = _load_songs()
    song = next((item for item in songs if item.get("id") == song_id), None)
    if song is None:
        return None
    title = str(payload.get("title", song.get("title", ""))).strip()
    if title:
        song["title"] = title[:80]
    song["artist"] = str(payload.get("artist", song.get("artist", ""))).strip()[:80]
    song["enabled"] = bool(payload.get("enabled", song.get("enabled", True)))
    song["lyrics"] = str(payload.get("lyrics", song.get("lyrics", "")))[:20000]
    _save_songs(songs)
    return _public(song)


def create_song(filename: str, title: str, category: str = "") -> dict:
    title = (title.strip() or os.path.splitext(filename)[0])[:80] or "未命名歌曲"
    categories = load_categories()
    valid = {item["id"] for item in categories}
    songs = _load_songs()
    song = {"id": uuid.uuid4().hex[:10], "title": title, "artist": "", "category": category if category in valid else categories[0]["id"], "filename": os.path.basename(filename), "enabled": True, "duration": 0, "lyrics": f"[00:00.00]{title}", "credit": "", "license": "用户上传，请自行确认授权", "license_url": "", "source": ""}
    songs.append(song)
    _save_songs(songs)
    return _public(song)


def remove_song(song_id: str) -> bool:
    songs = _load_songs()
    target = next((item for item in songs if item.get("id") == song_id), None)
    if target is None:
        return False
    _save_songs([item for item in songs if item.get("id") != song_id])
    filename = os.path.basename(str(target.get("filename", "")))
    path = os.path.join(MUSIC_DIR, filename)
    if filename and os.path.exists(path):
        os.remove(path)
    return True


class MusicManager:
    def __init__(self) -> None:
        self._broadcast: Callable[[dict], Awaitable[None]] | None = None
        self._current: dict | None = None
        self._queue: list[dict] = []
        self._played_count = 0

    def bind(self, broadcast: Callable[[dict], Awaitable[None]]) -> None:
        self._broadcast = broadcast

    @staticmethod
    def is_request(text: str) -> bool:
        return any(word in (text or "") for word in ("点歌", "来一首", "来首", "我想听"))

    def is_song_active(self, song_id: str) -> bool:
        return bool((self._current and self._current["song"]["id"] == song_id) or any(item["song"]["id"] == song_id for item in self._queue))

    def snapshot(self) -> dict:
        return {"state": "playing" if self._current else "idle", "current": self._current, "queue": self._queue, "played_count": self._played_count, "config": load_config()}

    async def _emit(self) -> None:
        if self._broadcast:
            await self._broadcast({"type": "music", **self.snapshot()})

    async def _say(self, text: str) -> None:
        if not self._broadcast:
            return
        audio = await synthesize(text)
        await self._broadcast({"type": "speak", "text": text, "audio": audio, "action": "dance", "emotion": "happy", "skill": "点歌"})

    async def handle_comment(self, event: Event, known_fan: bool) -> None:
        config = load_config()
        if not config["enabled"]:
            await self._say("点歌暂时休息中，等会儿再来找我吧～")
            return
        user_id = memory.user_id_for(event)
        profile = memory.fans.get(user_id)
        if config["fan_only"] and (not known_fan or not profile or profile.blocked):
            await self._say("关注一下我就能点歌啦，先点个关注吧～")
            return
        if self._played_count >= config["auto_stop_after"]:
            await self._say("本场点歌已经圆满结束啦，下次直播再一起玩～")
            return
        match = re.search(r"点歌|来一首|来首|我想听", event.content)
        query = event.content[match.end():].strip(" ，,。.!！~～") if match else ""
        songs = [song for song in list_songs() if song.get("enabled") and song.get("exists")]
        if not query:
            names = "、".join(f"《{song['title']}》" for song in songs[:5])
            await self._say(f"可以说点歌加歌名哦，现在有{names}")
            return
        lowered = query.lower()
        song = next((s for s in songs if lowered == s["title"].lower()), None)
        if song is None:
            song = next((s for s in songs if lowered in s["title"].lower() or s["title"].lower() in lowered), None)
        if song is None:
            await self._say(f"歌库里还没有《{query[:30]}》，换一首试试吧～")
            return
        if len(self._queue) + (1 if self._current else 0) >= config["max_queue"]:
            await self._say("点歌队列满啦，等前面的歌曲播完再来吧～")
            return
        if self.is_song_active(song["id"]) and ((self._current and self._current["user_id"] == user_id) or any(item["user_id"] == user_id and item["song"]["id"] == song["id"] for item in self._queue)):
            await self._say(f"你点的《{song['title']}》已经在队列里啦～")
            return
        item = {"request_id": uuid.uuid4().hex, "song": song, "user_id": user_id, "user_name": event.user_name or "观众", "requested_at": time.time()}
        if self._current is None:
            self._current = item
            position = 0
        else:
            self._queue.append(item)
            position = len(self._queue)
        await self._emit()
        if position == 0:
            await self._say(f"好呀，{item['user_name']}，现在为你播放《{song['title']}》～")
        else:
            await self._say(f"《{song['title']}》已加入队列，前面还有 {position - 1} 首等待～")

    async def play(self, song_id: str) -> tuple[bool, str]:
        song = get_song(song_id)
        if not song or not song.get("enabled") or not song.get("exists"):
            return False, "歌曲不存在、已停用或音频缺失"
        item = {"request_id": uuid.uuid4().hex, "song": song, "user_id": "admin", "user_name": "管理端", "requested_at": time.time()}
        if self._current is None:
            self._current = item
        else:
            self._queue.append(item)
        await self._emit()
        return True, ""

    async def remove_queue_item(self, request_id: str) -> bool:
        if self._current and self._current["request_id"] == request_id:
            self._current = self._queue.pop(0) if self._queue else None
            await self._emit()
            return True
        for index, item in enumerate(self._queue):
            if item["request_id"] == request_id:
                self._queue.pop(index)
                await self._emit()
                return True
        return False

    async def finish(self, request_id: str, skipped: bool = False) -> None:
        if not self._current or self._current["request_id"] != request_id:
            return
        self._current = None
        if not skipped:
            self._played_count += 1
        config = load_config()
        finished = self._played_count >= config["auto_stop_after"] and not skipped
        if finished:
            self._queue.clear()
        elif self._queue:
            self._current = self._queue.pop(0)
        await self._emit()
        if finished:
            await self._say("本场点歌目标完成啦，谢谢大家的陪伴～")

    async def skip(self) -> None:
        if self._current:
            await self.finish(self._current["request_id"], skipped=True)

    async def stop(self) -> None:
        self._current = None
        self._queue.clear()
        await self._emit()


music = MusicManager()
