"""动作映射：把事件类型翻译成主播的动作、情绪与优先级。"""
from __future__ import annotations

from .models import Event, EventType


class Reaction:
    __slots__ = ("kind", "action", "emotion", "priority", "prompt", "user_name", "text", "event", "source_type")

    def __init__(self, kind: str, action: str, emotion: str, priority: int, prompt: str = "", user_name: str = "", text: str = "", event: Event | None = None, source_type: str = "") -> None:
        self.kind = kind
        self.action = action
        self.emotion = emotion
        self.priority = priority
        self.prompt = prompt
        self.user_name = user_name
        self.text = text
        self.event = event
        self.source_type = source_type

    def summary(self) -> str:
        return f"[{self.kind}] action={self.action} emotion={self.emotion} priority={self.priority}"


def build_reaction(event: Event) -> Reaction | None:
    name = event.user_name or "观众"
    if event.type == EventType.COMMENT:
        return Reaction("chat", "talk", "neutral", 5, event.content, name, event=event, source_type="弹幕")
    if event.type == EventType.GIFT:
        value = event.gift_value
        if value >= 1000:
            return Reaction("chat", "bow_deep", "excited", 10, f"感谢{name}的豪华礼物{event.gift_name}，太破费了！", name, event=event, source_type="豪华礼物")
        if value >= 100:
            return Reaction("chat", "heart", "happy", 8, f"谢谢{name}送的{event.gift_name}，爱你哟～", name, event=event, source_type="大礼物")
        return Reaction("chat", "wave", "happy", 6, f"谢谢{name}的{event.gift_name}，么么哒！", name, event=event, source_type="小礼物")
    if event.type == EventType.FOLLOW:
        return Reaction("chat", "wave", "happy", 7, f"欢迎{name}关注，以后常来玩呀！", name, event=event, source_type="关注")
    if event.type == EventType.ENTER:
        return Reaction("act", "wave", "happy", 2, event=event, source_type="进场")
    if event.type == EventType.LIKE:
        return Reaction("act", "heart", "happy", 1, event=event, source_type="点赞")
    return None
