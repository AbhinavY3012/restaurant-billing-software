const RAW_API_BASE = (import.meta as any).env?.VITE_BILLING_API_URL || '';
const API_BASE = String(RAW_API_BASE).trim().replace(/\/+$/, '');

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

  const rawText = await res.text();
  let parsed: any = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const msg =
      typeof parsed?.error === 'string'
        ? parsed.error
        : parsed?.error
          ? JSON.stringify(parsed.error)
          : res.status >= 500
            ? `Server error (${res.status}). Make sure the backend server is running.`
            : !API_BASE && res.status === 404
              ? 'Backend API URL not configured. Set VITE_BILLING_API_URL in Render Environment Variables and redeploy.'
              : `Request failed (${res.status})`;
    throw new Error(msg);
  }

  if (!parsed) {
    throw new Error(
      !API_BASE
        ? 'Backend API URL not configured. Set VITE_BILLING_API_URL in Render Environment Variables and redeploy.'
        : 'Server returned an empty or invalid response. Check that VITE_BILLING_API_URL points to your Backend Web Service.'
    );
  }

  return parsed as T;
}
