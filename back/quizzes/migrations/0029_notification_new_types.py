from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0028_invite_expires_at'),
    ]

    operations = [
        migrations.AlterField(
            model_name='notification',
            name='type',
            field=models.CharField(
                max_length=30,
                choices=[
                    ('quiz_invite',      'Convite para simulado'),
                    ('invite_accepted',  'Convite aceito'),
                    ('invite_declined',  'Convite recusado'),
                    ('quiz_finished',    'Simulado concluído'),
                    ('quiz_status',      'Status do simulado alterado'),
                    ('quiz_ending_72h',  'Simulado encerrando em 72h'),
                    ('quiz_ending_24h',  'Simulado encerrando em 24h'),
                    ('ranking_drop',     'Queda no ranking'),
                    ('performance_agent','Agente de desempenho'),
                ],
            ),
        ),
    ]
