import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0020_academicformation_course_name'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # Atualiza verbose_name do Course legado
        migrations.AlterModelOptions(
            name='course',
            options={
                'ordering': ['name', 'course_type'],
                'verbose_name': 'Curso (legado)',
                'verbose_name_plural': 'Cursos (legado)',
            },
        ),
        migrations.CreateModel(
            name='Curso',
            fields=[
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='Criado em')),
                ('updated_at', models.DateTimeField(auto_now=True, verbose_name='Atualizado em')),
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('nome', models.CharField(max_length=200, verbose_name='Nome do curso')),
                ('nome_normalizado', models.CharField(db_index=True, editable=False, max_length=200, verbose_name='Nome normalizado')),
                ('nivel_formacao', models.CharField(
                    choices=[
                        ('TECNICO', 'Técnico'),
                        ('SUPERIOR', 'Superior'),
                        ('ESPECIALIZACAO', 'Especialização'),
                        ('MBA', 'MBA'),
                        ('MESTRADO', 'Mestrado'),
                        ('DOUTORADO', 'Doutorado'),
                        ('POS_DOUTORADO', 'Pós-Doutorado'),
                    ],
                    max_length=20,
                    verbose_name='Nível de formação',
                )),
                ('ativo', models.BooleanField(default=True, verbose_name='Ativo')),
                ('created_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                    verbose_name='Criado por',
                )),
                ('updated_by', models.ForeignKey(
                    blank=True, null=True,
                    on_delete=django.db.models.deletion.SET_NULL,
                    related_name='+',
                    to=settings.AUTH_USER_MODEL,
                    verbose_name='Atualizado por',
                )),
            ],
            options={
                'verbose_name': 'Curso',
                'verbose_name_plural': 'Cursos',
                'db_table': 'accounts_curso',
                'ordering': ['nome'],
            },
        ),
        migrations.AlterUniqueTogether(
            name='curso',
            unique_together={('nome_normalizado', 'nivel_formacao')},
        ),
        migrations.AddIndex(
            model_name='curso',
            index=models.Index(fields=['ativo', 'nivel_formacao', 'nome_normalizado'], name='accounts_cu_ativo_d73dab_idx'),
        ),
    ]
