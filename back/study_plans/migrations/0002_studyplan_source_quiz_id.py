from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('study_plans', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='studyplan',
            name='source_quiz_id',
            field=models.UUIDField(blank=True, db_index=True, null=True),
        ),
    ]
