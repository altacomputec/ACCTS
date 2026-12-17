import type Database from 'better-sqlite3';
import { createId, hashApiKey } from '../security/crypto';
import { seedSecurityLayerDefaults } from '../services/agentSecurityLayer';
import { seedRagLayerDefaults } from '../services/ragLayer';

export function seedDatabaseIfEmpty(db: Database.Database): void {
  const orgCount = db.prepare('SELECT COUNT(*) as cnt FROM organizations').get() as { cnt: number };
  if (orgCount.cnt > 0) {
    return;
  }

  const insertAll = db.transaction(() => {
    // 1. Platform Organization
    db.prepare(
      `INSERT INTO organizations (id, name, slug, type, country, currency)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run('org_stratum', 'Stratum Cloud Operations', 'stratum-cloud', 'platform', 'United States', 'USD');

    // 2. 13 Enterprise RBAC Roles
    const roles: Array<[string, string, 'internal' | 'customer', string]> = [
      ['role_super_admin', 'Super Administrator', 'internal', 'Full platform control across commercial, infrastructure, security, and governance.'],
      ['role_ceo', 'Chief Executive Officer', 'internal', 'Executive BI, strategic forecasts, profitability, and high-level approvals.'],
      ['role_cfo', 'Chief Financial Officer', 'internal', 'Financial KPIs, billing, reconciliation, pricing approvals, and margin governance.'],
      ['role_commercial', 'Commercial Manager', 'internal', 'Customers, products, dynamic pricing drafts, and retention offers.'],
      ['role_ai_ops', 'AI Operations Manager', 'internal', 'AI providers, models, demand forecasting, and agentic operations.'],
      ['role_infra', 'Infrastructure Administrator', 'internal', 'GPU & cloud capacity management, cluster allocation, and alerts.'],
      ['role_security', 'Security Administrator', 'internal', 'Fraud & abuse monitoring, key suspension/revocation, risk policies, audit logs.'],
      ['role_account_mgr', 'Account Manager', 'internal', 'Customer intelligence, churn interventions, retention drafts, support escalation.'],
      ['role_finance', 'Finance Officer', 'internal', 'Invoices, payments, credits, refunds, tax configuration, and reconciliation.'],
      ['role_support', 'Customer Support Officer', 'internal', 'Support tickets, RAG knowledge management, customer troubleshooting.'],
      ['role_auditor', 'Read-only Auditor', 'internal', 'Read-only inspection of financials, governance approvals, and audit trails.'],
      ['role_cust_admin', 'Customer Administrator', 'customer', 'Tenant admin for managing own organization keys, billing, and subscriptions.'],
      ['role_cust_dev', 'Customer Developer', 'customer', 'Tenant developer for API keys, playground, docs, and usage monitoring.'],
    ];

    const insertRole = db.prepare('INSERT INTO roles (id, name, scope, description) VALUES (?, ?, ?, ?)');
    for (const r of roles) {
      insertRole.run(...r);
    }

    // Permissions
    const perms: Array<[string, string, string, string]> = [
      ['perm_exec_read', 'executive:read', 'Executive Dashboard', 'View executive KPIs and financial analytics'],
      ['perm_cust_write', 'customers:write', 'Customers', 'Onboard and update customer profiles'],
      ['perm_pricing_approve', 'pricing:approve', 'Dynamic Pricing', 'Approve, publish, or rollback pricing versions'],
      ['perm_billing_write', 'billing:write', 'Billing & Finance', 'Generate invoices, record payments, issue credits'],
      ['perm_fraud_act', 'fraud:act', 'Fraud & Risk', 'Approve throttling, suspension, or key revocation'],
      ['perm_infra_write', 'infra:write', 'GPU & Cloud Infrastructure', 'Provision and allocate GPU clusters'],
      ['perm_admin_write', 'admin:write', 'Administration', 'Manage users, roles, policies, and system backups'],
      ['perm_portal_access', 'portal:access', 'Customer Portal', 'Access own tenant portal resources'],
    ];
    const insertPerm = db.prepare('INSERT INTO permissions (id, code, module, description) VALUES (?, ?, ?, ?)');
    const insertRolePerm = db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
    for (const p of perms) {
      insertPerm.run(...p);
    }
    // Grant all internal permissions to Super Admin
    for (const p of perms) {
      insertRolePerm.run('role_super_admin', p[0]);
    }
    insertRolePerm.run('role_ceo', 'perm_exec_read');
    insertRolePerm.run('role_ceo', 'perm_pricing_approve');
    insertRolePerm.run('role_cfo', 'perm_exec_read');
    insertRolePerm.run('role_cfo', 'perm_pricing_approve');
    insertRolePerm.run('role_cfo', 'perm_billing_write');
    insertRolePerm.run('role_commercial', 'perm_cust_write');
    insertRolePerm.run('role_security', 'perm_fraud_act');
    insertRolePerm.run('role_infra', 'perm_infra_write');
    insertRolePerm.run('role_finance', 'perm_billing_write');
    insertRolePerm.run('role_cust_admin', 'perm_portal_access');
    insertRolePerm.run('role_cust_dev', 'perm_portal_access');

    // 3. AI Providers & Models (Realistically priced wholesale vs retail)
    const providers = [
      ['prov_anthropic', 'Anthropic', 'anthropic', 'operational', 'us-east / eu-west', 99.98],
      ['prov_google', 'Google Vertex / Gemini', 'google_genai', 'operational', 'global-multi', 99.99],
      ['prov_openai', 'OpenAI Enterprise', 'openai_compat', 'operational', 'us-east-2', 99.94],
      ['prov_stratum_gpu', 'Stratum Dedicated GPU', 'vllm_cluster', 'operational', 'us-west-2 / frankfurt', 99.97],
    ];
    const insertProvider = db.prepare(
      'INSERT INTO ai_providers (id, name, adapter_type, status, region, sla_uptime_pct) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const p of providers) insertProvider.run(...p);

    const models = [
      ['mod_claude_sonnet', 'prov_anthropic', 'Claude Sonnet 4', '2026-02', 'LLM / Agentic Reasoning', 200000, 2.40, 12.00, 0.24, 3.60, 16.50, 0.36, 'tokens', 480, 99.97, 'active'],
      ['mod_claude_opus', 'prov_anthropic', 'Claude Opus 4', '2026-01', 'Enterprise Reasoning', 200000, 11.50, 58.00, 1.15, 16.00, 78.00, 1.60, 'tokens', 920, 99.95, 'active'],
      ['mod_gemini_hydrogen', 'prov_google', 'Gemini 4 Hydrogen', '4.0-flash', 'High-Throughput LLM', 1000000, 0.22, 0.85, 0.03, 0.40, 1.50, 0.05, 'tokens', 210, 99.99, 'active'],
      ['mod_gemini_neon', 'prov_google', 'Gemini 4 Neon', '4.0-pro', 'Multimodal & STEM', 2000000, 1.10, 4.40, 0.14, 1.85, 6.80, 0.22, 'tokens', 460, 99.98, 'active'],
      ['mod_gpt_5', 'prov_openai', 'GPT-5 Turbo', '2026-03', 'LLM / Completion', 256000, 1.90, 7.60, 0.45, 2.95, 11.20, 0.70, 'tokens', 430, 99.94, 'active'],
      ['mod_llama_405b', 'prov_stratum_gpu', 'Llama 3.3 405B Dedicated', 'fp8-v2', 'Dedicated GPU Inference', 128000, 0.95, 1.40, 0.10, 1.75, 2.65, 0.18, 'tokens', 340, 99.96, 'active'],
      ['mod_embed_v4', 'prov_google', 'Gemini Embedding 2', 'v2.1', 'Embedding & RAG', 8192, 0.04, 0.04, 0.00, 0.10, 0.10, 0.00, 'tokens', 65, 99.99, 'active'],
      ['mod_rerank_pro', 'prov_stratum_gpu', 'Stratum Rerank Pro', 'v1.4', 'Reranking Service', 16384, 0.12, 0.12, 0.00, 0.28, 0.28, 0.00, 'tokens', 52, 99.98, 'active'],
      ['mod_imagen_studio', 'prov_google', 'Nano Banana 3 Image', '3.0', 'Image Generation', 4096, 18.00, 22.00, 0.00, 32.00, 38.00, 0.00, 'images_k', 1850, 99.93, 'active'],
      ['mod_speech_live', 'prov_stratum_gpu', 'Stratum Audio & Speech', '2.0', 'Audio & Speech', 32000, 3.20, 4.80, 0.00, 5.80, 8.40, 0.00, 'minutes_k', 190, 99.96, 'active'],
    ];
    const insertModel = db.prepare(
      `INSERT INTO ai_models (
        id, provider_id, name, version, service_category, context_window,
        wholesale_input_per_1m, wholesale_output_per_1m, wholesale_cached_per_1m,
        retail_input_per_1m, retail_output_per_1m, retail_cached_per_1m,
        unit_type, avg_latency_ms, availability_pct, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const m of models) insertModel.run(...m);

    // Initial Pricing Versions (published)
    const insertPricingVersion = db.prepare(
      `INSERT INTO pricing_versions (
        id, model_id, version_number, currency, customer_category, strategy,
        retail_input_per_1m, retail_output_per_1m, min_margin_pct, status, effective_at, created_by, approved_by, notes
      ) VALUES (?, ?, 1, 'USD', 'All', 'Standard Pay-As-You-Go', ?, ?, 25.0, 'published', datetime('now', '-30 days'), 'system@stratum.cloud', 'cfo@stratum.cloud', 'Initial commercial baseline tariff')`
    );
    for (const m of models) {
      insertPricingVersion.run(createId('pv'), m[0], m[9], m[10]);
    }

    // 4. Commercial Products & Subscription Packages
    const products = [
      ['prod_payg', 'Pay-As-You-Go Developer', 'Token API Access', 'pay_as_you_go', 0, 0, 0, 1.0, 0, 'Zero monthly commitment; metered token and inference billing across all foundation models.'],
      ['prod_growth', 'Growth AI SaaS Tier', 'Monthly Subscription', 'monthly_subscription', 1490, 120000000, 40, 0.94, 6, 'Includes 120M pooled foundation tokens, 40 H100 compute hours, and priority SLA.'],
      ['prod_enterprise', 'Enterprise Dedicated Scale', 'Enterprise Contract', 'enterprise_contract', 8500, 950000000, 320, 0.84, 16, 'Reserved multi-region capacity, SOC2 dedicated routing, 320 GPU hours, and named TAM.'],
      ['prod_gpu_cluster', 'Reserved H100 Pod (8x GPU)', 'Dedicated Infrastructure', 'dedicated_infra', 18400, 0, 5760, 0.80, 20, 'Dedicated 8x NVIDIA H100 80GB NVLink cluster with private VPC peering.'],
      ['prod_bundle_500m', 'Prepaid 500M Token Bundle', 'Prepaid Token Bundle', 'prepaid_bundle', 1800, 500000000, 0, 0.88, 12, '12-month rollover prepaid token credit pack at 12% volume discount.'],
    ];
    const insertProduct = db.prepare(
      `INSERT INTO products (
        id, name, category, billing_model, monthly_fee_usd, included_tokens, included_gpu_hours,
        overage_multiplier, discount_pct, description, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
    );
    for (const p of products) insertProduct.run(...p);

    // 5. 8 Realistic Multi-Segment Customers (clearly marked is_demo = 1)
    const customers = [
      ['cust_meridian', 'org_stratum', 'Meridian FinTech Holdings', 'Enterprise', 'Financial Services', 'United States', 'Elena Vance', 'elena.vance@meridianfin.example', 'Marcus Thorne', 'active', 'USD', 8.25, 196000, 4200, 91, 4.8, 92, 'Healthy', 0.04, 1, '2025-04-12'],
      ['cust_kestrel', 'org_stratum', 'Kestrel BioLabs AG', 'Institutional', 'Biotechnology', 'Germany', 'Dr. Lukas Weber', 'l.weber@kestrelbio.example', 'Sarah Lindqvist', 'active', 'EUR', 19.0, 148000, 3800, 86, 4.6, 87, 'Healthy', 0.07, 1, '2025-06-03'],
      ['cust_halcyon', 'org_stratum', 'Halcyon Legal Intelligence', 'Enterprise', 'Legal Tech', 'United Kingdom', 'Claire Ashworth', 'c.ashworth@halcyonlegal.example', 'Marcus Thorne', 'at_risk', 'GBP', 20.0, 102000, 3100, 52, 3.3, 48, 'High risk', 0.64, 1, '2025-02-19'],
      ['cust_cobalt', 'org_stratum', 'Cobalt Logistics Cloud', 'SME', 'Supply Chain', 'United States', 'Devon Brooks', 'devon@cobaltlogistics.example', 'Priya Patel', 'active', 'USD', 6.5, 42000, 1450, 79, 4.5, 81, 'Low risk', 0.12, 1, '2025-09-14'],
      ['cust_veridian', 'org_stratum', 'Veridian Media Studio', 'SME', 'Digital Media', 'Canada', 'Noah Tremblay', 'noah@veridianstudio.example', 'Priya Patel', 'at_risk', 'USD', 5.0, 28500, 1200, 41, 2.9, 36, 'Critical risk', 0.78, 1, '2025-07-22'],
      ['cust_polaris', 'org_stratum', 'Polaris Robotics Inc.', 'Enterprise', 'Autonomous Systems', 'United States', 'Kenji Takahashi', 'kenji@polarisrobotics.example', 'Sarah Lindqvist', 'active', 'USD', 8.25, 224000, 4500, 94, 4.9, 95, 'Healthy', 0.03, 1, '2025-01-30'],
      ['cust_nordic', 'org_stratum', 'NordicGrid Energy AI', 'Institutional', 'Energy & Utilities', 'Norway', 'Astrid Solberg', 'astrid@nordicgrid.example', 'Sarah Lindqvist', 'active', 'EUR', 0.0, 84000, 2600, 74, 4.3, 76, 'Low risk', 0.14, 1, '2025-10-08'],
      ['cust_atelier', 'org_stratum', 'Atelier Dev Collective', 'Developer', 'Developer Tools', 'Singapore', 'Wei Chen', 'wei@atelierdev.example', 'Priya Patel', 'onboarding', 'USD', 9.0, 9600, 620, 68, 4.4, 73, 'Medium risk', 0.27, 1, '2026-11-18'],
    ];

    const insertCustomer = db.prepare(
      `INSERT INTO customers (
        id, org_id, organization_name, category, industry, country, contact_name, contact_email,
        account_manager, status, currency, tax_rate_pct, contract_value_usd, cac_usd,
        product_adoption_pct, csat_score, health_score, churn_risk_level, churn_probability, is_demo, registered_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const c of customers) insertCustomer.run(...c);

    // Subscriptions & Contracts
    const subs = [
      ['sub_meridian', 'cust_meridian', 'prod_enterprise', 'annual', 8500, 950000000, 320, 'active', '2026-01-01', '2027-01-01'],
      ['sub_kestrel', 'cust_kestrel', 'prod_enterprise', 'annual', 8500, 950000000, 320, 'active', '2026-03-01', '2027-03-01'],
      ['sub_halcyon', 'cust_halcyon', 'prod_enterprise', 'monthly', 8500, 950000000, 320, 'past_due', '2025-11-01', '2027-01-05'],
      ['sub_cobalt', 'cust_cobalt', 'prod_growth', 'monthly', 1490, 120000000, 40, 'active', '2026-05-01', '2027-01-01'],
      ['sub_veridian', 'cust_veridian', 'prod_growth', 'monthly', 1490, 120000000, 40, 'past_due', '2025-12-01', '2026-12-22'],
      ['sub_polaris', 'cust_polaris', 'prod_gpu_cluster', 'annual', 18400, 0, 5760, 'active', '2026-02-01', '2027-02-01'],
      ['sub_nordic', 'cust_nordic', 'prod_enterprise', 'annual', 7000, 750000000, 240, 'active', '2026-04-01', '2027-04-01'],
      ['sub_atelier', 'cust_atelier', 'prod_payg', 'payg', 0, 0, 0, 'trial', '2026-11-18', '2027-01-18'],
    ];
    const insertSub = db.prepare(
      `INSERT INTO subscriptions (
        id, customer_id, product_id, billing_cycle, monthly_recurring_usd,
        committed_tokens, committed_gpu_hours, status, started_at, renews_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const s of subs) insertSub.run(...s);

    const insertContract = db.prepare(
      `INSERT INTO contracts (
        id, customer_id, contract_code, annual_commitment_usd, discount_pct, min_margin_floor_pct, price_lock_until, sla_tier, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`
    );
    insertContract.run('ctr_meridian', 'cust_meridian', 'ENT-2026-MER', 196000, 14, 24, '2027-06-30', '99.99% Dedicated');
    insertContract.run('ctr_polaris', 'cust_polaris', 'ENT-2026-POL', 224000, 18, 22, '2027-09-30', '99.99% Dedicated');
    insertContract.run('ctr_kestrel', 'cust_kestrel', 'ENT-2026-KES', 148000, 12, 24, '2027-03-31', '99.95% Priority');

    // Wallets & Credit Transactions
    const wallets: Array<[string, number, number, number, number]> = [
      ['cust_meridian', 24500.0, 5000.0, 50000.0, 1],
      ['cust_kestrel', 14200.0, 3000.0, 40000.0, 1],
      ['cust_halcyon', 420.0, 0.0, 15000.0, 0],
      ['cust_cobalt', 3850.0, 500.0, 10000.0, 1],
      ['cust_veridian', 95.0, 0.0, 5000.0, 0],
      ['cust_polaris', 38900.0, 12000.0, 80000.0, 1],
      ['cust_nordic', 11600.0, 2500.0, 30000.0, 1],
      ['cust_atelier', 850.0, 0.0, 2500.0, 0],
    ];
    const insertWallet = db.prepare(
      `INSERT INTO customer_wallets (customer_id, prepaid_balance_usd, reserved_credits_usd, credit_limit_usd, auto_topup_enabled)
       VALUES (?, ?, ?, ?, ?)`
    );
    const insertCreditTx = db.prepare(
      `INSERT INTO credit_transactions (id, customer_id, tx_type, amount_usd, balance_after_usd, description)
       VALUES (?, ?, 'purchase', ?, ?, ?)`
    );
    for (const w of wallets) {
      insertWallet.run(...w);
      insertCreditTx.run(createId('ctx'), w[0], w[1], w[1], 'Initial prepaid credit allocation');
    }

    // API Keys (Only hash + prefix stored — never raw secrets)
    const demoKeys = [
      ['key_meridian_prod', 'cust_meridian', 'Meridian Core Gateway', 'sk_strat_mer1...', hashApiKey('demo_seed_meridian_prod'), '["mod_claude_sonnet","mod_gemini_hydrogen","mod_embed_v4"]', '["10.42.0.0/16"]', 2400, 2500000, 400000000, 18000, 'active'],
      ['key_kestrel_rag', 'cust_kestrel', 'Kestrel Bio-RAG Pipeline', 'sk_strat_kes2...', hashApiKey('demo_seed_kestrel_rag'), '["mod_gemini_neon","mod_embed_v4","mod_rerank_pro"]', '[]', 1200, 1200000, 250000000, 12000, 'active'],
      ['key_halcyon_draft', 'cust_halcyon', 'Halcyon Clause Analyzer', 'sk_strat_hal3...', hashApiKey('demo_seed_halcyon_draft'), '["mod_claude_opus","mod_claude_sonnet"]', '[]', 600, 500000, 120000000, 7500, 'active'],
      ['key_cobalt_ops', 'cust_cobalt', 'Cobalt Dispatch Agent', 'sk_strat_cob4...', hashApiKey('demo_seed_cobalt_ops'), '["mod_gemini_hydrogen","mod_gpt_5"]', '[]', 800, 900000, 90000000, 3500, 'active'],
      ['key_veridian_gen', 'cust_veridian', 'Veridian Media Studio', 'sk_strat_ver5...', hashApiKey('demo_seed_veridian_gen'), '["mod_imagen_studio","mod_speech_live"]', '[]', 300, 300000, 40000000, 2000, 'throttled'],
      ['key_polaris_fleet', 'cust_polaris', 'Polaris Inference Cluster', 'sk_strat_pol6...', hashApiKey('demo_seed_polaris_fleet'), '["*"]', '["172.18.4.0/24"]', 5000, 6000000, 900000000, 35000, 'active'],
      ['key_nordic_grid', 'cust_nordic', 'Nordic Load Forecaster', 'sk_strat_nor7...', hashApiKey('demo_seed_nordic_grid'), '["mod_gemini_neon","mod_llama_405b"]', '[]', 1000, 1000000, 180000000, 9000, 'active'],
      ['key_atelier_dev', 'cust_atelier', 'Atelier Sandbox Key', 'sk_strat_ate8...', hashApiKey('demo_seed_atelier_dev'), '["mod_gemini_hydrogen","mod_embed_v4"]', '[]', 240, 250000, 25000000, 1200, 'active'],
    ];
    const insertKey = db.prepare(
      `INSERT INTO api_keys (
        id, customer_id, name, key_prefix, key_hash, allowed_models_json, ip_allowlist_json,
        rpm_limit, tpm_limit, monthly_token_quota, monthly_spend_limit_usd, status, expires_at, last_used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '+180 days'), datetime('now', '-2 hours'))`
    );
    for (const k of demoKeys) insertKey.run(...k);

    // 6. GPU & Cloud Infrastructure Clusters
    const gpus = [
      ['gpu_aws_h100', 'AWS Bedrock/EC2', 'aws-prod-us-east-01', 'Public Cloud', 'us-east-1', 'NVIDIA H100 80GB SXM5', 64, 14, 78.4, 81.2, 62.0, 58.5, 64.0, 312.4, 34200, 48200, '["mod_llama_405b","mod_rerank_pro"]', '1-Year Reserved', 2.45, 4.10, 'healthy'],
      ['gpu_cw_h200', 'CoreWeave', 'cw-ai-west-02', 'Dedicated GPU', 'us-west-2', 'NVIDIA H200 141GB', 32, 3, 91.5, 93.8, 71.2, 68.4, 72.0, 428.0, 21100, 61900, '["mod_llama_405b","mod_speech_live"]', 'On-Demand + Commit', 3.30, 5.40, 'saturated'],
      ['gpu_gcp_b200', 'Google Cloud', 'gcp-vertex-eu-01', 'Public Cloud', 'europe-west4', 'NVIDIA B200 HGX', 16, 6, 63.2, 65.0, 49.0, 51.0, 44.0, 290.5, 7800, 55400, '["mod_gemini_neon","mod_imagen_studio"]', 'CUD 3-Year', 4.10, 6.85, 'healthy'],
      ['gpu_onprem_a100', 'On-Premises Frankfurt', 'dc-fra-rack-04', 'On-Premises', 'eu-central-1', 'NVIDIA A100 80GB PCIe', 48, 22, 54.1, 58.3, 44.5, 46.2, 59.0, 145.0, 18900, 22400, '["mod_embed_v4","mod_rerank_pro"]', 'Owned Hardware', 0.92, 2.35, 'healthy'],
      ['gpu_azure_l40s', 'Azure Confidential AI', 'az-uk-south-01', 'Hybrid Cloud', 'uksouth', 'NVIDIA L40S 48GB', 24, 5, 84.6, 79.1, 66.8, 63.0, 53.0, 188.2, 13400, 27100, '["mod_speech_live","mod_embed_v4"]', '1-Year Savings Plan', 1.38, 2.65, 'high_load'],
    ];
    const insertGpu = db.prepare(
      `INSERT INTO gpu_resources (
        id, cloud_provider, infra_account, environment_type, region, gpu_type,
        gpu_quantity, available_gpus, gpu_utilization_pct, memory_utilization_pct,
        cpu_utilization_pct, ram_utilization_pct, storage_utilization_pct, network_bandwidth_gbps,
        compute_hours_30d, inference_throughput_tps, deployed_models_json, commitment_type,
        hourly_cost_usd, hourly_retail_usd, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const g of gpus) insertGpu.run(...g);

    // 7. 45 Days of Deterministic Historical Usage Events (for realistic analytics, charts, and forecasting)
    const customerModelMatrix = [
      { cust: 'cust_meridian', key: 'key_meridian_prod', mod: 'mod_claude_sonnet', baseIn: 4800000, baseOut: 1950000, cachedRatio: 0.28, growth: 0.012, ip: '10.42.14.88', cc: 'US', wIn: 2.4, wOut: 12.0, wC: 0.24, rIn: 3.6, rOut: 16.5, rC: 0.36 },
      { cust: 'cust_meridian', key: 'key_meridian_prod', mod: 'mod_gemini_hydrogen', baseIn: 9200000, baseOut: 3400000, cachedRatio: 0.35, growth: 0.015, ip: '10.42.14.89', cc: 'US', wIn: 0.22, wOut: 0.85, wC: 0.03, rIn: 0.40, rOut: 1.50, rC: 0.05 },
      { cust: 'cust_kestrel', key: 'key_kestrel_rag', mod: 'mod_gemini_neon', baseIn: 5600000, baseOut: 2100000, cachedRatio: 0.22, growth: 0.010, ip: '195.201.44.12', cc: 'DE', wIn: 1.1, wOut: 4.4, wC: 0.14, rIn: 1.85, rOut: 6.80, rC: 0.22 },
      { cust: 'cust_kestrel', key: 'key_kestrel_rag', mod: 'mod_embed_v4', baseIn: 14000000, baseOut: 0, cachedRatio: 0.0, growth: 0.008, ip: '195.201.44.13', cc: 'DE', wIn: 0.04, wOut: 0.04, wC: 0.0, rIn: 0.10, rOut: 0.10, rC: 0.0 },
      { cust: 'cust_halcyon', key: 'key_halcyon_draft', mod: 'mod_claude_opus', baseIn: 1650000, baseOut: 620000, cachedRatio: 0.12, growth: -0.022, ip: '81.144.20.5', cc: 'GB', wIn: 11.5, wOut: 58.0, wC: 1.15, rIn: 16.0, rOut: 78.0, rC: 1.60 },
      { cust: 'cust_cobalt', key: 'key_cobalt_ops', mod: 'mod_gpt_5', baseIn: 3100000, baseOut: 1150000, cachedRatio: 0.18, growth: 0.009, ip: '52.14.90.21', cc: 'US', wIn: 1.9, wOut: 7.6, wC: 0.45, rIn: 2.95, rOut: 11.20, rC: 0.70 },
      { cust: 'cust_veridian', key: 'key_veridian_gen', mod: 'mod_imagen_studio', baseIn: 180000, baseOut: 95000, cachedRatio: 0.0, growth: -0.028, ip: '142.114.8.72', cc: 'CA', wIn: 18.0, wOut: 22.0, wC: 0.0, rIn: 32.0, rOut: 38.0, rC: 0.0 },
      { cust: 'cust_polaris', key: 'key_polaris_fleet', mod: 'mod_llama_405b', baseIn: 16400000, baseOut: 6800000, cachedRatio: 0.25, growth: 0.018, ip: '172.18.4.19', cc: 'US', wIn: 0.95, wOut: 1.40, wC: 0.10, rIn: 1.75, rOut: 2.65, rC: 0.18 },
      { cust: 'cust_nordic', key: 'key_nordic_grid', mod: 'mod_gemini_neon', baseIn: 4100000, baseOut: 1450000, cachedRatio: 0.20, growth: 0.007, ip: '84.212.11.4', cc: 'NO', wIn: 1.1, wOut: 4.4, wC: 0.14, rIn: 1.85, rOut: 6.80, rC: 0.22 },
      { cust: 'cust_atelier', key: 'key_atelier_dev', mod: 'mod_gemini_hydrogen', baseIn: 2400000, baseOut: 890000, cachedRatio: 0.15, growth: 0.024, ip: '103.24.77.9', cc: 'SG', wIn: 0.22, wOut: 0.85, wC: 0.03, rIn: 0.40, rOut: 1.50, rC: 0.05 },
    ];

    const insertUsage = db.prepare(
      `INSERT INTO api_usage_events (
        id, idempotency_key, customer_id, api_key_id, model_id,
        input_tokens, output_tokens, cached_tokens, latency_ms, status_code,
        source_ip, country_code, wholesale_cost_usd, billed_amount_usd, margin_usd, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const now = new Date();
    for (let daysAgo = 44; daysAgo >= 0; daysAgo--) {
      const d = new Date(now.getTime() - daysAgo * 86400_000);
      const dayOfWeek = d.getUTCDay();
      // Weekday business peak vs weekend dip
      const weekendFactor = dayOfWeek === 0 || dayOfWeek === 6 ? 0.72 : 1.08;
      const dateStr = d.toISOString().slice(0, 10) + ' 14:20:00';

      for (let i = 0; i < customerModelMatrix.length; i++) {
        const item = customerModelMatrix[i];
        const ageIdx = 44 - daysAgo;
        const trendFactor = Math.max(0.25, 1 + item.growth * ageIdx);
        const wave = 1 + 0.08 * Math.sin((ageIdx + i * 2) * 0.65);
        const factor = weekendFactor * trendFactor * wave;

        const inTok = Math.round(item.baseIn * factor);
        const outTok = Math.round(item.baseOut * factor);
        const cachedTok = Math.round(inTok * item.cachedRatio);
        const uncachedIn = Math.max(0, inTok - cachedTok);

        const wholesale = Number(
          ((uncachedIn / 1_000_000) * item.wIn + (cachedTok / 1_000_000) * item.wC + (outTok / 1_000_000) * item.wOut).toFixed(4)
        );
        const billed = Number(
          ((uncachedIn / 1_000_000) * item.rIn + (cachedTok / 1_000_000) * item.rC + (outTok / 1_000_000) * item.rOut).toFixed(4)
        );
        const margin = Number((billed - wholesale).toFixed(4));
        const statusCode = item.cust === 'cust_halcyon' && daysAgo < 5 && i % 2 === 0 ? 429 : 200;
        const latency = 190 + ((ageIdx * 17 + i * 53) % 410);

        insertUsage.run(
          createId('usg'),
          `seed_${daysAgo}_${item.cust}_${item.mod}`,
          item.cust,
          item.key,
          item.mod,
          inTok,
          outTok,
          cachedTok,
          latency,
          statusCode,
          item.ip,
          item.cc,
          wholesale,
          billed,
          margin,
          dateStr
        );
      }
    }

    // 8. Invoices, Line Items, and Payments
    const invoicesData = [
      ['inv_meridian_nov', 'INV-2026-1101', 'cust_meridian', '2026-11-01', '2026-11-30', 'USD', 16240.0, 1400.0, 1224.3, 2000.0, 14064.3, 14064.3, 'paid', '2026-12-10'],
      ['inv_kestrel_nov', 'INV-2026-1102', 'cust_kestrel', '2026-11-01', '2026-11-30', 'EUR', 12950.0, 850.0, 2299.0, 0.0, 14399.0, 14399.0, 'paid', '2026-12-10'],
      ['inv_halcyon_nov', 'INV-2026-1103', 'cust_halcyon', '2026-11-01', '2026-11-30', 'GBP', 11420.0, 0.0, 2284.0, 0.0, 13704.0, 0.0, 'overdue', '2026-12-05'],
      ['inv_polaris_nov', 'INV-2026-1104', 'cust_polaris', '2026-11-01', '2026-11-30', 'USD', 23880.0, 2100.0, 1796.85, 4000.0, 19576.85, 19576.85, 'paid', '2026-12-12'],
      ['inv_veridian_nov', 'INV-2026-1105', 'cust_veridian', '2026-11-01', '2026-11-30', 'USD', 2980.0, 0.0, 149.0, 0.0, 3129.0, 0.0, 'overdue', '2026-12-03'],
      ['inv_cobalt_nov', 'INV-2026-1106', 'cust_cobalt', '2026-11-01', '2026-11-30', 'USD', 4410.0, 150.0, 276.9, 500.0, 4036.9, 4036.9, 'paid', '2026-12-10'],
    ];
    const insertInv = db.prepare(
      `INSERT INTO invoices (
        id, invoice_number, customer_id, billing_period_start, billing_period_end, currency,
        subtotal_usd, discount_usd, tax_usd, credits_applied_usd, total_usd, amount_paid_usd, status, due_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertInvItem = db.prepare(
      `INSERT INTO invoice_items (id, invoice_id, description, category, quantity, unit_price_usd, amount_usd)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const insertPayment = db.prepare(
      `INSERT INTO payments (id, invoice_id, customer_id, amount_usd, method, status, reference_code)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    for (const inv of invoicesData) {
      insertInv.run(...inv);
      insertInvItem.run(createId('iit'), inv[0], 'Monthly Platform & Token Allocation', 'Subscription & Usage', 1, inv[6], inv[6]);
      if ((inv[11] as number) > 0) {
        insertPayment.run(createId('pay'), inv[0], inv[2], inv[11], 'ACH / Wire Transfer', 'succeeded', `TXN-${inv[1]}`);
      } else {
        insertPayment.run(createId('pay'), inv[0], inv[2], inv[10], 'Corporate Card', 'failed', `ERR-${inv[1]}`);
      }
    }

    // 9. Pricing Recommendations (AI Drafts requiring Governance Approval)
    const pricingRecs = [
      ['prec_sonnet_margin', 'mod_claude_sonnet', 3.60, 16.50, 3.85, 17.80, 18450, 4.2, 'Low elasticity (-0.28) among enterprise agent workloads; <2% churn sensitivity.', 'High demand concentration across Meridian and Halcyon workflows supports +7% output tier lift while keeping gross margin above 34%.', 'Low risk — protected enterprise contracts remain price-locked until Q2 2027.', 'pending_approval'],
      ['prec_hydrogen_volume', 'mod_gemini_hydrogen', 0.40, 1.50, 0.36, 1.35, 12900, 1.8, 'Strong positive volume elasticity (+1.65) expected to attract +34% developer throughput.', 'Wholesale cost efficiency on Gemini 4 Hydrogen allows a 10% retail price reduction to capture high-volume SME migration from competitors.', 'Low risk — maintains 44% gross margin above the 25% floor.', 'pending_approval'],
      ['prec_h100_peak', 'mod_llama_405b', 1.75, 2.65, 2.05, 3.10, 24600, 6.4, 'Moderate elasticity (-0.45); reserved-capacity clients unaffected.', 'CoreWeave H200/H100 pool utilization exceeds 91%. Dynamic peak pricing encourages off-peak batching and expands compute margin.', 'Medium risk — notify Polaris Robotics and offer 1-year reserved discount alternative.', 'pending_approval'],
    ];
    const insertPrec = db.prepare(
      `INSERT INTO pricing_recommendations (
        id, model_id, current_input_per_1m, current_output_per_1m, recommended_input_per_1m, recommended_output_per_1m,
        est_revenue_impact_usd, est_margin_impact_pct, expected_customer_response, rationale, risk_assessment, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const pr of pricingRecs) insertPrec.run(...pr);

    // 10. Risk Policies & Initial Fraud Alerts
    const policies = [
      ['pol_spike', 'Token Velocity Spike (>3.5x Baseline)', 'token_spike', 3.5, 'throttle_key', 1, 1],
      ['pol_geo', 'Impossible Geo-IP Velocity', 'geo_anomaly', 2.0, 'suspend_key', 1, 1],
      ['pol_auth', 'Excessive Failed Auth / Credential Stuffing', 'failed_auth', 15.0, 'notify_security', 0, 1],
      ['pol_quota', 'Contractual Quota Overage (>110%)', 'quota_overage', 1.1, 'throttle_key', 1, 1],
    ];
    const insertPolicy = db.prepare(
      'INSERT INTO risk_policies (id, name, rule_type, threshold_value, auto_response, requires_approval, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const pol of policies) insertPolicy.run(...pol);

    db.prepare(
      `INSERT INTO fraud_alerts (
        id, customer_id, api_key_id, model_id, scenario, risk_score, severity, confidence_pct,
        source_ip, estimated_exposure_usd, recommended_action, llm_explanation, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'frd_veridian_spike',
      'cust_veridian',
      'key_veridian_gen',
      'mod_imagen_studio',
      'Unusual off-hours burst + unverified proxy IP range',
      84,
      'high',
      91,
      '185.220.101.44',
      1420.50,
      'Temporarily throttle API key and request customer verification',
      'Isolation anomaly score (0.89) triggered: 4.1x baseline image generation rate from AS-exit node IP outside registered Canadian subnet.',
      'open'
    );

    // 11. Support Tickets & Knowledge Documents for RAG
    const tickets = [
      ['tkt_101', 'cust_halcyon', '429 Rate Limit Errors on Claude Opus 4 Batch Job', 'API & Quotas', 'high', 'open', 'Our legal clause extraction batch hit 429 throttling at 09:30 UTC despite remaining monthly quota.', 'Marcus Thorne', null],
      ['tkt_102', 'cust_veridian', 'Invoice INV-2026-1105 Payment Method Retry', 'Billing', 'urgent', 'escalated', 'Corporate Visa expired; requesting 7-day grace window while treasury updates card.', 'Finance Team', 3],
      ['tkt_103', 'cust_cobalt', 'Requesting IP Allowlist Expansion for EU Failover', 'Security', 'medium', 'resolved', 'Added 18.192.44.0/24 to Cobalt Dispatch Agent key configuration.', 'Support Ops', 5],
    ];
    const insertTicket = db.prepare(
      `INSERT INTO support_tickets (id, customer_id, subject, category, priority, status, description, assigned_to, csat_rating)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const t of tickets) insertTicket.run(...t);

    const docs = [
      ['doc_api_auth', 'API Key Authentication & Security Best Practices', 'API Documentation', 'public', 'All Stratum Cloud gateway requests require an Authorization: Bearer sk_strat_... header. Keys are hashed with SHA-256 at rest and only displayed once upon creation or rotation. Configure IP allowlists, RPM/TPM rate limits, and monthly spend caps per key in Token & API Management.', 'docs/api-authentication.md'],
      ['doc_billing_models', 'Billing Models, Prepaid Credits, and Tax Rules', 'Billing Policy', 'public', 'Stratum Cloud supports Pay-As-You-Go, Prepaid Token Bundles (12% discount with 12-month rollover), Monthly/Annual Subscriptions, Reserved GPU Capacity, and Enterprise Contracts. Prepaid credits are deducted deterministically before overage invoicing. Usage ingestion is strictly idempotent via the Idempotency-Key header.', 'docs/billing-policy.md'],
      ['doc_rate_limits', 'Rate Limits, Quotas, and 429 Troubleshooting', 'Technical Support', 'public', 'HTTP 429 Too Many Requests occurs when either requests-per-minute (RPM), tokens-per-minute (TPM), or monthly spending limits are exceeded. Customers can view real-time consumption and request higher TPM bursts or upgrade to Growth/Enterprise tiers from the Customer Portal.', 'docs/rate-limits.md'],
      ['doc_models_sla', 'Model Catalog, Prompt Caching & SLA Guarantees', 'Product Catalog', 'public', 'Enterprise Dedicated Scale and Reserved H100 Pods include a 99.95% to 99.99% uptime SLA. Cached input tokens on Gemini 4 Hydrogen, Gemini 4 Neon, and Claude Sonnet 4 are billed at up to 88% discount relative to standard input tokens.', 'docs/models-and-sla.md'],
      ['doc_fraud_policy', 'Automated Fraud Throttling & Key Governance Policy', 'Security Policy', 'internal', 'Disruptive security actions (key suspension or revocation) require Security Administrator or Super Administrator policy authorization and generate an immutable audit event with one-click rollback.', 'docs/security-governance.md'],
    ];
    const insertDoc = db.prepare(
      'INSERT INTO knowledge_documents (id, title, category, visibility, content, source_ref) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const d of docs) insertDoc.run(...d);

    // 12. Initial Approval Workflows & Notifications & Audit Trail
    db.prepare(
      `INSERT INTO approval_workflows (id, entity_type, entity_id, title, summary, requested_by, required_role, status)
       VALUES (?, 'pricing_recommendation', 'prec_sonnet_margin', 'Publish +7% Output Price Adjustment for Claude Sonnet 4', 'Estimated +$18,450 monthly revenue and +4.2% margin expansion while preserving locked enterprise contracts.', 'Dynamic Pricing Engine', 'Chief Financial Officer', 'pending')`
    ).run('apv_prec_1');

    db.prepare(
      `INSERT INTO approval_workflows (id, entity_type, entity_id, title, summary, requested_by, required_role, status)
       VALUES (?, 'fraud_response', 'frd_veridian_spike', 'Enforce Temporary Rate Throttle on Veridian Media Key', 'Risk score 84/100 due to 4.1x off-hours image API burst from unverified exit node.', 'Fraud Detection Engine', 'Security Administrator', 'pending')`
    ).run('apv_frd_1');

    const notifs = [
      ['ntf_1', 'cust_veridian', 'fraud_anomaly', 'critical', 'High-Risk API Burst Detected (Veridian Media)', 'Risk score 84/100 on key sk_strat_ver5... ($1,420.50 exposure). Awaiting security review.', 'in_app', 0],
      ['ntf_2', 'cust_halcyon', 'churn_risk', 'warning', 'Overdue Invoice & Usage Drop (Halcyon Legal)', 'Health score dropped to 48/100; consumption fell 22% with invoice INV-2026-1103 overdue.', 'in_app', 0],
      ['ntf_3', null, 'gpu_capacity', 'warning', 'CoreWeave H200 Cluster Approaching Saturation', 'GPU utilization at 91.5% (3 of 32 GPUs free). Capacity engine recommends reserving 16 additional H200s.', 'in_app', 0],
    ];
    const insertNotif = db.prepare(
      'INSERT INTO notifications (id, customer_id, alert_type, severity, title, message, channel, is_read) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const n of notifs) insertNotif.run(...n);

    db.prepare(
      `INSERT INTO audit_events (id, actor_user_id, actor_email, actor_role, action, resource_type, resource_id, details_json)
       VALUES (?, NULL, 'system@stratum.cloud', 'System Bootstrap', 'DATABASE_INITIALIZED', 'platform', 'org_stratum', ?)`
    ).run(createId('aud'), JSON.stringify({ note: 'Initial relational schema and synthetic demo dataset seeded' }));
  });

  insertAll();
  seedSecurityLayerDefaults(db);
  seedRagLayerDefaults(db);
}
