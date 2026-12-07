from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0019_participant_extended_permissions'),
    ]

    operations = [
        migrations.AddField(
            model_name='academicformation',
            name='course_name',
            field=models.CharField(blank=True, max_length=200, verbose_name='Nome do curso'),
        ),
    ]
