from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0013_academic_formation_course_name_blank'),
    ]

    operations = [
        # Remove colunas de AcademicFormation
        migrations.RemoveField(model_name='academicformation', name='course_name'),
        migrations.RemoveField(model_name='academicformation', name='knowledge_area'),
        migrations.RemoveField(model_name='academicformation', name='institution'),
        migrations.RemoveField(model_name='academicformation', name='city'),
        migrations.RemoveField(model_name='academicformation', name='country'),
        migrations.RemoveField(model_name='academicformation', name='start_date'),
        migrations.RemoveField(model_name='academicformation', name='end_date'),
        migrations.RemoveField(model_name='academicformation', name='status'),
        migrations.RemoveField(model_name='academicformation', name='modality'),
        migrations.RemoveField(model_name='academicformation', name='workload'),

        # Remove colunas de Certification
        migrations.RemoveField(model_name='certification', name='issuing_institution'),
        migrations.RemoveField(model_name='certification', name='obtained_date'),
        migrations.RemoveField(model_name='certification', name='expiry_date'),
        migrations.RemoveField(model_name='certification', name='validation_url'),
        migrations.RemoveField(model_name='certification', name='certification_code'),
        migrations.RemoveField(model_name='certification', name='is_active'),

        # Remove colunas de Language
        migrations.RemoveField(model_name='language', name='reading_level'),
        migrations.RemoveField(model_name='language', name='writing_level'),
        migrations.RemoveField(model_name='language', name='speaking_level'),

        # Remove tabela ProfessionalProfile
        migrations.DeleteModel(name='ProfessionalProfile'),
    ]
