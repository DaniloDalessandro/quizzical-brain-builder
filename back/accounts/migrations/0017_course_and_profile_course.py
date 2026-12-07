import uuid
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0016_profile_whatsapp'),
    ]

    operations = [
        migrations.CreateModel(
            name='Course',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('name', models.CharField(db_index=True, max_length=200, verbose_name='Nome do curso')),
                ('course_type', models.CharField(max_length=80, verbose_name='Tipo do curso')),
            ],
            options={
                'verbose_name': 'Curso',
                'verbose_name_plural': 'Cursos',
                'db_table': 'accounts_course',
                'ordering': ['name', 'course_type'],
            },
        ),
        migrations.AlterUniqueTogether(
            name='course',
            unique_together={('name', 'course_type')},
        ),
        migrations.AddField(
            model_name='profile',
            name='course',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='profiles',
                to='accounts.course',
                verbose_name='Curso',
            ),
        ),
    ]
