export function abbreviate(name?: string): string;
export function cellName(entry: { code?: string; name?: string }, typed?: Record<string, string>): string;
export function loadShortNames(): Promise<Record<string, string>>;
