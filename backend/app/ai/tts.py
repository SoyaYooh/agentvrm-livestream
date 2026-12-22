"""语音合成：edge-tts（微软免费在线 TTS，无需 Key）。"""
import asyncio
import logging
import os
import time
import uuid

from ..config import settings

logger = logging.getLogger("tts")
FALLBACK_VOICES = ["zh-CN-XiaoxiaoNeural", "zh-CN-XiaoyiNeural", "zh-CN-YunxiNeural", "zh-CN-YunjianNeural"]


async def _try_once(text: str, voice: str) -> str | None:
    filename = f"{int(time.time() * 1000)}_{uuid.uuid4().hex[:8]}.mp3"
    filepath = os.path.join(settings.audio_dir, filename)
    try:
        import edge_tts
        communicate = edge_tts.Communicate(text, voice, rate=settings.tts_rate)
        await communicate.save(filepath)
        if not os.path.exists(filepath) or os.path.getsize(filepath) == 0:
            raise RuntimeError("empty audio")
        return f"/audio/{filename}"
    except Exception as exc:
        logger.warning("TTS 失败（voice=%s）：%s", voice, exc)
        _safe_remove(filepath)
        return None


def _safe_remove(path: str) -> None:
    try:
        if os.path.exists(path):
            os.remove(path)
    except OSError:
        pass


async def synthesize(text: str, max_attempts: int = 3, voice: str | None = None) -> str | None:
    text = (text or "").strip()
    if not text:
        return None
    primary = voice or settings.tts_voice
    voices = [primary] + [v for v in FALLBACK_VOICES if v != primary]
    for attempt in range(max_attempts):
        url = await _try_once(text, voices[attempt % len(voices)])
        if url:
            return url
        await asyncio.sleep(0.4 * (attempt + 1))
    logger.error("TTS 多次尝试仍失败，本次降级为无声字幕")
    return None


def cleanup(max_files: int = 200) -> None:
    try:
        files = sorted(
            (os.path.join(settings.audio_dir, f) for f in os.listdir(settings.audio_dir)),
            key=os.path.getmtime,
        )
        for f in files[:-max_files]:
            _safe_remove(f)
    except OSError:
        pass
