"""抖音直播数据源：通过 Playwright 抓取直播间事件。"""
import asyncio
import json
import logging
import re
from typing import Awaitable, Callable, Any

from ..models import Event, EventType
from .base import BaseSource

logger = logging.getLogger("douyin")


class DouyinSource(BaseSource):
    def __init__(self, handler: Callable[[Any], Awaitable[None]], room_id: str, headless: bool) -> None:
        super().__init__(handler)
        self.room_id = room_id
        self.headless = headless
        self._browser = None
        self._page = None
        self._running = False

    @property
    def name(self) -> str:
        return "抖音直播"

    async def start(self) -> None:
        if not self.room_id:
            logger.warning("未配置抖音直播间号，跳过数据源启动")
            return
        try:
            from playwright.async_api import async_playwright
            pw = await async_playwright().start()
            self._browser = await pw.chromium.launch(headless=self.headless)
            self._page = await self._browser.new_page()
            await self._page.goto(f"https://live.douyin.com/{self.room_id}")
            self._running = True
            logger.info("抖音数据源已启动，房间号：%s", self.room_id)
        except Exception as exc:
            logger.error("抖音数据源启动失败：%s", exc)

    async def stop(self) -> None:
        self._running = False
        if self._browser:
            await self._browser.close()
