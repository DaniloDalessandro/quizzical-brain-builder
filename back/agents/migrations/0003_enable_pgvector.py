"""
Ativa a extensão pgvector no PostgreSQL.
Necessário para busca semântica por embeddings (LongTermMemory).
Requer imagem pgvector/pgvector:pg16 (ou pg17) no Docker.
"""

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("agents", "0002_rename_agents_fb_question_kind_idx_agents_agen_questio_2c9934_idx_and_more"),
    ]

    operations = [
        migrations.RunSQL(
            sql="CREATE EXTENSION IF NOT EXISTS vector;",
            reverse_sql="SELECT 1;",  # não remove a extensão no rollback
        ),
    ]
