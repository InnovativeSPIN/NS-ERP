// Tells the server a report file was built here, so Audit & Reports can count it. Never blocks the download.
export const recordDownload = (name: string) => {
  fetch('/api/v1/executive/report-downloads', {
    method: 'POST',
    headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }).catch(() => {});
};
