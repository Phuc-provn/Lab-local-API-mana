export type UserRole = 'admin' | 'manager' | 'member';
export type RequestStatus = 'pending' | 'approved' | 'rejected';

export interface ApiServiceSummary {
  id: string;
  slug: string;
  name: string;
  category: string;
  endpoint_prefix: string;
  is_active: boolean;
}

export interface ApiService extends ApiServiceSummary {
  description: string | null;
  created_at: string;
  key_count: number;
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
  is_active: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
  owner: UserSummary;
  creator: UserSummary | null;
  manager: UserSummary | null;
  services: ApiServiceSummary[];
  is_expired: boolean;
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
}

export interface DailyUsagePoint {
  date: string;
  requests: number;
  errors: number;
  avg_response_time_ms: number;
}

export interface TopKeyStat {
  api_key_id: string;
  key_name: string;
  key_prefix: string;
  owner_name: string;
  owner_email: string;
  request_count: number;
  avg_response_time_ms: number;
}

export interface TopMemberStat {
  user_id: string;
  full_name: string;
  email: string;
  key_count: number;
  request_count: number;
}

export interface AnalyticsOverview {
  range_days: number;
  kpis: DashboardKPIs;
  requests_over_time: DailyUsagePoint[];
  top_keys: TopKeyStat[];
  top_members: TopMemberStat[];
}
