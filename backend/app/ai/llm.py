"""大模型对话：OpenAI 兼容接口，支持按角色分流。"""
import json
import logging
import random

import httpx

from .. import models_config
from ..config import settings

logger = logging.getLogger("llm")

FALLBACK_REPLIES = [
    "哈哈，{user}说得有意思～",
    "谢谢{user}的弹幕，我在呢！",
    "{user}，这个问题问得好，让我想想～",
    "欢迎{user}，多陪我聊聊天嘛～",
    "嗯嗯，{user}说的我记住啦！",
]

INTENT_LABELS = "sales, knowledge, companion, hype, fun, defuse, general"


class LLMClient:
    def __init__(self) -> None:
        self._history: list[dict[str, str]] = []

    @property
    def enabled(self) -> bool:
        return bool(models_config.for_role("default").get("api_key"))

    async def reply(self, prompt: str, user_name: str = "观众", extra_system: str = "", role: str = "chat") -> str:
        cfg = models_config.for_role(role)
        if not cfg.get("api_key"):
            return random.choice(FALLBACK_REPLIES).format(user=user_name or "宝子")
        system = settings.persona
        if extra_system:
            system = f"{settings.persona}\n\n【本次回应策略】\n{extra_system}"
        messages = [{"role": "system", "content": system}]
        messages.extend(self._history[-6:])
        messages.append({"role": "user", "content": prompt})
        try:
            async with httpx.AsyncClient(timeout=cfg.get("timeout") or settings.llm_timeout) as client:
                resp = await client.post(
                    f"{(cfg.get('base_url') or settings.llm_base_url).rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {cfg['api_key']}"},
                    json={"model": cfg.get("model") or settings.llm_model, "messages": messages, "temperature": 0.9, "max_tokens": 120},
                )
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"].strip()
                self._push_history(prompt, content)
                return content
        except Exception as exc:
            logger.warning("LLM 调用失败（role=%s），降级兜底：%s", role, exc)
            return random.choice(FALLBACK_REPLIES).format(user=user_name or "宝子")

    async def stream_reply(self, prompt: str, extra_system: str = "", role: str = "chat", max_tokens: int = 320):
        cfg = models_config.for_role(role)
        if not cfg.get("api_key"):
            yield random.choice(FALLBACK_REPLIES).format(user="宝子")
            return
        system = settings.persona
        if extra_system:
            system = f"{settings.persona}\n\n【本次回应策略】\n{extra_system}"
        messages = [{"role": "system", "content": system}]
        messages.extend(self._history[-6:])
        messages.append({"role": "user", "content": prompt})
        try:
            async with httpx.AsyncClient(timeout=cfg.get("timeout") or settings.llm_timeout) as client:
                async with client.stream(
                    "POST",
                    f"{(cfg.get('base_url') or settings.llm_base_url).rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {cfg['api_key']}"},
                    json={"model": cfg.get("model") or settings.llm_model, "messages": messages, "temperature": 0.95, "max_tokens": max_tokens, "stream": True},
                ) as resp:
                    resp.raise_for_status()
                    async for line in resp.aiter_lines():
                        if not line or not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if data == "[DONE]":
                            break
                        try:
                            delta = json.loads(data)["choices"][0]["delta"].get("content") or ""
                        except (KeyError, IndexError, json.JSONDecodeError):
                            continue
                        if delta:
                            yield delta
        except Exception as exc:
            logger.warning("LLM 流式调用失败（role=%s）：%s", role, exc)

    async def complete(self, messages: list[dict[str, str]], role: str = "chat", temperature: float = 0.9, max_tokens: int = 260) -> str:
        cfg = models_config.for_role(role)
        if not cfg.get("api_key"):
            return ""
        try:
            async with httpx.AsyncClient(timeout=cfg.get("timeout") or settings.llm_timeout) as client:
                resp = await client.post(
                    f"{(cfg.get('base_url') or settings.llm_base_url).rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {cfg['api_key']}"},
                    json={"model": cfg.get("model") or settings.llm_model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens},
                )
                resp.raise_for_status()
                return resp.json()["choices"][0]["message"]["content"].strip()
        except Exception as exc:
            logger.warning("LLM 联合决策调用失败（role=%s）：%s", role, exc)
            return ""

    async def classify_intent(self, text: str) -> str:
        cfg = models_config.load_models().get("intent") or {}
        if not cfg.get("api_key"):
            return ""
        try:
            async with httpx.AsyncClient(timeout=cfg.get("timeout") or 8) as client:
                resp = await client.post(
                    f"{(cfg.get('base_url') or settings.llm_base_url).rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {cfg['api_key']}"},
                    json={"model": cfg.get("model") or settings.llm_model, "messages": [{"role": "system", "content": "把弹幕归入一个类别，只输出类别名，不要解释。可选：" + INTENT_LABELS + "。sales=问价购买, knowledge=求知识, companion=闲聊打招呼, hype=带节奏, fun=点歌点舞整活, defuse=质疑投诉, general=其他"}, {"role": "user", "content": text}], "temperature": 0, "max_tokens": 12},
                )
                resp.raise_for_status()
                label = resp.json()["choices"][0]["message"]["content"].strip().lower()
                return label if label in INTENT_LABELS.split(", ") else ""
        except Exception as exc:
            logger.warning("意图识别模型调用失败，回退规则：%s", exc)
            return ""

    def _push_history(self, user_msg: str, assistant_msg: str) -> None:
        self._history.append({"role": "user", "content": user_msg})
        self._history.append({"role": "assistant", "content": assistant_msg})
        if len(self._history) > 12:
            self._history = self._history[-12:]


llm = LLMClient()
