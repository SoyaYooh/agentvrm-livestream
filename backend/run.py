try:
    from dotenv import load_dotenv

    load_dotenv()
except Exception:  # dotenv 未安装时忽略
    pass

import uvicorn  # noqa: E402

from app.config import settings  # noqa: E402

if __name__ == "__main__":
    uvicorn.run("app.api:app", host=settings.host, port=settings.port, reload=False)
