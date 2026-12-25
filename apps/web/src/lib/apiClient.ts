const API_BASE = (import.meta as any).env?.VITE_BILLING_API_URL || '';

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error ? JSON.stringify(errBody.error) : `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function getWsUrl(token: string): string {
  const custom = (import.meta as any).env?.VITE_BILLING_WS_URL;
  if (custom) return `${custom}?token=${encodeURIComponent(token)}`;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/billing?token=${encodeURIComponent(token)}`;
}
