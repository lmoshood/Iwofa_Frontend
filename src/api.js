const BASE = import.meta.env.VITE_API_BASE || '';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { detail: text };
  }
  if (!res.ok) {
    throw new Error(body?.detail || `Request failed (${res.status})`);
  }
  return body;
}

export const api = {
  meta: () => request('/meta'),
  health: () => request('/health'),
  history: () => request('/history'),

  predict: (payload) =>
    request('/predict', { method: 'POST', body: JSON.stringify(payload) }),

  scenario: (payload) =>
    request('/scenario', { method: 'POST', body: JSON.stringify(payload) }),

  stakeholder: (payload) =>
    request('/stakeholder', { method: 'POST', body: JSON.stringify(payload) }),
};

// --- admin: every call carries the bearer token -----------------------------
export function adminApi(token) {
  const auth = { Authorization: `Bearer ${token}` };

  return {
    listDatasets: () => request('/admin/datasets', { headers: auth }),
    listRuns: () => request('/admin/runs', { headers: auth }),
    getRun: (id) => request(`/admin/runs/${id}`, { headers: auth }),

    startRun: (datasetId, fast) =>
      request('/admin/runs', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ dataset_id: datasetId, fast }),
      }),

    promote: (id) =>
      request(`/admin/runs/${id}/promote`, { method: 'POST', headers: auth }),

    // multipart: do not set Content-Type, the browser adds the boundary
    upload: async (file, notes) => {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('notes', notes || '');
      const res = await fetch(`${BASE}/api/admin/datasets`, {
        method: 'POST',
        headers: auth,
        body: fd,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.detail || `Upload failed (${res.status})`);
      return body;
    },
  };
}
