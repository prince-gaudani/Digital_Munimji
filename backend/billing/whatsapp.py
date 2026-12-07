from decimal import Decimal
from urllib.parse import quote
from django.utils import timezone


def _format_inr(amount) -> str:
    value = Decimal(amount).quantize(Decimal('0.01'))
    if value == value.to_integral_value():
        return str(int(value))
    return f'{value:.2f}'


def _normalize_phone(phone: str) -> str:
    if not phone:
        return ''
    digits = ''.join(ch for ch in str(phone) if ch.isdigit())
    if len(digits) == 10:
        return f'91{digits}'
    if len(digits) == 11 and digits.startswith('0'):
        return f'91{digits[1:]}'
    return digits


def build_whatsapp_url(message: str, phone: str = '') -> str:
    encoded_text = quote(message, safe='')
    cleaned_phone = _normalize_phone(phone)
    if cleaned_phone:
        return f'https://wa.me/{cleaned_phone}?text={encoded_text}'
    return f'https://wa.me/?text={encoded_text}'


def generate_whatsapp_receipt(bill) -> dict:
    """Generate a Gujarati WhatsApp receipt message and share link for a Bill."""
    local_dt = timezone.localtime(bill.created_at)
    date_str = local_dt.strftime('%d/%m/%Y %I:%M %p')
    payment_label = 'રોકડ (Cash)' if bill.payment_mode == 'Cash' else 'UPI'

    lines = [
        f'🧾 *{bill.shop.shop_name} — ડિજિટલ બિલ*',
        f'બિલ નં: #{bill.bill_number}',
        f'તારીખ: {date_str}',
    ]
    if bill.customer_name:
        lines.append(f'ગ્રાહક: {bill.customer_name}')

    lines.append('--------------------------------')
    for item in bill.items.select_related('shop_product', 'shop_product__master_item').all():
        line_total = Decimal(item.selling_price) * item.quantity
        lines.append(
            f'• {item.shop_product.display_name} x {item.quantity} = ₹{_format_inr(line_total)}'
        )
    lines.append('--------------------------------')
    lines.append(f'💰 *કુલ રકમ: ₹{_format_inr(bill.total_amount)}*')
    lines.append(f'💳 ચુકવણી: {payment_label}')
    lines.append('')
    lines.append('🙏 ખરીદી કરવા બદલ આભાર! ફરી પધારજો.')

    message = '\n'.join(lines)
    return {
        'bill_id': bill.id,
        'bill_number': bill.bill_number,
        'message': message,
        'whatsapp_url': build_whatsapp_url(message, bill.customer_phone),
    }


def generate_whatsapp_order(
    shop_name: str,
    supplier_name: str,
    items: list[dict],
    supplier_phone: str = '',
    notes: str = '',
) -> dict:
    """Generate a Gujarati WhatsApp supplier order message and share link."""
    lines = [
        f'📦 *નવો સ્ટોક ઓર્ડર — {shop_name}*',
        f'નમસ્તે {supplier_name} જી,',
        'અમારી દુકાન માટે નીચે મુજબનો માલ મોકલવા વિનંતી છે:',
        '--------------------------------',
    ]

    for idx, item in enumerate(items, start=1):
        name = item['name']
        qty = item['quantity']
        unit = item.get('unit') or 'નંગ'
        lines.append(f'{idx}. {name} — {qty} {unit}')

    lines.append('--------------------------------')
    if notes and notes.strip():
        lines.append(f'📝 નોંધ: {notes.strip()}')
    lines.append('કૃપા કરીને માલની ઉપલબ્ધતા અને બિલ મોકલશો. આભાર! 🙏')

    message = '\n'.join(lines)
    return {
        'message': message,
        'whatsapp_url': build_whatsapp_url(message, supplier_phone),
    }
