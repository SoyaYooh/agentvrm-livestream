"""主播技能与事件绑定。

技能 = 主播能做的事（跳舞、比心、唱歌、回话……），动作名与前端动作注册表一一对应。
绑定 = 直播间事件（进场/关注/礼物/弹幕…）触发哪个技能、说哪句话术。
配置存 data/bindings.json，后台可改，保存后下一条事件即生效。
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional

logger = logging.getLogger("abilities")

ROOT = Path(__file__).resolve().parent.parent.parent
DATA = ROOT / "data"
BINDINGS_PATH = DATA / "bindings.json"
SKILLS_PATH = DATA / "skills.json"

# ========== 技能注册表 ==========
@dataclass
class Skill:
    id: str
    name: str
    kind: str  # motion / speak / voice
    action: str
    description: str = ""
    icon: str = "cube"


SKILLS: List[Skill] = [
    Skill("wave", "挥手", "motion", "wave", "打招呼或告别", "hand"),
    Skill("bow", "鞠躬", "motion", "bow", "表示感谢或欢迎", "bow"),
    Skill("bow_deep", "深鞠躬", "motion", "bow_deep", "大礼感谢", "bow"),
    Skill("heart", "比心", "motion", "heart", "比心表达喜爱", "heart"),
    Skill("dance", "跳舞", "motion", "dance", "跳一段舞", "dance"),
    Skill("cheer", "欢呼", "motion", "cheer", "举起双手欢呼", "cheer"),
    Skill("nod", "点头", "motion", "nod", "表示认同或确认", "nod"),
    Skill("shake", "摇头", "motion", "shake", "表示否认或俏皮", "shake"),
    Skill("talk", "说话", "speak", "talk", "说话时的轻微比划", "chat"),
]

SKILL_MAP: Dict[str, Skill] = {s.id: s for s in SKILLS}


def load_skills() -> List[Skill]:
    return SKILLS


# ========== 事件绑定 ==========
EVENT_KEYS = [
    "enter", "follow", "unfollow", "gift", "like",
    "comment", "share", "narrative", "music", "skip", "warn",
]


@dataclass
class EventBinding:
    ability: str = "talk"
    emotion: str = "neutral"
    speak: bool = True
    text: str = ""
    priority: int = 5
    disabled: bool = False
    locked: bool = False


@dataclass
class CommentRule:
    keyword: str = ""
    ability: str = ""


@dataclass
class BindingsConfig:
    events: Dict[str, EventBinding] = field(default_factory=dict)
    rules: List[CommentRule] = field(default_factory=list)
    idle_abilities: List[str] = field(default_factory=lambda: ["wave", "nod"])

    def to_dict(self) -> dict:
        return {
            "events": {k: asdict(v) for k, v in self.events.items()},
            "rules": [asdict(r) for r in self.rules],
            "idle_abilities": self.idle_abilities,
        }


def asdict(obj) -> dict:
    if hasattr(obj, '__dataclass_fields__'):
        return {k: v for k, v in obj.__dict__.items()}
    return obj


def _default_events() -> Dict[str, EventBinding]:
    return {
        "enter": EventBinding(ability="wave", emotion="neutral", speak=True, text="欢迎{name}进入直播间～", priority=5),
        "follow": EventBinding(ability="cheer", emotion="happy", speak=True, text="谢谢关注！欢迎{name}～", priority=6),
        "gift": EventBinding(ability="heart", emotion="happy", speak=True, text="谢谢{name}的{gift_name}！", priority=7),
        "like": EventBinding(ability="talk", emotion="relaxed", speak=False, text="", priority=3),
        "comment": EventBinding(ability="talk", emotion="neutral", speak=True, text="", priority=4),
        "share": EventBinding(ability="wave", emotion="happy", speak=True, text="谢谢分享～", priority=4),
        "unfollow": EventBinding(ability="shake", emotion="neutral", speak=False, text="", priority=2, disabled=True),
        "narrative": EventBinding(ability="talk", emotion="neutral", speak=True, text="", priority=3, disabled=True),
        "music": EventBinding(ability="dance", emotion="happy", speak=False, text="", priority=3),
        "skip": EventBinding(ability="shake", emotion="neutral", speak=False, text="", priority=1),
        "warn": EventBinding(ability="talk", emotion="neutral", speak=False, text="", priority=1),
    }


_bindings: Optional[BindingsConfig] = None
_lock = threading.Lock() if False else None


def load_bindings() -> BindingsConfig:
    global _bindings
    if _bindings is not None:
        return _bindings

    defaults = BindingsConfig(events=_default_events(), rules=[], idle_abilities=["wave", "nod"])
    if BINDINGS_PATH.exists():
        try:
            raw = json.loads(BINDINGS_PATH.read_text(encoding="utf-8"))
            cfg = BindingsConfig()
            for key, ev in raw.get("events", {}).items():
                if key in defaults.events:
                    cfg.events[key] = EventBinding(**ev)
            cfg.rules = [CommentRule(**r) for r in raw.get("rules", [])]
            cfg.idle_abilities = raw.get("idle_abilities", ["wave", "nod"])
            # 补全缺失事件
            for key, ev in defaults.events.items():
                cfg.events.setdefault(key, ev)
            _bindings = cfg
            return cfg
        except Exception as e:
            logger.warning("绑定配置解析失败，使用默认: %s", e)

    _bindings = defaults
    save_bindings(_bindings)
    return _bindings


def get_binding(event_type: str) -> EventBinding:
    return load_bindings().events.get(event_type, EventBinding())


def save_bindings(cfg: BindingsConfig) -> bool:
    global _bindings
    DATA.mkdir(parents=True, exist_ok=True)
    try:
        payload = cfg.to_dict()
        BINDINGS_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        _bindings = cfg
        return True
    except Exception as e:
        logger.error("保存绑定失败: %s", e)
        return False


def save_bindings_raw(payload: dict) -> bool:
    global _bindings
    DATA.mkdir(parents=True, exist_ok=True)
    try:
        BINDINGS_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        # 重新加载
        raw = json.loads(BINDINGS_PATH.read_text(encoding="utf-8"))
        cfg = BindingsConfig()
        for key, ev in raw.get("events", {}).items():
            cfg.events[key] = EventBinding(**ev)
        cfg.rules = [CommentRule(**r) for r in raw.get("rules", [])]
        cfg.idle_abilities = raw.get("idle_abilities", ["wave", "nod"])
        _bindings = cfg
        return True
    except Exception as e:
        logger.error("保存绑定失败: %s", e)
        return False
