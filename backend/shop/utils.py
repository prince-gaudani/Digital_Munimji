from datetime import timedelta
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

MIN_CUSTOM_DAYS = 1
MAX_CUSTOM_DAYS = 1095


def resolve_expiry_date_from_days(attrs):
    """Resolve expiry_date from explicit date or custom_days/days (1..1095)."""
    custom_days = attrs.pop('custom_days', None)
    days_alias = attrs.pop('days', None)
    resolved_days = custom_days if custom_days is not None else days_alias

    if attrs.get('expiry_date') is None:
        if resolved_days is None:
            raise ValidationError(
                {'expiry_date': f'expiry_date અથવા custom_days ({MIN_CUSTOM_DAYS} થી {MAX_CUSTOM_DAYS}) આપવું જરૂરી છે.'}
            )
        attrs['expiry_date'] = timezone.localdate() + timedelta(days=resolved_days)
    return attrs


def get_shop_id_from_request(request):
    shop_id = request.query_params.get('shop') or request.query_params.get('shop_id')
    if shop_id:
        return shop_id
    if request.user and request.user.is_authenticated and hasattr(request.user, 'shop_profile'):
        return request.user.shop_profile.id
    return None


def resolve_request_shop(request, data=None):
    """Resolve and strictly enforce the tenant ShopProfile for the request.

    - Authenticated users are strictly bound to their own ``request.user.shop_profile``;
      attempting to query another shop via query params or payload raises PermissionDenied.
    - Unauthenticated requests (e.g. local dev/tests) must explicitly supply ``shop`` or
      ``shop_id`` via query params or payload, otherwise ValidationError is raised.
    """
    from .models import ShopProfile

    supplied_shop = request.query_params.get('shop') or request.query_params.get('shop_id')
    if not supplied_shop and isinstance(data, dict):
        supplied_shop = data.get('shop') or data.get('shop_id')

    if request.user and request.user.is_authenticated:
        if not hasattr(request.user, 'shop_profile'):
            raise NotFound('આ વપરાશકર્તા માટે દુકાન (ShopProfile) મળી નથી.')
        user_shop = request.user.shop_profile
        if supplied_shop is not None and str(supplied_shop).strip() != '':
            if str(supplied_shop).strip() != str(user_shop.id):
                raise PermissionDenied('તમે માત્ર તમારી પોતાની દુકાનનો ડેટા જોઈ શકો છો.')
        return user_shop

    if supplied_shop is None or str(supplied_shop).strip() == '':
        raise ValidationError({'shop': 'દુકાન (shop) ની માહિતી જરૂરી છે અથવા લોગિન કરો.'})

    try:
        shop_id = int(str(supplied_shop).strip())
    except (TypeError, ValueError):
        raise ValidationError({'shop': 'માન્ય shop ID આપો.'})

    shop = ShopProfile.objects.filter(pk=shop_id).first()
    if shop is None:
        raise NotFound('દુકાન મળી નથી.')
    return shop
