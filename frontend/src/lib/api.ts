import type {
  AnalyticsOverview,
  ApiKey,
  ApiKeyCreatedResponse,
  ApiKeyRequest,
  ApiKeyRequestApprovedResponse,
  ApiService,
  AuditChainVerify,
  AuthConfig,
  AuthTokenResponse,
  BillingAlert,
  BudgetResetPeriod,
  OpenRouterCredits,
  OpenRouterSyncResult,
  PaginatedAuditLogs,
  PaginatedUsageLogs,
  ProviderType,
  ProvisioningMode,
  RequestStatus,
  SecurityPolicy,
  UpstreamProbeResult,
  User,
  UserRole,
} from '../types/api';

const TOKEN_STORAGE_KEY = 'labkey_jwt_token';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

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

  const response = await fetch(buildApiUrl(path), { ...options, headers });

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

export const securityApi = {
  getPolicy: () => request<SecurityPolicy>('/api/v1/security/policy'),
  updatePolicy: (body: {
    require_approval_pin?: boolean;
    lab_monthly_budget_cap_usd?: number | null;
    clear_monthly_cap?: boolean;
    max_manager_approval_usd?: number;
    default_rate_limit_rpm?: number;
    block_private_upstreams?: boolean;
    budget_presets?: number[];
    openrouter_provisioning_key?: string;
    clear_openrouter_key?: boolean;
    approval_pin?: string;
  }) =>
    request<SecurityPolicy>('/api/v1/security/policy', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  setPin: (body: { current_pin?: string; new_pin: string }) =>
    request<{ status: string; message: string }>('/api/v1/security/pin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getOpenRouterCredits: () => request<OpenRouterCredits>('/api/v1/security/openrouter/credits'),
  syncAllOpenRouter: () =>
    request<OpenRouterSyncResult>('/api/v1/security/openrouter/sync', { method: 'POST' }),
  listAuditLogs: (filters?: {
    severity?: 'info' | 'warning' | 'critical' | '';
    action?: string;
    limit?: number;
    offset?: number;
  }) =>
    request<PaginatedAuditLogs>(
      `/api/v1/security/audit${buildQuery({
        severity: filters?.severity || undefined,
        action: filters?.action,
        limit: filters?.limit ?? 40,
        offset: filters?.offset ?? 0,
      })}`
    ),
  verifyAuditChain: () => request<AuditChainVerify>('/api/v1/security/audit/verify'),
  listBillingAlerts: () => request<BillingAlert[]>('/api/v1/security/billing-alerts'),
  acknowledgeBillingAlert: (serviceSlug: string) =>
    request<{ status: string; service_slug: string }>(
      `/api/v1/security/billing-alerts/${encodeURIComponent(serviceSlug)}/acknowledge`,
      { method: 'POST' }
    ),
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
    provider_type?: ProviderType;
    provisioning_mode?: ProvisioningMode;
    endpoint_prefix: string;
    description?: string;
    upstream_url?: string;
    upstream_auth_header?: string;
    upstream_auth_prefix?: string;
    upstream_auth_secret?: string;
    timeout_seconds?: number;
    approval_pin?: string;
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
      provider_type?: ProviderType;
      provisioning_mode?: ProvisioningMode;
      endpoint_prefix?: string;
      description?: string;
      is_active?: boolean;
      upstream_url?: string;
      clear_upstream_url?: boolean;
      upstream_auth_header?: string;
      upstream_auth_prefix?: string;
      upstream_auth_secret?: string;
      clear_upstream_secret?: boolean;
      timeout_seconds?: number;
      approval_pin?: string;
    }
  ) =>
    request<ApiService>(`/api/v1/services/${serviceId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  probe: (serviceId: string) =>
    request<UpstreamProbeResult>(`/api/v1/services/${serviceId}/probe`, {
      method: 'POST',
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
    provisioning_mode?: ProvisioningMode;
    budget_limit_usd?: number | null;
    budget_reset_period?: BudgetResetPeriod;
    rate_limit_rpm?: number;
    approval_pin?: string;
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
      rate_limit_rpm?: number;
    }
  ) =>
    request<ApiKey>(`/api/v1/keys/${keyId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  topup: (
    keyId: string,
    body: {
      add_usd?: number;
      new_limit_usd?: number;
      budget_reset_period?: BudgetResetPeriod;
      note?: string;
      approval_pin?: string;
    }
  ) =>
    request<ApiKey>(`/api/v1/keys/${keyId}/topup`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  syncOpenRouter: (keyId: string) =>
    request<ApiKey>(`/api/v1/keys/${keyId}/sync`, {
      method: 'POST',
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
    requested_budget_usd?: number | null;
    budget_reset_period?: BudgetResetPeriod;
    provisioning_mode?: ProvisioningMode;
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
      provisioning_mode?: ProvisioningMode;
      budget_limit_usd?: number | null;
      no_budget_limit?: boolean;
      budget_reset_period?: BudgetResetPeriod;
      rate_limit_rpm?: number;
      approval_pin?: string;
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
    const res = await fetch(buildApiUrl(endpoint), init);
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
