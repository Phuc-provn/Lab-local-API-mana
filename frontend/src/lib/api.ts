import type {
  AnalyticsOverview,
  ApiKey,
  ApiKeyCreatedResponse,
  ApiKeyRequest,
  ApiKeyRequestApprovedResponse,
  ApiService,
  AuthConfig,
  AuthTokenResponse,
  PaginatedUsageLogs,
  RequestStatus,
  User,
  UserRole,
} from '../types/api';

const TOKEN_STORAGE_KEY = 'labkey_jwt_token';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  authenticated = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (authenticated) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(path, { ...options, headers });

  if (response.status === 401 && authenticated && unauthorizedHandler) {
    unauthorizedHandler();
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = text ? { detail: text } : null;
  }

  if (!response.ok) {
    const detail =
      typeof data === 'object' && data !== null && 'detail' in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed with status ${response.status}`;
    throw new ApiError(response.status, detail);
  }

  return data as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const authApi = {
  getConfig: () => request<AuthConfig>('/auth/config', {}, false),
  googleLogin: (credential: string) =>
    request<AuthTokenResponse>(
      '/auth/google',
      { method: 'POST', body: JSON.stringify({ credential }) },
      false
    ),
  devLogin: (role: UserRole) =>
    request<AuthTokenResponse>(
      '/auth/dev-login',
      { method: 'POST', body: JSON.stringify({ role }) },
      false
    ),
  me: () => request<User>('/auth/me'),
};

export const usersApi = {
  list: () => request<User[]>('/api/v1/users'),
  update: (userId: string, body: { role?: UserRole; is_active?: boolean }) =>
    request<User>(`/api/v1/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};

export const servicesApi = {
  list: (includeInactive = false) =>
    request<ApiService[]>(
      `/api/v1/services${buildQuery({ include_inactive: includeInactive ? 'true' : undefined })}`
    ),
  create: (body: {
    name: string;
    slug: string;
    category: string;
    endpoint_prefix: string;
    description?: string;
  }) =>
    request<ApiService>('/api/v1/services', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    serviceId: string,
    body: {
      name?: string;
      category?: string;
      endpoint_prefix?: string;
      description?: string;
      is_active?: boolean;
    }
  ) =>
    request<ApiService>(`/api/v1/services/${serviceId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  remove: (serviceId: string) =>
    request<void>(`/api/v1/services/${serviceId}`, {
      method: 'DELETE',
    }),
};

export const keysApi = {
  list: (filters?: {
    search?: string;
    status?: 'active' | 'disabled' | 'expired' | '';
    owner_id?: string;
    managed_by?: string;
  }) =>
    request<ApiKey[]>(
      `/api/v1/keys${buildQuery({
        search: filters?.search,
        status: filters?.status || undefined,
        owner_id: filters?.owner_id,
        managed_by: filters?.managed_by,
      })}`
    ),
  create: (body: {
    name: string;
    owner_id: string;
    managed_by?: string | null;
    expires_in_days?: number | null;
    service_ids?: string[];
  }) =>
    request<ApiKeyCreatedResponse>('/api/v1/keys', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    keyId: string,
    body: {
      name?: string;
      is_active?: boolean;
      managed_by?: string;
      expires_at?: string | null;
      clear_expiry?: boolean;
      service_ids?: string[];
    }
  ) =>
    request<ApiKey>(`/api/v1/keys/${keyId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  revoke: (keyId: string) =>
    request<void>(`/api/v1/keys/${keyId}`, {
      method: 'DELETE',
    }),
};

export const requestsApi = {
  list: (filters?: { status?: RequestStatus | ''; mine_only?: boolean }) =>
    request<ApiKeyRequest[]>(
      `/api/v1/requests${buildQuery({
        status: filters?.status || undefined,
        mine_only: filters?.mine_only ? 'true' : undefined,
      })}`
    ),
  create: (body: {
    project_name: string;
    purpose: string;
    requested_expiry_days: number | null;
    service_ids?: string[];
  }) =>
    request<ApiKeyRequest>('/api/v1/requests', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  approve: (
    requestId: string,
    body: {
      key_name?: string;
      expiry_days?: number | null;
      no_expiry?: boolean;
      managed_by?: string;
      review_note?: string;
      service_ids?: string[];
    }
  ) =>
    request<ApiKeyRequestApprovedResponse>(`/api/v1/requests/${requestId}/approve`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  reject: (requestId: string, review_note: string) =>
    request<ApiKeyRequest>(`/api/v1/requests/${requestId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ review_note }),
    }),
};

export const logsApi = {
  list: (filters?: {
    api_key_id?: string;
    method?: string;
    status_group?: '2xx' | '4xx' | '5xx' | '';
    endpoint?: string;
    limit?: number;
    offset?: number;
  }) =>
    request<PaginatedUsageLogs>(
      `/api/v1/logs${buildQuery({
        api_key_id: filters?.api_key_id,
        method: filters?.method,
        status_group: filters?.status_group || undefined,
        endpoint: filters?.endpoint,
        limit: filters?.limit ?? 50,
        offset: filters?.offset ?? 0,
      })}`
    ),
};

export const analyticsApi = {
  overview: (days = 14) =>
    request<AnalyticsOverview>(`/api/v1/analytics/overview${buildQuery({ days })}`),
};

export interface LabTestResult {
  status: number;
  ok: boolean;
  elapsedMs: number;
  data: unknown;
}

export const labApi = {
  testKey: async (
    rawKey: string,
    endpoint: string,
    method: 'GET' | 'POST' = 'GET',
    payload?: Record<string, unknown>
  ): Promise<LabTestResult> => {
    const start = performance.now();
    const headers: Record<string, string> = {
      'X-API-Key': rawKey.trim(),
    };
    const init: RequestInit = { method, headers };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(payload ?? { ping: 'hello-lab', timestamp: new Date().toISOString() });
    }
    const res = await fetch(endpoint, init);
    const elapsedMs = Math.round((performance.now() - start) * 10) / 10;
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = await res.text();
    }
    return {
      status: res.status,
      ok: res.ok,
      elapsedMs,
      data,
    };
  },
};
