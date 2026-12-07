"""API-less Gujarati Munimji rapidfuzz assistant engine (Phase 3)."""

from datetime import timedelta
from decimal import Decimal
from functools import lru_cache
import json
from pathlib import Path
import re

from django.db.models import Count, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rapidfuzz import fuzz

from billing.models import Bill
from predictor.engine import MAX_PREDICTION_DAYS, MIN_PREDICTION_DAYS, predict_product_demand
from shop.models import ShopProduct, StockBatch, Supplier

INTENTS_PATH = Path(__file__).resolve().parent / 'intents.json'

_DIGIT_TRANSLATION = str.maketrans('૦૧૨૩૪૫૬૭૮૯०१२३४५६७८९', '01234567890123456789')

# Roman-Gujarati / Hinglish aliases so voice & Roman queries match Gujarati/English catalog items.
PRODUCT_ALIASES = {
    'doodh': 'milk દૂધ',
    'dudh': 'milk દૂધ',
    'dahi': 'dahi દહીં',
    'chhas': 'chaas buttermilk છાશ',
    'chaas': 'chaas buttermilk છાશ',
    'makhan': 'butter માખણ',
    'ghee': 'ghee ઘી',
    'khand': 'sugar ખાંડ',
    'tel': 'oil તેલ',
    'singtel': 'groundnut oil સીંગતેલ',
    'kapasiya': 'cottonseed oil કપાસિયા',
    'mithu': 'salt મીઠું',
    'marchu': 'chilli મરચું',
    'masalo': 'masala મસાલો',
    'pau': 'pav પાઉં',
    'pav': 'pav પાઉં',
    'cha': 'tea ચા',
    'chaha': 'tea ચા',
    'kofi': 'coffee કોફી',
    'lot': 'atta flour લોટ',
    'ghau': 'atta wheat લોટ',
    'chokha': 'rice ચોખા',
    'tuver': 'toor dal તુવેર',
    'dal': 'dal દાળ',
    'sabun': 'soap સાબુ',
    'vefar': 'wafers વેફર્સ',
    'wafers': 'wafers વેફર્સ',
    'gathiya': 'gathiya ગાંઠિયા',
    'sev': 'sev સેવ',
    'biskut': 'biscuits બિસ્કિટ',
    'biscuit': 'biscuits બિસ્કિટ',
    'parle': 'parle પારલે',
    'maggi': 'maggi મેગી',
    'amul': 'amul અમૂલ',
    'gold': 'gold ગોલ્ડ',
    'taaza': 'taaza તાઝા',
    'balaji': 'balaji બાલાજી',
    'tata': 'tata ટાટા',
}

PREDICT_STOP_WORDS = {
    'divas', 'diwas', 'days', 'day', 'mate', 'na', 'no', 'ni', 'nu', 'ketlu',
    'ketla', 'ketlo', 'mangavu', 'mangavvu', 'order', 'andaj', 'andaaj',
    'predict', 'prediction', 'forecast', 'demand', 'stock', 'maal', 'che',
    'chhe', 'karvu', 'joiye', 'aavshe', 'aave', 'for', 'how', 'much', 'many',
    'દિવસ', 'માટે', 'ના', 'નો', 'ની', 'નું', 'કેટલું', 'કેટલો', 'કેટલા',
    'મંગાવું', 'મંગાવવું', 'ઓર્ડર', 'અંદાજ', 'સ્ટોક', 'માલ', 'છે', 'કરવું', 'જોઈએ',
}


@lru_cache(maxsize=1)
def _load_intents_config() -> dict:
    with open(INTENTS_PATH, 'r', encoding='utf-8') as f:
        return json.load(f)


def _format_inr(amount) -> str:
    value = Decimal(amount).quantize(Decimal('0.01'))
    if value == value.to_integral_value():
        return str(int(value))
    return f'{value:.2f}'


def _normalize_text(text: str) -> str:
    converted = (text or '').translate(_DIGIT_TRANSLATION).lower().strip()
    # Keep Gujarati Unicode (\u0A80-\u0AFF), word chars, '#', and whitespace.
    cleaned = re.sub(r'[^\w\s#\u0A80-\u0AFF-]+', ' ', converted)
    return re.sub(r'\s+', ' ', cleaned).strip()


