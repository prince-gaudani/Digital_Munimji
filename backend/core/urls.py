from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def api_root(_request):
    """Return a clean JSON status payload at the API root URL."""
    return JsonResponse(
        {
            'status': 'Digital Munimji API is running',
            'frontend_url': 'http://localhost:5173',
            'admin_url': '/admin/',
        }
    )


urlpatterns = [
    path('', api_root, name='api-root'),
    path('admin/', admin.site.urls),
    path('api/shop/', include('shop.urls')),
    path('api/billing/', include('billing.urls')),
    path('api/predict/', include('predictor.urls')),
    path('api/munimji/', include('assistant.urls')),
]
