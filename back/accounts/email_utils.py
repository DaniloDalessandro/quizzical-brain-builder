"""
Utilitários de email HTML para o sistema NexusIA.
Todos os emails saem de support@nexusimulator.com com layout consistente.
"""
from django.core.mail import EmailMultiAlternatives
from django.conf import settings


PRIMARY = "#6366f1"       # indigo-500
PRIMARY_DARK = "#4f46e5"  # indigo-600
BG = "#f8fafc"
CARD_BG = "#ffffff"
TEXT = "#0f172a"
MUTED = "#64748b"
BORDER = "#e2e8f0"


def _base_template(title: str, preview: str, body_html: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>{title}</title>
  <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
  <style>
    body {{ margin:0; padding:0; background:{BG}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }}
    .wrapper {{ width:100%; background:{BG}; padding:40px 16px; box-sizing:border-box; }}
    .card {{ max-width:580px; margin:0 auto; background:{CARD_BG}; border-radius:16px; border:1px solid {BORDER}; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,.06); }}
    .header {{ background:linear-gradient(135deg,{PRIMARY} 0%,{PRIMARY_DARK} 100%); padding:32px 40px; text-align:center; }}
    .logo-icon {{ display:inline-flex; align-items:center; justify-content:center; width:48px; height:48px; background:rgba(255,255,255,.2); border-radius:12px; margin-bottom:12px; }}
    .logo-text {{ color:#fff; font-size:22px; font-weight:700; letter-spacing:-.5px; margin:0; }}
    .logo-sub {{ color:rgba(255,255,255,.75); font-size:13px; margin:4px 0 0; }}
    .body {{ padding:40px; }}
    .greeting {{ font-size:20px; font-weight:700; color:{TEXT}; margin:0 0 8px; }}
    .text {{ font-size:15px; color:{MUTED}; line-height:1.7; margin:0 0 24px; }}
    .btn {{ display:inline-block; background:linear-gradient(135deg,{PRIMARY} 0%,{PRIMARY_DARK} 100%); color:#fff !important; text-decoration:none; font-size:15px; font-weight:600; padding:14px 32px; border-radius:10px; letter-spacing:.1px; }}
    .btn-wrap {{ text-align:center; margin:32px 0; }}
    .divider {{ border:none; border-top:1px solid {BORDER}; margin:32px 0; }}
    .info-box {{ background:#f1f5f9; border-radius:10px; padding:20px 24px; margin:24px 0; }}
    .info-row {{ display:flex; justify-content:space-between; font-size:14px; padding:6px 0; border-bottom:1px solid {BORDER}; }}
    .info-row:last-child {{ border-bottom:none; }}
    .info-label {{ color:{MUTED}; }}
    .info-value {{ color:{TEXT}; font-weight:600; }}
    .tag {{ display:inline-block; background:rgba(99,102,241,.1); color:{PRIMARY}; font-size:12px; font-weight:600; padding:3px 10px; border-radius:20px; }}
    .notice {{ font-size:12px; color:#94a3b8; margin-top:16px; }}
    @media (max-width:600px) {{
      .body {{ padding:28px 24px; }}
      .header {{ padding:28px 24px; }}
    }}
  </style>
</head>
<body>
  <!-- preview text -->
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">{preview}&nbsp;‌&nbsp;‌&nbsp;‌&nbsp;‌&nbsp;‌&nbsp;‌&nbsp;‌</div>
  <div class="wrapper">
    <div class="card">
      <!-- HEADER -->
      <div class="header">
        <div class="logo-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 14.5v-9l6 4.5-6 4.5z" fill="white"/>
          </svg>
        </div>
        <p class="logo-text">NexusIA</p>
        <p class="logo-sub">Plataforma de Simulados com IA</p>
      </div>
      <!-- BODY -->
      <div class="body">
        {body_html}
      </div>
    </div>
  </div>
  <!-- O rodape vem da assinatura padrao (emails/signature.py), aplicada no envio. -->
</body>
</html>"""


# ── Emails específicos ──────────────────────────────────────────────────────

def email_boas_vindas(nome: str, email: str) -> tuple[str, str, str]:
    """Retorna (subject, text, html)"""
    subject = "Bem-vindo ao NexusIA! 🎉"
    text = f"Olá {nome}, seja bem-vindo ao NexusIA! Acesse: https://nexusimulator.com/login"
    body = f"""
        <p class="greeting">Olá, {nome}! 👋</p>
        <p class="text">Seja bem-vindo ao <strong>NexusIA</strong> — a plataforma de simulados mais completa para concursos públicos, com questões reais e inteligência artificial integrada.</p>
        <p class="text">Sua conta foi criada com sucesso. Você já pode acessar a plataforma e começar a se preparar:</p>
        <div class="btn-wrap">
          <a class="btn" href="https://nexusimulator.com/login">Acessar minha conta →</a>
        </div>
        <div class="info-box">
          <div class="info-row"><span class="info-label">E-mail</span><span class="info-value">{email}</span></div>
          <div class="info-row"><span class="info-label">Plataforma</span><span class="info-value">nexusimulator.com</span></div>
          <div class="info-row"><span class="info-label">Suporte</span><span class="info-value">support@nexusimulator.com</span></div>
        </div>
        <p class="text">Com o NexusIA você pode:</p>
        <p class="text">✅ Fazer simulados gerados por IA<br>✅ Estudar com questões de bancas reais<br>✅ Acompanhar seu desempenho com rankings e gabarito</p>
        <hr class="divider" />
        <p class="notice">Se você não criou uma conta no NexusIA, ignore este e-mail.</p>
    """
    return subject, text, _base_template("Bem-vindo ao NexusIA", "Sua conta foi criada com sucesso!", body)


def email_recuperacao_senha(nome: str, link: str) -> tuple[str, str, str]:
    """Retorna (subject, text, html)"""
    subject = "Recuperação de senha — NexusIA"
    text = f"Olá {nome}, clique no link para redefinir sua senha: {link}"
    body = f"""
        <p class="greeting">Redefinição de senha</p>
        <p class="text">Olá, <strong>{nome}</strong>. Recebemos uma solicitação para redefinir a senha da sua conta NexusIA.</p>
        <p class="text">Clique no botão abaixo para criar uma nova senha. O link é válido por <strong>1 hora</strong>.</p>
        <div class="btn-wrap">
          <a class="btn" href="{link}">Redefinir minha senha →</a>
        </div>
        <hr class="divider" />
        <p class="text" style="font-size:13px;">Se o botão não funcionar, copie e cole o link abaixo no seu navegador:</p>
        <p style="font-size:12px;color:{MUTED};word-break:break-all;">{link}</p>
        <hr class="divider" />
        <p class="notice">Se você não solicitou a redefinição de senha, ignore este e-mail. Sua conta permanece segura.</p>
    """
    return subject, text, _base_template("Recuperação de senha", "Redefina sua senha NexusIA", body)


def email_convite_simulado(nome_convidado: str, nome_criador: str, titulo_simulado: str, link: str) -> tuple[str, str, str]:
    """Retorna (subject, text, html)"""
    subject = f"Convite para simulado: {titulo_simulado}"
    text = f"Olá! Você foi convidado por {nome_criador} para o simulado '{titulo_simulado}'. Acesse: {link}"
    body = f"""
        <p class="greeting">Você foi convidado! 🎯</p>
        <p class="text"><strong>{nome_criador}</strong> te convidou para participar de um simulado no NexusIA.</p>
        <div class="info-box">
          <div class="info-row"><span class="info-label">Simulado</span><span class="info-value">{titulo_simulado}</span></div>
          <div class="info-row"><span class="info-label">Convidado por</span><span class="info-value">{nome_criador}</span></div>
          <div class="info-row"><span class="info-label">Plataforma</span><span class="info-value">nexusimulator.com</span></div>
        </div>
        <div class="btn-wrap">
          <a class="btn" href="{link}">Acessar simulado →</a>
        </div>
        <hr class="divider" />
        <p class="notice">Se você não conhece o remetente ou não deseja participar, ignore este e-mail.</p>
    """
    return subject, text, _base_template(f"Convite: {titulo_simulado}", f"Você foi convidado para {titulo_simulado}", body)


def email_novo_admin(nome: str, email: str, senha_temp: str | None = None) -> tuple[str, str, str]:
    """Retorna (subject, text, html)"""
    subject = "Você agora é administrador — NexusIA"
    text = f"Olá {nome}, sua conta foi promovida a administrador no NexusIA."
    extra = f"""
        <div class="info-box">
          <div class="info-row"><span class="info-label">E-mail</span><span class="info-value">{email}</span></div>
          {'<div class="info-row"><span class="info-label">Senha temporária</span><span class="info-value">' + senha_temp + '</span></div>' if senha_temp else ''}
          <div class="info-row"><span class="info-label">Perfil</span><span class="info-value"><span class="tag">Administrador</span></span></div>
        </div>
    """ if senha_temp else ""
    body = f"""
        <p class="greeting">Parabéns, {nome}! 🛡️</p>
        <p class="text">Sua conta foi promovida a <strong>Administrador</strong> no NexusIA. Agora você tem acesso completo ao painel de gestão da plataforma.</p>
        {extra}
        <div class="btn-wrap">
          <a class="btn" href="https://nexusimulator.com/login">Acessar painel →</a>
        </div>
        <hr class="divider" />
        <p class="notice">Em caso de dúvidas, entre em contato: <a href="mailto:support@nexusimulator.com">support@nexusimulator.com</a></p>
    """
    return subject, text, _base_template("Você é administrador", "Sua conta foi promovida a administrador", body)


# ── Helper de envio ─────────────────────────────────────────────────────────

def send_html_email(subject: str, text: str, html: str, to: list[str]) -> tuple[bool, str]:
    from emails import signature

    # Assinatura padrao do NexusIA (mesma de emails.services.EmailService).
    html, text = signature.apply(html, text)
    from_email = getattr(settings, "DEFAULT_FROM_EMAIL", "NexusIA <support@nexusimulator.com>")
    msg = EmailMultiAlternatives(subject=subject, body=text, from_email=from_email, to=to)
    msg.attach_alternative(html, "text/html")
    try:
        msg.send()
        return True, ""
    except Exception as e:
        return False, str(e)
