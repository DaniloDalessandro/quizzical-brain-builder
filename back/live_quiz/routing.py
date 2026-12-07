from django.urls import re_path
from .consumers import LiveQuizConsumer

websocket_urlpatterns = [
    re_path(r"^ws/quiz/(?P<quiz_id>[0-9a-f-]+)/$", LiveQuizConsumer.as_asgi()),
]
