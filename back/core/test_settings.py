import os

# Provide all required env vars BEFORE importing main settings
_TEST_ENV = {
    "SECRET_KEY": "django-insecure-test-key-do-not-use-in-production-xyz-12345",
    "DB_NAME": "test_db",
    "DB_USER": "postgres",
    "DB_PASSWORD": "postgres",
    "DB_HOST": "localhost",
    "DB_PORT": "5432",
    "DEBUG": "True",
    "ALLOWED_HOSTS": "localhost,127.0.0.1",
    "REDIS_URL": "redis://localhost:6379/1",
    "CORS_ALLOWED_ORIGINS": "http://localhost:3000",
    "CSRF_TRUSTED_ORIGINS": "http://localhost:3000",
    "SENTRY_DSN": "",
    "DEEPSEEK_API_KEY": "test-key",
}

for _key, _val in _TEST_ENV.items():
    os.environ.setdefault(_key, _val)

from .settings import *  # noqa: E402, F401, F403

# ── Override for test environment ──────────────────────────────────────────

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.environ.get("DB_NAME", "nexusia"),
        "USER": os.environ.get("DB_USER", "nexusia"),
        "PASSWORD": os.environ.get("DB_PASSWORD", "nexusia"),
        "HOST": os.environ.get("DB_HOST", "localhost"),
        "PORT": os.environ.get("DB_PORT", "5432"),
        "TEST": {"NAME": "test_nexusia"},
    }
}

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
    }
}

CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True

EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

# Keep throttle rates but set high limits so tests don't hit rate limits
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_THROTTLE_CLASSES": [],
    "DEFAULT_THROTTLE_RATES": {
        "login": "10000/minute",
        "register": "10000/minute",
        "password_reset": "10000/minute",
        "password_change": "10000/minute",
        "user_search": "10000/minute",
        "voucher_redeem": "10000/minute",
    },
}

# Speed up password hashing in tests
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

SENTRY_DSN = ""

# Django Channels in-memory para testes
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels.layers.InMemoryChannelLayer",
    }
}
