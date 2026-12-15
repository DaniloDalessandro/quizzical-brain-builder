"""
Usuário sem papel cadastrado (ex.: conta criada pelo login com Google) é tratado como
participante, mesma regra que o /api/accounts/me/ já mostra para a tela.
"""
from django.contrib.auth import get_user_model
from django.test import TestCase

from accounts.models import Permission, RolePermission, UserRole
from accounts.permissions import user_has_perm


class TestPapelPadrao(TestCase):
    def setUp(self):
        perm, _ = Permission.objects.get_or_create(codename="participate_simulado",
                                                   defaults={"name": "Participar"})
        RolePermission.objects.get_or_create(role=UserRole.ROLE_PARTICIPANT, permission=perm)
        admin_only, _ = Permission.objects.get_or_create(codename="manage_users",
                                                         defaults={"name": "Gerenciar"})
        RolePermission.objects.get_or_create(role=UserRole.ROLE_ADMIN, permission=admin_only)

    def _user(self, email):
        return get_user_model().objects.create_user(username=email, email=email, password="x")

    def test_sem_papel_pode_participar(self):
        self.assertTrue(user_has_perm(self._user("g@test.com"), "participate_simulado"))

    def test_sem_papel_nao_ganha_permissao_de_admin(self):
        self.assertFalse(user_has_perm(self._user("g2@test.com"), "manage_users"))

    def test_papel_explicito_continua_valendo(self):
        u = self._user("adm@test.com")
        UserRole.objects.create(user=u, role=UserRole.ROLE_ADMIN)
        self.assertTrue(user_has_perm(u, "manage_users"))
        self.assertFalse(user_has_perm(u, "participate_simulado"))
