PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS user_mfa (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  totp_secret_enc TEXT NOT NULL,
  backup_codes_hash_json TEXT NOT NULL DEFAULT '[]',
  enabled INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS session_security (
  session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  mfa_verified INTEGER NOT NULL DEFAULT 0,
  mfa_method TEXT,
  ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
  user_agent TEXT,
  verified_at TEXT
);

CREATE TABLE IF NOT EXISTS agent_security_policies (
  agent_type TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  required_scope TEXT NOT NULL CHECK(required_scope IN ('internal', 'customer', 'any')),
  required_permission TEXT NOT NULL,
  require_mfa INTEGER NOT NULL DEFAULT 0,
  require_api_key INTEGER NOT NULL DEFAULT 0,
  require_customer_identity INTEGER NOT NULL DEFAULT 0,
  primary_model TEXT NOT NULL,
  fallback_models_json TEXT NOT NULL DEFAULT '["gemini-2.5-flash","deterministic-telemetry-fallback"]',
  max_tokens_per_request INTEGER NOT NULL DEFAULT 16000,
  rate_limit_rpm INTEGER NOT NULL DEFAULT 60,
  compliance_frameworks_json TEXT NOT NULL DEFAULT '["SOC2","ISO27001","GDPR"]',
  encrypt_payload_at_rest INTEGER NOT NULL DEFAULT 1,
  failover_enabled INTEGER NOT NULL DEFAULT 1,
  circuit_breaker_state TEXT NOT NULL DEFAULT 'closed' CHECK(circuit_breaker_state IN ('closed', 'open', 'half_open')),
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_failover_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS agent_token_metering (
  id TEXT PRIMARY KEY,
  agent_type TEXT NOT NULL,
  user_id TEXT NOT NULL,
  customer_id TEXT,
  api_key_id TEXT,
  session_id TEXT,
  primary_model TEXT NOT NULL,
  executed_model TEXT NOT NULL,
  failover_triggered INTEGER NOT NULL DEFAULT 0,
  failover_reason TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0.0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  security_status TEXT NOT NULL DEFAULT 'allowed' CHECK(security_status IN ('allowed', 'blocked', 'failover_recovered')),
  threat_score INTEGER NOT NULL DEFAULT 0,
  compliance_verified INTEGER NOT NULL DEFAULT 1,
  encrypted_context_hash TEXT,
  encrypted_context_enc TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_agent_metering_agent_date ON agent_token_metering(agent_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_metering_customer_date ON agent_token_metering(customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS security_threat_events (
  id TEXT PRIMARY KEY,
  agent_type TEXT NOT NULL,
  user_id TEXT,
  customer_id TEXT,
  api_key_id TEXT,
  threat_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),
  risk_score INTEGER NOT NULL,
  source_ip TEXT NOT NULL DEFAULT '127.0.0.1',
  blocked INTEGER NOT NULL DEFAULT 1,
  details_encrypted TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_security_threats_created ON security_threat_events(created_at DESC);

CREATE TABLE IF NOT EXISTS compliance_controls (
  id TEXT PRIMARY KEY,
  framework TEXT NOT NULL,
  control_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'compliant' CHECK(status IN ('compliant', 'warning', 'non_compliant')),
  automated_check_key TEXT NOT NULL,
  last_verified_at TEXT NOT NULL DEFAULT (datetime('now')),
  notes TEXT
);
