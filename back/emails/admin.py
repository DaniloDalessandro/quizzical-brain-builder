from django.contrib import admin
from .models import (
    EmailProvider, EmailTemplate, EmailHistory, EmailLog, EmailAutomation,
)

admin.site.register(EmailProvider)
admin.site.register(EmailTemplate)
admin.site.register(EmailHistory)
admin.site.register(EmailLog)
admin.site.register(EmailAutomation)
