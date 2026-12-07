"""
Evolution API client + WhatsApp service layer.
Todas as credenciais vem do model EvolutionConfig (banco) ou env vars.
"""
import re
import logging
from typing import Optional
import requests
from django.utils import timezone

logger = logging.getLogger(__name__)


def normalize_phone(phone: str) -> str:
    """
    Normaliza numero de telefone para formato E.164 sem '+'.
    Aceita formatos brasileiros nacionais (11 digitos) e internacionais.
    """
    digits = re.sub(r"\D", "", phone)
    # Numero brasileiro sem DDI: 10 ou 11 digitos
    if len(digits) in (10, 11) and not digits.startswith("55"):
        digits = "55" + digits
    return digits


URL_RE = re.compile(r"https?://\S+", re.IGNORECASE)
IMAGE_TOKEN_RE = re.compile(r"\[imagem\s+(\d+)\]", re.IGNORECASE)
# Legenda de imagem: o WhatsApp mostra legendas longas; 4096 cobre a mensagem inteira
# (limite do campo de conteudo), entao imagem + texto sempre vao numa mensagem so.
CAPTION_MAX = 4096


def _join(*texts) -> str:
    return "\n\n".join(t for t in texts if t)


def build_message_parts(content: str, images: dict) -> list:
    """
    Quebra a mensagem nos marcadores [imagem N] e devolve as partes, na ordem.

    O WhatsApp nao tem imagem no meio de um texto: cada mensagem tem uma imagem e
    uma legenda, que aparece embaixo da foto. Por isso:

    - Com uma imagem, tudo vira UMA mensagem: a imagem com o texto inteiro
      (antes e depois do marcador) como legenda.
    - Com varias imagens, vai uma mensagem por imagem. O texto antes da primeira
      entra na legenda da primeira; o texto depois de cada imagem (ate a proxima)
      e a legenda dela.
    - Se a legenda passar de CAPTION_MAX, a imagem vai sem legenda e o texto segue
      numa mensagem propria.
    - Marcador sem imagem correspondente em ``images`` ({"1": "<media_id>"}) e ignorado.

    Sem nenhum marcador, devolve [] (mensagem de texto simples, fluxo antigo).
    """
    tokens = list(IMAGE_TOKEN_RE.finditer(content or ""))
    if not tokens:
        return []

    parts = []
    pending = content[: tokens[0].start()].strip()  # texto que ainda nao tem imagem

    for i, tok in enumerate(tokens):
        end = tokens[i + 1].start() if i + 1 < len(tokens) else len(content)
        following = content[tok.end():end].strip()
        media_id = (images or {}).get(tok.group(1))
        if not media_id:
            pending = _join(pending, following)
            continue
        caption = _join(pending, following)
        pending = ""
        if len(caption) <= CAPTION_MAX:
            parts.append({"type": "image", "media_id": str(media_id), "caption": caption})
        else:
            parts.append({"type": "image", "media_id": str(media_id), "caption": ""})
            parts.append({"type": "text", "text": caption})

    if pending:
        # Nenhuma imagem valida depois deste texto: vai como texto, no fim.
        if parts and parts[-1]["type"] == "image" and len(_join(parts[-1]["caption"], pending)) <= CAPTION_MAX:
            parts[-1]["caption"] = _join(parts[-1]["caption"], pending)
        else:
            parts.append({"type": "text", "text": pending})

    # Junta textos vizinhos (ex.: marcador ignorado entre dois textos).
    merged = []
    for p in parts:
        if merged and p["type"] == "text" and merged[-1]["type"] == "text":
            merged[-1]["text"] += "\n\n" + p["text"]
        else:
            merged.append(p)
    return merged


def interpolate_variables(content: str, context: dict) -> str:
    """
    Substitui placeholders {{variavel}} pelo valor correspondente no contexto.
    Variaveis suportadas: nome, primeiro_nome, email, whatsapp, simulado, data, horario.
    """
    for key, value in context.items():
        content = content.replace("{{" + key + "}}", str(value))
    return content


