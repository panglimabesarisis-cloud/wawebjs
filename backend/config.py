"""Settings that depend on where the business is. Override them in backend/.env."""
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

TIMEZONE = os.environ.get("APP_TIMEZONE", "").strip() or "Asia/Dubai"
# Replaces the leading 0 of a locally written number (050... -> 97150...)
COUNTRY_CODE = os.environ.get("WA_DEFAULT_COUNTRY_CODE", "").strip().lstrip("+") or "971"
