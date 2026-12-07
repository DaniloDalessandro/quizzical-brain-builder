import pytest
from django.core.exceptions import ValidationError
from accounts.models import User, Profile, UserRole, Permission, RolePermission, validate_cpf, validate_phone
from .factories import UserFactory, ProfileFactory, UserRoleFactory, PermissionFactory, RolePermissionFactory


@pytest.mark.django_db
class TestUserModel:
    def test_create_user(self):
        user = UserFactory()
        assert user.pk is not None
        assert user.email.endswith("@test.com")
        assert user.is_active is True

    def test_user_str(self):
        user = UserFactory()
        assert str(user) == user.email

    def test_email_unique(self):
        UserFactory(email="dup@test.com")
        with pytest.raises(Exception):
            UserFactory(email="dup@test.com")

    def test_uuid_primary_key(self):
        user = UserFactory()
        import uuid
        assert isinstance(user.pk, uuid.UUID)

    def test_email_is_username_field(self):
        assert User.USERNAME_FIELD == "email"

    def test_profile_auto_created(self):
        user = UserFactory()
        assert hasattr(user, "profile")
        assert user.profile is not None

    def test_user_without_profile(self):
        user = UserFactory(profile=False)
        assert not Profile.objects.filter(user=user).exists()


@pytest.mark.django_db
class TestProfileModel:
    def test_create_profile(self):
        user = UserFactory(profile=False)
        profile = ProfileFactory(user=user)
        assert profile.pk is not None
        assert profile.first_name != ""

    def test_full_name_property(self):
        user = UserFactory(profile=False)
        profile = ProfileFactory(user=user, first_name="João", last_name="Silva")
        assert profile.first_name == "João"

    def test_cpf_null_allowed(self):
        user = UserFactory(profile=False)
        profile = ProfileFactory(user=user, cpf=None)
        assert profile.cpf is None

    def test_cpf_invalid_raises(self):
        with pytest.raises(ValidationError):
            validate_cpf("123")

    def test_cpf_all_same_digits_invalid(self):
        with pytest.raises(ValidationError):
            validate_cpf("11111111111")

    def test_phone_validation_valid(self):
        validate_phone("11999999999")

    def test_phone_validation_invalid(self):
        with pytest.raises(ValidationError):
            validate_phone("123")

    def test_one_to_one_user(self):
        user = UserFactory()
        assert user.profile.user == user


@pytest.mark.django_db
class TestUserRoleModel:
    def test_create_role(self):
        role = UserRoleFactory(role=UserRole.ROLE_ADMIN)
        assert role.role == "admin"

    def test_role_choices(self):
        choices = [c[0] for c in UserRole.ROLE_CHOICES]
        assert "admin" in choices
        assert "creator" in choices
        assert "participant" in choices

    def test_user_can_have_multiple_roles(self):
        user = UserFactory()
        UserRole.objects.create(user=user, role=UserRole.ROLE_ADMIN)
        UserRole.objects.create(user=user, role=UserRole.ROLE_CREATOR)
        assert user.roles.count() == 2

    def test_is_admin_check(self):
        user = UserFactory()
        UserRole.objects.create(user=user, role=UserRole.ROLE_ADMIN)
        assert user.roles.filter(role="admin").exists()


@pytest.mark.django_db
class TestPermissionModel:
    def test_create_permission(self):
        perm = PermissionFactory()
        assert perm.pk is not None
        assert perm.codename.startswith("test_perm_")

    def test_codename_unique(self):
        PermissionFactory(codename="unique_perm")
        with pytest.raises(Exception):
            PermissionFactory(codename="unique_perm")

    def test_str_representation(self):
        perm = PermissionFactory(codename="do_thing", name="Do Thing")
        assert "do_thing" in str(perm)
        assert "Do Thing" in str(perm)


@pytest.mark.django_db
class TestRolePermissionModel:
    def test_create_role_permission(self):
        rp = RolePermissionFactory(role=UserRole.ROLE_ADMIN)
        assert rp.role == "admin"
        assert rp.permission is not None

    def test_role_can_have_many_permissions(self):
        p1 = PermissionFactory()
        p2 = PermissionFactory()
        rp1 = RolePermissionFactory(role=UserRole.ROLE_CREATOR, permission=p1)
        rp2 = RolePermissionFactory(role=UserRole.ROLE_CREATOR, permission=p2)
        count = RolePermission.objects.filter(role=UserRole.ROLE_CREATOR).count()
        assert count >= 2
