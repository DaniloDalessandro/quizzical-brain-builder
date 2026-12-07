"""Contrato base que todos os providers de email devem implementar."""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class EmailMessage:
    to: list[str]
    subject: str
    html: str
    text: str = ""
    from_email: Optional[str] = None
    from_name: Optional[str] = None
    reply_to: Optional[str] = None
    headers: dict = field(default_factory=dict)


@dataclass
class SendResult:
    success: bool
    message_id: Optional[str] = None
    error: Optional[str] = None
    http_status: Optional[int] = None
    duration_ms: int = 0
    raw_response: Optional[dict] = None


class BaseEmailProvider(ABC):
    """Interface abstrata para providers de email."""

    @abstractmethod
    def send(self, message: EmailMessage) -> SendResult:
        """Envia um email e retorna o resultado."""
        pass

    @abstractmethod
    def test_connection(self) -> SendResult:
        """Testa a conexão com o provider."""
        pass

    @property
    @abstractmethod
    def provider_name(self) -> str:
        pass
