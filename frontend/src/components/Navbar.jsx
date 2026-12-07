import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Home as HomeIcon,
  ShoppingBag,
  PackagePlus,
  TrendingUp,
  Users,
  Bot,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'ઘર', icon: HomeIcon, id: 'nav-home', activeColor: 'text-slate-900' },
  { to: '/sell', label: 'વેચો', icon: ShoppingBag, id: 'nav-quick-sell', activeColor: 'text-emerald-700' },
  { to: '/purchase', label: 'માલ નાખો', icon: PackagePlus, id: 'nav-add-purchase', activeColor: 'text-blue-700' },
  { to: '/predict', label: 'અંદાજ', icon: TrendingUp, id: 'nav-predict', activeColor: 'text-purple-700' },
  { to: '/suppliers', label: 'વેપારી', icon: Users, id: 'nav-suppliers', activeColor: 'text-amber-700' },
];

export default function Navbar({ shop, shops = [], onSelectShop, onOpenMunimji }) {
  const navigate = useNavigate();

  return (
    <>
      {/* Top sticky header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-xl font-extrabold text-slate-950 shadow">
              મું
            </span>
            <div>
              <h1 className="text-base font-extrabold leading-tight tracking-tight text-white">
                ડિજિટલ મુનીમજી
              </h1>
              {shops.length > 1 ? (
                <select
                  value={shop?.id || ''}
                  onChange={(e) => onSelectShop?.(Number(e.target.value))}
                  aria-label="દુકાન પસંદ કરો"
                  className="mt-0.5 rounded bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-amber-300 focus:outline-none"
                >
                  {shops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shop_name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs font-semibold text-amber-300">
                  {shop?.shop_name || 'દુકાન લોડ થઈ રહી છે...'}
                </p>
              )}
            </div>
          </button>

          <button
            id="btn-munimji-assistant"
            type="button"
            onClick={onOpenMunimji}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-sm font-extrabold text-slate-950 shadow active:scale-95"
          >
            <Bot className="h-5 w-5" />
            <span>મુનીમજી</span>
          </button>
        </div>
      </header>

      {/* Bottom mobile-first tab bar */}
      <nav
        aria-label="મુખ્ય મેનુ"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur shadow-[0_-4px_12px_rgba(15,23,42,0.08)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, id, activeColor }) => (
            <NavLink
              key={to}
              id={id}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-bold transition ${
                  isActive
                    ? `${activeColor} bg-slate-100/80`
                    : 'text-slate-500 hover:text-slate-800'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </>
  );
}
