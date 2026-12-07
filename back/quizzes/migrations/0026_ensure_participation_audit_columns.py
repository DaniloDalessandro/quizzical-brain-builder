from django.db import migrations


def ensure_columns(apps, schema_editor):
    """
    Garante que as colunas de auditoria da tabela quizzes_participation existam.
    A migration 0022 foi removida do repositório; a 0025 atualiza apenas o estado
    do ORM sem tocar no banco. Em ambientes novos (banco zerado), as colunas não
    são criadas por nenhuma migration anterior. Esta migration corrige isso de
    forma idempotente (verifica existência antes de alterar).
    """
    from django.db import connection

    with connection.cursor() as cursor:
        table = 'quizzes_participation'
        existing = {
            col.name
            for col in connection.introspection.get_table_description(cursor, table)
        }

        vendor = connection.vendor  # 'sqlite', 'postgresql', 'mysql', etc.

        if 'updated_at' not in existing:
            if vendor == 'sqlite':
                cursor.execute(
                    f"ALTER TABLE {table} ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL"
                )
            else:
                cursor.execute(
                    f"ALTER TABLE {table} ADD COLUMN updated_at TIMESTAMPTZ DEFAULT now() NOT NULL"
                )

        if 'created_by_id' not in existing:
            cursor.execute(
                f"ALTER TABLE {table} ADD COLUMN created_by_id BIGINT NULL"
            )

        if 'updated_by_id' not in existing:
            cursor.execute(
                f"ALTER TABLE {table} ADD COLUMN updated_by_id BIGINT NULL"
            )


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0025_participation_audit_fields'),
    ]

    operations = [
        migrations.RunPython(ensure_columns, migrations.RunPython.noop),
    ]
