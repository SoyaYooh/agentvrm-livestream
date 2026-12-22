"""全局配置：全部可用环境变量覆盖，默认值面向本地开箱即用。"""
import os
from dataclasses import dataclass, field


def _env(key: str, default: str) -> str:
    return os.getenv(key, default)


@dataclass
class Settings:
    # 服务
    host: str = _env("HOST", "127.0.0.1")
    port: int = int(_env("PORT", "8080"))

    # 大模型（OpenAI 兼容接口，默认 DeepSeek）
    llm_base_url: str = _env("LLM_BASE_URL", "https://api.deepseek.com/v1")
    llm_api_key: str = _env("LLM_API_KEY", "")
    llm_model: str = _env("LLM_MODEL", "deepseek-chat")
    llm_timeout: float = float(_env("LLM_TIMEOUT", "12"))

    # 语音合成（edge-tts 免费，无需 key）
    tts_voice: str = _env("TTS_VOICE", "zh-CN-XiaoxiaoNeural")
    tts_rate: str = _env("TTS_RATE", "+8%")

    # 数字人人设
    avatar_name: str = _env("AVATAR_NAME", "小星")
    persona: str = _env(
        "PERSONA",
        "你是一名正在抖音直播的虚拟主播，名字叫小星。"
        "说话口语化、活泼、俏皮、有点幽默，偶尔带一点害羞。"
        "面对观众弹幕时，用一到两句非常简短的话回应，不要长篇大论。",
    )

    # 编排
    max_queue: int = int(_env("MAX_QUEUE", "10"))
    reply_min_interval: float = float(_env("REPLY_MIN_INTERVAL", "1.2"))

    # 主动叙事：空闲多久后自己讲故事（秒）
    narrative_enabled: bool = _env("NARRATIVE_ENABLED", "1") == "1"
    narrative_idle: float = float(_env("NARRATIVE_IDLE", "45"))
    mock_source: bool = _env("MOCK_SOURCE", "1") == "1"
    douyin_room_id: str = _env("DOUYIN_ROOM_ID", "")
    douyin_headless: bool = _env("DOUYIN_HEADLESS", "0") == "1"

    # 路径
    base_dir: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    audio_dir: str = field(init=False)

    def __post_init__(self) -> None:
        self.audio_dir = os.path.join(self.base_dir, "static", "audio")
        os.makedirs(self.audio_dir, exist_ok=True)


settings = Settings()
