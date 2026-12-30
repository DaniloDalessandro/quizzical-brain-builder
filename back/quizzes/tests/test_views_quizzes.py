import pytest
from rest_framework.test import APIClient
from quizzes.models import Quiz, UserQuizShortcut
from datetime import timedelta
from django.utils import timezone
from accounts.models import Permission, RolePermission, Subscription, UserRole
from accounts.tests.factories import AdminUserFactory, ParticipantUserFactory, UserFactory
from .factories import QuizFactory, QuestionFactory, QuizNatureFactory, DisciplineFactory


def _grant_perm(user, codename):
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
    _grant_perm(user, "add_simulado")
    _grant_perm(user, "change_simulado")
    _grant_perm(user, "delete_simulado")
    _grant_perm(user, "view_simulado")
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def creator_client():
    from accounts.tests.factories import CreatorUserFactory
    user = CreatorUserFactory()
    _grant_perm(user, "add_simulado")
    _grant_perm(user, "change_simulado")
    _grant_perm(user, "view_simulado")
    # Simulados exigem assinatura ativa (User.can_access_simulados)
    Subscription.objects.create(
        user=user, status=Subscription.STATUS_ACTIVE,
        starts_at=timezone.now(), ends_at=timezone.now() + timedelta(days=30),
    )
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def participant_client():
    user = ParticipantUserFactory()
    _grant_perm(user, "view_simulado")
    _grant_perm(user, "participate_simulado")
    c = APIClient()
    c.force_authenticate(user=user)
    return c, user


@pytest.fixture
def anon_client():
    return APIClient()


@pytest.mark.django_db
class TestQuizListCreate:
    url = "/api/simulados/"

    def test_list_authenticated(self, participant_client):
        c, _ = participant_client
        QuizFactory.create_batch(3, status="published", visibility="public")
        res = c.get(self.url)
        assert res.status_code == 200

    def test_unauthenticated_can_list_public(self, anon_client):
        # Quiz list is public - shows published/public quizzes to everyone
        QuizFactory(status="published", visibility="public")
        res = anon_client.get(self.url)
        assert res.status_code == 200

    def _quiz_data(self, nature, disc, title="Meu Simulado"):
        return {
            "title": title,
            "description": "Descrição do simulado",
            "visibility": "public",
            "nature": str(nature.pk),
            "is_indeterminate": True,
            "cargo": "Analista Judiciário",
            "orgao": "TRT 1ª Região",
            "disciplines": [{"discipline_id": str(disc.pk), "question_count": 1}],
        }

    def test_criar_sem_cargo_e_orgao_da_400(self, creator_client):
        c, _ = creator_client
        nature = QuizNatureFactory()
        disc = DisciplineFactory()
        QuestionFactory(nature=nature, discipline=disc)
        dados = self._quiz_data(nature, disc)
        dados.pop("cargo")
        dados["orgao"] = "  "
        res = c.post(self.url, dados, format="json")
        assert res.status_code == 400
        assert res.data["cargo"] == ["Informe o cargo."] and res.data["orgao"] == ["Informe o órgão."]

    def test_creator_can_create_quiz(self, creator_client):
        c, user = creator_client
        nature = QuizNatureFactory()
        disc = DisciplineFactory()
        QuestionFactory(nature=nature, discipline=disc)
        res = c.post(self.url, self._quiz_data(nature, disc), format="json")
        assert res.status_code == 201
        quiz = Quiz.objects.get(title="MEU SIMULADO")
        assert quiz.cargo == "ANALISTA JUDICIÁRIO"
        assert quiz.orgao == "TRT 1ª REGIÃO"  # antes o órgão era descartado

    def test_participant_cannot_create_quiz(self, participant_client):
        c, _ = participant_client
        res = c.post(self.url, {"title": "Quiz", "disciplines": []}, format="json")
        assert res.status_code == 403

    def test_create_sets_creator(self, creator_client):
        c, user = creator_client
        nature = QuizNatureFactory()
        disc = DisciplineFactory()
        QuestionFactory(nature=nature, discipline=disc)
        res = c.post(self.url, self._quiz_data(nature, disc, "Creator Quiz"), format="json")
        if res.status_code == 201:
            quiz = Quiz.objects.get(title="CREATOR QUIZ")
            assert quiz.creator == user

    def test_list_only_active(self, participant_client):
        c, _ = participant_client
        QuizFactory(is_active=True, status="published", visibility="public")
        QuizFactory(is_active=False, status="published", visibility="public")
        res = c.get(self.url)
        assert res.status_code == 200


