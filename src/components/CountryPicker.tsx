import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Check } from 'lucide-react';
import { COUNTRIES, type Country } from '../data/countries.ts';
import type { Language, Translations } from '../i18n/translations.ts';

interface CountryPickerProps {
  selected: Country;
  onSelect: (country: Country) => void;
  language: Language;
  t: Translations;
}

export function CountryPicker({ selected, onSelect, language, t }: CountryPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => searchRef.current?.focus(), 30);
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.urName && c.urName.includes(q)) ||
        c.dial.includes(q) ||
        c.iso.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[48px] flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] px-3.5 py-2.5 text-sm text-start text-[#0F172A] dark:text-[#F1F5F9] hover:border-[#0B6E8A]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E8A] transition-colors cursor-pointer"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="text-lg leading-none shrink-0">{selected.flag}</span>
          <span className="truncate font-medium">
            {language === 'ur' && selected.urName ? selected.urName : selected.name}
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0 text-[#667085] dark:text-[#94A3B8]">
          <span className="font-mono-nums text-xs" dir="ltr">
            {selected.dial}
          </span>
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div className="absolute z-40 mt-2 w-full rounded-2xl border border-[#E2E8F0] dark:border-[#1F2937] bg-white dark:bg-[#10161E] shadow-xl overflow-hidden">
          <div className="p-2.5 border-b border-[#E2E8F0] dark:border-[#1F2937]">
            <div className="relative">
              <Search className="h-4 w-4 text-[#64748B] dark:text-[#94A3B8] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchCountries}
                className="w-full min-h-[40px] rounded-lg bg-[#F5F7FA] dark:bg-[#0A0F14] ps-9 pe-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#0B6E8A]/40"
              />
            </div>
          </div>

          <ul role="listbox" className="max-h-64 overflow-y-auto divide-y divide-[#F1F5F9] dark:divide-[#1F2937]">
            {filtered.map((country) => {
              const active = country.iso === selected.iso;
              return (
                <li key={country.iso}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(country);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm text-start transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0B6E8A]/10 dark:bg-[#22A6C9]/15 text-[#0B6E8A] dark:text-[#5BD2EE]'
                        : 'text-[#0F172A] dark:text-[#F1F5F9] hover:bg-[#F5F7FA] dark:hover:bg-[#161F29]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="text-lg leading-none shrink-0">{country.flag}</span>
                      <span className="truncate">
                        {language === 'ur' && country.urName ? `${country.urName} · ${country.name}` : country.name}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-nums text-xs text-[#64748B] dark:text-[#94A3B8]" dir="ltr">
                        {country.dial}
                      </span>
                      {active && <Check className="h-4 w-4 text-[#0B6E8A] dark:text-[#22A6C9]" />}
                    </span>
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-[#667085] dark:text-[#94A3B8]">
                {t.noContactsFound}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
