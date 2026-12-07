const CATEGORY_VISUALS = {
  Dairy: {
    emoji: '🥛',
    bg: 'from-sky-100 to-blue-50',
    border: 'border-sky-200',
    label: 'ડેરી અને દૂધ',
  },
  Snacks: {
    emoji: '🍟',
    bg: 'from-amber-100 to-orange-50',
    border: 'border-amber-200',
    label: 'નાસ્તો અને વેફર્સ',
  },
  'Oils & Ghee': {
    emoji: '🫗',
    bg: 'from-yellow-100 to-amber-50',
    border: 'border-yellow-300',
    label: 'તેલ અને ઘી',
  },
  'Spices & Salt': {
    emoji: '🌶️',
    bg: 'from-rose-100 to-red-50',
    border: 'border-rose-200',
    label: 'મસાલા અને મીઠું',
  },
  'Biscuits & Bakery': {
    emoji: '🍪',
    bg: 'from-orange-100 to-yellow-50',
    border: 'border-orange-200',
    label: 'બિસ્કિટ અને બેકરી',
  },
  'Tea & Beverages': {
    emoji: '☕',
    bg: 'from-emerald-100 to-teal-50',
    border: 'border-emerald-200',
    label: 'ચા અને પીણાં',
  },
  'Grains & Staples': {
    emoji: '🌾',
    bg: 'from-lime-100 to-emerald-50',
    border: 'border-lime-200',
    label: 'અનાજ અને કરિયાણું',
  },
  'Instant Food': {
    emoji: '🍜',
    bg: 'from-red-100 to-orange-50',
    border: 'border-red-200',
    label: 'ઇન્સ્ટન્ટ ફૂડ',
  },
  'Home & Personal Care': {
    emoji: '🧼',
    bg: 'from-cyan-100 to-sky-50',
    border: 'border-cyan-200',
    label: 'ઘર અને સફાઈ',
  },
  Custom: {
    emoji: '📦',
    bg: 'from-slate-100 to-slate-50',
    border: 'border-slate-200',
    label: 'અન્ય વસ્તુ',
  },
};

export function getCategoryVisual(category) {
  return CATEGORY_VISUALS[category] || CATEGORY_VISUALS.Custom;
}

export function formatINR(value) {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '₹0';
  const rounded = Math.round(num * 100) / 100;
  return `₹${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)}`;
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '-';
  const parts = String(isoDate).split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoDate;
}
