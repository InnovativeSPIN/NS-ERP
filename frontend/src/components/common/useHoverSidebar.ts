import { useEffect, useRef, useSyncExternalStore, type FocusEvent } from 'react';

// Every page mounts its own layout, so remember the state across navigation: otherwise the
// sidebar would snap shut under the cursor each time a section is chosen.
let lastExpanded = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

// Below the desktop breakpoint the sidebar is a drawer, so it is never the narrow icons-only strip.
const drawerQuery = '(max-width: 1023px)';
const subscribeDrawer = (listener: () => void) => {
  const query = window.matchMedia(drawerQuery);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};

/** Whether the sidebar is open: layouts use it to move the page content out of its way. */
export const useSidebarExpanded = () => useSyncExternalStore(subscribe, () => lastExpanded);

/**
 * Desktop sidebar behaviour: narrow (icons only) until the cursor is over it, or until it is
 * reached with the keyboard; narrow again as soon as the cursor or focus leaves.
 */
export function useHoverSidebar() {
  const ref = useRef<HTMLElement>(null);
  const expanded = useSidebarExpanded();
  const drawer = useSyncExternalStore(subscribeDrawer, () => window.matchMedia(drawerQuery).matches);

  const set = (value: boolean) => {
    // A dialog opened from the sidebar (the profile photo) lives inside it: closing would lose it
    if (!value && document.querySelector('[role="dialog"][data-state="open"]')) return;
    lastExpanded = value;
    listeners.forEach((listener) => listener());
  };

  // Opened on arrival, but the cursor is no longer there: close it
  useEffect(() => {
    if (!lastExpanded) return;
    const timer = setTimeout(() => {
      if (!ref.current?.matches(':hover')) set(false);
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  // A sidebar that appeared under a still cursor may never be told the cursor left it
  useEffect(() => {
    if (!expanded) return;
    const onMove = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) set(false);
    };
    document.addEventListener('mousemove', onMove);
    return () => document.removeEventListener('mousemove', onMove);
  }, [expanded]);

  return {
    collapsed: !expanded && !drawer,
    hoverProps: {
      ref,
      onMouseEnter: () => set(true),
      onMouseMove: () => { if (!expanded) set(true); },
      onMouseLeave: () => set(false),
      // A mouse click also focuses a link; only keyboard focus should hold the sidebar open
      onFocus: (event: FocusEvent) => { if (event.target.matches(':focus-visible')) set(true); },
      onBlur: (event: FocusEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null) && !ref.current?.matches(':hover')) set(false);
      },
    },
  };
}
