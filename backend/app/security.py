import base64
import os
from datetime import datetime, timedelta, timezone
from typing import Optional, Any
import bcrypt
from jose import jwt, JWTError
from cryptography.fernet import Fernet
from app.config import settings


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies plain password against bcrypt hash."""
    try:
        password_bytes = plain_password.encode("utf-8")[:72]
        hash_bytes = hashed_password.encode("utf-8")
        return bcrypt.checkpw(password_bytes, hash_bytes)
    except Exception:
        return False


def get_password_hash(password: str) -> str:
    """Hashes password with bcrypt and salt."""
    password_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password_bytes, salt).decode("utf-8")


# JWT tokens
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except JWTError:
        return None


# Symmetric encryption for API keys and tokens at rest
def _get_fernet() -> Fernet:
    key = settings.ENCRYPTION_KEY
    try:
        return Fernet(key.encode("utf-8"))
    except Exception:
        derived = base64.urlsafe_b64encode(settings.SECRET_KEY.encode("utf-8").ljust(32)[:32])
        return Fernet(derived)


def encrypt_secret(secret_text: str) -> str:
    if not secret_text:
        return ""
    fernet = _get_fernet()
    return fernet.encrypt(secret_text.encode("utf-8")).decode("utf-8")


def decrypt_secret(encrypted_text: str) -> str:
    if not encrypted_text:
        return ""
    try:
        fernet = _get_fernet()
        return fernet.decrypt(encrypted_text.encode("utf-8")).decode("utf-8")
    except Exception:
        return ""


def mask_secret(secret_text: str) -> str:
    """Mask secret for client displays (e.g., sk-or-...xxxx)."""
    if not secret_text:
        return ""
    if len(secret_text) <= 8:
        return "••••••••"
    return f"{secret_text[:4]}••••••••{secret_text[-4:]}"
