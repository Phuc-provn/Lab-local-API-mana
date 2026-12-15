export type UserRole = 'admin' | 'manager' | 'member';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type BudgetResetPeriod = 'none' | 'daily' | 'weekly' | 'monthly';
export type ProvisioningMode = 'gateway' | 'openrouter';
export type ProviderType = 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'custom';

export interface ApiServiceSummary {
  id: string;
  slug: string;
  name: string;
  category: string;
  provider_type: ProviderType;
  provisioning_mode: ProvisioningMode;
  endpoint_prefix: string;
  is_active: boolean;
}

export interface ApiService extends ApiServiceSummary {
  description: string | null;
  gateway_path: string;
  has_upstream: boolean;
  upstream_url: string | null;
  upstream_auth_header: string | null;
  upstream_auth_prefix: string | null;
  has_upstream_secret: boolean;
  timeout_seconds: number;
  created_at: string;
  key_count: number;
}

export interface UpstreamProbeResult {
  reachable: boolean;
  status_code: number | null;
  latency_ms: number;
  detail: string;
}

export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
}

export interface User extends UserSummary {
  google_id: string;
  is_active: boolean;
  has_approval_pin: boolean;
  pin_locked_until: string | null;
  created_at: string;
  owned_key_count: number;
}

export interface AuthConfig {
  google_client_id: string;
  allowed_domains: string[];
  dev_auth_enabled: boolean;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  owner_id: string;
  created_by: string | null;
  managed_by: string | null;
  provisioning_mode: ProvisioningMode;
  external_provider: string | null;
  budget_limit_usd: number | null;
  spent_usd: number;
  remaining_usd: number | null;
  budget_reset_period: BudgetResetPeriod;
  rate_limit_rpm: number;
  is_active: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
  owner: UserSummary;
  creator: UserSummary | null;
  manager: UserSummary | null;
  services: ApiServiceSummary[];
  is_expired: boolean;
  is_budget_exceeded: boolean;
}

export interface ApiKeyCreatedResponse {
  api_key: ApiKey;
  raw_key: string;
}

export interface ApiKeyRequest {
  id: string;
  requester_id: string;
  project_name: string;
  purpose: string;
  requested_expiry_days: number | null;
  requested_budget_usd: number | null;
  budget_reset_period: BudgetResetPeriod;
  provisioning_mode: ProvisioningMode;
  status: RequestStatus;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
  requester: UserSummary;
  reviewer: UserSummary | null;
  services: ApiServiceSummary[];
}

export interface ApiKeyRequestApprovedResponse {
  request: ApiKeyRequest;
  api_key: ApiKey;
  raw_key: string;
}

export interface SecurityPolicy {
  require_approval_pin: boolean;
  lab_monthly_budget_cap_usd: number | null;
  max_manager_approval_usd: number;
  default_rate_limit_rpm: number;
  block_private_upstreams: boolean;
  budget_presets: number[];
  has_openrouter_key: boolean;
  monthly_spend_usd: number;
  updated_at: string;
}

export interface OpenRouterCredits {
  configured: boolean;
  total_credits_usd: number;
  total_usage_usd: number;
  remaining_usd: number;
}

export interface OpenRouterSyncResult {
  synced_keys: number;
  total_openrouter_spend_usd: number;
}

export interface SecurityAuditLog {
  id: number;
  actor_email: string | null;
  action: string;
  severity: 'info' | 'warning' | 'critical';
  target_type: string | null;
  target_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown> | null;
  entry_hash: string;
  created_at: string;
}

export interface PaginatedAuditLogs {
  items: SecurityAuditLog[];
  total: number;
  limit: number;
  offset: number;
}

export interface AuditChainVerify {
  intact: boolean;
  total_records: number;
  first_corrupted_id: number | null;
}

export interface BillingAlert {
  service_slug: string;
  service_name: string;
  provider_type: string;
  billing_url: string | null;
  upstream_status: number;
  error_summary: string;
  occurrences: number;
  last_seen_at: string;
}

export interface ApiUsageLog {
  id: number;
  api_key_id: string;
  api_key_name: string;
  api_key_prefix: string;
  owner_name: string;
  endpoint: string;
  method: string;
  status_code: number;
  ip_address: string | null;
  response_time_ms: number;
  service_slug: string | null;
  model_name: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  timestamp: string;
}

export interface PaginatedUsageLogs {
  items: ApiUsageLog[];
  total: number;
  limit: number;
  offset: number;
}

export interface DashboardKPIs {
  total_active_keys: number;
  total_keys: number;
  total_requests_today: number;
  avg_response_time_ms: number;
  pending_requests: number;
  error_rate_percent: number;
  total_spend_month_usd: number;
  lab_monthly_budget_cap_usd: number | null;
  total_tokens_period: number;
}

export interface DailyUsagePoint {
  date: string;
  requests: number;
  errors: number;
  avg_response_time_ms: number;
  cost_usd: number;
}

export interface TopKeyStat {
  api_key_id: string;
  key_name: string;
  key_prefix: string;
  owner_name: string;
  owner_email: string;
  request_count: number;
  avg_response_time_ms: number;
  spent_usd: number;
}

export interface TopMemberStat {
  user_id: string;
  full_name: string;
  email: string;
  key_count: number;
  request_count: number;
  spent_usd: number;
}

export interface AnalyticsOverview {
  range_days: number;
  kpis: DashboardKPIs;
  requests_over_time: DailyUsagePoint[];
  top_keys: TopKeyStat[];
  top_members: TopMemberStat[];
}
