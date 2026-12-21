"""联合决策 Agent：一次生成「说什么 + 做什么 + 情绪 + 音色」。

Prompt 按稳定人设、技能注册表、记忆快照、本次任务四段排列，便于模型服务复用前缀缓存。
JSON 解析失败时保留纯文本回复；调用失败或回复为空时，由编排层回退到原事件绑定。
"""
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

# 意图识别规则：先匹配先返回，越具体的越靠前
INTENT_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("defuse", ("假货", "骗人", "骗", "太贵", "退货", "差评", "垃圾", "坑", "上当了", "不值")),
    ("sales", ("多少钱", "价格", "链接", "优惠", "便宜", "下单", "库存", "怎么买", "包邮", "还有吗")),
    ("knowledge", ("为什么", "是什么", "区别", "原理", "成分", "产地", "怎么用", "有什么用", "功效")),
    ("fun", ("跳舞", "跳个", "跳一段", "唱个", "唱首", "唱一", "表演", "搞笑", "段子", "来一个", "整活")),
    ("hype", ("666", "520", "刷", "人气", "气氛", "上人", "扣个")),
    ("companion", ("你好", "在吗", "主播", "早安", "晚安", "聊天", "无聊", "新来的", "关注了")),
]

OOC_MARKERS = ("作为AI", "作为 AI", "作为人工智能", "语言模型", "我无法", "我不能", "我是一个")