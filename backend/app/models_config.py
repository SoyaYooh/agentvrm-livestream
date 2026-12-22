"""多模型配置：默认 / 闲聊 / 技能 / 意图识别 四个角色。"""
from __future__ import annotations

import json
import logging
import os

from .config import settings

logger = logging.getLogger("models_config")

DATA_DIR = os.path.join(settings.base_dir, "data")
MODELS_PATH = os.path.join(DATA_DIR, "models.json")

ROLES: list[dict] = [
    {"key": "default", "name": "默认模型", "icon": "cube", "description": "兜底模型。其他角色没配好时用它，建议选稳定、综合能力强的那一个。"},
    {"key": "chat", "name": "闲聊模型", "icon": "chat", "description": "负责日常弹幕闲聊。要求口语化、反应快，成本可以低一些。"},
    {"key": "skill", "name": "技能模型", "icon": "spark", "description": "负责带货、知识讲解等需要策略的回复，适合更强的模型。"},
    {"key": "intent", "name": "意图识别模型", "icon": "target", "description": "判断弹幕意图。只要输出一个分类，选最快最便宜的即可；不配置则用本地规则。"},
]

ROLE_KEYS = [r["key"] for r in ROLES]


def _default_from_env() -> dict:
    return {"base_url": settings.llm_base_url, "api_key": settings.llm_api_key, "model": settings.llm_model, "timeout": settings.llm_timeout}


def _blank() -> dict:
    return {"base_url": settings.llm_base_url, "api_key": "", "model": "", "timeout": settings.llm_timeout}


def load_models() -> dict:
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(MODELS_PATH):
        data = {"default": _default_from_env(), "chat": _blank(), "skill": _blank(), "intent": _blank()}
        save_models(data)
        return data
    try:
        with open(MODELS_PATH, encoding="utf-8") as f:
            data = json.load(f)
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("模型配置读取失败，重建：%s", exc)
        data = {}
    for role in ROLE_KEYS:
        if role not in data:
            data[role] = _default_from_env() if role == "default" else _blank()
    return data


def save_models(data: dict) -> dict:
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(MODELS_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    return data


def update_role(role: str, payload: dict) -> dict | None:
    if role not in ROLE_KEYS:
        return None
    data = load_models()
    cfg = data.get(role, _blank())
    for field in ("base_url", "model"):
        if field in payload:
            cfg[field] = str(payload[field]).strip()
    if "timeout" in payload:
        try:
            cfg["timeout"] = float(payload["timeout"])
        except (TypeError, ValueError):
            pass
    if "api_key" in payload:
        key = str(payload["api_key"]).strip()
        if "*" not in key:
            cfg["api_key"] = key
    data[role] = cfg
    save_models(data)
    return cfg


def mask(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:4]}{'*' * (len(key) - 8)}{key[-4:]}"


def public_view() -> dict:
    data = load_models()
    out = {}
    for role, cfg in data.items():
        out[role] = {"base_url": cfg.get("base_url", ""), "api_key": mask(cfg.get("api_key", "")), "api_key_set": bool(cfg.get("api_key")), "model": cfg.get("model", ""), "timeout": cfg.get("timeout", 12)}
    return out


def for_role(role: str) -> dict:
    data = load_models()
    cfg = data.get(role) or {}
    if cfg.get("api_key"):
        return cfg
    return data.get("default") or _default_from_env()
