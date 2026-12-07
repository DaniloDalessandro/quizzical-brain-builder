import django.db.models.deletion
import uuid
from django.db import migrations, models


EDUCATION_LEVELS = [
    ('fund_incompleto',    'Ensino Fundamental Incompleto'),
    ('fund_completo',      'Ensino Fundamental Completo'),
    ('medio_incompleto',   'Ensino Médio Incompleto'),
    ('medio_completo',     'Ensino Médio Completo'),
    ('medio_tecnico',      'Ensino Médio Técnico'),
    ('profissionalizante', 'Curso Profissionalizante'),
    ('tecnologo',          'Tecnólogo'),
    ('graduacao_bach',     'Graduação (Bacharelado)'),
    ('graduacao_lic',      'Graduação (Licenciatura)'),
    ('segunda_graduacao',  'Segunda Graduação'),
    ('mba',                'MBA'),
    ('especializacao',     'Pós-Graduação (Especialização)'),
    ('residencia',         'Residência'),
    ('mestrado',           'Mestrado'),
    ('doutorado',          'Doutorado'),
    ('pos_doutorado',      'Pós-Doutorado'),
]

FORMATION_STATUS = [
    ('concluido',    'Concluído'),
    ('em_andamento', 'Em andamento'),
    ('trancado',     'Trancado'),
]

MODALITY_CHOICES = [
    ('presencial', 'Presencial'),
    ('ead',        'EAD'),
    ('hibrido',    'Híbrido'),
]

PROFICIENCY_LEVELS = [
    ('basico',        'Básico'),
    ('intermediario', 'Intermediário'),
    ('avancado',      'Avançado'),
    ('fluente',       'Fluente'),
    ('nativo',        'Nativo'),
]


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0006_audit_log'),
    ]

    operations = [
        # 1. education_level no Profile
        migrations.AddField(
            model_name='profile',
            name='education_level',
            field=models.CharField(
                blank=True, max_length=30, verbose_name='Nível de escolaridade',
                choices=EDUCATION_LEVELS,
            ),
        ),

        # 2. AcademicFormation
        migrations.CreateModel(
            name='AcademicFormation',
            fields=[
                ('id',             models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('profile',        models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='academic_formations', to='accounts.profile')),
                ('level',          models.CharField(max_length=30, choices=EDUCATION_LEVELS, verbose_name='Nível')),
                ('course_name',    models.CharField(max_length=200, verbose_name='Curso')),
                ('knowledge_area', models.CharField(blank=True, max_length=100, verbose_name='Área de conhecimento')),
                ('institution',    models.CharField(max_length=200, verbose_name='Instituição')),
                ('city',           models.CharField(blank=True, max_length=100, verbose_name='Cidade')),
                ('country',        models.CharField(blank=True, default='Brasil', max_length=100, verbose_name='País')),
                ('start_date',     models.DateField(blank=True, null=True, verbose_name='Início')),
                ('end_date',       models.DateField(blank=True, null=True, verbose_name='Conclusão')),
                ('status',         models.CharField(choices=FORMATION_STATUS, default='concluido', max_length=15, verbose_name='Situação')),
                ('modality',       models.CharField(choices=MODALITY_CHOICES, default='presencial', max_length=15, verbose_name='Modalidade')),
                ('workload',       models.PositiveIntegerField(blank=True, null=True, verbose_name='Carga horária (h)')),
                ('order',          models.PositiveSmallIntegerField(default=0, verbose_name='Ordem')),
                ('created_at',     models.DateTimeField(auto_now_add=True)),
                ('updated_at',     models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Formação Acadêmica',
                'verbose_name_plural': 'Formações Acadêmicas',
                'db_table': 'accounts_academic_formation',
                'ordering': ['order', 'level', '-end_date'],
            },
        ),

        # 3. Certification
        migrations.CreateModel(
            name='Certification',
            fields=[
                ('id',                  models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('profile',             models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='certifications', to='accounts.profile')),
                ('name',                models.CharField(max_length=200, verbose_name='Nome da certificação')),
                ('issuing_institution', models.CharField(max_length=200, verbose_name='Instituição emissora')),
                ('obtained_date',       models.DateField(blank=True, null=True, verbose_name='Data de obtenção')),
                ('expiry_date',         models.DateField(blank=True, null=True, verbose_name='Data de validade')),
                ('validation_url',      models.CharField(blank=True, max_length=500, verbose_name='URL de validação')),
                ('certification_code',  models.CharField(blank=True, max_length=100, verbose_name='Código')),
                ('is_active',           models.BooleanField(default=True, verbose_name='Ativa')),
                ('created_at',          models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'verbose_name': 'Certificação',
                'verbose_name_plural': 'Certificações',
                'db_table': 'accounts_certification',
                'ordering': ['-obtained_date', 'name'],
            },
        ),

        # 4. Language
        migrations.CreateModel(
            name='Language',
            fields=[
                ('id',             models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('profile',        models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='languages', to='accounts.profile')),
                ('language',       models.CharField(max_length=100, verbose_name='Idioma')),
                ('reading_level',  models.CharField(choices=PROFICIENCY_LEVELS, default='basico', max_length=15, verbose_name='Leitura')),
                ('writing_level',  models.CharField(choices=PROFICIENCY_LEVELS, default='basico', max_length=15, verbose_name='Escrita')),
                ('speaking_level', models.CharField(choices=PROFICIENCY_LEVELS, default='basico', max_length=15, verbose_name='Conversação')),
                ('created_at',     models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'verbose_name': 'Idioma',
                'verbose_name_plural': 'Idiomas',
                'db_table': 'accounts_language',
                'ordering': ['language'],
            },
        ),

        # 5. ProfessionalProfile
        migrations.CreateModel(
            name='ProfessionalProfile',
            fields=[
                ('id',                  models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ('profile',             models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='professional_profile', to='accounts.profile')),
                ('main_area',           models.CharField(blank=True, max_length=200, verbose_name='Área de atuação')),
                ('current_position',    models.CharField(blank=True, max_length=200, verbose_name='Cargo atual')),
                ('years_experience',    models.PositiveSmallIntegerField(blank=True, null=True, verbose_name='Anos de experiência')),
                ('specialization_area', models.CharField(blank=True, max_length=200, verbose_name='Área de especialização')),
                ('created_at',          models.DateTimeField(auto_now_add=True)),
                ('updated_at',          models.DateTimeField(auto_now=True)),
            ],
            options={
                'verbose_name': 'Perfil Profissional',
                'verbose_name_plural': 'Perfis Profissionais',
                'db_table': 'accounts_professional_profile',
            },
        ),
    ]
