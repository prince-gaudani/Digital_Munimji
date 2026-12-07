"""Demand prediction and expiry guardrail engine (Phase 3)."""

from datetime import datetime, time, timedelta
import math
from django.db.models import Sum
from django.db.models.functions import Coalesce
from django.utils import timezone

from billing.models import BillItem
from shop.models import StockBatch

MIN_PREDICTION_DAYS = 1
MAX_PREDICTION_DAYS = 1095
DEFAULT_BASE_DAILY_SAFE_QTY = 5.0
SUNDAY_WEEKDAY = 6
SUNDAY_MULTIPLIER = 1.25


def get_season_multiplier(category: str | None, reference_date=None) -> float:
    """Return seasonal demand multiplier for Indian retail categories."""
    ref = reference_date or timezone.localdate()
    month = ref.month
    cat = (category or '').strip()

    if month in (3, 4, 5, 6) and cat in ('Dairy', 'Tea & Beverages', 'Beverages'):
        return 1.2
    if month in (10, 11) and cat in ('Oils & Ghee', 'Snacks', 'Grains & Staples', 'Dairy'):
        return 1.2
    if month in (7, 8, 9) and cat in ('Snacks', 'Instant Food', 'Tea & Beverages'):
        return 1.1
    return 1.0


def _date_range_bounds(start_date, end_date):
    """Build timezone-aware [start_of_day, end_of_day] bounds for reliable DB queries."""
    tz = timezone.get_current_timezone()
    start_dt = timezone.make_aware(datetime.combine(start_date, time.min), tz)
    end_dt = timezone.make_aware(datetime.combine(end_date, time.max), tz)
    return start_dt, end_dt


def _sum_sold_qty(product, start_date, end_date) -> int:
    start_dt, end_dt = _date_range_bounds(start_date, end_date)
    return (
        BillItem.objects.filter(
            shop_product=product,
            bill__shop_id=product.shop_id,
            bill__created_at__gte=start_dt,
            bill__created_at__lte=end_dt,
        ).aggregate(total=Coalesce(Sum('quantity'), 0))['total']
    )


def _count_sundays(start_date, num_days: int) -> int:
    return sum(
        1
        for offset in range(1, num_days + 1)
        if (start_date + timedelta(days=offset)).weekday() == SUNDAY_WEEKDAY
    )


def _project_old_shop_demand(weighted_daily_avg: float, start_date, num_days: int) -> tuple[int, int]:
    sundays = _count_sundays(start_date, num_days)
    regular_days = num_days - sundays
    raw_total = weighted_daily_avg * (regular_days + sundays * SUNDAY_MULTIPLIER)
    predicted = math.ceil(raw_total) if raw_total > 0 else 0
    return predicted, sundays


def _build_gujarati_summary(
    product_name: str,
    days: int,
    predicted_sale: int,
    current_stock: int,
    recommended_order: int,
    expiry_warning: bool,
    shelf_life_days: int | None,
    safe_recommended_order: int,
) -> str:
    if expiry_warning and shelf_life_days is not None:
        return (
            f"આગામી {days} દિવસ માટે {product_name} નું અંદાજિત વેચાણ {predicted_sale} નંગ છે "
            f"(હાલનો સ્ટોક: {current_stock} નંગ). પરંતુ તેની શેલ્ફ લાઇફ માત્ર {shelf_life_days} દિવસ હોવાથી "
            f"વધારે માલ બગડી શકે છે — માત્ર {shelf_life_days} દિવસ પૂરતો ({safe_recommended_order} નંગ) જ ઓર્ડર કરો."
        )
    if recommended_order > 0:
        return (
            f"આગામી {days} દિવસ માટે {product_name} નું અંદાજિત વેચાણ {predicted_sale} નંગ છે. "
            f"હાલનો સ્ટોક {current_stock} નંગ છે, એટલે {recommended_order} નંગ મંગાવવાની સલાહ છે."
        )
    return (
        f"આગામી {days} દિવસ માટે {product_name} નું અંદાજિત વેચાણ {predicted_sale} નંગ છે. "
        f"તમારી પાસે હાલ {current_stock} નંગ પૂરતો સ્ટોક ઉપલબ્ધ છે, નવો ઓર્ડર કરવાની જરૂર નથી."
    )


