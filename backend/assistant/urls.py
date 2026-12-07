from django.urls import path

from .views import MunimjiAssistantView

urlpatterns = [
    path('', MunimjiAssistantView.as_view(), name='munimji-assistant'),
]
