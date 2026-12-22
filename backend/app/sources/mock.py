"""模拟数据源：本地测试用。"""
import asyncio
import random
from typing import Awaitable, Callable, Any

from ..models import Event, EventType
from .base import BaseSource

MOCK_USERS = ["小明", "小红", "游客123", "直播爱好者", "小星星"]
MOCK_COMMENTS = ["主播好", "666", "跳个舞吧", "唱首歌", "你好漂亮", "今天开心吗"]
MOCK_GIFTS = ["小心心", "棒棒糖", "玫瑰", "皇冠"]


class MockSource(BaseSource):
    def __init__(self, handler: Callable[[Any], Awaitable[None]]) -> None:
        super().__init__(handler)
        self._task: asyncio.Task | None = None
        self._running = False

    @property
    def name(self) -> str:
        return "模拟数据源"

    async def start(self) -> None:
        self._running = True
        self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def _loop(self) -> None:
        while self._running:
            await asyncio.sleep(random.uniform(8, 15))
            if not self._running:
                break
            event_type = random.choices(
                [EventType.COMMENT, EventType.LIKE, EventType.GIFT, EventType.FOLLOW],
                weights=[60, 20, 15, 5],
            )[0]
            user = random.choice(MOCK_USERS)
            if event_type == EventType.COMMENT:
                event = Event(type=event_type, user_id=user, user_name=user, content=random.choice(MOCK_COMMENTS))
            elif event_type == EventType.LIKE:
                event = Event(type=event_type, user_id=user, user_name=user, like_count=random.randint(10, 100))
            elif event_type == EventType.GIFT:
                gift = random.choice(MOCK_GIFTS)
                event = Event(type=event_type, user_id=user, user_name=user, gift_name=gift, gift_count=random.randint(1, 5), gift_value=random.randint(10, 100))
            else:
                event = Event(type=event_type, user_id=user, user_name=user)
            await self.handler(event)
