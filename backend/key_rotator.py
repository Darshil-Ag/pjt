"""
AIRB API Key Rotation Manager
Provides automatic failover and rotation across multiple API keys for Groq and Gemini.

Supported environment configurations:
- GROQ_API_KEY: "key1" or "key1,key2,key3"
- GROQ_API_KEYS: "key1,key2,key3"
- GOOGLE_API_KEY: "key1" or "key1,key2,key3"
- GOOGLE_API_KEYS: "key1,key2,key3"

When rate limit errors (HTTP 429 / RESOURCE_EXHAUSTED / RateLimitError) occur,
calling rotate_groq_key() or rotate_google_key() cycles to the next available key.
"""

from __future__ import annotations

import logging
import os
import threading
from typing import List, Optional

logger = logging.getLogger(__name__)


def _parse_keys(env_var_singular: str, env_var_plural: str) -> List[str]:
    """Parse comma-separated or singular keys from environment variables."""
    raw = os.environ.get(env_var_plural, "").strip() or os.environ.get(env_var_singular, "").strip()
    if not raw:
        return []
    # Split by comma or newline
    keys = [k.strip().strip('"').strip("'") for k in raw.replace("\n", ",").split(",") if k.strip()]
    return keys


class KeyRotator:
    """Thread-safe API key pool with round-robin rotation upon rate-limit."""

    def __init__(self, provider_name: str, keys: List[str]):
        self.provider_name = provider_name
        self._keys = [k for k in keys if k]
        self._idx = 0
        self._lock = threading.Lock()

    def set_keys(self, keys: List[str]) -> None:
        with self._lock:
            self._keys = [k for k in keys if k]
            self._idx = 0

    @property
    def key_count(self) -> int:
        with self._lock:
            return len(self._keys)

    def current_key(self) -> str:
        with self._lock:
            if not self._keys:
                return ""
            return self._keys[self._idx % len(self._keys)]

    def rotate(self, failed_key: Optional[str] = None) -> str:
        """
        Advance to the next key in the pool.
        If failed_key is specified, advances only if the current key is the failed key
        (prevents double-skipping under concurrent requests).
        """
        with self._lock:
            if not self._keys:
                return ""
            current = self._keys[self._idx % len(self._keys)]
            if failed_key and current != failed_key and len(self._keys) > 1:
                # Key was already rotated by another thread/coroutine
                logger.info(
                    f"[{self.provider_name}] Key already rotated from {failed_key[:6]}... to {current[:6]}..."
                )
                return current

            self._idx = (self._idx + 1) % len(self._keys)
            new_key = self._keys[self._idx]
            logger.warning(
                f"[{self.provider_name}] Rotated API key ({self._idx + 1}/{len(self._keys)}). "
                f"Now using key: {new_key[:6]}...{new_key[-4:] if len(new_key) > 10 else ''}"
            )
            return new_key


# Initialize global rotators
_groq_keys = _parse_keys("GROQ_API_KEY", "GROQ_API_KEYS")
_google_keys = _parse_keys("GOOGLE_API_KEY", "GOOGLE_API_KEYS")

groq_rotator = KeyRotator("Groq", _groq_keys)
google_rotator = KeyRotator("Google", _google_keys)


def get_groq_key() -> str:
    return groq_rotator.current_key()


def rotate_groq_key(failed_key: Optional[str] = None) -> str:
    return groq_rotator.rotate(failed_key)


def get_google_key() -> str:
    return google_rotator.current_key()


def rotate_google_key(failed_key: Optional[str] = None) -> str:
    return google_rotator.rotate(failed_key)


def is_rate_limit_error(exc: Exception) -> bool:
    """Check if an exception is due to rate limiting or quota exhaustion."""
    msg = str(exc).lower()
    # Check class name or message
    exc_name = type(exc).__name__.lower()
    if "ratelimit" in exc_name or "resourceexhausted" in exc_name:
        return True
    indicators = [
        "429",
        "rate limit",
        "ratelimit",
        "resource_exhausted",
        "quota exceeded",
        "tokens per minute",
        "requests per day",
        "tpm",
        "rpm",
    ]
    return any(ind in msg for ind in indicators)
