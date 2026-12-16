// Principal / Vice Principal: switch between their office panel and their own staff panel.
const OFFICE = 'ns_erp_office';

export const inTeachingView = () => !!localStorage.getItem(OFFICE);

export async function enterTeachingView(to = '/faculty'): Promise<string | null> {
  const token = localStorage.getItem('authToken');
  const res = await fetch('/api/v1/auth/teaching-view', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) return json.error || 'Could not open My Teaching';
  localStorage.setItem(OFFICE, JSON.stringify({ token, user: localStorage.getItem('ns_erp_user'), path: location.pathname }));
  localStorage.setItem('authToken', json.token);
  localStorage.setItem('ns_erp_user', JSON.stringify({ ...json.user, token: json.token }));
  location.assign(to);
  return null;
}

export function exitTeachingView() {
  const office = JSON.parse(localStorage.getItem(OFFICE) || 'null');
  localStorage.removeItem(OFFICE);
  if (!office) return;
  localStorage.setItem('authToken', office.token);
  localStorage.setItem('ns_erp_user', office.user);
  location.assign(office.path || '/');
}