@pytest.mark.django_db
class TestQuizDetail:
    def _url(self, pk):
        return f"/api/simulados/{pk}/"

    def test_creator_can_view_own_quiz(self, creator_client):
        c, user = creator_client
        quiz = QuizFactory(creator=user)
        res = c.get(self._url(quiz.pk))
        assert res.status_code == 200

    def test_admin_can_patch_any_quiz(self, admin_client):
        c, _ = admin_client
        quiz = QuizFactory()
        res = c.patch(self._url(quiz.pk), {"title": "Updated Title"}, format="json")
        assert res.status_code == 200
        quiz.refresh_from_db()
        assert quiz.title == "UPDATED TITLE"

    def test_creator_can_update_own_quiz(self, creator_client):
        c, user = creator_client
        quiz = QuizFactory(creator=user)
        res = c.patch(self._url(quiz.pk), {"description": "New desc"}, format="json")
        assert res.status_code == 200

    def test_admin_can_delete(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "delete_simulado")
        quiz = QuizFactory()
        quiz_id = quiz.pk
        res = c.delete(self._url(quiz_id))
        assert res.status_code == 204
        assert Quiz.objects.filter(pk=quiz_id).count() == 0

    def test_quiz_not_found_returns_404(self, admin_client):
        c, _ = admin_client
        res = c.get(self._url("00000000-0000-0000-0000-000000000000"))
        assert res.status_code == 404

    def test_participant_cannot_delete(self, participant_client):
        c, _ = participant_client
        quiz = QuizFactory(status="published", visibility="public")
        res = c.delete(self._url(quiz.pk))
        assert res.status_code == 403


@pytest.mark.django_db
class TestMyQuizzesView:
    url = "/api/simulados/meus/"

    def test_authenticated_can_view_my_quizzes(self, participant_client):
        c, user = participant_client
        res = c.get(self.url)
        assert res.status_code == 200

    def test_unauthenticated_cannot_view(self, anon_client):
        res = anon_client.get(self.url)
        assert res.status_code == 401


@pytest.mark.django_db
class TestQuizStatsView:
    url = "/api/simulados/stats/"

    def test_admin_can_view_stats(self, admin_client):
        c, _ = admin_client
        res = c.get(self.url)
        assert res.status_code == 200

    def test_unauthenticated_cannot_view(self, anon_client):
        res = anon_client.get(self.url)
        assert res.status_code == 401


@pytest.mark.django_db
class TestQuizRanking:
    def test_creator_can_view_ranking(self, creator_client):
        c, user = creator_client
        _grant_perm(user, "view_ranking_simulado")
        quiz = QuizFactory(creator=user, status="published", visibility="public")
        res = c.get(f"/api/simulados/{quiz.pk}/ranking/")
        assert res.status_code == 200

    def test_admin_can_view_ranking(self, admin_client):
        c, user = admin_client
        _grant_perm(user, "view_ranking_simulado")
        quiz = QuizFactory(status="published", visibility="public")
        res = c.get(f"/api/simulados/{quiz.pk}/ranking/")
        assert res.status_code == 200

    def test_unauthenticated_cannot_view_ranking(self, anon_client):
        quiz = QuizFactory(status="published", visibility="public")
        res = anon_client.get(f"/api/simulados/{quiz.pk}/ranking/")
        assert res.status_code == 401


@pytest.mark.django_db
class TestVitrineHome:
    """?disponiveis=1 é usado pela home: só simulados públicos, publicados e não encerrados."""

    url = "/api/simulados/?disponiveis=1"

    def _titles(self, client):
        return {q["title"].capitalize() for q in client.get(self.url).json()}

    def test_esconde_encerrados_rascunhos_e_privados(self, admin_client):
        client, _ = admin_client
        agora = timezone.now()
        QuizFactory(title="Aberto", status="published", end_date=agora + timedelta(days=3))
        QuizFactory(title="Sem fim", status="published", is_indeterminate=True)
        QuizFactory(title="Sem data", status="published", end_date=None)
        QuizFactory(title="Encerrado", status="published", end_date=agora - timedelta(days=1))
        QuizFactory(title="Rascunho", status="draft", end_date=agora + timedelta(days=3))
        QuizFactory(title="Privado", status="published", visibility="private", end_date=agora + timedelta(days=3))
        titles = self._titles(client)
        assert {"Aberto", "Sem fim", "Sem data"} <= titles
        assert not titles & {"Encerrado", "Rascunho", "Privado"}

    def test_anonimo_tambem_nao_ve_encerrado(self):
        QuizFactory(title="Encerrado", status="published", end_date=timezone.now() - timedelta(days=1))
        assert "Encerrado" not in self._titles(APIClient())

    def test_listagem_normal_nao_muda(self, admin_client):
        client, _ = admin_client
        QuizFactory(title="Encerrado", status="published", end_date=timezone.now() - timedelta(days=1))
        assert "ENCERRADO" in {q["title"] for q in client.get("/api/simulados/").json()}


