from pathlib import Path
from datetime import timedelta
from decouple import config, Csv

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = config("SECRET_KEY")
DEBUG = config("DEBUG", default=False, cast=bool)
ALLOWED_HOSTS = config("ALLOWED_HOSTS", default="localhost,127.0.0.1", cast=Csv()) + ['10.0.2.2']
USE_X_FORWARDED_HOST = True   # Traefik passa X-Forwarded-Host
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
COOKIE_SECURE = config("COOKIE_SECURE", default=False, cast=bool)

INSTALLED_APPS = [
    "daphne",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Pacotes de terceiros
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    # OpenAPI / docs
    "drf_spectacular",
    # Channels (WebSocket)
    "channels",
    # Apps locais
    "accounts",
    "quizzes",
    "agents",
    "whatsapp",
    "study_plans",
    "emails",
    "live_quiz",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "accounts.audit.CurrentRequestMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "core.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "core.wsgi.application"
ASGI_APPLICATION  = "core.asgi.application"

_DB_HOST = config("DB_HOST", default="")
if _DB_HOST:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": config("DB_NAME"),
            "USER": config("DB_USER"),
            "PASSWORD": config("DB_PASSWORD"),
            "HOST": _DB_HOST,
            "PORT": config("DB_PORT", default="5432"),
            "CONN_MAX_AGE": config("DB_CONN_MAX_AGE", default=300, cast=int),
            "CONN_HEALTH_CHECKS": True,
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
MEDIA_URL  = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "accounts.authentication.CookieJWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_RATES": {
        "login":          "10/minute",
        "register":       "5/minute",
        "password_reset": "5/minute",
        "password_change": "5/minute",
        "user_search":    "30/minute",
        "voucher_redeem": "10/minute",
    },
}

# ─── Security headers ─────────────────────────────────────────────────────────
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER   = True
X_FRAME_OPTIONS              = "DENY"

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME":  timedelta(minutes=config("JWT_ACCESS_MINUTES", default=60, cast=int)),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=config("JWT_REFRESH_DAYS", default=30, cast=int)),  # mobile: sessão persistente por 30 dias
    "ROTATE_REFRESH_TOKENS":  True,
    "BLACKLIST_AFTER_ROTATION": True,
}

FRONTEND_URL = config("FRONTEND_URL", default="http://localhost:3000")

# E-mail
EMAIL_BACKEND = config(
    "EMAIL_BACKEND",
    default="django.core.mail.backends.console.EmailBackend",
)
EMAIL_HOST = config("EMAIL_HOST", default="smtp.gmail.com")
EMAIL_PORT = config("EMAIL_PORT", default=587, cast=int)
EMAIL_USE_TLS = config("EMAIL_USE_TLS", default=True, cast=bool)
EMAIL_HOST_USER = config("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = config("EMAIL_HOST_PASSWORD", default="")
DEFAULT_FROM_EMAIL = config("DEFAULT_FROM_EMAIL", default="noreply@quizmaster.com")
# Endereco de contato mostrado na assinatura dos e-mails (emails/signature.py).
# Diferente do remetente tecnico (DEFAULT_FROM_EMAIL), que pode ser um noreply.
SUPPORT_EMAIL = config("SUPPORT_EMAIL", default="support@nexusimulator.com")

# Google OAuth
GOOGLE_CLIENT_ID     = config("GOOGLE_CLIENT_ID", default="")
GOOGLE_CLIENT_SECRET = config("GOOGLE_CLIENT_SECRET", default="")
GOOGLE_REDIRECT_URI  = config("GOOGLE_REDIRECT_URI", default="http://localhost:3000/auth/callback")

CORS_ALLOWED_ORIGINS = config(
    "CORS_ALLOWED_ORIGINS",
    default="http://localhost:3000,http://82.25.75.110:3000,http://82.25.75.110:8080",
    cast=Csv(),
)
_cors_extra_regex = config("CORS_EXTRA_ORIGIN_REGEX", default="")
CORS_ALLOWED_ORIGIN_REGEXES = [
    r"^http://localhost(:\d+)?$",
    r"^http://82\.25\.75\.110(:\d+)?$",
] + ([_cors_extra_regex] if _cors_extra_regex else [])
CORS_ALLOW_CREDENTIALS = True

# Permite cookies cross-origin para os ambientes de homologação/produção HTTP
CSRF_TRUSTED_ORIGINS = config(
    "CSRF_TRUSTED_ORIGINS",
    default="http://localhost:3000",
    cast=Csv(),
)

# ─── OpenAPI / Swagger (drf-spectacular) ─────────────────────────────────────
SPECTACULAR_SETTINGS = {
    'TITLE': 'Quizzical Brain Builder API',
    'DESCRIPTION': 'API para gerenciamento de simulados, questões, participações e catálogo.',
    'VERSION': '0.0.0',
    'SERVE_INCLUDE_SCHEMA': False,
    'COMPONENT_SPLIT_REQUEST': True,
    'SCHEMA_PATH_PREFIX': r'/api/',
}

# ─── Sentry - monitoramento de erros e performance ───────────────────────────
SENTRY_DSN = config('SENTRY_DSN', default='')
APP_VERSION = config('APP_VERSION', default='0.0.0')

import sentry_sdk  # noqa: E402

if SENTRY_DSN:
    sentry_sdk.init(
        dsn=SENTRY_DSN,
        environment=config('SENTRY_ENVIRONMENT', default='production'),
        release=APP_VERSION,
        # Integrações automáticas via sentry_sdk[django]
        traces_sample_rate=config('SENTRY_TRACES_RATE', default=0.1, cast=float),
        profiles_sample_rate=config('SENTRY_PROFILES_RATE', default=0.1, cast=float),
        send_default_pii=False,  # nunca enviar dados sensíveis (senhas, tokens)
    )

# ─── IA ──────────────────────────────────────────────────────────────────────
DEEPSEEK_API_KEY = config('DEEPSEEK_API_KEY', default='')

# Embeddings - usa DeepSeek por padrão (mesma chave DEEPSEEK_API_KEY)
# Para outro provedor, defina EMBEDDING_API_URL e EMBEDDING_MODEL no .env
# Se nenhuma chave disponível, busca semântica cai para keywords automaticamente.
EMBEDDING_API_URL = config('EMBEDDING_API_URL', default='https://api.deepseek.com/v1/embeddings')
EMBEDDING_MODEL   = config('EMBEDDING_MODEL',   default='text-embedding-ada-002')
EMBEDDING_DIM     = config('EMBEDDING_DIM',     default=1536, cast=int)

# ─── Importação de questões em lote ───────────────────────────────────────────
IMPORTACAO_QUESTOES_MAX_MB       = config('IMPORTACAO_QUESTOES_MAX_MB', default=5, cast=int)
IMPORTACAO_QUESTOES_MAX_QUESTOES = config('IMPORTACAO_QUESTOES_MAX_QUESTOES', default=2000, cast=int)

# ─── Redis ────────────────────────────────────────────────────────────────────
REDIS_URL = config('REDIS_URL', default='redis://127.0.0.1:6379/0')

# ─── Django Channels (WebSocket) ──────────────────────────────────────────────
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {"hosts": [REDIS_URL]},
    }
}

