// The website's own message, question and text boxes, in place of the browser's "localhost says" ones.
// notify() replaces alert(), ask() replaces confirm() and askText() replaces prompt(); ask and askText are awaited.
import { useEffect, useRef, useState } from 'react';

type Request =
  | { kind: 'notify'; message: string; title: string; resolve: () => void }
  | { kind: 'ask'; message: string; title: string; resolve: (ok: boolean) => void }
  | { kind: 'text'; message: string; title: string; initial: string; resolve: (text: string | null) => void };

let enqueue: ((r: Request) => void) | null = null;
const waiting: Request[] = [];
const send = (r: Request) => (enqueue ? enqueue(r) : waiting.push(r));

export const notify = (message: unknown, title = 'Notice') =>
  new Promise<void>((resolve) => send({ kind: 'notify', message: String(message ?? ''), title, resolve }));
export const ask = (message: unknown, title = 'Please confirm') =>
  new Promise<boolean>((resolve) => send({ kind: 'ask', message: String(message ?? ''), title, resolve }));
export const askText = (message: unknown, initial = '', title = 'Please tell us') =>
  new Promise<string | null>((resolve) => send({ kind: 'text', message: String(message ?? ''), title, initial, resolve }));

// every older alert() on the website now opens the same box
if (typeof window !== 'undefined') window.alert = (message?: unknown) => { void notify(message); };

const button = 'rounded-lg px-4 py-2 text-sm font-semibold';

export function DialogHost() {
  const [queue, setQueue] = useState<Request[]>([]);
  const [text, setText] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const current = queue[0];

  useEffect(() => {
    enqueue = (r) => setQueue((q) => [...q, r]);
    if (waiting.length) setQueue(waiting.splice(0));
    return () => { enqueue = null; };
  }, []);
  useEffect(() => {
    if (!current) return;
    setText(current.kind === 'text' ? current.initial : '');
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [current]);

  const finish = (answer: boolean) => {
    if (!current) return;
    if (current.kind === 'notify') current.resolve();
    else if (current.kind === 'ask') current.resolve(answer);
    else current.resolve(answer ? text : null);
    dialog.current?.close();
    setQueue((q) => q.slice(1));
  };

  return (
    <dialog ref={dialog} onCancel={(e) => { e.preventDefault(); finish(false); }}
      onClick={(e) => e.target === dialog.current && finish(false)}
      className="w-[min(92vw,440px)] rounded-2xl border bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/40">
      {current && (
        <form method="dialog" onSubmit={(e) => { e.preventDefault(); finish(true); }} className="space-y-4 p-5">
          <h2 className="font-serif text-lg font-bold text-[#511414]">{current.title}</h2>
          <p className="whitespace-pre-wrap break-words text-sm text-gray-700">{current.message}</p>
          {current.kind === 'text' && (
            <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={500}
              className="w-full rounded-lg border bg-white px-3 py-2 text-sm" />
          )}
          <div className="flex justify-end gap-2">
            {current.kind !== 'notify' && <button type="button" onClick={() => finish(false)} className={`${button} border text-gray-700 hover:bg-gray-50`}>Cancel</button>}
            <button type="submit" autoFocus={current.kind !== 'text'} className={`${button} bg-[#511414] text-white hover:bg-[#3d0f0f]`}>
              {current.kind === 'notify' ? 'OK' : current.kind === 'ask' ? 'Yes' : 'Submit'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
