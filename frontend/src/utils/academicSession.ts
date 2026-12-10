// Academic year starts in June: Jun–Nov is the odd semester, Dec–May the even one
export const academicSession = (date = new Date()) => {
  const month = date.getMonth();
  const start = month >= 5 ? date.getFullYear() : date.getFullYear() - 1;
  const year = `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
  const term = month >= 5 && month <= 10 ? 'Odd' : 'Even';
  return { year, term, label: `${year} (${term})`, fullYear: `${start}-${start + 1}` };
};
