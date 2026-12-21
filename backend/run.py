try:
    from dotenv import load_dotenv

    load_dotenv()
except Exception:
    pass

import uvicorn

from app.config import settings

if __name__ == "__main__":
    uvicorn.run("app.api:app", host=settings.host, port=settings.port, reload=False)