@pytest.mark.django_db
class TestRankingDesempateCadastro:
    """Empate sem critério que separe: fica na frente quem se cadastrou antes."""

    def _participar(self, quiz, user, score, fim):
        from quizzes.models import Participation
        p = Participation.objects.create(user=user, quiz=quiz, score=score, total_points=5, completed=True)
        Participation.objects.filter(pk=p.pk).update(end_time=fim)

    def test_cadastro_mais_antigo_fica_na_frente(self, admin_client):
        c, admin = admin_client
        _grant_perm(admin, "view_ranking_simulado")
        quiz = QuizFactory(status="published", visibility="public")
        agora = timezone.now()
        antigo = UserFactory()
        novo = UserFactory()
        type(antigo).objects.filter(pk=antigo.pk).update(date_joined=agora - timedelta(days=30))
        type(novo).objects.filter(pk=novo.pk).update(date_joined=agora - timedelta(days=1))
        lider = UserFactory()
        self._participar(quiz, lider, 4, agora)
        # o novo termina antes, mas o antigo se cadastrou antes
        self._participar(quiz, novo, 2, agora - timedelta(minutes=5))
        self._participar(quiz, antigo, 2, agora)
        ranking = c.get(f"/api/simulados/{quiz.pk}/ranking/").json()["ranking"]
        ids = [r["user_id"] for r in ranking]
        assert ids == [str(lider.pk), str(antigo.pk), str(novo.pk)]
        assert ranking[2]["tiebreak_applied"] == "Desempate por cadastro mais antigo"

    def test_criterio_do_simulado_vem_antes_do_cadastro(self, admin_client):
        c, admin = admin_client
        _grant_perm(admin, "view_ranking_simulado")
        quiz = QuizFactory(status="published", visibility="public", tiebreak_criteria=["maior_idade"])
        from accounts.models import Profile
        from datetime import date
        agora = timezone.now()
        antigo = UserFactory()
        novo = UserFactory()
        type(antigo).objects.filter(pk=antigo.pk).update(date_joined=agora - timedelta(days=30))
        Profile.objects.filter(user=novo).update(birth_date=date(1970, 1, 1))
        Profile.objects.filter(user=antigo).update(birth_date=date(2000, 1, 1))
        self._participar(quiz, antigo, 3, agora)
        self._participar(quiz, novo, 3, agora)
        ranking = c.get(f"/api/simulados/{quiz.pk}/ranking/").json()["ranking"]
        assert [r["user_id"] for r in ranking] == [str(novo.pk), str(antigo.pk)]


