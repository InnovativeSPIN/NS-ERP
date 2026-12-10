/** These roles see the executive panel but cannot change anything. */
export const isViewOnly = (role?: string) => role === 'secretary' || role === 'vice-principal';

/** The title shown on the executive panel: the person's own designation, e.g. "Vice Principal". */
export const executiveTitle = (user?: { role?: string; designation?: string } | null): string => {
  if (user?.role === 'secretary') return 'Secretary';
  const title = user?.designation?.trim();
  if (!title) return 'Principal';
  // records often hold titles in capitals
  return title === title.toUpperCase() ? title.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : title;
};
