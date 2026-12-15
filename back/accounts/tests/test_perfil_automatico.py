"""
/api/accounts/me/ cria o perfil quando o usuário ainda não tem um. O CPF é único, então
o perfil automático deve ficar com CPF nulo (vazio '' conflitava a partir do 2º usuário
e o /me devolvia profile=null).
"""
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import Profile


class TestPerfilAutomatico(TestCase):
    def _me(self, email):
        user = get_user_model().objects.create_user(username=email, email=email, password="x")
        Profile.objects.filter(user=user).delete()  # garante usuário sem perfil
        api = APIClient()
        api.force_authenticate(user)
        res = api.get("/api/accounts/me/")
        self.assertEqual(res.status_code, 200, res.content)
        return res.json(), user

    def test_varios_usuarios_sem_perfil_recebem_perfil(self):
        for email in ("a@test.com", "b@test.com", "c@test.com"):
            data, user = self._me(email)
            self.assertIsNotNone(data["profile"], email)
            self.assertIsNone(Profile.objects.get(user=user).cpf)

    def test_convive_com_perfil_antigo_de_cpf_vazio(self):
        antigo = get_user_model().objects.create_user(username="old@test.com", email="old@test.com", password="x")
        Profile.objects.update_or_create(user=antigo, defaults={"first_name": "Old", "cpf": ""})
        data, _ = self._me("novo@test.com")
        self.assertIsNotNone(data["profile"])
