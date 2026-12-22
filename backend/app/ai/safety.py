"""内容安全与弹幕过滤：入站过滤无意义弹幕，出站过滤不当回复。"""
import re

BANNED_WORDS = {"傻逼", "尼玛", "操你", "去死", "滚蛋", "加微信", "私信我", "刷单", "兼职", "返利"}
MEANINGLESS = {"1", "2", "3", "6", "666", "？", "?", "。", "...", "…", "哈", "哈哈", "哈哈哈"}
URL_RE = re.compile(r"(https?://|www\.)\S+", re.IGNORECASE)
CONTACT_RE = re.compile(r"(微信|vx|v信|qq|加我|私聊)", re.IGNORECASE)


def should_reply(text: str) -> tuple[bool, str]:
    t = (text or "").strip()
    if not t:
        return False, "empty"
    if len(t) < 2:
        return False, "too_short"
    if t in MEANINGLESS:
        return False, "meaningless"
    if URL_RE.search(t):
        return False, "url_spam"
    if CONTACT_RE.search(t):
        return False, "contact_spam"
    if any(w in t for w in BANNED_WORDS):
        return False, "banned"
    return True, "ok"


def sanitize_reply(text: str) -> str:
    t = (text or "").strip()
    t = URL_RE.sub("", t)
    for w in BANNED_WORDS:
        t = t.replace(w, "***")
    t = re.sub(r"\s+", " ", t).strip()
    parts = re.split(r"(?<=[。！？!?~])", t)
    t = "".join(parts[:2]).strip()
    return t[:80]
