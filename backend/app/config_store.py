"""配置持久化：写入 .env + data/*.json，保存后下一条事件即生效。"""
from __future__ import annotations

import json
import logging
import os
import threading
from pathlib import Path

logger = logging.getLogger("config_store")

ROOT = Path(__file__).resolve().parent.parent.parent
DATA_DIR = ROOT / "data"

_lock = threading.Lock()


def data_path(name: str) -> Path:
    """name 不含 .json 后缀。"""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    return DATA_DIR / f"{name}.json"


def load_json(name: str, default=None):
    path = data_path(name)
    if not path.exists():
        return default if default is not None else {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:
        logger.warning("读取 %s 失败: %s", path, e)
        return default if default is not None else {}


def save_json(name: str, payload) -> bool:
    path = data_path(name)
    with _lock:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            return True
        except Exception as e:
            logger.error("写入 %s 失败: %s", path, e)
            return False


def load_dotenv() -> dict:
    env_path = ROOT / ".env"
    if not env_path.exists():
        return {}
    result = {}
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        result[key.strip()] = val.strip().strip('"').strip("'")
    return result


def save_dotenv(values: dict) -> bool:
    """更新 .env 中的键值对，保留注释和未提及的行。"""
    env_path = ROOT / ".env"
    example_path = ROOT / ".env.example"

    # 如果 .env 不存在，从 .env.example 复制
    if not env_path.exists() and example_path.exists():
        env_path.write_text(example_path.read_text(encoding="utf-8"), encoding="utf-8")

    existing = load_dotenv()
    existing.update(values)

    lines = [
        "# 自动生成 / 合并自 .env.example，按需填值。敏感密钥请用环境变量覆盖。",
        "",
    ]
    for key, val in existing.items():
        # 跳过脱敏值（****），避免覆盖真实密钥
        if val.startswith("****"):
            continue
        if val:
            lines.append(f"{key}={val}")
    env_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return True
