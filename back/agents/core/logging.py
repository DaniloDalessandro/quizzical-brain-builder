"""
Logger estruturado para o sistema multi-agente.

Emite JSON por linha em produção (DEBUG=False) e formato legível em desenvolvimento.
Campos padrão: timestamp, level, agent, job_id, e quaisquer kwargs extras.
"""

import json
import logging
import sys
from datetime import datetime, timezone

from django.conf import settings


class _StructuredFormatter(logging.Formatter):
    """Formata cada registro como uma linha JSON."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict = {
            'ts':    datetime.now(tz=timezone.utc).isoformat(),
            'level': record.levelname,
            'name':  record.name,
            'msg':   record.getMessage(),
        }
        # Campos extras injetados via extra={}
        for key in ('agent', 'job_id', 'duration_ms', 'tokens', 'error'):
            if hasattr(record, key):
                payload[key] = getattr(record, key)
        if record.exc_info:
            payload['exc'] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


class _ReadableFormatter(logging.Formatter):
    """Formato legível para desenvolvimento."""

    FMT = '[%(levelname)s] %(name)s - %(message)s'

    def __init__(self):
        super().__init__(self.FMT)


def get_logger(name: str) -> 'AgentLogger':
    return AgentLogger(name)


class AgentLogger:
    """
    Wrapper sobre logging.Logger que injeta campos estruturados automaticamente.

    Uso:
        log = get_logger(__name__)
        log.info('agent_start', agent='EditalReader', job_id='abc-123')
        log.error('llm_error', error='timeout', agent='Generator')
    """

    def __init__(self, name: str):
        self._logger = logging.getLogger(f'agents.{name}')
        if not self._logger.handlers:
            handler = logging.StreamHandler(sys.stdout)
            fmt = _ReadableFormatter() if settings.DEBUG else _StructuredFormatter()
            handler.setFormatter(fmt)
            self._logger.addHandler(handler)
            self._logger.setLevel(logging.DEBUG if settings.DEBUG else logging.INFO)
            self._logger.propagate = False

    def _emit(self, level: int, event: str, **kwargs) -> None:
        extra = {k: v for k, v in kwargs.items()}
        self._logger.log(level, event, extra=extra)

    def debug(self, event: str, **kwargs) -> None:
        self._emit(logging.DEBUG, event, **kwargs)

    def info(self, event: str, **kwargs) -> None:
        self._emit(logging.INFO, event, **kwargs)

    def warning(self, event: str, **kwargs) -> None:
        self._emit(logging.WARNING, event, **kwargs)

    def error(self, event: str, **kwargs) -> None:
        self._emit(logging.ERROR, event, **kwargs)
