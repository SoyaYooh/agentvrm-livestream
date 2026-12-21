"""事件 -> 数字人行为。

映射关系由 abilities 模块的绑定配置驱动（后台可改），这里只负责把事件翻译成 Reaction。
"""
from dataclasses import dataclass

from . import abilities
from .models import Event, EventType


@dataclass
class Reaction:
    kind: str              # speak=要说话 / act=只做动作 / emote=只做表情
    action: str = "idle"
    emotion: str = "neutral"
    text: str = ""
    prompt: str = ""
    priority: int = 5
    user_name: str = ""
    source_type: str = ""
    event: Event | None = None

    def summary(self) -> str:
        return f"[{self.priority}] {self.kind}/{self.action}/{self.emotion} {self.text[:18]}"


def _format(tpl: str, ev: Event) -> str:
    name = ev.user_name or "宝子"
    return (
        (tpl or "")
        .replace("{name}", name)
        .replace("{user}", name)
        .replace("{gift}", ev.gift_name or "礼物")
    )


def _from_binding(key: str, ev: Event) -> Reaction | None:
    cfg = abilities.load_bindings().events.get(key)
    if not cfg or cfg.disabled:
        return None
    return Reaction(
        kind="speak" if cfg.speak else "act",
        action=abilities.action_for(cfg.ability),
        emotion=cfg.emotion,
        text=_format(cfg.text, ev),
        priority=cfg.priority,
        user_name=ev.user_name,
        source_type=ev.type.value,
        event=ev,
    )


def gift_reaction(ev: Event) -> Reaction | None:
    return _from_binding("gift", ev)


def enter_reaction(ev: Event) -> Reaction | None:
    return _from_binding("enter", ev)


def follow_reaction(ev: Event) -> Reaction | None:
    return _from_binding("follow", ev)


def share_reaction(ev: Event) -> Reaction | None:
    return _from_binding("share", ev)


def like_reaction(ev: Event) -> Reaction | None:
    return _from_binding("like", ev)


def comment_reaction(ev: Event) -> Reaction | None:
    """弹幕：先跑关键词规则，命中就用指定技能；否则返回 None 让编排层交给 LLM 处理。"""
    if not ev.content:
        return None
    text = ev.content.strip()
    for rule in abilities.load_bindings().rules:
        if rule.keyword and rule.keyword in text:
            skill = abilities.find_by_id(rule.ability)
            return Reaction(
                kind="speak",
                action=skill.action if skill else "talk",
                emotion="fun" if "舞" in rule.keyword or "跳" in rule.keyword else "happy",
                text="",
                prompt=text,
                priority=5,
                user_name=ev.user_name,
                source_type=ev.type.value,
                event=ev,
            )
    return None  # 交给 Agent
