from django.db import migrations

# Catálogo de permissões do sistema (espelho de SYSTEM_PERMISSIONS_CATALOG em views.py)
_CATALOG = [
    {"codename": "add_simulado",          "name": "Criar Simulado",             "description": "Pode criar novos simulados no sistema."},
    {"codename": "change_simulado",       "name": "Editar Simulado",            "description": "Pode editar simulados dos quais é criador."},
    {"codename": "delete_simulado",       "name": "Excluir Simulado",           "description": "Pode excluir simulados dos quais é criador."},
    {"codename": "view_simulado",         "name": "Visualizar Simulado",        "description": "Pode ver a lista e detalhes de simulados."},
    {"codename": "publish_simulado",      "name": "Publicar Simulado",          "description": "Pode publicar ou despublicar simulados."},
    {"codename": "invite_simulado",       "name": "Convidar para Simulado",     "description": "Pode convidar outros usuários para participar de simulados."},
    {"codename": "participate_simulado",  "name": "Participar de Simulado",     "description": "Pode iniciar e concluir participação em simulados públicos ou por convite."},
    {"codename": "view_ranking_simulado", "name": "Ver Ranking do Simulado",    "description": "Pode visualizar o ranking e estatísticas dos simulados."},
    {"codename": "use_ai_questions",      "name": "Importar Questões com IA",   "description": "Pode usar a IA para importar questões a partir de documentos PDF/DOCX."},
    {"codename": "use_ai_simulado",       "name": "Gerar Simulado com IA",      "description": "Pode usar a IA para gerar simulados automaticamente."},
    {"codename": "view_own_reports",      "name": "Ver Próprios Relatórios",    "description": "Pode acessar gráficos e análises dos seus próprios simulados."},
    {"codename": "view_all_reports",      "name": "Ver Todos os Relatórios",    "description": "Pode acessar análises de todos os simulados do sistema."},
    {"codename": "add_user",              "name": "Criar Usuário",              "description": "Pode criar novos usuários no sistema."},
    {"codename": "change_user",           "name": "Editar Usuário",             "description": "Pode editar dados, papéis e status de usuários."},
    {"codename": "delete_user",           "name": "Desativar Usuário",          "description": "Pode desativar contas de usuários."},
    {"codename": "view_user",             "name": "Visualizar Usuários",        "description": "Pode acessar a lista e detalhes de usuários."},
    {"codename": "view_gabarito",         "name": "Ver Gabarito",               "description": "Pode acessar o gabarito detalhado após concluir um simulado."},
    # Banco de Questões
    {"codename": "view_question",         "name": "Ver Questões",               "description": "Pode acessar e visualizar o banco de questões."},
    {"codename": "add_question",          "name": "Criar Questão",              "description": "Pode criar novas questões no banco."},
    {"codename": "change_question",       "name": "Editar Questão",             "description": "Pode editar questões das quais é criador."},
    {"codename": "delete_question",       "name": "Excluir Questão",            "description": "Pode excluir questões do banco."},
    # Catálogo
    {"codename": "manage_catalog",        "name": "Gerenciar Catálogo",         "description": "Pode criar, editar e excluir disciplinas, tipos, bancas e tags."},
]

_ALL_CODENAMES = [p["codename"] for p in _CATALOG]

_DEFAULTS = {
    "admin": _ALL_CODENAMES,
    "creator": [
        "add_simulado", "change_simulado", "delete_simulado", "view_simulado",
        "publish_simulado", "invite_simulado", "participate_simulado", "view_ranking_simulado",
        "use_ai_questions", "use_ai_simulado",
        "view_own_reports",
        "view_gabarito",
        "view_question", "add_question", "change_question",
        "manage_catalog",
    ],
    "participant": [
        "view_simulado",
        "add_simulado", "change_simulado",
        "invite_simulado",
        "participate_simulado", "view_ranking_simulado",
        "view_own_reports",
        "view_gabarito",
        "use_ai_simulado",
        "view_question",
    ],
}


def seed_permissions(apps, schema_editor):
    Permission = apps.get_model('accounts', 'Permission')
    RolePermission = apps.get_model('accounts', 'RolePermission')

    for item in _CATALOG:
        Permission.objects.get_or_create(
            codename=item['codename'],
            defaults={'name': item['name'], 'description': item['description']},
        )

    for role, codenames in _DEFAULTS.items():
        for codename in codenames:
            try:
                perm = Permission.objects.get(codename=codename)
                RolePermission.objects.get_or_create(role=role, permission=perm)
            except Permission.DoesNotExist:
                pass


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0017_course_and_profile_course'),
    ]

    operations = [
        migrations.RunPython(seed_permissions, migrations.RunPython.noop),
    ]
