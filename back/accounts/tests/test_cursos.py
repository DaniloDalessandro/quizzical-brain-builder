"""
Testes do catálogo de Cursos:
- model (deduplicação, normalização)
- endpoints autocomplete e CRUD admin
- grau_academico
"""
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from accounts.models import Curso, NivelFormacao, GrauAcademico, _normalize_nome
from accounts.tests.factories import AdminUserFactory, UserFactory


class NormalizacaoTestCase(TestCase):
    """Testa que nomes equivalentes geram o mesmo nome_normalizado."""

    def test_strip_e_lowercase(self):
        self.assertEqual(_normalize_nome('  Engenharia Civil  '), 'engenharia civil')

    def test_sem_acento(self):
        self.assertEqual(_normalize_nome('Engenharia de Produção'), 'engenharia de producao')

    def test_caixa_alta(self):
        self.assertEqual(_normalize_nome('ENGENHARIA DE PRODUÇÃO'), 'engenharia de producao')

    def test_espacos_duplos(self):
        self.assertEqual(_normalize_nome('Engenharia  de  Produção'), 'engenharia de producao')

    def test_todas_variantes_iguais(self):
        variantes = [
            'Engenharia de Produção',
            'engenharia de produção',
            'ENGENHARIA DE PRODUÇÃO',
            'Engenharia de Producao',
            ' Engenharia de Produção',
        ]
        norms = {_normalize_nome(v) for v in variantes}
        self.assertEqual(len(norms), 1)


class CursoModelTestCase(TestCase):
    def test_save_preenche_nome_normalizado(self):
        c = Curso.objects.create(nome='Engenharia Civil', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO)
        self.assertEqual(c.nome_normalizado, 'engenharia civil')

    def test_dedup_impede_duplicata_mesmo_grau(self):
        Curso.objects.create(nome='Engenharia Civil', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO)
        with self.assertRaises(Exception):
            Curso.objects.create(nome='engenharia civil', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO)

    def test_mesmo_nome_graus_diferentes_permitido(self):
        """Ciências Biológicas Bacharelado e Licenciatura devem coexistir."""
        Curso.objects.create(nome='Ciências Biológicas', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO)
        c2 = Curso.objects.create(nome='Ciências Biológicas', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.LICENCIATURA)
        self.assertIsNotNone(c2.pk)

    def test_mesmo_nome_niveis_diferentes_permitido(self):
        Curso.objects.create(nome='Administração', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO)
        c2 = Curso.objects.create(nome='Administração', nivel_formacao=NivelFormacao.MBA)
        self.assertIsNotNone(c2.pk)

    def test_grau_limpo_para_nao_superior(self):
        """grau_academico deve ser '' para níveis que não são SUPERIOR."""
        c = Curso.objects.create(nome='Gestão de Projetos', nivel_formacao=NivelFormacao.MBA, grau_academico='BACHARELADO')
        c.refresh_from_db()
        self.assertEqual(c.grau_academico, '')

    def test_str_inclui_grau(self):
        c = Curso.objects.create(nome='Direito', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO)
        self.assertIn('DIREITO', str(c))
        self.assertIn('Superior', str(c))
        self.assertIn('Bacharelado', str(c))

    def test_str_sem_grau(self):
        c = Curso.objects.create(nome='Administração', nivel_formacao=NivelFormacao.MBA)
        s = str(c)
        self.assertIn('ADMINISTRAÇÃO', s)
        self.assertIn('MBA', s)