# ─── Cache (Redis) ────────────────────────────────────────────────────────────
CACHES = {
    'default': {
        'BACKEND':  'django_redis.cache.RedisCache',
        'LOCATION': REDIS_URL,
        'OPTIONS':  {'CLIENT_CLASS': 'django_redis.client.DefaultClient'},
        'TIMEOUT':  86400,  # 24h
    }
}

# ─── Celery (broker → Redis, result backend → Redis) ─────────────────────────
CELERY_BROKER_URL            = config('CELERY_BROKER_URL', default=REDIS_URL)
CELERY_RESULT_BACKEND        = REDIS_URL
CELERY_ACCEPT_CONTENT        = ['json']
CELERY_TASK_SERIALIZER       = 'json'
CELERY_RESULT_SERIALIZER     = 'json'
CELERY_TIMEZONE              = 'America/Sao_Paulo'
CELERY_TASK_TRACK_STARTED    = True
CELERY_TASK_TIME_LIMIT       = 1800   # 30 min máx por task
CELERY_TASK_SOFT_TIME_LIMIT  = 1500   # 25 min → SoftTimeLimitExceeded
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True

# ─── Celery Beat Schedule ─────────────────────────────────────────────────────
from celery.schedules import crontab  # noqa: E402

CELERY_BEAT_SCHEDULE = {
    'process-whatsapp-queue': {
        # Nome registrado da task (shared_task name="whatsapp.process_queue").
        # Com o caminho do modulo o beat mandava uma task nao registrada e a fila
        # so andava quando um envio novo a disparava.
        'task': 'whatsapp.process_queue',
        'schedule': 30.0,  # executa a cada 30 segundos
    },
    # Avisos de fim do Premium (15, 10, 5, 2 e 1 dia antes), uma vez por dia.
    'premium-expiry-notices': {
        'task': 'accounts.tasks.send_subscription_expiry_notices',
        'schedule': crontab(hour=9, minute=7),
    },
}

# ─── Stripe ───────────────────────────────────────────────────────────────────
STRIPE_SECRET_KEY      = config('STRIPE_SECRET_KEY', default='')
STRIPE_WEBHOOK_SECRET  = config('STRIPE_WEBHOOK_SECRET', default='')

# ─── RevenueCat (assinaturas do app via Google Play) ─────────────────────────
# REVENUECAT_API_KEY: chave SECRETA da API v1 (sk_...), RevenueCat > Project settings > API keys.
# REVENUECAT_WEBHOOK_AUTH: valor do header Authorization configurado no webhook do RevenueCat.
REVENUECAT_API_KEY      = config('REVENUECAT_API_KEY', default='')
REVENUECAT_WEBHOOK_AUTH = config('REVENUECAT_WEBHOOK_AUTH', default='')
REVENUECAT_ENTITLEMENT  = config('REVENUECAT_ENTITLEMENT', default='pro_access')
FRONTEND_URL           = config('FRONTEND_URL', default='https://nexusimulator.com')

