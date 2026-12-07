import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0021_curso'),
    ]

    operations = [
        # Tornar level blank=True (para suportar formações criadas via catálogo)
        migrations.AlterField(
            model_name='academicformation',
            name='level',
            field=models.CharField(
                blank=True,
                choices=[
                    ('fund_incompleto', 'Ensino Fundamental Incompleto'),
                    ('fund_completo', 'Ensino Fundamental Completo'),
                    ('medio_incompleto', 'Ensino Médio Incompleto'),
                    ('medio_completo', 'Ensino Médio Completo'),
                    ('medio_tecnico', 'Ensino Médio Técnico'),
                    ('profissionalizante', 'Curso Profissionalizante'),
                    ('tecnologo', 'Tecnólogo'),
                    ('graduacao_bach', 'Graduação (Bacharelado)'),
                    ('graduacao_lic', 'Graduação (Licenciatura)'),
                    ('segunda_graduacao', 'Segunda Graduação'),
                    ('mba', 'MBA'),
                    ('especializacao', 'Pós-Graduação (Especialização)'),
                    ('residencia', 'Residência'),
                    ('mestrado', 'Mestrado'),
                    ('doutorado', 'Doutorado'),
                    ('pos_doutorado', 'Pós-Doutorado'),
                ],
                max_length=30,
                verbose_name='Grau de formação',
            ),
        ),
        migrations.AddField(
            model_name='academicformation',
            name='curso',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='formacoes',
                to='accounts.curso',
                verbose_name='Curso (catálogo)',
            ),
        ),
    ]