class EvolutionAPIClient:
    """
    Cliente HTTP desacoplado para a Evolution API v2.
    Nunca hardcodeia URL, token ou instancia - sempre recebe via parametros.
    """

    def __init__(self, base_url: str, api_key: str, instance: str, timeout: int = 30):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.instance = instance
        self.timeout = timeout
        self._session = requests.Session()
        self._session.headers.update({
            "apikey": api_key,
            "Content-Type": "application/json",
        })

    def _url(self, path: str) -> str:
        return f"{self.base_url}/{path.lstrip('/')}"

    def health_check(self) -> dict:
        """Verifica se a Evolution API esta acessivel."""
        try:
            resp = self._session.get(
                self._url("/instance/fetchInstances"),
                timeout=self.timeout,
            )
            resp.raise_for_status()
            return {"ok": True, "status": resp.status_code, "data": resp.json()}
        except requests.exceptions.ConnectionError as exc:
            return {"ok": False, "error": "Conexao recusada", "detail": str(exc)}
        except requests.exceptions.Timeout:
            return {"ok": False, "error": "Timeout"}
        except requests.exceptions.HTTPError as exc:
            return {"ok": False, "error": f"HTTP {exc.response.status_code}", "detail": exc.response.text}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def send_text(self, phone: str, text: str) -> dict:
        """
        Envia mensagem de texto simples para um numero.
        Links no meio do texto viram clicaveis no WhatsApp (com previa do primeiro).
        Retorna dict com 'ok', 'message_id' (se sucesso) ou 'error'.
        """
        normalized = normalize_phone(phone)
        payload = {
            "number": normalized,
            "text": text,
            "linkPreview": bool(URL_RE.search(text or "")),
        }
        return self._post(f"/message/sendText/{self.instance}", payload, normalized)

    def send_media(self, phone: str, media_b64: str, mimetype: str, file_name: str, caption: str = "") -> dict:
        """Envia uma imagem (base64, sem prefixo data:) com legenda opcional."""
        normalized = normalize_phone(phone)
        payload = {
            "number": normalized,
            "mediatype": "image",
            "mimetype": mimetype,
            "media": media_b64,
            "fileName": file_name,
            "caption": caption or "",
        }
        return self._post(f"/message/sendMedia/{self.instance}", payload, normalized)

    def _post(self, path: str, payload: dict, normalized: str) -> dict:
        try:
            resp = self._session.post(
                self._url(path),
                json=payload,
                timeout=self.timeout,
            )
            resp.raise_for_status()
            data = resp.json()
            message_id = (
                data.get("key", {}).get("id")
                or data.get("id")
                or ""
            )
            return {"ok": True, "message_id": message_id, "data": data}
        except requests.exceptions.ConnectionError as exc:
            logger.error("Evolution API connection error: %s", exc)
            return {"ok": False, "error": "Conexao recusada", "detail": str(exc)}
        except requests.exceptions.Timeout:
            logger.error("Evolution API timeout sending to %s", normalized)
            return {"ok": False, "error": "Timeout ao enviar"}
        except requests.exceptions.HTTPError as exc:
            logger.error("Evolution API HTTP error %s: %s", exc.response.status_code, exc.response.text)
            return {
                "ok": False,
                "error": f"HTTP {exc.response.status_code}",
                "detail": exc.response.text,
            }
        except Exception as exc:
            logger.exception("Unexpected error sending WhatsApp message")
            return {"ok": False, "error": str(exc)}


def get_client() -> Optional[EvolutionAPIClient]:
    """
    Retorna um EvolutionAPIClient configurado com as settings do banco.
    Retorna None se nao houver configuracao ativa.
    """
    from .models import EvolutionConfig
    cfg = EvolutionConfig.objects.filter(is_active=True).first()
    if not cfg:
        return None
    return EvolutionAPIClient(
        base_url=cfg.base_url,
        api_key=cfg.api_key,
        instance=cfg.instance_name,
        timeout=cfg.timeout_seconds,
    )


def get_active_config():
    """Retorna a config ativa ou None."""
    from .models import EvolutionConfig
    return EvolutionConfig.objects.filter(is_active=True).first()


def build_context_for_user(user) -> dict:
    """Constroi o dicionario de variaveis dinamicas para um usuario."""
    from django.utils import timezone as tz

    profile = getattr(user, "profile", None)
    full_name = ""
    first_name = ""
    whatsapp = ""
    if profile:
        full_name = profile.full_name if hasattr(profile, "full_name") else ""
        first_name = profile.first_name or ""
        whatsapp = getattr(profile, "whatsapp", "") or ""

    now = tz.now()
    return {
        "nome": full_name or user.email,
        "primeiro_nome": first_name or user.email.split("@")[0],
        "email": user.email,
        "whatsapp": whatsapp,
        "data": now.strftime("%d/%m/%Y"),
        "horario": now.strftime("%H:%M"),
    }