class CursoAutocompleteViewTestCase(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = UserFactory()
        self.client.force_authenticate(user=self.user)
        Curso.objects.create(nome='Engenharia Ambiental', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO, ativo=True)
        Curso.objects.create(nome='Engenharia Civil',    nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO, ativo=True)
        Curso.objects.create(nome='Engenharia Elétrica', nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.BACHARELADO, ativo=True)
        Curso.objects.create(nome='Biologia',             nivel_formacao=NivelFormacao.SUPERIOR, grau_academico=GrauAcademico.LICENCIATURA, ativo=True)
        Curso.objects.create(nome='Gestão de Projetos',  nivel_formacao=NivelFormacao.MBA, ativo=True)
        Curso.objects.create(nome='Gestão Financeira',   nivel_formacao=NivelFormacao.MBA, ativo=False)  # inativo

    def test_retorna_vazio_sem_query(self):
        res = self.client.get('/api/accounts/cursos/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data, [])

    def test_retorna_vazio_query_curta(self):
        res = self.client.get('/api/accounts/cursos/?q=e')
        self.assertEqual(res.data, [])

    def test_busca_por_nome(self):
        res = self.client.get('/api/accounts/cursos/?q=enge')
        self.assertEqual(res.status_code, 200)
        nomes = [r['nome'] for r in res.data]
        self.assertIn('ENGENHARIA AMBIENTAL', nomes)
        self.assertIn('ENGENHARIA CIVIL', nomes)

    def test_filtra_por_nivel(self):
        res = self.client.get('/api/accounts/cursos/?q=gest&nivel=MBA')
        nomes = [r['nome'] for r in res.data]
        self.assertIn('GESTÃO DE PROJETOS', nomes)

    def test_filtra_por_grau(self):
        """Filtrar por LICENCIATURA não deve retornar cursos de Bacharelado."""
        res = self.client.get('/api/accounts/cursos/?q=engenh&nivel=SUPERIOR&grau=LICENCIATURA')
        nomes = [r['nome'] for r in res.data]
        self.assertNotIn('Engenharia Civil', nomes)

    def test_filtra_por_grau_retorna_correto(self):
        res = self.client.get('/api/accounts/cursos/?q=biolo&nivel=SUPERIOR&grau=LICENCIATURA')
        nomes = [r['nome'] for r in res.data]
        self.assertIn('BIOLOGIA', nomes)

    def test_resposta_inclui_grau_academico(self):
        res = self.client.get('/api/accounts/cursos/?q=engenh&nivel=SUPERIOR')
        self.assertIn('grau_academico', res.data[0])
        self.assertIn('grau_display', res.data[0])

    def test_nao_retorna_inativo(self):
        res = self.client.get('/api/accounts/cursos/?q=gest&nivel=MBA')
        nomes = [r['nome'] for r in res.data]
        self.assertNotIn('Gestão Financeira', nomes)

    def test_publico_sem_autenticacao(self):
        # Autocomplete e usado no cadastro, antes do login (commit 8f0045e)
        client2 = APIClient()
        res = client2.get('/api/accounts/cursos/?q=enge')
        self.assertEqual(res.status_code, 200)


class CursoAdminViewTestCase(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = AdminUserFactory()
        self.user  = UserFactory()
        self.client.force_authenticate(user=self.admin)

    def test_criar_curso_bacharelado(self):
        res = self.client.post('/api/accounts/cursos/admin/', {
            'nome': 'Engenharia de Produção',
            'nivel_formacao': 'SUPERIOR',
            'grau_academico': 'BACHARELADO',
            'ativo': True,
        }, format='json')
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data['nome'], 'ENGENHARIA DE PRODUÇÃO')
        self.assertEqual(res.data['grau_academico'], 'BACHARELADO')

    def test_criar_curso_licenciatura(self):
        res = self.client.post('/api/accounts/cursos/admin/', {
            'nome': 'Matemática',
            'nivel_formacao': 'SUPERIOR',
            'grau_academico': 'LICENCIATURA',
            'ativo': True,
        }, format='json')
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data['grau_academico'], 'LICENCIATURA')

    def test_dedup_mesmo_nome_mesmo_grau_retorna_erro(self):
        Curso.objects.create(nome='Engenharia de Produção', nivel_formacao='SUPERIOR', grau_academico='BACHARELADO')
        res = self.client.post('/api/accounts/cursos/admin/', {
            'nome': 'engenharia de producao',
            'nivel_formacao': 'SUPERIOR',
            'grau_academico': 'BACHARELADO',
        }, format='json')
        self.assertEqual(res.status_code, 400)

    def test_mesmo_nome_graus_diferentes_permitido_via_api(self):
        """Criar Ciências Biológicas como Bacharelado e Licenciatura deve funcionar."""
        r1 = self.client.post('/api/accounts/cursos/admin/', {
            'nome': 'Ciências Biológicas', 'nivel_formacao': 'SUPERIOR', 'grau_academico': 'BACHARELADO',
        }, format='json')
        r2 = self.client.post('/api/accounts/cursos/admin/', {
            'nome': 'Ciências Biológicas', 'nivel_formacao': 'SUPERIOR', 'grau_academico': 'LICENCIATURA',
        }, format='json')
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 201)

    def test_grau_ignorado_em_nivel_nao_superior(self):
        """grau_academico deve ser limpo automaticamente para MBA."""
        res = self.client.post('/api/accounts/cursos/admin/', {
            'nome': 'Gestão Empresarial', 'nivel_formacao': 'MBA', 'grau_academico': 'BACHARELADO',
        }, format='json')
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data['grau_academico'], '')

    def test_editar_curso(self):
        c = Curso.objects.create(nome='Direito', nivel_formacao='SUPERIOR', grau_academico='BACHARELADO')
        res = self.client.patch(f'/api/accounts/cursos/admin/{c.pk}/', {
            'nome': 'Direito Constitucional',
        }, format='json')
        self.assertEqual(res.status_code, 200)
        c.refresh_from_db()
        self.assertEqual(c.nome, 'DIREITO CONSTITUCIONAL')

    def test_desativar_curso(self):
        c = Curso.objects.create(nome='Contabilidade', nivel_formacao='SUPERIOR', grau_academico='BACHARELADO', ativo=True)
        res = self.client.delete(f'/api/accounts/cursos/admin/{c.pk}/')
        self.assertEqual(res.status_code, 204)
        c.refresh_from_db()
        self.assertFalse(c.ativo)

    def test_curso_inativo_some_do_autocomplete(self):
        c = Curso.objects.create(nome='Contabilidade', nivel_formacao='SUPERIOR', grau_academico='BACHARELADO', ativo=True)
        self.client.delete(f'/api/accounts/cursos/admin/{c.pk}/')
        res = self.client.get('/api/accounts/cursos/?q=conta')
        nomes = [r['nome'] for r in res.data]
        self.assertNotIn('Contabilidade', nomes)

    def test_listagem_admin_inclui_grau(self):
        Curso.objects.create(nome='Medicina', nivel_formacao='SUPERIOR', grau_academico='BACHARELADO')
        res = self.client.get('/api/accounts/cursos/admin/')
        self.assertEqual(res.status_code, 200)
        self.assertGreaterEqual(len(res.data), 1)
        self.assertIn('grau_academico', res.data[0])

    def test_usuario_comum_nao_acessa_admin(self):
        self.client.force_authenticate(user=self.user)
        res = self.client.get('/api/accounts/cursos/admin/')
        self.assertIn(res.status_code, [401, 403])
