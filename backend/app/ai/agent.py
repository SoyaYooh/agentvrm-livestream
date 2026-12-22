"""联合决策 Agent：一次生成「说什么 + 做什么 + 情绪 + 音色」。"""
from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import asdict, dataclass, field

from .. import dialects, skills, vrmas
from ..config import settings
from ..memory import memory
from ..models import Event, EventType
from . import safety
from .llm import llm

logger = logging.getLogger("agent")

INTENT_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("defuse", ("假货", "骗人", "骗", "太贵", "退货", "差评", "垃圾", "坑", "上当了", "不值")),
    ("sales", ("多少钱", "价格", "链接", "优惠", "便宜", "下单", "库存", "怎么买", "包邮", "还有吗")),
    ("knowledge", ("为什么", "是什么", "区别", "原理", "成分", "产地", "怎么用", "有什么用", "功效")),
    ("fun", ("跳舞", "跳个", "跳一段", "唱个", "唱首", "唱一", "表演", "搞笑", "段子", "来一个", "整活")),
    ("hype", ("666", "520", "刷", "人气", "气氛", "上人", "扣个")),
    ("companion", ("你好", "在吗", "主播", "早安", "晚安", "聊天", "无聊", "新来的", "关注了")),
]

OOC_MARKERS = ("作为AI", "作为 AI", "作为人工智能", "语言模型", "我无法", "我不能")
FALLBACK_LINE = "嗯嗯，我在听着呢，你继续说～"
EMOTIONS = {"neutral", "happy", "excited", "surprised", "sad", "relaxed", "funny"}
REPLY_STYLES = {"normal", "vip", "quick", "narrative"}


@dataclass
class AgentDecision:
    reply: str = ""
    skills: list[str] = field(default_factory=list)
    emotion: str = "neutral"
    voice_persona: str | None = None
    reply_style: str = "normal"
    confidence: float = 0.0


def classify(text: str) -> str:
    text = text or ""
    for intent, keywords in INTENT_RULES:
        if any(kw in text for kw in keywords):
            return intent
    return "general"


