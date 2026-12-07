"""
Migration 0002 - Templates de email modernos e redesenhados.
Atualiza os 4 templates existentes e adiciona o template "informacoes".
"""
from django.db import migrations


# ─── Helpers de design ───────────────────────────────────────────────────────

PRIMARY   = "#6366f1"
P_DARK    = "#4338ca"
P_LIGHT   = "#eef2ff"
BG        = "#f1f5f9"
WHITE     = "#ffffff"
TEXT      = "#0f172a"
TEXT_2    = "#334155"
MUTED     = "#64748b"
BORDER    = "#e2e8f0"
GREEN     = "#10b981"
RED       = "#ef4444"
YEAR      = "2025"


def _html(title: str, preview: str, body: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<meta name="x-apple-disable-message-reformatting"/>
<title>{title}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
  *{{box-sizing:border-box;margin:0;padding:0}}
  body{{background:{BG};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased;color:{TEXT}}}
  a{{color:{PRIMARY};text-decoration:none}}
  img{{border:0;display:block;max-width:100%}}
  .wrapper{{width:100%;background:{BG};padding:48px 16px}}
  .email-card{{max-width:600px;margin:0 auto;background:{WHITE};border-radius:20px;overflow:hidden;box-shadow:0 8px 40px rgba(15,23,42,.10)}}
  /* Header */
  .hd{{background:linear-gradient(145deg,{P_DARK} 0%,{PRIMARY} 55%,#818cf8 100%);padding:40px 48px;text-align:center;position:relative}}
  .hd-brand{{display:inline-flex;align-items:center;gap:10px;margin-bottom:16px}}
  .hd-icon{{width:40px;height:40px;background:rgba(255,255,255,.18);border-radius:10px;display:inline-flex;align-items:center;justify-content:center}}
  .hd-name{{color:#fff;font-size:20px;font-weight:800;letter-spacing:-.3px}}
  .hd-title{{color:#fff;font-size:26px;font-weight:700;line-height:1.25;margin-bottom:8px}}
  .hd-sub{{color:rgba(255,255,255,.75);font-size:14px;font-weight:400}}
  /* Body */
  .bd{{padding:48px 48px 40px}}
  .bd p{{font-size:15px;color:{TEXT_2};line-height:1.75;margin-bottom:20px}}
  .bd p:last-child{{margin-bottom:0}}
  .greeting{{font-size:22px;font-weight:700;color:{TEXT};margin-bottom:8px !important}}
  /* Button */
  .btn-wrap{{text-align:center;padding:8px 0 28px}}
  .btn{{display:inline-block;background:linear-gradient(135deg,{PRIMARY} 0%,{P_DARK} 100%);color:#fff !important;font-size:15px;font-weight:700;letter-spacing:.2px;padding:16px 40px;border-radius:12px;box-shadow:0 4px 14px rgba(99,102,241,.4)}}
  /* Info box */
  .info-box{{background:{P_LIGHT};border:1px solid #c7d2fe;border-radius:12px;padding:24px 28px;margin:28px 0}}
  .info-row{{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #ddd6fe}}
  .info-row:last-child{{border-bottom:none}}
  .il{{font-size:13px;color:{MUTED};font-weight:500}}
  .iv{{font-size:14px;color:{TEXT};font-weight:700}}
  /* Feature list */
  .feat-list{{list-style:none;margin:20px 0}}
  .feat-list li{{display:flex;align-items:flex-start;gap:12px;font-size:14px;color:{TEXT_2};line-height:1.6;padding:8px 0;border-bottom:1px solid {BORDER}}}
  .feat-list li:last-child{{border-bottom:none}}
  .feat-icon{{width:24px;height:24px;border-radius:6px;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:14px}}
  /* Alert box */
  .alert{{border-left:4px solid {RED};background:#fff1f2;border-radius:0 10px 10px 0;padding:16px 20px;margin:24px 0;font-size:14px;color:#9f1239}}
  .alert-warn{{border-left-color:#f59e0b;background:#fffbeb;color:#92400e}}
  .alert-ok{{border-left-color:{GREEN};background:#f0fdf4;color:#065f46}}
  /* Link fallback */
  .link-box{{background:{BG};border:1px solid {BORDER};border-radius:10px;padding:14px 18px;margin:16px 0;font-size:12px;color:{MUTED};word-break:break-all}}
  /* Divider */
  .div{{border:none;border-top:1px solid {BORDER};margin:32px 0}}
  /* Notice */
  .notice{{font-size:12px;color:{MUTED};line-height:1.6;background:{BG};border-radius:8px;padding:12px 16px}}
  /* Footer */
  .ft{{background:{BG};border-top:1px solid {BORDER};padding:28px 48px;text-align:center}}
  .ft p{{font-size:12px;color:#94a3b8;line-height:1.8;margin:0}}
  .ft a{{color:{PRIMARY};font-weight:600}}
  .ft .ft-logo{{font-weight:800;font-size:14px;color:{MUTED};margin-bottom:8px}}
  /* Responsive */
  @media only screen and (max-width:600px){{
    .wrapper{{padding:24px 12px}}
    .hd{{padding:32px 24px}}
    .hd-title{{font-size:22px}}
    .bd{{padding:32px 24px}}
    .ft{{padding:24px}}
    .btn{{display:block;text-align:center}}
  }}
</style>
</head>
<body>
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{preview}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>
<div class="wrapper">
  <div class="email-card">
    {body}
  </div>
</div>
</body>
</html>"""


def _header(title: str, subtitle: str, emoji: str = "") -> str:
    return f"""<div class="hd">
  <div class="hd-brand">
    <span class="hd-icon">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/>
        <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/>
        <path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/>
        <path d="M17.599 6.5a3 3 0 0 0 .399-1.375"/>
        <path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/>
        <path d="M3.477 10.896a4 4 0 0 1 .585-.396"/>
        <path d="M19.938 10.5a4 4 0 0 1 .585.396"/>
        <path d="M6 18a4 4 0 0 1-1.967-.516"/>
        <path d="M19.967 17.484A4 4 0 0 1 18 18"/>
      </svg>
    </span>
    <span class="hd-name">NexusIA</span>
  </div>
  <h1 class="hd-title">{(emoji + ' ') if emoji else ''}{title}</h1>
  <p class="hd-sub">{subtitle}</p>
</div>"""


def _footer() -> str:
    return f"""<div class="ft">
  <p class="ft-logo">NexusIA</p>
  <p>Plataforma de Simulados com Inteligência Artificial</p>
  <p style="margin-top:6px">
    <a href="https://nexusimulator.com">nexusimulator.com</a>
    &nbsp;·&nbsp;
    <a href="mailto:support@nexusimulator.com">support@nexusimulator.com</a>
  </p>
  <p style="margin-top:12px;font-size:11px;color:#cbd5e1">© {YEAR} NexusIA. Todos os direitos reservados.</p>
</div>"""


# ─── Templates ───────────────────────────────────────────────────────────────

def _make_boas_vindas() -> str:
    body = _header("Bem-vindo ao NexusIA!", "Sua conta foi criada com sucesso", "🎉")
    body += f"""<div class="bd">
  <p class="greeting">Olá, {{{{nome}}}}! 👋</p>
  <p>Estamos felizes em ter você aqui. O <strong>NexusIA</strong> é a sua plataforma de estudos com simulados inteligentes para concursos públicos e certificações.</p>

  <div class="info-box">
    <div class="info-row"><span class="il">✉️ Email</span><span class="iv">{{{{email}}}}</span></div>
    <div class="info-row"><span class="il">🌐 Plataforma</span><span class="iv">nexusimulator.com</span></div>
    <div class="info-row"><span class="il">🔒 Acesso</span><span class="iv">Imediato</span></div>
  </div>

  <p>Com o NexusIA você tem acesso a:</p>
  <ul class="feat-list">
    <li><span class="feat-icon" style="background:#eef2ff">🧠</span><span><strong>Simulados com IA:</strong> questões geradas e selecionadas por inteligência artificial baseadas nas bancas reais</span></li>
    <li><span class="feat-icon" style="background:#f0fdf4">🏆</span><span><strong>Rankings em tempo real:</strong> compare seu desempenho com outros candidatos</span></li>
    <li><span class="feat-icon" style="background:#fffbeb">📊</span><span><strong>Gabarito comentado:</strong> revisão completa após cada simulado</span></li>
    <li><span class="feat-icon" style="background:#fdf4ff">📅</span><span><strong>Plano de estudos personalizado:</strong> gerado por IA com base no edital</span></li>
  </ul>

  <div class="btn-wrap" style="margin-top:32px">
    <a class="btn" href="https://nexusimulator.com/login">Acessar minha conta →</a>
  </div>

  <hr class="div"/>
  <div class="notice">Se você não criou uma conta no NexusIA, ignore este email. Nenhuma ação é necessária.</div>
</div>"""
    body += _footer()
    return _html("Bem-vindo ao NexusIA", "Sua conta foi criada com sucesso!", body)


def _make_recuperacao_senha() -> str:
    body = _header("Redefinição de Senha", "Você solicitou a troca de senha", "🔐")
    body += f"""<div class="bd">
  <p class="greeting">Olá, {{{{nome}}}}!</p>
  <p>Recebemos uma solicitação para redefinir a senha da sua conta no NexusIA. Clique no botão abaixo para criar uma nova senha.</p>

  <div class="alert alert-warn">
    ⏱️ Este link expira em <strong>1 hora</strong>. Após esse prazo, você precisará solicitar novamente.
  </div>

  <div class="btn-wrap">
    <a class="btn" href="{{{{reset_link}}}}">Redefinir minha senha →</a>
  </div>

  <p style="font-size:13px;color:{MUTED};text-align:center">Ou copie e cole o link no seu navegador:</p>
  <div class="link-box">{{{{reset_link}}}}</div>

  <hr class="div"/>

  <p style="font-size:14px;color:{MUTED}"><strong>Não solicitou isso?</strong> Se você não pediu a redefinição de senha, sua conta está segura e você pode ignorar este email. Nenhuma alteração será feita.</p>

  <hr class="div"/>
  <div class="notice">Por segurança, nunca compartilhe este link com ninguém. O NexusIA nunca solicitará sua senha por email ou telefone.</div>
</div>"""
    body += _footer()
    return _html("Redefinição de Senha | NexusIA", "Redefina sua senha de acesso", body)


def _make_convite_simulado() -> str:
    body = _header("Convite para Simulado", "Você foi convidado para participar", "🎯")
    body += f"""<div class="bd">
  <p class="greeting">Você foi convidado!</p>
  <p><strong>{{{{nome_criador}}}}</strong> te convidou para participar de um simulado no NexusIA. Aceite o desafio e teste seus conhecimentos!</p>

  <div class="info-box">
    <div class="info-row"><span class="il">📋 Simulado</span><span class="iv">{{{{titulo_simulado}}}}</span></div>
    <div class="info-row"><span class="il">👤 Convidado por</span><span class="iv">{{{{nome_criador}}}}</span></div>
    <div class="info-row"><span class="il">🏆 Plataforma</span><span class="iv">NexusIA</span></div>
  </div>

  <div class="btn-wrap">
    <a class="btn" href="{{{{link}}}}">Participar do simulado →</a>
  </div>

  <hr class="div"/>
  <div class="notice">Se você não conhece {{{{nome_criador}}}} ou não esperava este convite, ignore este email.</div>
</div>"""
    body += _footer()
    return _html("Convite para Simulado | NexusIA", "Você foi convidado para um simulado!", body)


def _make_novo_admin() -> str:
    body = _header("Você é Administrador", "Sua conta foi promovida", "🛡️")
    body += f"""<div class="bd">
  <p class="greeting">Parabéns, {{{{nome}}}}! 🎊</p>
  <p>Sua conta no NexusIA foi promovida a <strong>Administrador</strong>. Agora você tem acesso total ao painel de controle da plataforma.</p>

  <div class="info-box">
    <div class="info-row"><span class="il">📧 Email</span><span class="iv">{{{{email}}}}</span></div>
    <div class="info-row"><span class="il">🛡️ Perfil</span><span class="iv">Administrador</span></div>
    <div class="info-row"><span class="il">🌐 Painel</span><span class="iv">nexusimulator.com/admin</span></div>
  </div>

  <p>Com o perfil de Administrador você pode:</p>
  <ul class="feat-list">
    <li><span class="feat-icon" style="background:#eef2ff">👥</span><span>Gerenciar usuários e permissões</span></li>
    <li><span class="feat-icon" style="background:#f0fdf4">📝</span><span>Criar e publicar simulados e questões</span></li>
    <li><span class="feat-icon" style="background:#fffbeb">📢</span><span>Enviar comunicados e notificações</span></li>
    <li><span class="feat-icon" style="background:#fdf4ff">⚙️</span><span>Configurar a plataforma</span></li>
  </ul>

  <div class="btn-wrap" style="margin-top:32px">
    <a class="btn" href="https://nexusimulator.com/admin">Acessar painel admin →</a>
  </div>

  <hr class="div"/>
  <div class="notice">Se você não esperava esta promoção, entre em contato com <a href="mailto:support@nexusimulator.com">support@nexusimulator.com</a> imediatamente.</div>
</div>"""
    body += _footer()
    return _html("Você é Administrador | NexusIA", "Sua conta foi promovida a administrador", body)


def _make_informacoes() -> str:
    body = _header("{{titulo}}", "{{subtitulo}}")
    body += f"""<div class="bd">
  <p class="greeting">{{{{saudacao}}}}</p>

  <p style="white-space:pre-line">{{{{conteudo}}}}</p>

  <!--BTN_START--><div class="btn-wrap"><a class="btn" href="{{{{link}}}}">{{{{texto_botao}}}} &rarr;</a></div><!--BTN_END-->

  <hr class="div"/>
  <div class="notice">{{{{rodape_extra}}}}</div>
</div>"""
    body += _footer()
    return _html("{{titulo}} | NexusIA", "{{subtitulo}}", body)


# ─── Migration ───────────────────────────────────────────────────────────────

def update_templates(apps, schema_editor):
    EmailTemplate = apps.get_model("emails", "EmailTemplate")

    updates = [
        {
            "slug": "boas_vindas",
            "name": "Boas-vindas",
            "subject": "Bem-vindo ao NexusIA! 🎉",
            "description": "Enviado automaticamente após o cadastro do usuário.",
            "variables": ["nome", "email"],
            "html_content": _make_boas_vindas(),
            "text_content": "Olá {{nome}}, seja bem-vindo ao NexusIA! Acesse sua conta em https://nexusimulator.com/login",
        },
        {
            "slug": "recuperacao_senha",
            "name": "Recuperação de Senha",
            "subject": "🔐 Redefinição de senha | NexusIA",
            "description": "Enviado quando o usuário solicita redefinição de senha.",
            "variables": ["nome", "reset_link"],
            "html_content": _make_recuperacao_senha(),
            "text_content": "Olá {{nome}}, clique para redefinir sua senha: {{reset_link}} (válido por 1 hora)",
        },
        {
            "slug": "convite_simulado",
            "name": "Convite para Simulado",
            "subject": "🎯 Você foi convidado: {{titulo_simulado}}",
            "description": "Enviado quando um usuário é convidado para um simulado.",
            "variables": ["nome_criador", "titulo_simulado", "link"],
            "html_content": _make_convite_simulado(),
            "text_content": "{{nome_criador}} te convidou para o simulado '{{titulo_simulado}}'. Acesse: {{link}}",
        },
        {
            "slug": "novo_admin",
            "name": "Novo Administrador",
            "subject": "🛡️ Você agora é administrador | NexusIA",
            "description": "Enviado quando uma conta é promovida a administrador.",
            "variables": ["nome", "email"],
            "html_content": _make_novo_admin(),
            "text_content": "Olá {{nome}}, sua conta ({{email}}) foi promovida a Administrador no NexusIA.",
        },
    ]

    for data in updates:
        slug = data.pop("slug")
        EmailTemplate.objects.filter(slug=slug).update(**data)

    # Cria o template de informações se não existir
    EmailTemplate.objects.get_or_create(
        slug="informacoes",
        defaults={
            "name":         "Comunicado / Informações",
            "category":     "notification",
            "subject":      "{{titulo}} | NexusIA",
            "description":  "Template livre para comunicados, avisos e informações gerais. Preencha as variáveis antes de enviar.",
            "html_content": _make_informacoes(),
            "text_content": "{{saudacao}}\n\n{{paragrafo_1}}\n\n{{paragrafo_2}}\n\n{{paragrafo_3}}\n\n{{link}}",
            "variables":    ["titulo", "subtitulo", "saudacao", "conteudo", "link", "texto_botao", "rodape_extra"],
            "status":       "active",
            "is_system":    False,
            "language":     "pt-BR",
        },
    )


def reverse_templates(apps, schema_editor):
    pass  # irreversível intencionalmente


class Migration(migrations.Migration):

    dependencies = [
        ("emails", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(update_templates, reverse_templates),
    ]