def _extract_days(normalized_query: str) -> tuple[int, bool]:
    """Extract forecast horizon in days (1..1095); returns (days, was_clamped)."""
    explicit = re.search(
        r'(?<!#)\b(\d+)\s*(?:divas|diwas|days|day|દિવસ|રોજ)(?!\w)',
        normalized_query,
    )
    if explicit:
        raw_days = int(explicit.group(1))
    else:
        # Fallback: first non-# number in query
        fallback = re.search(r'(?<!#)\b(\d+)\b', normalized_query)
        if not fallback:
            return 7, False
        raw_days = int(fallback.group(1))

    if raw_days < MIN_PREDICTION_DAYS:
        return MIN_PREDICTION_DAYS, True
    if raw_days > MAX_PREDICTION_DAYS:
        return MAX_PREDICTION_DAYS, True
    return raw_days, False


def _expand_aliases(tokens: list[str]) -> str:
    expanded = []
    for tok in tokens:
        expanded.append(tok)
        if tok in PRODUCT_ALIASES:
            expanded.append(PRODUCT_ALIASES[tok])
    return ' '.join(expanded)


def _match_shop_product(shop, normalized_query: str) -> tuple[ShopProduct | None, float]:
    """Find best matching ShopProduct strictly within the given shop."""
    products = list(
        ShopProduct.objects.select_related('master_item', 'default_supplier', 'shop')
        .filter(shop=shop)
        .order_by('simple_code')
    )
    if not products:
        return None, 0.0

    # Direct simple_code lookup like "#1" or "#12"
    code_match = re.search(r'#(\d+)', normalized_query)
    if code_match:
        code = int(code_match.group(1))
        for p in products:
            if p.simple_code == code:
                return p, 100.0

    raw_tokens = [
        tok for tok in normalized_query.split()
        if not tok.isdigit() and not tok.startswith('#') and tok not in PREDICT_STOP_WORDS
    ]
    if not raw_tokens:
        return None, 0.0

    candidate_text = _expand_aliases(raw_tokens)
    best_product = None
    best_score = 0.0

    for product in products:
        names = [product.display_name]
        if product.custom_name:
            names.append(product.custom_name)
        if product.master_item:
            names.append(product.master_item.gujarati_name)
            names.append(product.master_item.english_name)

        combined_target = ' '.join(n.lower() for n in names if n)
        score = max(
            fuzz.token_set_ratio(candidate_text, combined_target),
            fuzz.partial_ratio(candidate_text, combined_target),
        )
        # Check individual token match to handle short queries like "doodh" vs "Amul Gold Milk 500ml"
        for tok in raw_tokens:
            expanded_tok = PRODUCT_ALIASES.get(tok, tok)
            for part in expanded_tok.split():
                if len(part) >= 2:
                    tok_score = fuzz.partial_ratio(part, combined_target)
                    if tok_score > score:
                        score = tok_score

        if score > best_score:
            best_score = score
            best_product = product

    if best_score < 65.0:
        return None, best_score
    return best_product, best_score


