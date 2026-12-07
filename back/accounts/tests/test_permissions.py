import pytest
from rest_framework.test import APIClient, APIRequestFactory
from rest_framework.views import APIView
from rest_framework.response import Response
from accounts.models import UserRole
from accounts.permissions import IsAdmin, IsCreator, perm_required, user_has_perm
from .factories import UserFactory, AdminUserFactory, CreatorUserFactory, ParticipantUserFactory, PermissionFactory, RolePermissionFactory


@pytest.fixture
def factory():
    return APIRequestFactory()


@pytest.mark.django_db
class TestUserHasPerm:
    def test_unauthenticated_user_has_no_perm(self):
        from django.contrib.auth.models import AnonymousUser
        anon = AnonymousUser()
        assert user_has_perm(anon, "any_perm") is False

    def test_superuser_has_all_perms(self):
        user = UserFactory()
        user.is_superuser = True
        user.save()
        assert user_has_perm(user, "any_perm") is True

    def test_user_has_perm_via_role(self):
        user = ParticipantUserFactory()
        perm = PermissionFactory(codename="view_thing")
        RolePermissionFactory(role=UserRole.ROLE_PARTICIPANT, permission=perm)
        assert user_has_perm(user, "view_thing") is True

    def test_user_without_role_has_no_perm(self):
        user = UserFactory(profile=None)
        PermissionFactory(codename="secret_perm")
        assert user_has_perm(user, "secret_perm") is False

    def test_user_wrong_role_has_no_perm(self):
        user = ParticipantUserFactory()
        perm = PermissionFactory(codename="admin_only")
        RolePermissionFactory(role=UserRole.ROLE_ADMIN, permission=perm)
        assert user_has_perm(user, "admin_only") is False


@pytest.mark.django_db
class TestIsAdminPermission:
    def test_admin_has_permission(self, factory):
        user = AdminUserFactory()
        request = factory.get("/")
        request.user = user
        perm = IsAdmin()
        assert perm.has_permission(request, None) is True

    def test_non_admin_no_permission(self, factory):
        user = ParticipantUserFactory()
        request = factory.get("/")
        request.user = user
        perm = IsAdmin()
        assert perm.has_permission(request, None) is False

    def test_superuser_has_admin_permission(self, factory):
        user = UserFactory()
        user.is_superuser = True
        user.save()
        request = factory.get("/")
        request.user = user
        perm = IsAdmin()
        assert perm.has_permission(request, None) is True

    def test_unauthenticated_no_admin(self, factory):
        from django.contrib.auth.models import AnonymousUser
        request = factory.get("/")
        request.user = AnonymousUser()
        perm = IsAdmin()
        assert perm.has_permission(request, None) is False


@pytest.mark.django_db
class TestIsCreatorPermission:
    def test_creator_has_permission(self, factory):
        user = CreatorUserFactory()
        request = factory.get("/")
        request.user = user
        perm = IsCreator()
        assert perm.has_permission(request, None) is True

    def test_admin_also_has_creator_permission(self, factory):
        user = AdminUserFactory()
        request = factory.get("/")
        request.user = user
        perm = IsCreator()
        assert perm.has_permission(request, None) is True

    def test_participant_no_creator_perm(self, factory):
        user = ParticipantUserFactory()
        request = factory.get("/")
        request.user = user
        perm = IsCreator()
        assert perm.has_permission(request, None) is False


@pytest.mark.django_db
class TestPermRequired:
    def test_perm_required_factory_creates_class(self):
        PermClass = perm_required("some_perm")
        assert PermClass.__name__ == "HasPerm_some_perm"

    def test_perm_required_blocks_without_perm(self, factory):
        user = ParticipantUserFactory()
        PermissionFactory(codename="special_op")
        PermClass = perm_required("special_op")
        request = factory.get("/")
        request.user = user
        perm_instance = PermClass()
        assert perm_instance.has_permission(request, None) is False

    def test_perm_required_allows_with_perm(self, factory):
        user = ParticipantUserFactory()
        perm_obj = PermissionFactory(codename="allowed_op")
        RolePermissionFactory(role=UserRole.ROLE_PARTICIPANT, permission=perm_obj)
        PermClass = perm_required("allowed_op")
        request = factory.get("/")
        request.user = user
        perm_instance = PermClass()
        assert perm_instance.has_permission(request, None) is True


@pytest.mark.django_db
class TestPermissionsView:
    url = "/api/accounts/permissions/"

    def test_admin_can_view_permissions(self):
        user = AdminUserFactory()
        client = APIClient()
        client.force_authenticate(user=user)
        res = client.get(self.url)
        assert res.status_code == 200
        assert isinstance(res.data, list)

    def test_non_admin_cannot_view_permissions(self):
        user = ParticipantUserFactory()
        client = APIClient()
        client.force_authenticate(user=user)
        res = client.get(self.url)
        assert res.status_code == 403

    def test_permissions_list_has_codenames(self):
        user = AdminUserFactory()
        client = APIClient()
        client.force_authenticate(user=user)
        res = client.get(self.url)
        assert res.status_code == 200
        assert len(res.data) > 0
        first = res.data[0]
        assert "codename" in first
        assert "roles" in first


@pytest.mark.django_db
class TestPermissionToggleView:
    def test_admin_can_toggle_permission(self):
        from accounts.models import Permission
        Permission.objects.get_or_create(
            codename="view_simulado",
            defaults={"name": "Ver Simulado", "description": ""},
        )
        admin = AdminUserFactory()
        client = APIClient()
        client.force_authenticate(user=admin)
        res = client.post(
            "/api/accounts/permissions/view_simulado/toggle/",
            {"role": "participant"},
            format="json",
        )
        assert res.status_code == 200
        assert "granted" in res.data

    def test_non_admin_cannot_toggle(self):
        user = ParticipantUserFactory()
        client = APIClient()
        client.force_authenticate(user=user)
        res = client.post(
            "/api/accounts/permissions/view_simulado/toggle/",
            {"role": "participant"},
            format="json",
        )
        assert res.status_code == 403
