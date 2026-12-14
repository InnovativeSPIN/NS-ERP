/** Runs `fn` every `ms` while the tab is visible, and once when it becomes visible again. Returns the cleanup. */
export function poll(fn: () => void, ms: number) {
  const timer = setInterval(() => { if (!document.hidden) fn(); }, ms);
  const back = () => { if (!document.hidden) fn(); };
  document.addEventListener('visibilitychange', back);
  return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); };
}