def classify_intent(query: str, shop=None) -> tuple[str, float]:
    """Classify user query into one of the 5 core intents using rapidfuzz."""
    norm_query = _normalize_text(query)
    if not norm_query:
        return 'INTENT_UNKNOWN', 0.0

    tokens = norm_query.split()
    config = _load_intents_config()
    best_intent = 'INTENT_UNKNOWN'
    best_score = 0.0

    for intent in config.get('intents', []):
        tag = intent['tag']
        intent_best = 0.0
        hit_count = 0

        for kw in intent.get('keywords', []):
            kw_norm = _normalize_text(kw)
            if not kw_norm:
                continue

            if ' ' in kw_norm:
                if kw_norm in norm_query:
                    kw_score = 100.0
                else:
                    kw_score = max(
                        fuzz.token_set_ratio(kw_norm, norm_query),
                        fuzz.partial_ratio(kw_norm, norm_query),
                    )
            else:
                if kw_norm in tokens:
                    kw_score = 100.0
                elif len(kw_norm) >= 4 and kw_norm in norm_query:
                    kw_score = 95.0
                else:
                    kw_score = max((fuzz.ratio(kw_norm, tok) for tok in tokens), default=0.0)

            if kw_score >= 75.0:
                hit_count += 1
            if kw_score > intent_best:
                intent_best = kw_score

        # Small tie-breaker bonus for multiple matching keywords in the same intent
        effective_score = min(100.0, intent_best + max(0, hit_count - 1) * 1.5)
        if effective_score > best_score:
            best_score = effective_score
            best_intent = tag

    # Structural fallback: "<number> days/divas <product>" strongly implies INTENT_PREDICT
    if shop is not None and re.search(r'(?<!#)\b\d+\s*(?:divas|diwas|days|day|દિવસ)(?!\w)', norm_query):
        matched_prod, prod_score = _match_shop_product(shop, norm_query)
        if matched_prod is not None and prod_score >= 70.0 and best_score < 85.0:
            return 'INTENT_PREDICT', max(best_score, 85.0)

    if best_score < 68.0:
        return 'INTENT_UNKNOWN', round(best_score, 2)

    return best_intent, round(best_score, 2)


def _handle_profit(shop) -> dict:
    today = timezone.localdate()
    month_start = today.replace(day=1)

    shop_bills = Bill.objects.filter(shop=shop)
    today_bills = shop_bills.filter(created_at__date=today)
    month_bills = shop_bills.filter(created_at__date__gte=month_start, created_at__date__lte=today)

    today_agg = today_bills.aggregate(
        revenue=Coalesce(Sum('total_amount'), Decimal('0.00')),
        profit=Coalesce(Sum('total_profit'), Decimal('0.00')),
        bill_count=Count('id'),
    )
    month_agg = month_bills.aggregate(
        revenue=Coalesce(Sum('total_amount'), Decimal('0.00')),
        profit=Coalesce(Sum('total_profit'), Decimal('0.00')),
        bill_count=Count('id'),
    )
    cash_total = today_bills.filter(payment_mode=Bill.PAYMENT_CASH).aggregate(
        total=Coalesce(Sum('total_amount'), Decimal('0.00'))
    )['total']
    upi_total = today_bills.filter(payment_mode=Bill.PAYMENT_UPI).aggregate(
        total=Coalesce(Sum('total_amount'), Decimal('0.00'))
    )['total']

    reply = (
        f"📊 {shop.shop_name} નો હિસાબ:\n"
        f"આજે {today_agg['bill_count']} બિલમાં કુલ ₹{_format_inr(today_agg['revenue'])} નું વેચાણ "
        f"અને ₹{_format_inr(today_agg['profit'])} ચોખ્ખો નફો થયો છે "
        f"(રોકડ: ₹{_format_inr(cash_total)}, UPI: ₹{_format_inr(upi_total)}).\n"
        f"આ મહિનાનો કુલ નફો ₹{_format_inr(month_agg['profit'])} "
        f"(વેચાણ: ₹{_format_inr(month_agg['revenue'])}) છે."
    )
    return {
        'reply': reply,
        'data': {
            'date': today.isoformat(),
            'today': {
                'revenue': today_agg['revenue'],
                'profit': today_agg['profit'],
                'bill_count': today_agg['bill_count'],
                'cash_total': cash_total,
                'upi_total': upi_total,
            },
            'month': {
                'revenue': month_agg['revenue'],
                'profit': month_agg['profit'],
                'bill_count': month_agg['bill_count'],
            },
        },
        'spotlight_steps': [],
        'spotlight_ids': [],
    }