def predict_product_demand(product, days: int, season_multiplier: float | None = None) -> dict:
    """Predict N-day demand (1..1095) for a ShopProduct with an expiry guardrail."""
    if not isinstance(days, int) or days < MIN_PREDICTION_DAYS or days > MAX_PREDICTION_DAYS:
        raise ValueError(
            f"અંદાજિત દિવસો {MIN_PREDICTION_DAYS} થી {MAX_PREDICTION_DAYS} ની વચ્ચે હોવા જોઈએ."
        )

    today = timezone.localdate()
    master = product.master_item
    category = master.category if master else None
    shelf_life_days = master.shelf_life_days if master else None
    base_daily_safe_qty = float(master.base_daily_safe_qty) if master else DEFAULT_BASE_DAILY_SAFE_QTY

    current_stock = (
        StockBatch.objects.filter(shop_product=product, quantity__gt=0)
        .aggregate(total=Coalesce(Sum('quantity'), 0))['total']
    )

    earliest_dt = (
        BillItem.objects.filter(shop_product=product, bill__shop_id=product.shop_id)
        .order_by('bill__created_at')
        .values_list('bill__created_at', flat=True)
        .first()
    )
    sales_history_days = (
        (today - timezone.localtime(earliest_dt).date()).days + 1 if earliest_dt else 0
    )

    use_new_shop_model = product.shop.is_new_shop or sales_history_days < 30
    sundays_in_period = _count_sundays(today, days)

    if use_new_shop_model:
        applied_season = (
            float(season_multiplier)
            if season_multiplier is not None
            else get_season_multiplier(category, today)
        )
        predicted_sale = math.ceil(base_daily_safe_qty * days * applied_season)
        weighted_daily_avg = None
        model_used = 'new_shop_baseline'
    else:
        applied_season = 1.0
        # Include today when today has sales; otherwise shift lookback end to yesterday if day -30 has data.
        today_qty = _sum_sold_qty(product, today, today)
        day_30_ago = today - timedelta(days=30)
        if today_qty == 0 and _sum_sold_qty(product, day_30_ago, day_30_ago) > 0:
            end_date = today - timedelta(days=1)
        else:
            end_date = today

        last_7_qty = _sum_sold_qty(product, end_date - timedelta(days=6), end_date)
        prior_23_qty = _sum_sold_qty(
            product,
            end_date - timedelta(days=29),
            end_date - timedelta(days=7),
        )
        raw_daily_avg = (0.60 * (last_7_qty / 7.0)) + (0.40 * (prior_23_qty / 23.0))
        weighted_daily_avg = round(raw_daily_avg, 4)
        predicted_sale, sundays_in_period = _project_old_shop_demand(raw_daily_avg, today, days)
        model_used = 'weighted_moving_average'

    recommended_order = max(0, predicted_sale - current_stock)
    expiry_warning = bool(shelf_life_days is not None and days > shelf_life_days)

    if expiry_warning:
        safe_order_days = shelf_life_days
        if use_new_shop_model:
            safe_predicted_sale = math.ceil(base_daily_safe_qty * safe_order_days * applied_season)
        else:
            safe_predicted_sale, _ = _project_old_shop_demand(raw_daily_avg, today, safe_order_days)
        safe_recommended_order = max(0, safe_predicted_sale - current_stock)
        warning_message = (
            f"⚠️ સાવધાન! {product.display_name} ની શેલ્ફ લાઇફ માત્ર {shelf_life_days} દિવસ છે. "
            f"{days} દિવસનો સ્ટોક સાથે મંગાવશો તો માલ બગડી (expire) જશે. "
            f"માત્ર {shelf_life_days} દિવસ પૂરતો ({safe_recommended_order} નંગ) જ ઓર્ડર કરો."
        )
    else:
        safe_order_days = days
        safe_predicted_sale = predicted_sale
        safe_recommended_order = recommended_order
        warning_message = ''

    summary = _build_gujarati_summary(
        product_name=product.display_name,
        days=days,
        predicted_sale=predicted_sale,
        current_stock=current_stock,
        recommended_order=recommended_order,
        expiry_warning=expiry_warning,
        shelf_life_days=shelf_life_days,
        safe_recommended_order=safe_recommended_order,
    )

    supplier = product.default_supplier
    default_supplier_data = (
        {'id': supplier.id, 'name': supplier.name, 'phone': supplier.phone}
        if supplier
        else None
    )

    return {
        'product_id': product.id,
        'simple_code': product.simple_code,
        'product_name': product.display_name,
        'shop_id': product.shop_id,
        'shop_name': product.shop.shop_name,
        'days': days,
        'model_used': model_used,
        'is_new_shop_fallback': use_new_shop_model,
        'sales_history_days': sales_history_days,
        'base_daily_safe_qty': base_daily_safe_qty if use_new_shop_model else None,
        'season_multiplier': applied_season,
        'weighted_daily_avg': weighted_daily_avg,
        'sundays_in_period': sundays_in_period,
        'shelf_life_days': shelf_life_days,
        'current_stock': current_stock,
        'predicted_sale': predicted_sale,
        'recommended_order': recommended_order,
        'expiry_warning': expiry_warning,
        'warning_message': warning_message,
        'safe_order_days': safe_order_days,
        'safe_predicted_sale': safe_predicted_sale,
        'safe_recommended_order': safe_recommended_order,
        'default_supplier': default_supplier_data,
        'summary': summary,
    }
