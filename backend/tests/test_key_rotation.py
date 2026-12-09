"""
Unit tests for API Key Rotation Manager (key_rotator.py)
"""

import pytest
from key_rotator import KeyRotator, is_rate_limit_error


def test_key_rotator_single_key():
    rotator = KeyRotator("TestProvider", ["key_1"])
    assert rotator.current_key() == "key_1"
    # Rotating with only one key should stay on key_1
    rotated = rotator.rotate()
    assert rotated == "key_1"
    assert rotator.current_key() == "key_1"


def test_key_rotator_multiple_keys_round_robin():
    rotator = KeyRotator("TestProvider", ["key_A", "key_B", "key_C"])
    assert rotator.current_key() == "key_A"
    assert rotator.rotate() == "key_B"
    assert rotator.current_key() == "key_B"
    assert rotator.rotate() == "key_C"
    assert rotator.current_key() == "key_C"
    assert rotator.rotate() == "key_A"
    assert rotator.current_key() == "key_A"


def test_key_rotator_avoids_double_skip():
    rotator = KeyRotator("TestProvider", ["key_A", "key_B", "key_C"])
    # If thread 1 rotates key_A -> key_B
    rotator.rotate(failed_key="key_A")
    assert rotator.current_key() == "key_B"
    # Thread 2 also saw key_A fail, but it's already on key_B, so it should not advance to key_C
    rotator.rotate(failed_key="key_A")
    assert rotator.current_key() == "key_B"


def test_is_rate_limit_error_detection():
    class Custom429Exception(Exception):
        pass

    assert is_rate_limit_error(Exception("HTTP 429 Too Many Requests"))
    assert is_rate_limit_error(Exception("Rate limit reached for model"))
    assert is_rate_limit_error(Exception("ResourceExhausted: quota exceeded"))
    assert is_rate_limit_error(Exception("tokens per minute exceeded"))
    assert not is_rate_limit_error(ValueError("Invalid json format"))
    assert not is_rate_limit_error(KeyError("missing score key"))
