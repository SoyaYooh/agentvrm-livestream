"""运行时配置，从 .env 读取，启动时一次性加载。"""
from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass
class Settings:
    host: str = "127.0.0.1"
    port: int = 8080
    avatar_name: str = "小星"
    persona: str = ""

    # LLM
    llm_api_key: str = ""
    llm_base_url: str = "https://api.deepseek.com/v1"
    llm_model: str = "deepseek-chat"

    # TTS
    tts_voice: str = "zh-CN-XiaoxiaoNeural"
    tts_rate: str = "+8%"

    # 事件源
    mock_source: bool = True
    douyin_room_id: str = ""
    douyin_headless: bool = False


def _bool(name: str, default: bool = False) -> bool:
    v = os.environ.get(name)
    if v is None:
        return default
    return v.strip().lower() in ("1", "true", "yes", "on")


def _int(name: str, default: int) -> int:
    v = os.environ.get(name)
    try:
        return int(v) if v is not None else default
    except ValueError:
        return default


settings = Settings(
    host=os.environ.get("HOST", "127.0.0.1"),
    port=_int("PORT", 8080),
    avatar_name=os.environ.get("AVATAR_NAME", "小星"),
    persona=os.environ.get("PERSONA", ""),
    llm_api_key=os.environ.get("LLM_API_KEY", ""),
    llm_base_url=os.environ.get("LLM_BASE_URL", "https://api.deepseek.com/v1"),
    llm_model=os.environ.get("LLM_MODEL", "deepseek-chat"),
    tts_voice=os.environ.get("TTS_VOICE", "zh-CN-XiaoxiaoNeural"),
    tts_rate=os.environ.get("TTS_RATE", "+8%"),
    mock_source=_bool("MOCK_SOURCE", True),
    douyin_room_id=os.environ.get("DOUYIN_ROOM_ID", ""),
    douyin_headless=_bool("DOUYIN_HEADLESS", False),
)
