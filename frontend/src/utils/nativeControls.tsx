// Every drop-down list and date field on the website opens the site's own styled list and calendar,
// not the browser's plain one. It listens once for the whole site, so no page needs to change.
// A control can opt out with data-native.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';

type Target = { kind: 'select'; el: HTMLSelectElement } | { kind: 'date'; el: HTMLInputElement };

const plainSelect = (el: unknown): el is HTMLSelectElement =>
  el instanceof HTMLSelectElement && !el.multiple && !(el.size > 1) && !el.disabled && !el.hasAttribute('data-native') && !el.closest('[data-nc-popup]');
const dateInput = (el: unknown): el is HTMLInputElement =>
  el instanceof HTMLInputElement && el.type === 'date' && !el.disabled && !el.readOnly && !el.hasAttribute('data-native');

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : undefined);

function setDate(el: HTMLInputElement, value: string) {
  // React watches the value property, so the change goes through the browser's own setter
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export function NativeControlsHost() {
  const [target, setTarget] = useState<Target | null>(null);
  const popup = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const [, bump] = useState(0);

  useEffect(() => {
    const close = () => setTarget(null);
    const inPopup = (n: EventTarget | null) => n instanceof Node && !!popup.current?.contains(n);
    const down = (e: MouseEvent) => {
      if (inPopup(e.target)) return;
      if (plainSelect(e.target) && e.button === 0) {
        e.preventDefault(); // the browser's own list does not open
        e.target.focus();
        setTarget((t) => (t?.el === e.target ? null : { kind: 'select', el: e.target as HTMLSelectElement }));
        return;
      }
      if (!(e.target instanceof Node && target?.el.contains(e.target))) close();
    };
    const click = (e: MouseEvent) => {
      if (inPopup(e.target)) return;
      if (dateInput(e.target)) setTarget((t) => (t?.el === e.target ? t : { kind: 'date', el: e.target as HTMLInputElement }));
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close(); return; }
      if (plainSelect(e.target) && (e.key === ' ' || e.key === 'Enter' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown'))) {
        e.preventDefault();
        setTarget({ kind: 'select', el: e.target });
      }
    };
    const away = (e: Event) => { if (!inPopup(e.target)) close(); };
    document.addEventListener('mousedown', down, true);
    document.addEventListener('click', click, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('scroll', away, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', down, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', close);
    };
  }, [target]);

  // the popup sits in the top layer, so it shows above a dialog too
  useLayoutEffect(() => {
    const box = popup.current;
    if (!target || !box) { setPlace(null); return; }
    const r = target.el.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const need = target.kind === 'date' ? 340 : Math.min(288, target.el.options.length * 36 + 8);
    const up = below < need && above > below;
    setPlace({
      left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, target.kind === 'date' ? 290 : 180) - 8)),
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      width: Math.max(r.width, target.kind === 'date' ? 290 : 180),
      maxHeight: Math.max(160, (up ? above : below)),
    });
    try { if (!box.matches(':popover-open')) box.showPopover(); } catch { /* an older browser: it still shows */ }
  }, [target]);
  useEffect(() => { if (!target) { try { popup.current?.hidePopover(); } catch { /* closed already */ } } }, [target]);

  const chosen = useRef<HTMLButtonElement>(null);
  useEffect(() => { chosen.current?.scrollIntoView({ block: 'nearest' }); }, [place]);

  const pickOption = (el: HTMLSelectElement, value: string) => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    setTarget(null);
    el.focus();
  };

  const body = () => {
    if (!target) return null;
    if (target.kind === 'select') {
      return (
        <div role="listbox" className="overflow-auto p-1" style={{ maxHeight: place?.maxHeight }}>
          {Array.from(target.el.options).map((o, i) => {
            const on = o.index === target.el.selectedIndex;
            return (
              <button key={i} ref={on ? chosen : undefined} type="button" role="option" aria-selected={on} disabled={o.disabled}
                onClick={() => pickOption(target.el, o.value)}
                className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm ${o.disabled ? 'cursor-not-allowed text-gray-300' : 'hover:bg-[#511414]/10'} ${on ? 'bg-[#511414]/10 font-semibold text-[#511414]' : o.value === '' ? 'text-gray-500' : 'text-gray-800'}`}>
                <Check className={`h-4 w-4 shrink-0 ${on ? '' : 'invisible'}`} />
                <span className="min-w-0 flex-1 whitespace-normal break-words">{o.text || '\u00a0'}</span>
              </button>
            );
          })}
        </div>
      );
    }
    const el = target.el;
    const picked = parse(el.value);
    const min = parse(el.min);
    const max = parse(el.max);
    return (
      <div>
        <Calendar mode="single" selected={picked} defaultMonth={picked || (min && min > new Date() ? min : undefined)}
          captionLayout="dropdown-buttons" fromYear={min?.getFullYear() ?? 1950} toYear={max?.getFullYear() ?? new Date().getFullYear() + 10}
          disabled={[...(min ? [{ before: min }] : []), ...(max ? [{ after: max }] : [])]}
          classNames={{ caption_dropdowns: 'flex gap-1', dropdown: 'rounded-md border bg-white px-1 py-0.5 text-sm', vhidden: 'hidden', caption_label: 'hidden', caption: 'flex justify-center pt-1 relative items-center' }}
          onSelect={(d) => { if (d) { setDate(el, iso(d)); setTarget(null); bump((n) => n + 1); } }} />
        <div className="flex justify-between border-t px-3 py-2 text-sm font-semibold text-[#511414]">
          {el.required ? <span /> : <button type="button" onClick={() => { setDate(el, ''); setTarget(null); }}>Clear</button>}
          <button type="button" onClick={() => { const t = new Date(); if ((!min || t >= min) && (!max || t <= max)) { setDate(el, iso(t)); setTarget(null); } }}>Today</button>
        </div>
      </div>
    );
  };

  return (
    <div ref={(node) => { popup.current = node; node?.setAttribute('popover', 'manual'); }} data-nc-popup
      onPointerDown={(e) => e.stopPropagation() /* a dialog behind must not treat this as a click outside */}
      onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('select')) e.preventDefault(); }}
      className="m-0 rounded-xl border bg-white p-0 text-gray-900 shadow-2xl"
      style={{ position: 'fixed', inset: 'auto', left: place?.left, top: place?.top, bottom: place?.bottom, width: place?.width, minWidth: target?.kind === 'date' ? 290 : undefined, visibility: target && place ? 'visible' : 'hidden' }}>
      {body()}
    </div>
  );
}
