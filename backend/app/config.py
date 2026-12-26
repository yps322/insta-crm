import os
from datetime import date, datetime
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "")
JWT_SECRET = os.getenv("JWT_SECRET", "")
ALLOW_SIGNUP = os.getenv("ALLOW_SIGNUP", "true").lower() == "true"
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
WA_TOKEN = os.getenv("WHATSAPP_TOKEN", "")
WA_PHONE_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
WA_VERSION = os.getenv("WHATSAPP_API_VERSION", "v26.0")
WA_ALLOWED = {e.strip().lower() for e in os.getenv("WHATSAPP_ALLOWED_EMAILS", "").split(",") if e.strip()}

IST = ZoneInfo("Asia/Kolkata")


def today() -> date:
    return datetime.now(IST).date()
