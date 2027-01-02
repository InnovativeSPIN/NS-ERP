import { hashApi } from '@/lib/apiHash';

/** A POST that reports how much of the file has been sent, which fetch cannot. */
export const uploadRequest = <T = any>(url: string, body: FormData | object, onProgress: (percent: number) => void) => new Promise<T>((resolve, reject) => {
  const form = body instanceof FormData;
  const x = new XMLHttpRequest();
  x.open('POST', hashApi(url));
  const token = localStorage.getItem('authToken');
  if (token) x.setRequestHeader('Authorization', `Bearer ${token}`);
  if (!form) x.setRequestHeader('Content-Type', 'application/json');
  x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
  x.onload = () => {
    let json: any = {};
    try { json = JSON.parse(x.responseText); } catch { /* not a reply of ours: reported below */ }
    if (x.status >= 200 && x.status < 300) resolve(json);
    else reject(new Error(json.error || json.message || 'Something went wrong. Try again.'));
  };
  x.onerror = () => reject(new Error('No connection. Check the network and try again.'));
  x.send(form ? body : JSON.stringify(body));
});
