"""FastAPI 服务：WebSocket 广播 + 手动事件注入 + 音频静态托管。"""
import json
import logging
import os
import uuid
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, File, Form, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import abilities as abilities_store
from . import avatars as avatars_store
from . import config_store
from . import dialects as dialects_store
from . import memory as memory_store
from . import models_config
from . import moderation
from . import music as music_store
from . import narrative_config
from . import scenes as scenes_store
from . import skills as skills_store
from . import vrmas as vrmas_store
from .ai.llm import llm
from .config import settings
from .models import Event, EventType
from .orchestrator import Orchestrator
from .sources.base import BaseSource
from .sources.douyin import DouyinSource
from .sources.mock import MockSource

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("api")

clients: set[WebSocket] = set()


async def broadcast(payload: dict) -> None:
    """向所有已连接的前端推送消息。"""
    message = json.dumps(payload, ensure_ascii=False)
    dead: list[WebSocket] = []
    for ws in list(clients):
        try:
            await ws.send_text(message)
        except Exception:
            dead.append(ws)
    for ws in dead:
        clients.discard(ws)


music_store.music.bind(broadcast)
orchestrator = Orchestrator(broadcast)
source: BaseSource = (
    MockSource(orchestrator.handle) if settings.mock_source
    else DouyinSource(orchestrator.handle, settings.douyin_room_id, settings.douyin_headless)
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await orchestrator.start()
    await source.start()
    logger.info("服务就绪：http://%s:%s", settings.host, settings.port)
    yield
    await source.stop()
    await orchestrator.stop()


app = FastAPI(title="抖音虚拟数字人直播中枢", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)
app.mount("/audio", StaticFiles(directory=settings.audio_dir), name="audio")
app.mount("/music", StaticFiles(directory=music_store.MUSIC_DIR), name="music")
_AVATAR_DIR = os.path.join(settings.base_dir, "data", "avatars")
os.makedirs(_AVATAR_DIR, exist_ok=True)
app.mount("/avatar-assets", StaticFiles(directory=_AVATAR_DIR), name="avatar-assets")
_VRMA_DIR = os.path.join(settings.base_dir, "data", "vrmas")
os.makedirs(_VRMA_DIR, exist_ok=True)
app.mount("/vrma-assets", StaticFiles(directory=_VRMA_DIR), name="vrma-assets")


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    clients.add(ws)
    logger.info("前端已连接，当前连接数 %d", len(clients))
    await ws.send_text(json.dumps(
        {"type": "hello", "avatar_name": settings.avatar_name,
         "source": source.name, "llm_enabled": llm.enabled,
         "music": music_store.music.snapshot()},
        ensure_ascii=False,
    ))
    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if msg.get("type") == "inject":
                data = msg.get("event", {})
                await orchestrator.handle(Event.from_dict(data))
            elif msg.get("type") in ("music_ended", "music_error"):
                await music_store.music.finish(str(msg.get("request_id", "")))
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.warning("WS 异常：%s", exc)
    finally:
        clients.discard(ws)
        logger.info("前端断开，当前连接数 %d", len(clients))


@app.post("/inject")
async def inject(payload: dict) -> dict:
    """外部转发事件入口：真实采集工具 / 手动测试都走这里。"""
    await orchestrator.handle(Event.from_dict(payload))
    return {"ok": True}


@app.get("/health")
async def health() -> dict:
    return {
        "ok": True,
        "source": source.name,
        "clients": len(clients),
        "llm_enabled": llm.enabled,
        "model": settings.llm_model,
        "tts_voice": settings.tts_voice,
    }


# 若前端已构建（frontend/dist），由后端直接托管
_DIST = os.path.join(os.path.dirname(settings.base_dir), "frontend", "dist")
if os.path.isdir(_DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(_DIST, "assets")), name="assets")

    @app.get("/")
    async def index() -> FileResponse:
        return FileResponse(os.path.join(_DIST, "index.html"))

    @app.get("/admin")
    @app.get("/admin.html")
    async def admin_page() -> FileResponse:
        return FileResponse(os.path.join(_DIST, "admin.html"))