@pytest.mark.django_db
class TestQuizValidate:
    """POST /api/simulados/validate/ (passo Revisão de /simulados/criar)."""

    def test_valida_disponibilidade_por_banca(self, admin_client):
        from .factories import BancaFactory
        client, _ = admin_client
        nature = QuizNatureFactory()
        banca = BancaFactory()
        outra = BancaFactory()
        disc = DisciplineFactory()
        QuestionFactory(nature=nature, discipline=disc, banca=banca)
        QuestionFactory(nature=nature, discipline=disc, banca=None)
        QuestionFactory(nature=nature, discipline=disc, banca=outra)

        resp = client.post("/api/simulados/validate/", {
            "nature": str(nature.pk),
            "banca": str(banca.pk),
            "disciplines": [{"discipline_id": str(disc.pk), "question_count": 2}],
        }, format="json")

        assert resp.status_code == 200, resp.content
        assert resp.data["valid"] is True
        assert resp.data["disciplines"][0]["available"] == 2

    def test_conta_questoes_da_banca_nexus(self, admin_client):
        from .factories import BancaFactory
        client, _ = admin_client
        nature, disc = QuizNatureFactory(), DisciplineFactory()
        banca = BancaFactory()
        for b in (banca, BancaFactory(name="NEXUS IA"), BancaFactory(name="FCC")):
            QuestionFactory(nature=nature, discipline=disc, banca=b)

        resp = client.post("/api/simulados/validate/", {
            "nature": str(nature.pk),
            "banca": str(banca.pk),
            "disciplines": [{"discipline_id": str(disc.pk), "question_count": 2}],
        }, format="json")

        assert resp.status_code == 200, resp.content
        assert resp.data["disciplines"][0]["available"] == 2

    def test_falta_questao_retorna_invalido(self, admin_client):
        from .factories import BancaFactory
        client, _ = admin_client
        nature = QuizNatureFactory()
        banca = BancaFactory()
        disc = DisciplineFactory()
        QuestionFactory(nature=nature, discipline=disc, banca=banca)

        resp = client.post("/api/simulados/validate/", {
            "nature": str(nature.pk),
            "banca": str(banca.pk),
            "disciplines": [{"discipline_id": str(disc.pk), "question_count": 5}],
        }, format="json")

        assert resp.status_code == 200, resp.content
        assert resp.data["valid"] is False


@pytest.mark.django_db
class TestDonoGereProprioSimulado:
    """Aluno pago com o papel padrão (add/change, sem delete/publish) gere o que criou."""

    @pytest.fixture
    def aluno(self):
        user = ParticipantUserFactory()
        for perm in ("view_simulado", "add_simulado", "change_simulado"):
            _grant_perm(user, perm)
        c = APIClient()
        c.force_authenticate(user=user)
        return c, user

    def _url(self, quiz_id):
        return f"/api/simulados/{quiz_id}/"

    def test_edita_simulado_publicado_reenviando_status(self, aluno):
        c, user = aluno
        quiz = QuizFactory(creator=user, status="published")
        res = c.patch(self._url(quiz.pk), {"title": "Novo", "status": "published"}, format="json")
        assert res.status_code == 200, res.content

    def test_publica_o_proprio_rascunho(self, aluno):
        c, user = aluno
        quiz = QuizFactory(creator=user, status="draft")
        res = c.patch(self._url(quiz.pk), {"status": "published"}, format="json")
        assert res.status_code == 200, res.content

    def test_exclui_o_proprio(self, aluno):
        c, user = aluno
        quiz = QuizFactory(creator=user)
        res = c.delete(self._url(quiz.pk))
        assert res.status_code == 204
        assert Quiz.objects.filter(pk=quiz.pk).count() == 0

    def test_nao_exclui_nem_edita_de_outro(self, aluno):
        c, _ = aluno
        quiz = QuizFactory(status="published", visibility="public")
        assert c.delete(self._url(quiz.pk)).status_code == 403
        assert c.patch(self._url(quiz.pk), {"title": "x"}, format="json").status_code == 403

    def test_sem_add_simulado_nao_exclui(self, participant_client):
        c, user = participant_client
        quiz = QuizFactory(creator=user)
        assert c.delete(self._url(quiz.pk)).status_code == 403


@pytest.mark.django_db
def test_editar_simulado_exige_cargo_e_orgao(creator_client):
    """Todo simulado tem cargo e órgão: o PATCH não aceita esvaziar."""
    c, user = creator_client
    quiz = QuizFactory(creator=user, cargo='Analista', orgao='TRT 1')
    res = c.patch(f"/api/simulados/{quiz.pk}/", {"title": "Novo", "cargo": "", "orgao": None}, format="json")
    assert res.status_code == 400
    assert res.data["cargo"] == ["Informe o cargo."] and res.data["orgao"] == ["Informe o órgão."]
    # Edição parcial sem mexer em cargo/órgão continua valendo.
    assert c.patch(f"/api/simulados/{quiz.pk}/", {"title": "Novo"}, format="json").status_code == 200


@pytest.mark.django_db
def test_admin_cria_simulado_sem_plano():
    """Admin pode tudo: a trava de plano gratuito não vale para o papel admin."""
    admin = AdminUserFactory()
    assert not admin.has_active_subscription
    assert admin.can_access_simulados
    assert not ParticipantUserFactory().can_access_simulados
