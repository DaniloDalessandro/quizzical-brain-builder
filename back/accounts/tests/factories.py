import factory
from django.contrib.auth.hashers import make_password
from accounts.models import User, Profile, UserRole, Permission, RolePermission


class UserFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = User
        skip_postgeneration_save = True

    email = factory.Sequence(lambda n: f"user{n}@test.com")
    username = factory.Sequence(lambda n: f"user{n}")
    password = factory.LazyFunction(lambda: make_password("testpass123"))
    is_active = True

    @factory.post_generation
    def profile(obj, create, extracted, **kwargs):
        # extracted=False → caller explicitly wants no profile
        if not create or extracted is False:
            return
        if not Profile.objects.filter(user=obj).exists():
            Profile.objects.create(user=obj, first_name="Test", last_name="User")


class ProfileFactory(factory.django.DjangoModelFactory):
    """Standalone Profile factory. Uses profile=False so UserFactory doesn't double-create."""

    class Meta:
        model = Profile

    user = factory.SubFactory(UserFactory, profile=False)
    first_name = factory.Faker("first_name", locale="pt_BR")
    last_name = factory.Faker("last_name", locale="pt_BR")
    cpf = None
    phone = ""


class AdminUserFactory(UserFactory):
    @factory.post_generation
    def roles(obj, create, extracted, **kwargs):
        if not create:
            return
        UserRole.objects.create(user=obj, role=UserRole.ROLE_ADMIN)


class CreatorUserFactory(UserFactory):
    @factory.post_generation
    def roles(obj, create, extracted, **kwargs):
        if not create:
            return
        UserRole.objects.create(user=obj, role=UserRole.ROLE_CREATOR)


class ParticipantUserFactory(UserFactory):
    @factory.post_generation
    def roles(obj, create, extracted, **kwargs):
        if not create:
            return
        UserRole.objects.create(user=obj, role=UserRole.ROLE_PARTICIPANT)


class UserRoleFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = UserRole

    user = factory.SubFactory(UserFactory)
    role = UserRole.ROLE_PARTICIPANT


class PermissionFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Permission

    codename = factory.Sequence(lambda n: f"test_perm_{n}")
    name = factory.Sequence(lambda n: f"Test Permission {n}")
    description = ""


class RolePermissionFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = RolePermission

    role = UserRole.ROLE_PARTICIPANT
    permission = factory.SubFactory(PermissionFactory)