class MicroAgent:
    def __init__(self) -> None:
        self._persona = settings.persona
        self._registry_hash = ""
        self._registry = ""
        self._actions: set[str] = set()
        self._voices: dict[str, str] = {}
        self._last_action = ""

    async def decide(self, event: Event) -> AgentDecision | None:
        raw = event.content or event.gift_name or event.type.value
        if event.type == EventType.COMMENT:
            intent = await llm.classify_intent(raw) or classify(raw)
        elif event.type == EventType.GIFT:
            intent = "gift_thanks"
        else:
            intent = "companion"

        skill = skills.match(raw, intent)
        strategy = ""
        role = "chat"
        if skill:
            strategy = skill.prompt
            context = skills.load_context(skill.id)
            if context:
                strategy += f"\n\n【技能知识库】\n{context}"
            if skill.intent in ("sales", "knowledge"):
                role = "skill"

        registry, actions, voice_map = self._skill_registry()
        snapshot = memory.build_snapshot(event)
        task = self._task(intent, strategy)
        messages = [
            {"role": "system", "content": self._persona},
            {"role": "system", "content": registry},
            {"role": "system", "content": snapshot},
            {"role": "system", "content": task},
            {"role": "user", "content": self._event_text(event)},
        ]
        logger.info("agent 记忆快照：%s", snapshot.replace("\n", " | "))
        content = await llm.complete(messages, role=role, temperature=0.9, max_tokens=260)
        if not content:
            return None
        logger.info("agent 原始决策：%s", content[:600])
        decision = self._parse(content, actions, voice_map)
        if decision is None:
            return None

        if decision.skills and decision.skills[0] == self._last_action:
            decision.skills = decision.skills[1:]
        if decision.skills:
            self._last_action = decision.skills[0]
        logger.info("agent 解析决策：%s", json.dumps(asdict(decision), ensure_ascii=False))
        return decision

    async def respond(self, prompt: str, user_name: str, raw_text: str = "") -> tuple[str, str]:
        raw = raw_text or prompt
        event = Event(type=EventType.COMMENT, user_name=user_name, user_id=user_name, content=raw)
        decision = await self.decide(event)
        if not decision or not decision.reply:
            return FALLBACK_LINE, "通用"
        return decision.reply, decision.skills[0] if decision.skills else "通用"

    def _skill_registry(self) -> tuple[str, set[str], dict[str, str]]:
        presets = vrmas.list_presets()
        dialect_items = dialects.list_dialects()
        digest = hashlib.sha256(json.dumps({"actions": presets, "dialects": dialect_items}, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()
        if digest == self._registry_hash:
            return self._registry, self._actions, self._voices

        actions = {str(p["action"]) for p in presets}
        actions.update({"talk", "idle", "bow_deep"})
        lines = [
            "你可以让主播执行以下动作（skills 字段写 action 名，可多个并行）：",
            *[f"- {p['action']}（{p.get('name') or p['action']}）：{p.get('desc') or '直播动作'}" for p in presets],
            "- talk（说话手势）：普通回话时使用",
            "- bow_deep（深鞠躬）：豪华礼物或郑重致谢时使用",
            "动作名必须精确匹配，不要连续两次使用同一个动作。没有合适动作时选 talk。",
            "语音人设可用 voice_persona 选择：",
        ]
        voice_map = {}
        for item in dialect_items:
            key = str(item.get("key", ""))
            voice = str(item.get("voice", ""))
            if not key or not voice:
                continue
            voice_map[key] = voice
            voice_map[f"voice_{key}"] = voice
            voice_map[voice] = voice
            lines.append(f"- {key} / voice_{key}（{item.get('label') or key}）：{voice}")
        lines.append("voice_* 仅在观众口音、对应地域话题或整活时选择；默认使用 voice_mandarin。voice_* 不要写进 skills。")

        self._registry_hash = digest
        self._registry = "\n".join(lines)
        self._actions = actions
        self._voices = voice_map
        return self._registry, self._actions, self._voices

    def _task(self, intent: str, strategy: str) -> str:
        strategy_block = f"\n【本次回应策略】\n{strategy}" if strategy else ""
        return (
            "根据当前事件做一次联合决策。只输出一个 JSON 对象，不要 Markdown，不要解释：\n"
            '{"reply":"不超过30字的主播口播","skills":["talk"],'
            '"emotion":"neutral","voice_persona":null,"reply_style":"normal","confidence":0.8}\n'
            "emotion 只能是 neutral/happy/excited/surprised/sad/relaxed/funny；"
            "reply_style 只能是 normal/vip/quick/narrative；voice_persona 没有切换需要时为 null。\n"
            f"本次意图：{intent}。回复必须像主播自然说出口的话，不要内心独白。"
            f"{strategy_block}"
        )

    @staticmethod
    def _event_text(event: Event) -> str:
        name = event.user_name or "观众"
        if event.type == EventType.COMMENT:
            return f"弹幕事件：{name}说：{event.content}"
        if event.type == EventType.GIFT:
            return f"礼物事件：{name}送出{event.gift_name or '礼物'}×{event.gift_count}，价值{event.gift_value}钻"
        return f"{event.type.value} 事件：来自{name}"

    def _parse(self, content: str, actions: set[str], voice_map: dict[str, str]) -> AgentDecision | None:
        blob = self._extract_json(content)
        if not blob:
            plain = content.strip()
            if plain.startswith("```"):
                plain = "\n".join(line for line in plain.splitlines() if not line.startswith("```"))
            return AgentDecision(reply=self._reflect(plain), confidence=0.2)
        try:
            data = json.loads(blob)
        except json.JSONDecodeError:
            logger.warning("agent JSON 解析失败，回退绑定")
            return None
        if not isinstance(data, dict):
            return None

        raw_skills = data.get("skills", [])
        if not isinstance(raw_skills, list):
            raw_skills = []
        selected = []
        voice_hint = ""
        for item in raw_skills:
            action = str(item)
            if action.startswith("voice_"):
                voice_hint = action
                continue
            if action.startswith("block_"):
                continue
            if action in actions and action not in selected:
                selected.append(action)

        emotion = str(data.get("emotion", "neutral"))
        if emotion not in EMOTIONS:
            emotion = "neutral"
        style = str(data.get("reply_style", "normal"))
        if style not in REPLY_STYLES:
            style = "normal"
        voice_raw = data.get("voice_persona") or voice_hint
        voice = voice_map.get(str(voice_raw)) if voice_raw else None
        try:
            confidence = max(0.0, min(1.0, float(data.get("confidence", 0.5))))
        except (TypeError, ValueError):
            confidence = 0.5
        return AgentDecision(
            reply=self._reflect(str(data.get("reply", "") or "")),
            skills=selected,
            emotion=emotion,
            voice_persona=voice,
            reply_style=style,
            confidence=confidence,
        )

    @staticmethod
    def _extract_json(text: str) -> str:
        start = -1
        depth = 0
        in_string = False
        escaped = False
        for index, char in enumerate(text):
            if in_string:
                if escaped:
                    escaped = False
                elif char == "\\":
                    escaped = True
                elif char == '"':
                    in_string = False
                continue
            if char == '"':
                in_string = True
            elif char == "{":
                if depth == 0:
                    start = index
                depth += 1
            elif char == "}" and depth:
                depth -= 1
                if depth == 0 and start >= 0:
                    return text[start:index + 1]
        return ""

    @staticmethod
    def _reflect(text: str) -> str:
        text = safety.sanitize_reply(text or "")
        if not text or len(text) < 2 or any(marker in text for marker in OOC_MARKERS):
            return ""
        return text


agent = MicroAgent()
