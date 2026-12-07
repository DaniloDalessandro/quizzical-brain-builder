"""
Catalogo de permissoes RBAC do sistema — fonte unica da verdade.

Toda permissao listada aqui e verificada em algum lugar do codigo, via
`perm_required(...)` ou `user_has_perm(...)`. Nao adicione permissao que
nenhuma view consulta: ela vira um botao na tela de Permissoes que nao
protege nada.

Quem consome este modulo:
- `accounts.views.PermissionsView` / `PermissionToggleView` (a tela de admin);
- a migration de reconciliacao, que alinha o banco a este catalogo.
"""

SYSTEM_PERMISSIONS_CATALOG = [
    # ── Simulados ──────────────────────────────────────────────────────────
    {"codename": "add_simulado",           "name": "Criar Simulado",              "category": "simulados", "description": "Pode criar novos simulados no sistema."},
    {"codename": "change_simulado",        "name": "Editar Simulado",             "category": "simulados", "description": "Pode editar simulados dos quais é criador."},
    {"codename": "delete_simulado",        "name": "Excluir Simulado",            "category": "simulados", "description": "Pode excluir simulados dos quais é criador."},
    {"codename": "view_simulado",          "name": "Visualizar Simulado",         "category": "simulados", "description": "Pode ver a lista e detalhes de simulados."},
    {"codename": "publish_simulado",       "name": "Publicar Simulado",           "category": "simulados", "description": "Pode publicar ou despublicar simulados."},
    {"codename": "invite_simulado",        "name": "Convidar para Simulado",      "category": "simulados", "description": "Pode convidar outros usuários para participar de simulados."},
    {"codename": "participate_simulado",   "name": "Participar de Simulado",      "category": "simulados", "description": "Pode iniciar e concluir participação em simulados públicos ou por convite."},
    {"codename": "view_ranking_simulado",  "name": "Ver Ranking do Simulado",     "category": "simulados", "description": "Pode visualizar o ranking e estatísticas dos simulados."},
    # ── Inteligência Artificial ────────────────────────────────────────────
    {"codename": "use_ai_questions",       "name": "Importar Questões com IA",    "category": "ia",        "description": "Pode usar a IA para importar questões a partir de documentos PDF/DOCX."},
    {"codename": "use_ai_simulado",        "name": "Gerar Simulado com IA",       "category": "ia",        "description": "Pode usar a IA para gerar simulados automaticamente."},
    # ── Relatórios ─────────────────────────────────────────────────────────
    {"codename": "view_own_reports",       "name": "Ver Próprios Relatórios",     "category": "relatorios","description": "Pode acessar gráficos e análises dos seus próprios simulados."},
    # ── Feedback ───────────────────────────────────────────────────────────
    {"codename": "view_gabarito",          "name": "Ver Gabarito",                "category": "feedback",  "description": "Pode acessar o gabarito detalhado após concluir um simulado."},
    # ── Banco de Questões ──────────────────────────────────────────────────
    {"codename": "view_question",          "name": "Ver Questões",                "category": "questoes",  "description": "Pode acessar e visualizar o banco de questões."},
    {"codename": "add_question",           "name": "Criar Questão",               "category": "questoes",  "description": "Pode criar novas questões no banco."},
    {"codename": "change_question",        "name": "Editar Questão",              "category": "questoes",  "description": "Pode editar questões das quais é criador."},
    {"codename": "delete_question",        "name": "Excluir Questão",             "category": "questoes",  "description": "Pode excluir questões do banco."},
    # ── Catálogo ───────────────────────────────────────────────────────────
    {"codename": "manage_catalog",         "name": "Gerenciar Catálogo",          "category": "catalogo",  "description": "Pode criar, editar e excluir disciplinas, tipos, bancas e tags."},
]

ALL_CODENAMES = [p["codename"] for p in SYSTEM_PERMISSIONS_CATALOG]

ROLES = ("admin", "creator", "participant")

# Usado apenas quando um papel ainda nao tem nenhuma permissao no banco
# (primeira subida). Depois disso quem manda e a tela de Permissoes: o
# sistema nunca reaplica estes defaults por cima de uma escolha do admin.
DEFAULT_ROLE_PERMISSIONS = {
    "admin": list(ALL_CODENAMES),
    "creator": [
        "add_simulado", "change_simulado", "delete_simulado", "view_simulado",
        "publish_simulado", "invite_simulado", "participate_simulado", "view_ranking_simulado",
        "use_ai_questions", "use_ai_simulado",
        "view_own_reports",
        "view_gabarito",
        "view_question", "add_question", "change_question",
        "manage_catalog",
    ],
    # O participante monta os proprios quizzes: a migration 0019 concedeu
    # add/change/invite_simulado, use_ai_simulado e view_question, mas a lista
    # equivalente no codigo nunca foi atualizada. Mantidas aqui para que uma
    # instalacao nova nasca igual a uma que ja rodou a 0019.
    "participant": [
        "view_simulado", "add_simulado", "change_simulado", "invite_simulado",
        "participate_simulado", "view_ranking_simulado",
        "use_ai_simulado",
        "view_own_reports",
        "view_gabarito",
        "view_question",
    ],
}
