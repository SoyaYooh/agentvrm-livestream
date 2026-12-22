"""数据模型：事件与类型定义。"""
from dataclasses import dataclass, field
from enum import Enum
import time


class EventType(str, Enum):
    COMMENT = "comment"
    GIFT = "gift"
    LIKE = "like"
    FOLLOW = "follow"
    ENTER = "enter"


@dataclass
class Event:
    type: EventType
    user_id: str = ""
    user_name: str = ""
    content: str = ""
    gift_name: str = ""
    gift_count: int = 1
    gift_value: int = 0
    like_count: int = 0
    raw: dict = field(default_factory=dict)
    timestamp: float = field(default_factory=time.time)

    def to_dict(self) -> dict:
        return {
            "type": self.type.value,
            "user_id": self.user_id,
            "user_name": self.user_name,
            "content": self.content,
            "gift_name": self.gift_name,
            "gift_count": self.gift_count,
            "gift_value": self.gift_value,
            "like_count": self.like_count,
            "timestamp": self.timestamp,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Event":
        return cls(
            type=EventType(str(data.get("type", "comment"))),
            user_id=str(data.get("user_id", "")),
            user_name=str(data.get("user_name", "")),
            content=str(data.get("content", "")),
            gift_name=str(data.get("gift_name", "")),
            gift_count=int(data.get("gift_count", 1)),
            gift_value=int(data.get("gift_value", 0)),
            like_count=int(data.get("like_count", 0)),
            raw=data.get("raw", {}),
            timestamp=float(data.get("timestamp", time.time())),
        )
