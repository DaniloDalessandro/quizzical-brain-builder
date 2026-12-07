"""Troca de senha (POST /api/accounts/change-password/) e encerrar todas as sessões
(POST /api/accounts/logout-all/)."""
import pytest
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken

from .factories import UserFactory

CHANGE_URL = "/api/accounts/change-password/"
LOGOUT_ALL_URL = "/api/accounts/logout-all/"
PASSWORD = "testpass123"  # senha padrão do UserFactory


def _is_blacklisted(refresh: RefreshToken) -> bool:
    return BlacklistedToken.objects.filter(token__jti=refresh["jti"]).exists()


@pytest.fixture
def user():
    return UserFactory()


@pytest.fixture
def client_for(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


@pytest.mark.django_db
class TestChangePassword:
    def _post(self, client, **overrides):
        data = {"old_password": PASSWORD, "new_password": "novaSenha1", "confirm_password": "novaSenha1"}
        data.update(overrides)
        return client.post(CHANGE_URL, data, format="json")

    def test_exige_login(self):
        res = APIClient().post(CHANGE_URL, {}, format="json")
        assert res.status_code == 401

    def test_troca_a_senha(self, user, client_for):
        res = self._post(client_for)
        assert res.status_code == 200
        user.refresh_from_db()
        assert user.check_password("novaSenha1")
        assert not user.check_password(PASSWORD)

    def test_senha_atual_incorreta(self, user, client_for):
        res = self._post(client_for, old_password="errada")
        assert res.status_code == 400
        assert res.data["detail"] == "Senha atual incorreta."
        user.refresh_from_db()
        assert user.check_password(PASSWORD)

    def test_senhas_diferentes(self, user, client_for):
        res = self._post(client_for, confirm_password="outraSenha")
        assert res.status_code == 400
        assert res.data["detail"] == "As senhas não coincidem."
        user.refresh_from_db()
        assert user.check_password(PASSWORD)

    def test_senha_curta(self, client_for):
        res = self._post(client_for, new_password="123", confirm_password="123")
        assert res.status_code == 400

    def test_nova_igual_a_atual(self, client_for):
        res = self._post(client_for, new_password=PASSWORD, confirm_password=PASSWORD)
        assert res.status_code == 400

    def test_campos_obrigatorios(self, client_for):
        res = client_for.post(CHANGE_URL, {}, format="json")
        assert res.status_code == 400

    def test_conta_sem_senha_google(self, user, client_for):
        user.set_unusable_password()
        user.save()
        res = self._post(client_for)
        assert res.status_code == 400
        assert "Google" in res.data["detail"]

    def test_encerra_outras_sessoes_e_mantem_a_atual(self, user, client_for):
        atual = RefreshToken.for_user(user)
        outra = RefreshToken.for_user(user)
        client_for.cookies["refresh_token"] = str(atual)
        res = self._post(client_for)
        assert res.status_code == 200
        assert res.data["other_sessions_closed"] == 1
        assert _is_blacklisted(outra)
        assert not _is_blacklisted(atual)

    def test_nao_mexe_nas_sessoes_de_outro_usuario(self, client_for):
        de_outro = RefreshToken.for_user(UserFactory())
        res = self._post(client_for)
        assert res.status_code == 200
        assert not _is_blacklisted(de_outro)


@pytest.mark.django_db
class TestLogoutAll:
    def test_exige_login(self):
        res = APIClient().post(LOGOUT_ALL_URL)
        assert res.status_code == 401

    def test_encerra_todas_as_sessoes(self, user, client_for):
        s1 = RefreshToken.for_user(user)
        s2 = RefreshToken.for_user(user)
        res = client_for.post(LOGOUT_ALL_URL)
        assert res.status_code == 200
        assert res.data["sessions"] == 2
        assert _is_blacklisted(s1)
        assert _is_blacklisted(s2)

    def test_refresh_invalidado_nao_renova(self, user, client_for):
        sessao = RefreshToken.for_user(user)
        client_for.post(LOGOUT_ALL_URL)
        res = APIClient().post("/api/accounts/token/refresh/", {"refresh": str(sessao)}, format="json")
        assert res.status_code in (400, 401)

    def test_nao_mexe_nas_sessoes_de_outro_usuario(self, client_for):
        de_outro = RefreshToken.for_user(UserFactory())
        client_for.post(LOGOUT_ALL_URL)
        assert not _is_blacklisted(de_outro)

    def test_repetir_nao_quebra(self, user, client_for):
        RefreshToken.for_user(user)
        assert client_for.post(LOGOUT_ALL_URL).status_code == 200
        res = client_for.post(LOGOUT_ALL_URL)
        assert res.status_code == 200
        assert res.data["sessions"] == 0
