"""
Endpoints de healthcheck para liveness e readiness probes.

GET /api/health/live/   - liveness: app está viva (sem dependências externas)
GET /api/health/ready/  - readiness: banco + Redis acessíveis, migrations aplicadas
"""
from django.http import JsonResponse
from django.db import connection
from django.core.cache import cache


def liveness(request):
    """Liveness probe - retorna 200 se o processo está vivo."""
    return JsonResponse({"status": "ok", "probe": "liveness"})


def readiness(request):
    """
    Readiness probe - verifica dependências externas.
    Traefik só roteia tráfego para instâncias ready.
    """
    checks = {}
    status_code = 200

    # Banco de dados
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        checks["database"] = "ok"
    except Exception as exc:
        checks["database"] = f"error: {exc}"
        status_code = 503

    # Redis
    try:
        cache.set("__healthcheck__", "1", timeout=5)
        val = cache.get("__healthcheck__")
        if val == "1":
            checks["redis"] = "ok"
        else:
            checks["redis"] = "error: unexpected value"
            status_code = 503
    except Exception as exc:
        checks["redis"] = f"error: {exc}"
        status_code = 503

    # Migrations pendentes
    try:
        from django.db.migrations.executor import MigrationExecutor
        executor = MigrationExecutor(connection)
        plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
        if plan:
            checks["migrations"] = f"pending: {len(plan)} migration(s)"
            status_code = 503
        else:
            checks["migrations"] = "ok"
    except Exception as exc:
        checks["migrations"] = f"error: {exc}"
        # Não bloqueia readiness por falha na checagem de migrations

    return JsonResponse(
        {"status": "ok" if status_code == 200 else "degraded", "checks": checks},
        status=status_code,
    )
