"""数据源基类。"""
from typing import Awaitable, Callable, Any


class BaseSource:
    def __init__(self, handler: Callable[[Any], Awaitable[None]]) -> None:
        self.handler = handler

    @property
    def name(self) -> str:
        return self.__class__.__name__

    async def start(self) -> None:
        pass

    async def stop(self) -> None:
        pass
