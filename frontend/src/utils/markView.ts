/** A saved regulation mark sheet as the server describes it (exam cell and student views). */
export interface MarkView {
  regulation: string;
  sheetLabel: string;
  columns: { label: string; outOf: number; value: number | null }[];
  total: number | null;
}

export const markText = (view: MarkView) =>
  view.columns.map((c) => `${c.label}: ${c.value ?? '—'} / ${Math.round(c.outOf)}`).join(' · ');
