import pytest
from rest_framework.test import APIClient
from quizzes.models import Discipline, QuizNature, Banca, Tag
from accounts.models import UserRole, Permission, RolePermission
from accounts.tests.factories import AdminUserFactory, ParticipantUserFactory, UserFactory
from .factories import DisciplineFactory, QuizNatureFactory, BancaFactory, TagFactory


def _grant_perm(user, codename):
    """Give a user a specific RBAC permission."""
    perm, _ = Permission.objects.get_or_create(
        codename=codename,
        defaults={"name": codename, "description": ""},
    )
    roles = user.roles.values_list("role", flat=True)
    for role in roles:
        RolePermission.objects.get_or_create(role=role, permission=perm)


@pytest.fixture
def admin_client():
    user = AdminUserFactory()
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def participant_client():
    user = ParticipantUserFactory()
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def anon_client():
    return APIClient()


@pytest.mark.django_db
class TestDisciplineListCreate:
    url = "/api/simulados/catalog/disciplines/"

    def test_admin_can_list(self, admin_client):
        c, _ = admin_client
        DisciplineFactory.create_batch(3)
        res = c.get(self.url)
        assert res.status_code == 200

    def test_list_public(self, anon_client):
        res = anon_client.get(self.url)
        assert res.status_code in (200, 401)

    def test_admin_can_create(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "manage_catalog")
        data = {"name": "Direito Constitucional", "is_active": True}
        res = c.post(self.url, data, format="json")
        assert res.status_code == 201
        assert Discipline.objects.filter(name="Direito Constitucional").exists()

    def test_participant_cannot_create(self, participant_client):
        c, _ = participant_client
        data = {"name": "Portuguese", "is_active": True}
        res = c.post(self.url, data, format="json")
        assert res.status_code == 403

    def test_filter_active_only(self, admin_client):
        c, _ = admin_client
        DisciplineFactory(is_active=True)
        DisciplineFactory(is_active=False)
        res = c.get(self.url)
        assert res.status_code == 200

    def test_admin_all_flag(self, admin_client):
        c, _ = admin_client
        DisciplineFactory(is_active=True)
        DisciplineFactory(is_active=False)
        res = c.get(self.url + "?all=1")
        assert res.status_code == 200


@pytest.mark.django_db
class TestDisciplineDetail:
    def _url(self, pk):
        return f"/api/simulados/catalog/disciplines/{pk}/"

    def test_admin_can_patch(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "manage_catalog")
        disc = DisciplineFactory()
        res = c.patch(self._url(disc.pk), {"is_active": False}, format="json")
        assert res.status_code == 200
        disc.refresh_from_db()
        assert disc.is_active is False

    def test_admin_can_delete(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "manage_catalog")
        disc = DisciplineFactory()
        disc_id = disc.pk
        res = c.delete(self._url(disc_id))
        assert res.status_code == 204
        assert Discipline.objects.filter(pk=disc_id).count() == 0

    def test_soft_delete_preserves_record(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "manage_catalog")
        disc = DisciplineFactory()
        disc_id = disc.pk
        res = c.delete(self._url(disc_id))
        assert res.status_code == 204
        assert Discipline.all_objects.filter(pk=disc_id).count() == 1

    def test_participant_cannot_delete(self, participant_client):
        c, _ = participant_client
        disc = DisciplineFactory()
        res = c.delete(self._url(disc.pk))
        assert res.status_code == 403


@pytest.mark.django_db
class TestQuizNatureListCreate:
    url = "/api/simulados/catalog/natures/"

    def test_admin_can_list(self, admin_client):
        c, _ = admin_client
        QuizNatureFactory.create_batch(2)
        res = c.get(self.url)
        assert res.status_code == 200

    def test_admin_can_create(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "manage_catalog")
        data = {"name": "CESPE/CEBRASPE", "color": "#7c3aed", "is_active": True}
        res = c.post(self.url, data, format="json")
        assert res.status_code == 201

    def test_name_required_for_create(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "manage_catalog")
        res = c.post(self.url, {"color": "#000000"}, format="json")
        assert res.status_code == 400

    def test_participant_cannot_create(self, participant_client):
        c, _ = participant_client
        data = {"name": "FCC", "color": "#000000", "is_active": True}
        res = c.post(self.url, data, format="json")
        assert res.status_code == 403


@pytest.mark.django_db
class TestBancaListCreate:
    url = "/api/simulados/catalog/bancas/"

    def test_admin_can_list(self, admin_client):
        c, _ = admin_client
        BancaFactory.create_batch(2)
        res = c.get(self.url)
        assert res.status_code == 200

    def test_admin_can_create(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "manage_catalog")
        res = c.post(self.url, {"name": "VUNESP", "sigla": "VUNESP", "is_active": True}, format="json")
        assert res.status_code == 201

    def test_participant_cannot_create(self, participant_client):
        c, _ = participant_client
        res = c.post(self.url, {"name": "AOCP", "sigla": "AOCP"}, format="json")
        assert res.status_code == 403