def _handle_expiry(shop) -> dict:
    today = timezone.localdate()
    cutoff = today + timedelta(days=5)

    active_batches = StockBatch.objects.select_related(
        'shop_product',
        'shop_product__master_item',
    ).filter(shop_product__shop=shop, quantity__gt=0)

    expired = list(active_batches.filter(expiry_date__lt=today).order_by('expiry_date'))
    expiring_soon = list(
        active_batches.filter(expiry_date__gte=today, expiry_date__lte=cutoff).order_by('expiry_date')
    )
    out_of_stock = list(
        ShopProduct.objects.select_related('master_item')
        .filter(shop=shop)
        .annotate(_stock=Coalesce(Sum('batches__quantity'), 0))
        .filter(_stock__lte=0)
        .order_by('simple_code')
    )

    lines = []
    if expired:
        names = ', '.join(f"{b.shop_product.display_name} ({b.quantity} નંગ)" for b in expired[:3])
        lines.append(f"🚨 {len(expired)} બેચ expire થઈ ચૂકી છે: {names}.")
    if expiring_soon:
        names = ', '.join(
            f"{b.shop_product.display_name} ({(b.expiry_date - today).days} દિવસ)"
            for b in expiring_soon[:3]
        )
        lines.append(f"⚠️ આગામી 5 દિવસમાં {len(expiring_soon)} બેચ ખરાબ થવાની તૈયારીમાં છે: {names}.")
    if out_of_stock:
        names = ', '.join(p.display_name for p in out_of_stock[:3])
        lines.append(f"📦 {len(out_of_stock)} વસ્તુનો સ્ટોક ખાલી છે: {names}.")

    if not lines:
        reply = "✅ સરસ! તમારી દુકાનમાં કોઈ વસ્તુ જલ્દી expire થવાની નથી અને બધો સ્ટોક ઉપલબ્ધ છે."
    else:
        reply = '\n'.join(lines)

    return {
        'reply': reply,
        'data': {
            'expired_count': len(expired),
            'expiring_soon_count': len(expiring_soon),
            'out_of_stock_count': len(out_of_stock),
            'expired_items': [
                {
                    'product_id': b.shop_product_id,
                    'product_name': b.shop_product.display_name,
                    'quantity': b.quantity,
                    'expiry_date': b.expiry_date.isoformat(),
                }
                for b in expired
            ],
            'expiring_soon_items': [
                {
                    'product_id': b.shop_product_id,
                    'product_name': b.shop_product.display_name,
                    'quantity': b.quantity,
                    'expiry_date': b.expiry_date.isoformat(),
                    'days_left': (b.expiry_date - today).days,
                }
                for b in expiring_soon
            ],
            'out_of_stock_items': [
                {
                    'product_id': p.id,
                    'simple_code': p.simple_code,
                    'product_name': p.display_name,
                }
                for p in out_of_stock
            ],
        },
        'spotlight_steps': [],
        'spotlight_ids': [],
    }


def _handle_predict(shop, norm_query: str) -> dict:
    days, was_clamped = _extract_days(norm_query)
    product, match_score = _match_shop_product(shop, norm_query)

    if product is None:
        sample_products = list(
            ShopProduct.objects.select_related('master_item')
            .filter(shop=shop)
            .order_by('simple_code')[:5]
        )
        if not sample_products:
            reply = "તમારી દુકાનમાં હજુ કોઈ વસ્તુ ઉમેરેલી નથી. પહેલા 'માલ ઉમેરો' માં વસ્તુ ઉમેરો."
        else:
            suggestions = ', '.join(f"#{p.simple_code} {p.display_name}" for p in sample_products)
            reply = (
                f"કૃપા કરીને કઈ વસ્તુનો અંદાજ જોઈએ છે તે સ્પષ્ટ લખો "
                f"(ઉદાહરણ: '10 દિવસ માટે દૂધ'). તમારી વસ્તુઓ: {suggestions}."
            )
        return {
            'reply': reply,
            'data': {'days': days, 'product_found': False},
            'spotlight_steps': [],
            'spotlight_ids': [],
        }

    prediction = predict_product_demand(product, days)
    parts = [prediction['summary']]
    if was_clamped:
        parts.insert(0, f"નોંધ: અંદાજ મહત્તમ {MAX_PREDICTION_DAYS} દિવસ સુધીનો જ ઉપલબ્ધ છે.")
    if prediction['expiry_warning']:
        parts.append(prediction['warning_message'])

    return {
        'reply': '\n'.join(parts),
        'data': {
            **prediction,
            'product_found': True,
            'product_match_score': round(match_score, 2),
        },
        'spotlight_steps': [],
        'spotlight_ids': [],
    }


