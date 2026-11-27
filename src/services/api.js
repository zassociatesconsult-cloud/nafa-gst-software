let activeCompanyId = '';

export function setApiCompanyId(id) {
  activeCompanyId = id || '';
}

async function request(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(activeCompanyId ? { 'X-Company-Id': activeCompanyId } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  auth: {
    me: () => request('/api/auth/me'),
    login: (body) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
    register: (body) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
  },
  companies: {
    list: () => request('/api/companies'),
    create: (body) => request('/api/companies', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, body) => request(`/api/companies/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  },
  dashboard: {
    summary: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
      return request(`/api/dashboard/summary${qs ? `?${qs}` : ''}`);
    },
    gstr1: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
      return request(`/api/dashboard/gstr1${qs ? `?${qs}` : ''}`);
    },
  },
  invoices: {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
      return request(`/api/invoices${qs ? `?${qs}` : ''}`);
    },
    get: (id) => request(`/api/invoices/${id}`),
    nextNumber: (type, date) => request(`/api/invoices/next-number?type=${encodeURIComponent(type)}&date=${encodeURIComponent(date)}`),
    create: (body) => request('/api/invoices', { method: 'POST', body: JSON.stringify(body) }),
    setStatus: (id, status) => request(`/api/invoices/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
    remove: (id) => request(`/api/invoices/${id}`, { method: 'DELETE' }),
  },
  clients: {
    list: (q = '') => request(`/api/clients${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    create: (body) => request('/api/clients', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, body) => request(`/api/clients/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    remove: (id) => request(`/api/clients/${id}`, { method: 'DELETE' }),
  },
  products: {
    list: (q = '') => request(`/api/products${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    create: (body) => request('/api/products', { method: 'POST', body: JSON.stringify(body) }),
    update: (id, body) => request(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    remove: (id) => request(`/api/products/${id}`, { method: 'DELETE' }),
  },
  purchases: {
    list: () => request('/api/purchases'),
    create: (body) => request('/api/purchases', { method: 'POST', body: JSON.stringify(body) }),
    remove: (id) => request(`/api/purchases/${id}`, { method: 'DELETE' }),
  },
  expenses: {
    list: () => request('/api/expenses'),
    create: (body) => request('/api/expenses', { method: 'POST', body: JSON.stringify(body) }),
    remove: (id) => request(`/api/expenses/${id}`, { method: 'DELETE' }),
  },
  receipts: {
    list: () => request('/api/receipts'),
    create: (body) => request('/api/receipts', { method: 'POST', body: JSON.stringify(body) }),
    remove: (id) => request(`/api/receipts/${id}`, { method: 'DELETE' }),
  },
  ai: {
    status: () => request('/api/ai/status'),
    chat: (message) => request('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message }) }),
    scanBill: (body) => request('/api/ai/scan-bill', { method: 'POST', body: JSON.stringify(body) }),
    draftInvoice: (prompt) => request('/api/ai/draft-invoice', { method: 'POST', body: JSON.stringify({ prompt }) }),
    gstAudit: () => request('/api/ai/gst-audit', { method: 'POST', body: JSON.stringify({}) }),
  },
};
