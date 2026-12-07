from django.apps import AppConfig


class QuizzesConfig(AppConfig):
    name = "quizzes"
    verbose_name = "Simulados"

    def ready(self):
        import quizzes.signals  # noqa: F401
        from core.caixa_alta import conectar
        conectar()
