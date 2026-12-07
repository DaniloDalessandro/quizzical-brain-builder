import uuid
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0002_passwordresettoken'),
    ]

    operations = [
        migrations.AddField(
            model_name='profile',
            name='birth_date',
            field=models.DateField(blank=True, null=True, verbose_name='Data de Nascimento'),
        ),
        migrations.AddField(
            model_name='profile',
            name='is_jurado',
            field=models.BooleanField(default=False, verbose_name='Jurado'),
        ),
        migrations.AddField(
            model_name='profile',
            name='is_mesario',
            field=models.BooleanField(default=False, verbose_name='Mesário'),
        ),
        migrations.AddField(
            model_name='profile',
            name='is_military',
            field=models.BooleanField(default=False, verbose_name='Serviço Militar'),
        ),
        migrations.CreateModel(
            name='UserEducation',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('type', models.CharField(
                    choices=[
                        ('ensino_medio',   'Ensino Médio'),
                        ('tecnico',        'Técnico'),
                        ('graduacao',      'Graduação'),
                        ('especializacao', 'Especialização'),
                        ('mestrado',       'Mestrado'),
                        ('doutorado',      'Doutorado'),
                        ('certificacao',   'Certificação'),
                    ],
                    max_length=20,
                    verbose_name='Tipo',
                )),
                ('course_name', models.CharField(max_length=200, verbose_name='Curso/Formação')),
                ('institution', models.CharField(max_length=200, verbose_name='Instituição')),
                ('year_completed', models.PositiveIntegerField(blank=True, null=True, verbose_name='Ano de Conclusão')),
                ('status', models.CharField(
                    choices=[('concluido', 'Concluído'), ('em_andamento', 'Em Andamento')],
                    default='concluido',
                    max_length=15,
                    verbose_name='Status',
                )),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('profile', models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name='educations',
                    to='accounts.profile',
                    verbose_name='Perfil',
                )),
            ],
            options={
                'db_table': 'accounts_user_education',
                'ordering': ['-year_completed', 'type'],
            },
        ),
    ]
