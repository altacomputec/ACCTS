PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'platform',
  country TEXT NOT NULL DEFAULT 'United States',
  currency TEXT NOT NULL DEFAULT 'USD',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK(scope IN ('internal', 'customer')),
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  organization_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('Enterprise', 'SME', 'Developer', 'Institutional')),
  industry TEXT NOT NULL,
  country TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  account_manager TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'onboarding', 'at_risk', 'suspended', 'churned')),
  currency TEXT NOT NULL DEFAULT 'USD',
  tax_rate_pct REAL NOT NULL DEFAULT 0.0,
  contract_value_usd REAL NOT NULL DEFAULT 0.0,
  cac_usd REAL NOT NULL DEFAULT 1800.0,
  product_adoption_pct REAL NOT NULL DEFAULT 72.0,
  csat_score REAL NOT NULL DEFAULT 4.4,
  health_score REAL NOT NULL DEFAULT 80.0,
  churn_risk_level TEXT NOT NULL DEFAULT 'Low risk' CHECK(churn_risk_level IN ('Healthy', 'Low risk', 'Medium risk', 'High risk', 'Critical risk')),
  churn_probability REAL NOT NULL DEFAULT 0.08,
  is_demo INTEGER NOT NULL DEFAULT 1,
  registered_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status);
CREATE INDEX IF NOT EXISTS idx_customers_category ON customers(category);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES customers(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role_id TEXT NOT NULL REFERENCES roles(id),
  password_hash TEXT NOT NULL,
  mfa_enabled INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_customer ON users(customer_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  adapter_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'operational' CHECK(status IN ('operational', 'degraded', 'maintenance')),
  region TEXT NOT NULL DEFAULT 'global',
  sla_uptime_pct REAL NOT NULL DEFAULT 99.95,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_models (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  service_category TEXT NOT NULL,
  context_window INTEGER NOT NULL DEFAULT 128000,
  wholesale_input_per_1m REAL NOT NULL,
  wholesale_output_per_1m REAL NOT NULL,
  wholesale_cached_per_1m REAL NOT NULL DEFAULT 0.0,
  retail_input_per_1m REAL NOT NULL,
  retail_output_per_1m REAL NOT NULL,
  retail_cached_per_1m REAL NOT NULL DEFAULT 0.0,
  unit_type TEXT NOT NULL DEFAULT 'tokens',
  avg_latency_ms INTEGER NOT NULL DEFAULT 420,
  availability_pct REAL NOT NULL DEFAULT 99.96,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'beta', 'deprecated')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  billing_model TEXT NOT NULL CHECK(billing_model IN ('pay_as_you_go', 'monthly_subscription', 'annual_subscription', 'prepaid_bundle', 'reserved_capacity', 'gpu_hour', 'dedicated_infra', 'enterprise_contract')),
  monthly_fee_usd REAL NOT NULL DEFAULT 0.0,
  included_tokens INTEGER NOT NULL DEFAULT 0,
  included_gpu_hours REAL NOT NULL DEFAULT 0.0,
  overage_multiplier REAL NOT NULL DEFAULT 1.0,
  discount_pct REAL NOT NULL DEFAULT 0.0,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS pricing_versions (
  id TEXT PRIMARY KEY,
  model_id TEXT REFERENCES ai_models(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  customer_category TEXT NOT NULL DEFAULT 'All',
  strategy TEXT NOT NULL,
  retail_input_per_1m REAL NOT NULL,
  retail_output_per_1m REAL NOT NULL,
  min_margin_pct REAL NOT NULL DEFAULT 25.0,
  status TEXT NOT NULL CHECK(status IN ('draft', 'pending_approval', 'published', 'superseded', 'rolled_back')),
  effective_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  approved_by TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pricing_recommendations (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES ai_models(id) ON DELETE CASCADE,
  current_input_per_1m REAL NOT NULL,
  current_output_per_1m REAL NOT NULL,
  recommended_input_per_1m REAL NOT NULL,
  recommended_output_per_1m REAL NOT NULL,
  est_revenue_impact_usd REAL NOT NULL,
  est_margin_impact_pct REAL NOT NULL,
  expected_customer_response TEXT NOT NULL,
  rationale TEXT NOT NULL,
  risk_assessment TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK(status IN ('draft', 'pending_approval', 'approved', 'rejected', 'rolled_back')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_by TEXT,
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('monthly', 'annual', 'payg', 'custom')),
  monthly_recurring_usd REAL NOT NULL,
  committed_tokens INTEGER NOT NULL DEFAULT 0,
  committed_gpu_hours REAL NOT NULL DEFAULT 0.0,
  status TEXT NOT NULL CHECK(status IN ('active', 'past_due', 'cancelled', 'trial')),
  started_at TEXT NOT NULL,
  renews_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_customer ON subscriptions(customer_id);

CREATE TABLE IF NOT EXISTS contracts (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  contract_code TEXT NOT NULL UNIQUE,
  annual_commitment_usd REAL NOT NULL,
  discount_pct REAL NOT NULL DEFAULT 0.0,
  min_margin_floor_pct REAL NOT NULL DEFAULT 22.0,
  price_lock_until TEXT NOT NULL,
  sla_tier TEXT NOT NULL DEFAULT '99.95%',
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  allowed_models_json TEXT NOT NULL DEFAULT '["*"]',
  ip_allowlist_json TEXT NOT NULL DEFAULT '[]',
  rpm_limit INTEGER NOT NULL DEFAULT 600,
  tpm_limit INTEGER NOT NULL DEFAULT 500000,
  monthly_token_quota INTEGER NOT NULL DEFAULT 50000000,
  monthly_spend_limit_usd REAL NOT NULL DEFAULT 5000.0,
  alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'throttled', 'suspended', 'revoked')),
  expires_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_api_keys_customer ON api_keys(customer_id);

CREATE TABLE IF NOT EXISTS api_usage_events (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  api_key_id TEXT REFERENCES api_keys(id) ON DELETE SET NULL,
  model_id TEXT NOT NULL REFERENCES ai_models(id),
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  image_units INTEGER NOT NULL DEFAULT 0,
  audio_seconds INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 350,
  status_code INTEGER NOT NULL DEFAULT 200,
  source_ip TEXT NOT NULL DEFAULT '198.51.100.10',
  country_code TEXT NOT NULL DEFAULT 'US',
  wholesale_cost_usd REAL NOT NULL,
  billed_amount_usd REAL NOT NULL,
  margin_usd REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_usage_customer_date ON api_usage_events(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_model_date ON api_usage_events(model_id, created_at);

CREATE TABLE IF NOT EXISTS gpu_resources (
  id TEXT PRIMARY KEY,
  cloud_provider TEXT NOT NULL,
  infra_account TEXT NOT NULL,
  environment_type TEXT NOT NULL CHECK(environment_type IN ('Public Cloud', 'Private Cloud', 'On-Premises', 'Hybrid Cloud', 'Dedicated GPU')),
  region TEXT NOT NULL,
  gpu_type TEXT NOT NULL,
  gpu_quantity INTEGER NOT NULL,
  available_gpus INTEGER NOT NULL,
  gpu_utilization_pct REAL NOT NULL,
  memory_utilization_pct REAL NOT NULL,
  cpu_utilization_pct REAL NOT NULL,
  ram_utilization_pct REAL NOT NULL,
  storage_utilization_pct REAL NOT NULL,
  network_bandwidth_gbps REAL NOT NULL,
  compute_hours_30d REAL NOT NULL,
  inference_throughput_tps REAL NOT NULL,
  deployed_models_json TEXT NOT NULL,
  commitment_type TEXT NOT NULL,
  hourly_cost_usd REAL NOT NULL,
  hourly_retail_usd REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'healthy' CHECK(status IN ('healthy', 'high_load', 'saturated', 'maintenance'))
);

CREATE TABLE IF NOT EXISTS compute_consumption_records (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  gpu_resource_id TEXT NOT NULL REFERENCES gpu_resources(id),
  compute_hours REAL NOT NULL,
  wholesale_cost_usd REAL NOT NULL,
  billed_amount_usd REAL NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customer_wallets (
  customer_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
  prepaid_balance_usd REAL NOT NULL DEFAULT 0.0,
  reserved_credits_usd REAL NOT NULL DEFAULT 0.0,
  credit_limit_usd REAL NOT NULL DEFAULT 10000.0,
  auto_topup_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK(tx_type IN ('purchase', 'usage_deduction', 'refund', 'adjustment', 'promo_credit')),
  amount_usd REAL NOT NULL,
  balance_after_usd REAL NOT NULL,
  reference_id TEXT,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  billing_period_start TEXT NOT NULL,
  billing_period_end TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  subtotal_usd REAL NOT NULL,
  discount_usd REAL NOT NULL DEFAULT 0.0,
  tax_usd REAL NOT NULL DEFAULT 0.0,
  credits_applied_usd REAL NOT NULL DEFAULT 0.0,
  total_usd REAL NOT NULL,
  amount_paid_usd REAL NOT NULL DEFAULT 0.0,
  status TEXT NOT NULL CHECK(status IN ('draft', 'issued', 'paid', 'overdue', 'void', 'refunded')),
  due_at TEXT NOT NULL,
  issued_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);

CREATE TABLE IF NOT EXISTS invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity REAL NOT NULL,
  unit_price_usd REAL NOT NULL,
  amount_usd REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  amount_usd REAL NOT NULL,
  method TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('succeeded', 'failed', 'refunded', 'pending')),
  reference_code TEXT NOT NULL,
  paid_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forecasts (
  id TEXT PRIMARY KEY,
  dimension_type TEXT NOT NULL,
  dimension_key TEXT NOT NULL,
  horizon TEXT NOT NULL CHECK(horizon IN ('24h', '7d', '30d', '90d', '12m')),
  algorithm TEXT NOT NULL,
  forecast_date TEXT NOT NULL,
  predicted_tokens REAL NOT NULL,
  lower_bound_tokens REAL NOT NULL,
  upper_bound_tokens REAL NOT NULL,
  predicted_revenue_usd REAL NOT NULL,
  predicted_cost_usd REAL NOT NULL,
  predicted_gpu_hours REAL NOT NULL,
  confidence_pct REAL NOT NULL,
  model_version TEXT NOT NULL,
  data_freshness TEXT NOT NULL,
  influencing_variables_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS capacity_recommendations (
  id TEXT PRIMARY KEY,
  action_type TEXT NOT NULL,
  target_resource TEXT NOT NULL,
  priority TEXT NOT NULL CHECK(priority IN ('high', 'medium', 'low')),
  estimated_impact_usd REAL NOT NULL,
  explanation TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'dismissed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS churn_predictions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  risk_level TEXT NOT NULL CHECK(risk_level IN ('Healthy', 'Low risk', 'Medium risk', 'High risk', 'Critical risk')),
  churn_probability REAL NOT NULL,
  predicted_window_days INTEGER NOT NULL,
  revenue_at_risk_usd REAL NOT NULL,
  risk_factors_json TEXT NOT NULL,
  recommended_intervention TEXT NOT NULL,
  retention_draft_email TEXT,
  retention_status TEXT NOT NULL DEFAULT 'open' CHECK(retention_status IN ('open', 'pending_approval', 'approved', 'executed', 'dismissed')),
  computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fraud_alerts (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  api_key_id TEXT REFERENCES api_keys(id) ON DELETE SET NULL,
  model_id TEXT REFERENCES ai_models(id),
  scenario TEXT NOT NULL,
  risk_score INTEGER NOT NULL CHECK(risk_score BETWEEN 0 AND 100),
  severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),
  confidence_pct INTEGER NOT NULL,
  source_ip TEXT NOT NULL,
  estimated_exposure_usd REAL NOT NULL,
  recommended_action TEXT NOT NULL,
  applied_action TEXT,
  llm_explanation TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'investigating', 'mitigated', 'rolled_back', 'dismissed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS risk_policies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rule_type TEXT NOT NULL,
  threshold_value REAL NOT NULL,
  auto_response TEXT NOT NULL,
  requires_approval INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL CHECK(status IN ('open', 'in_progress', 'resolved', 'escalated')),
  description TEXT NOT NULL,
  assigned_to TEXT,
  csat_rating INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS knowledge_documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'internal')),
  content TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_agent_sessions (
  id TEXT PRIMARY KEY,
  agent_type TEXT NOT NULL CHECK(agent_type IN ('commercial_ops', 'customer_support', 'retention', 'fraud_investigation')),
  user_id TEXT NOT NULL,
  customer_id TEXT,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_agent_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES ai_agent_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  sources_json TEXT,
  confidence_pct INTEGER,
  feedback TEXT CHECK(feedback IN ('helpful', 'unhelpful')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS approval_workflows (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK(entity_type IN ('pricing_recommendation', 'retention_offer', 'fraud_response', 'capacity_purchase')),
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  required_role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'rolled_back')),
  reviewed_by TEXT,
  review_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  customer_id TEXT,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK(severity IN ('info', 'warning', 'critical')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details_json TEXT NOT NULL,
  ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at DESC);
