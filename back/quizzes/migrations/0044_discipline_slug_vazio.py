from django.db import migrations
from django.utils.text import slugify


def preencher_slugs(apps, schema_editor):
    """Disciplinas gravadas com slug vazio (cadastro não gerava): gera a partir do nome."""
    Discipline = apps.get_model('quizzes', 'Discipline')
    usados = set(Discipline.objects.exclude(slug='').values_list('slug', flat=True))
    for d in Discipline.objects.filter(slug='').order_by('created_at'):
        base = (slugify(d.name or '') or 'disciplina')[:494]
        slug, n = base, 2
        while slug in usados:
            slug = f'{base}-{n}'
            n += 1
        usados.add(slug)
        d.slug = slug
        d.save(update_fields=['slug'])


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0043_quizquestion_discipline'),
    ]

    operations = [
        migrations.RunPython(preencher_slugs, migrations.RunPython.noop),
    ]
