"""Guarda contra combinações de dependências que derrubam o worker do Celery.

O kombu 5.6+ recusa conectar no Redis com redis-py < 6.1 (VersionMismatch),
e o worker/beat entram em loop de reinício, deixando o servidor a 100% de CPU.
"""
import kombu
import redis


def _versao(texto):
    return tuple(int(p) for p in texto.split('.')[:3] if p.isdigit())


def test_kombu_compativel_com_redis_py():
    if _versao(kombu.__version__) >= (5, 6, 0):
        assert _versao(redis.__version__) >= (6, 1, 0), (
            f"kombu {kombu.__version__} exige redis-py >= 6.1; instalado {redis.__version__}"
        )


def test_transporte_redis_do_kombu_cria_cliente():
    """Instancia o cliente do transporte Redis como o worker faz ao subir."""
    from kombu import Connection

    conn = Connection('redis://localhost:6379/0')
    channel_cls = conn.transport.Channel
    # _get_client é onde o kombu verifica a versão do redis-py.
    client = channel_cls._get_client(channel_cls.__new__(channel_cls))
    assert client is not None
