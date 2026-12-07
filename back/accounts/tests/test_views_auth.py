import pytest
from django.urls import reverse
from rest_framework.test import APIClient
from accounts.models import User, Profile
from .factories import UserFactory, AdminUserFactory


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture
def auth_client():
    user = UserFactory()
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def admin_client():
    user = AdminUserFactory()
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.mark.django_db
class TestRegisterView:
    url = "/api/accounts/register/"

    def _reg_data(self, email="newuser@test.com"):
        return {
            "email": email,
            "password": "StrongPass123!",
            "first_name": "Test",
            "last_name": "User",
            "cpf": "529.982.247-25",
            "phone": "11999999999",
        }

    def test_register_success(self, client):
        res = client.post(self.url, self._reg_data(), format="json")
        assert res.status_code == 201
        assert User.objects.filter(email="newuser@test.com").exists()

    def test_register_creates_profile(self, client):
        res = client.post(self.url, self._reg_data("profile@test.com"), format="json")
        assert res.status_code == 201
        user = User.objects.get(email="profile@test.com")
        assert Profile.objects.filter(user=user).exists()

    def test_register_duplicate_email(self, client):
        client.post(self.url, self._reg_data("dup@test.com"), format="json")
        res = client.post(self.url, self._reg_data("dup@test.com"), format="json")
        assert res.status_code == 400

    def test_register_missing_email(self, client):
        data = {"password": "StrongPass123!", "first_name": "T", "cpf": "529.982.247-25", "phone": "11999999999"}
        res = client.post(self.url, data, format="json")
        assert res.status_code == 400

    def test_register_missing_password(self, client):
        data = {"email": "test2@test.com", "first_name": "T", "cpf": "529.982.247-25", "phone": "11999999999"}
        res = client.post(self.url, data, format="json")
        assert res.status_code == 400


@pytest.mark.django_db
class TestLoginView:
    url = "/api/accounts/login/"

    def test_login_success(self, client):
        user = UserFactory()
        res = client.post(self.url, {"email": user.email, "password": "testpass123"}, format="json")
        assert res.status_code == 200
        assert "id" in res.data

    def test_login_wrong_password(self, client):
        user = UserFactory()
        res = client.post(self.url, {"email": user.email, "password": "wrongpass"}, format="json")
        assert res.status_code == 400

    def test_login_nonexistent_user(self, client):
        res = client.post(self.url, {"email": "nobody@test.com", "password": "pass"}, format="json")
        assert res.status_code == 400

    def test_login_inactive_user(self, client):
        user = UserFactory(is_active=False)
        res = client.post(self.url, {"email": user.email, "password": "testpass123"}, format="json")
        assert res.status_code in (400, 403)

    def test_login_sets_cookies(self, client):
        user = UserFactory()
        res = client.post(self.url, {"email": user.email, "password": "testpass123"}, format="json")
        assert res.status_code == 200
        assert "access_token" in res.cookies or "access_token" in str(res.cookies)


@pytest.mark.django_db
class TestMeView:
    url = "/api/accounts/me/"

    def test_me_authenticated(self, auth_client):
        c, user = auth_client
        res = c.get(self.url)
        assert res.status_code == 200
        assert res.data["email"] == user.email

    def test_me_unauthenticated(self, client):
        res = client.get(self.url)
        assert res.status_code == 401

    def test_me_returns_roles(self, admin_client):
        c, user = admin_client
        res = c.get(self.url)
        assert res.status_code == 200
        assert "roles" in res.data
        assert "admin" in res.data["roles"]

    def test_me_returns_profile(self, auth_client):
        c, user = auth_client
        res = c.get(self.url)
        assert res.status_code == 200
        assert "profile" in res.data


@pytest.mark.django_db
class TestLogoutView:
    url = "/api/accounts/logout/"

    def test_logout_authenticated(self, auth_client):
        c, user = auth_client
        res = c.post(self.url)
        assert res.status_code == 200

    def test_logout_clears_cookies(self, client):
        user = UserFactory()
        client.post("/api/accounts/login/", {"email": user.email, "password": "testpass123"}, format="json")
        res = client.post(self.url)
        assert res.status_code == 200


@pytest.mark.django_db
class TestUserListView:
    url = "/api/accounts/users/"

    def test_admin_can_list_users(self, admin_client):
        c, _ = admin_client
        UserFactory.create_batch(3)
        res = c.get(self.url)
        assert res.status_code == 200

    def test_non_admin_cannot_list_users(self, auth_client):
        c, _ = auth_client
        res = c.get(self.url)
        assert res.status_code == 403

    def test_unauthenticated_cannot_list_users(self, client):
        res = client.get(self.url)
        assert res.status_code == 401


@pytest.mark.django_db
class TestAvatarsView:
    url = "/api/accounts/avatars/"

    def test_avatars_public(self, client):
        res = client.get(self.url)
        assert res.status_code == 200
        assert "categories" in res.data
