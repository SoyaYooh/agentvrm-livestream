"""配置中心：把 .env 里的可调项暴露成 API，支持读取、校验、写回与热更新。"""
from __future__ import annotations

import logging
import os

from . import models_config
from .config import settings

logger = logging.getLogger("config_store")

ENV_PATH = os.path.join(settings.base_dir, ".env")

FIELD_MAP: dict[str, tuple[str, str]] = {
    "llm_base_url": ("LLM_BASE_URL", "str"),
    "llm_api_key": ("LLM_API_KEY", "secret"),
    "llm_model": ("LLM_MODEL", "str"),
    "llm_timeout": ("LLM_TIMEOUT", "float"),
    "tts_voice": ("TTS_VOICE", "str"),
    "tts_rate": ("TTS_RATE", "str"),
    "avatar_name": ("AVATAR_NAME", "str"),
    "persona": ("PERSONA", "str"),
    "max_queue": ("MAX_QUEUE", "int"),
    "reply_min_interval": ("REPLY_MIN_INTERVAL", "float"),
    "mock_source": ("MOCK_SOURCE", "bool"),
    "douyin_room_id": ("DOUYIN_ROOM_ID", "str"),
    "douyin_headless": ("DOUYIN_HEADLESS", "bool"),
}

RESTART_FIELDS = {"mock_source", "douyin_room_id", "douyin_headless"}


def _mask(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:4]}{'*' * (len(value) - 8)}{value[-4:]}"


def read_config() -> dict:
    data: dict = {}
    for name, (_, kind) in FIELD_MAP.items():
        value = getattr(settings, name)
        if kind == "secret":
            data[name] = _mask(str(value))
            data[f"{name}_set"] = bool(value)
        else:
            data[name] = value
    data["llm_enabled"] = bool(models_config.for_role("default").get("api_key"))
    return data


def _parse(name: str, kind: str, raw):
    if kind == "bool":
        if isinstance(raw, bool):
            return raw
        return str(raw).strip() in ("1", "true", "True", "on")
    if kind == "int":
        return int(raw)
    if kind == "float":
        return float(raw)
    return str(raw).strip()


def _to_env(name: str, kind: str, value) -> str:
    if kind == "bool":
        return "1" if value else "0"
    return str(value)


def _write_env(updates: dict[str, str]) -> None:
    lines: list[str] = []
    if os.path.exists(ENV_PATH):
        with open(ENV_PATH, encoding="utf-8") as f:
            lines = f.read().splitlines()
    remaining = dict(updates)
    out: list[str] = []
    for line in lines:
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            key = stripped.split("=", 1)[0].strip()
            if key in remaining:
                out.append(f"{key}={remaining.pop(key)}")
                continue
        out.append(line)
    for key, value in remaining.items():
        out.append(f"{key}={value}")
    with open(ENV_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")


def save_config(payload: dict) -> dict:
    updates: dict[str, str] = {}
    restart_needed = False
    changed: list[str] = []
    for name, raw in payload.items():
        if name not in FIELD_MAP:
            continue
        env_key, kind = FIELD_MAP[name]
        if kind == "secret" and isinstance(raw, str) and "*" in raw:
            continue
        try:
            value = _parse(name, kind, raw)
        except (TypeError, ValueError):
            logger.warning("配置项 %s 的值非法，已跳过：%r", name, raw)
            continue
        if getattr(settings, name) == value:
            continue
        setattr(settings, name, value)
        updates[env_key] = _to_env(name, kind, value)
        changed.append(name)
        if name in RESTART_FIELDS:
            restart_needed = True
    if updates:
        _write_env(updates)
    logger.info("配置已更新：%s", ", ".join(changed) or "无")
    return {"ok": True, "changed": changed, "restart_required": restart_needed, "config": read_config()}