def _handle_supplier(shop) -> dict:
    pending_suppliers = list(
        Supplier.objects.filter(shop=shop, pending_balance__gt=0).order_by('-pending_balance', 'name')
    )
    total_pending = sum((s.pending_balance for s in pending_suppliers), Decimal('0.00'))

    if not pending_suppliers:
        reply = "✅ બધા વેપારીઓનું ખાતું ચોખ્ખું છે! કોઈ બાકી રકમ ચૂકવવાની નથી."
    else:
        top_list = ', '.join(
            f"{s.name} (₹{_format_inr(s.pending_balance)})"
            for s in pending_suppliers[:5]
        )
        reply = (
            f"📒 કુલ {len(pending_suppliers)} વેપારીઓને ₹{_format_inr(total_pending)} "
            f"ચૂકવવાના બાકી છે: {top_list}."
        )

    return {
        'reply': reply,
        'data': {
            'pending_supplier_count': len(pending_suppliers),
            'total_pending_balance': total_pending,
            'suppliers': [
                {
                    'id': s.id,
                    'name': s.name,
                    'phone': s.phone,
                    'pending_balance': s.pending_balance,
                }
                for s in pending_suppliers
            ],
        },
        'spotlight_steps': [],
        'spotlight_ids': [],
    }


def _handle_guide(norm_query: str) -> dict:
    config = _load_intents_config()
    all_steps = config.get('spotlight_steps', [])

    topic_keywords = {
        'sell': ('bill', 'sell', 'billing', 'બિલ', 'વેચાણ'),
        'purchase': ('purchase', 'stock', 'entry', 'માલ', 'ખરીદી', 'એન્ટ્રી'),
        'predict': ('predict', 'order', 'andaj', 'અંદાજ', 'ઓર્ડર'),
        'supplier': ('supplier', 'khata', 'baki', 'વેપારી', 'ખાતા'),
    }
    matched_topic = None
    for topic, words in topic_keywords.items():
        if any(w in norm_query for w in words):
            matched_topic = topic
            break

    if matched_topic:
        focused = [s for s in all_steps if s.get('topic') == matched_topic]
        steps = focused if focused else all_steps
    else:
        steps = all_steps

    spotlight_ids = [s['target_id'] for s in steps]
    step_lines = [f"{idx}. {s['title']}: {s['instruction']}" for idx, s in enumerate(steps, start=1)]
    reply = "💡 એપ વાપરવાની સરળ રીત:\n" + '\n'.join(step_lines)

    return {
        'reply': reply,
        'data': {'topic': matched_topic or 'all'},
        'spotlight_steps': steps,
        'spotlight_ids': spotlight_ids,
    }


def process_munimji_query(shop, query: str) -> dict:
    """Process a Gujarati/Hinglish user query strictly within the tenant shop."""
    norm_query = _normalize_text(query)
    intent, confidence = classify_intent(query, shop=shop)

    if intent == 'INTENT_PROFIT':
        payload = _handle_profit(shop)
    elif intent == 'INTENT_EXPIRY':
        payload = _handle_expiry(shop)
    elif intent == 'INTENT_PREDICT':
        payload = _handle_predict(shop, norm_query)
    elif intent == 'INTENT_SUPPLIER':
        payload = _handle_supplier(shop)
    elif intent == 'INTENT_GUIDE':
        payload = _handle_guide(norm_query)
    else:
        payload = {
            'reply': (
                "નમસ્તે! હું તમારો ડિજિટલ મુનીમજી છું. તમે મને પૂછી શકો છો:\n"
                "• 'આજનો નફો કેટલો થયો?' (હિસાબ)\n"
                "• 'કયો માલ expire થવાનો છે?' (એક્સપાયરી)\n"
                "• '10 દિવસ માટે કેટલું દૂધ મંગાવું?' (અંદાજ)\n"
                "• 'વેપારીના કેટલા પૈસા બાકી છે?' (ખાતા)\n"
                "• 'બિલ એન્ટ્રી કેવી રીતે કરવી શીખો?' (મદદ)"
            ),
            'data': {},
            'spotlight_steps': [],
            'spotlight_ids': [],
        }

    return {
        'intent': intent,
        'confidence': confidence,
        'query': query,
        'shop_id': shop.id,
        'shop_name': shop.shop_name,
        **payload,
    }
