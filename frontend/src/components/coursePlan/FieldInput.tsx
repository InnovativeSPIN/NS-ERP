import { Plus, Trash2 } from 'lucide-react';
import type { Column, Field } from './api';

export const inputClass =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#511414]/30';

interface Props {
  field: Field;
  value: any;
  data: Record<string, any>; // other values, needed by the CO-PO matrix
  onChange: (value: any) => void;
}

const AddButton = ({ onClick, label }: { onClick: () => void; label: string }) => (
  <button type="button" onClick={onClick} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#511414] hover:underline">
    <Plus className="w-4 h-4" /> {label}
  </button>
);

const RemoveButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label="Remove" className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded">
    <Trash2 className="w-4 h-4" />
  </button>
);

function ListInput({ field, value, onChange }: Props) {
  const items: string[] = Array.isArray(value) ? value : [];
  const rows = items.length >= (field.minItems || 1) ? items : [...items, ...Array((field.minItems || 1) - items.length).fill('')];
  const set = (i: number, v: string) => onChange(rows.map((x, j) => (j === i ? v : x)));
  return (
    <div className="space-y-2">
      {rows.map((item, i) => (
        <div key={i} className="flex gap-2 items-start">
          <span className="w-6 pt-2 text-sm text-gray-500">{i + 1}.</span>
          <textarea rows={1} className={inputClass} value={item} placeholder={field.placeholder} onChange={(e) => set(i, e.target.value)} />
          <RemoveButton onClick={() => onChange(rows.filter((_, j) => j !== i))} />
        </div>
      ))}
      <AddButton label="Add another" onClick={() => onChange([...rows, ''])} />
    </div>
  );
}

function TableInput({ field, value, onChange }: Props) {
  const columns = field.columns as Column[];
  const rows: Record<string, string>[] = Array.isArray(value) ? value : [];
  const set = (i: number, key: string, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <div>
      {rows.map((row, i) => (
        <div key={i} className="border border-gray-200 rounded-lg p-3 mb-2 bg-gray-50">
          <div className="flex justify-between items-center mb-1">
            <span className="text-xs font-semibold text-gray-500">Row {i + 1}</span>
            <RemoveButton onClick={() => onChange(rows.filter((_, j) => j !== i))} />
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {columns.map((c) => (
              <label key={c.key} className={`block ${c.type === 'textarea' ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
                <span className="block text-xs text-gray-600 mb-1">{c.label}</span>
                {c.type === 'textarea' ? (
                  <textarea rows={2} className={inputClass} value={row[c.key] || ''} onChange={(e) => set(i, c.key, e.target.value)} />
                ) : (
                  <input
                    type={c.type}
                    min={c.type === 'number' ? 0 : undefined}
                    list={c.suggestions ? `${field.key}-${c.key}` : undefined}
                    className={inputClass}
                    value={row[c.key] || ''}
                    onChange={(e) => set(i, c.key, e.target.value)}
                  />
                )}
                {c.suggestions && (
                  <datalist id={`${field.key}-${c.key}`}>
                    {c.suggestions.map((s) => <option key={s} value={s} />)}
                  </datalist>
                )}
              </label>
            ))}
          </div>
        </div>
      ))}
      {!rows.length && <p className="text-sm text-gray-400">Nothing added yet.</p>}
      <AddButton label="Add row" onClick={() => onChange([...rows, Object.fromEntries(columns.map((c) => [c.key, '']))])} />
    </div>
  );
}

function MatrixInput({ field, value, data, onChange }: Props) {
  const columns = field.columns as string[];
  const outcomes: Record<string, string>[] = data[field.rowsFrom as string] || [];
  const rows: Record<string, string>[] = Array.isArray(value) ? value : [];
  const set = (i: number, key: string, v: string) =>
    onChange(outcomes.map((_, j) => (j === i ? { ...(rows[j] || {}), [key]: v } : rows[j] || {})));
  if (!outcomes.length) return <p className="text-sm text-gray-400">Add the course outcomes first.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="text-sm border-collapse">
        <thead>
          <tr>
            <th className="border px-2 py-1 bg-gray-100">CO</th>
            {columns.map((c) => <th key={c} className="border px-1 py-1 bg-gray-100 text-xs">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {outcomes.map((outcome, i) => (
            <tr key={i}>
              <th className="border px-2 py-1 text-xs whitespace-nowrap">{outcome.code || `CO${i + 1}`}</th>
              {columns.map((c) => (
                <td key={c} className="border p-0">
                  <select
                    aria-label={`${outcome.code || `CO${i + 1}`} ${c}`}
                    className="w-12 py-1 text-center bg-white text-gray-900"
                    value={rows[i]?.[c] || ''}
                    onChange={(e) => set(i, c, e.target.value)}
                  >
                    <option value=""></option>
                    {['3', '2', '1', '-'].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FieldInput(props: Props) {
  const { field, value, onChange } = props;
  if (field.kind === 'list') return <ListInput {...props} />;
  if (field.kind === 'table') return <TableInput {...props} />;
  if (field.kind === 'matrix') return <MatrixInput {...props} />;
  if (field.kind === 'choices') {
    const answers: Record<string, string> = value || {};
    return (
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {field.items!.map((item) => (
          <label key={item} className="flex items-center justify-between gap-2 text-sm text-gray-700 border border-gray-200 rounded-lg px-3 py-1.5">
            <span>{item}</span>
            <select className="border rounded px-2 py-1 bg-white text-gray-900" value={answers[item] || ''} onChange={(e) => onChange({ ...answers, [item]: e.target.value })}>
              <option value="">Choose</option>
              {field.options!.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
        ))}
      </div>
    );
  }
  if (field.kind === 'checklist') {
    const ticked: string[] = value || [];
    return (
      <div className="grid gap-1 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onChange(field.items!.every((x) => ticked.includes(x)) ? [] : [...field.items!])}
          className="md:col-span-2 justify-self-start mb-1 text-sm font-semibold text-[#511414] hover:underline"
        >
          {field.items!.every((x) => ticked.includes(x)) ? 'Uncheck all' : 'Check all'}
        </button>
        {field.items!.map((item, i) => (
          <label key={item} className="flex gap-2 items-start text-sm text-gray-700">
            <input
              type="checkbox"
              className="mt-1"
              checked={ticked.includes(item)}
              onChange={(e) => onChange(e.target.checked ? [...ticked, item] : ticked.filter((x) => x !== item))}
            />
            <span>{i + 1}. {item}</span>
          </label>
        ))}
      </div>
    );
  }
  if (field.kind === 'textarea') {
    return <textarea rows={3} className={inputClass} value={value || ''} onChange={(e) => onChange(e.target.value)} />;
  }
  return <input type={field.type || 'text'} className={inputClass} value={value || ''} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
}
