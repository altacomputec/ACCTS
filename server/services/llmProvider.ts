import { GoogleGenAI } from '@google/genai';
import type Database from 'better-sqlite3';

export interface LlmCompletionRequest {
  systemInstruction: string;
  prompt: string;
  model?: string;
}

export interface LlmCompletionResponse {
  text: string;
  provider: string;
  model: string;
  inputTokensEst: number;
  outputTokensEst: number;
  cachedTokensEst?: number;
  meteringSource: 'provider_usage' | 'deterministic_estimate';
}

export interface FailoverExecutionRequest extends LlmCompletionRequest {
  primaryModel: string;
  fallbackModels: string[];
  failoverEnabled: boolean;
  circuitOpen?: boolean;
  simulatePrimaryFailure?: boolean;
  deterministicFallback?: () => string;
}

export interface FailoverExecutionResponse extends LlmCompletionResponse {
  primaryModel: string;
  executedModel: string;
  failoverTriggered: boolean;
  failoverReason: string | null;
  attempts: Array<{ model: string; status: 'succeeded' | 'failed' | 'skipped_circuit_open'; error?: string }>;
}

export interface LlmProviderAdapter {
  readonly providerName: string;
  complete(req: LlmCompletionRequest): Promise<LlmCompletionResponse>;
}

/**
 * Active server-side Gemini Interactions API adapter.
 * Architecture supports registering additional adapters without changing callers.
 */
class GeminiInteractionsAdapter implements LlmProviderAdapter {
  readonly providerName = 'Google Gemini (@google/genai Interactions API)';

  async complete(req: LlmCompletionRequest): Promise<LlmCompletionResponse> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new Error(
        'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const model = req.model || 'gemini-4-hydrogen';
    const interaction = await ai.interactions.create({
      model,
      input: req.prompt,
      system_instruction: req.systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Empty response returned from LLM provider.');
    }

    const usageIn = interaction.usage?.total_input_tokens;
    const usageOut = interaction.usage?.total_output_tokens;
    const usageCached = interaction.usage?.total_cached_tokens ?? 0;

    const hasRealUsage = typeof usageIn === 'number' && usageIn > 0 && typeof usageOut === 'number' && usageOut > 0;
    const inputTokensEst = hasRealUsage
      ? usageIn!
      : Math.max(120, Math.round((req.systemInstruction.length + req.prompt.length) / 4));
    const outputTokensEst = hasRealUsage
      ? usageOut!
      : Math.max(60, Math.round(text.length / 4));

    return {
      text,
      provider: this.providerName,
      model,
      inputTokensEst,
      outputTokensEst,
      cachedTokensEst: usageCached,
      meteringSource: hasRealUsage ? 'provider_usage' : 'deterministic_estimate',
    };
  }
}

const activeAdapter: LlmProviderAdapter = new GeminiInteractionsAdapter();

export function getLlmAdapter(): LlmProviderAdapter {
  return activeAdapter;
}

/**
 * Executes an LLM completion with automatic multi-model failover, circuit breaker awareness,
 * and optional deterministic telemetry recovery if all upstream endpoints fail.
 */
export async function completeWithFailover(req: FailoverExecutionRequest): Promise<FailoverExecutionResponse> {
  const attempts: FailoverExecutionResponse['attempts'] = [];
  const primaryModel = req.primaryModel || 'gemini-4-hydrogen';
  let failoverReason: string | null = null;

  // 1. Try primary model unless circuit breaker is open or failure simulation is requested
  if (req.circuitOpen) {
    failoverReason = `Circuit breaker open for ${primaryModel}`;
    attempts.push({ model: primaryModel, status: 'skipped_circuit_open', error: failoverReason });
  } else if (req.simulatePrimaryFailure) {
    failoverReason = `Simulated upstream outage on ${primaryModel}`;
    attempts.push({ model: primaryModel, status: 'failed', error: failoverReason });
  } else {
    try {
      const res = await activeAdapter.complete({
        systemInstruction: req.systemInstruction,
        prompt: req.prompt,
        model: primaryModel,
      });
      attempts.push({ model: primaryModel, status: 'succeeded' });
      return {
        ...res,
        primaryModel,
        executedModel: primaryModel,
        failoverTriggered: false,
        failoverReason: null,
        attempts,
      };
    } catch (err: any) {
      const reasonMsg: string = err?.message || `Primary model ${primaryModel} failed`;
      failoverReason = reasonMsg;
      attempts.push({ model: primaryModel, status: 'failed', error: reasonMsg });
    }
  }

  if (!req.failoverEnabled) {
    throw new Error(failoverReason || 'Primary model failed and failover control is disabled.');
  }

  // 2. Iterate through fallback chain
  for (const fallbackModel of req.fallbackModels) {
    if (fallbackModel === 'deterministic-telemetry-fallback') {
      if (req.deterministicFallback) {
        const text = req.deterministicFallback();
        const inputTokensEst = Math.max(80, Math.round((req.systemInstruction.length + req.prompt.length) / 4));
        const outputTokensEst = Math.max(50, Math.round(text.length / 4));
        attempts.push({ model: fallbackModel, status: 'succeeded' });
        return {
          text,
          provider: 'Stratum Failover Resilience Engine (Grounded Telemetry)',
          model: fallbackModel,
          inputTokensEst,
          outputTokensEst,
          cachedTokensEst: 0,
          meteringSource: 'deterministic_estimate',
          primaryModel,
          executedModel: fallbackModel,
          failoverTriggered: true,
          failoverReason,
          attempts,
        };
      }
      continue;
    }

    try {
      const res = await activeAdapter.complete({
        systemInstruction: req.systemInstruction,
        prompt: req.prompt,
        model: fallbackModel,
      });
      attempts.push({ model: fallbackModel, status: 'succeeded' });
      return {
        ...res,
        primaryModel,
        executedModel: fallbackModel,
        failoverTriggered: true,
        failoverReason,
        attempts,
      };
    } catch (err: any) {
      const msg = err?.message || `Fallback model ${fallbackModel} failed`;
      attempts.push({ model: fallbackModel, status: 'failed', error: msg });
      failoverReason = `${failoverReason}; ${msg}`;
    }
  }

  throw new Error(`All primary and failover models failed: ${failoverReason}`);
}

export interface RetrievedKnowledgeChunk {
  id: string;
  title: string;
  category: string;
  sourceRef: string;
  content: string;
  score: number;
}

/**
 * Deterministic BM25/TF-IDF lexical relevance retriever over knowledge_documents.
 */
export function retrieveKnowledgeDocs(
  db: Database.Database,
  query: string,
  includeInternal: boolean,
  limit = 4
): RetrievedKnowledgeChunk[] {
  const docs = (
    includeInternal
      ? db.prepare('SELECT * FROM knowledge_documents').all()
      : db.prepare("SELECT * FROM knowledge_documents WHERE visibility = 'public'").all()
  ) as Array<{
    id: string;
    title: string;
    category: string;
    source_ref: string;
    content: string;
  }>;

  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);

  const scored = docs.map((d) => {
    const haystack = `${d.title} ${d.category} ${d.content}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (d.title.toLowerCase().includes(tok)) score += 3;
      const matches = haystack.split(tok).length - 1;
      score += Math.min(4, matches);
    }
    return {
      id: d.id,
      title: d.title,
      category: d.category,
      sourceRef: d.source_ref,
      content: d.content,
      score,
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * Builds authorized tenant-scoped context for Customer Support RAG Assistant.
 */
export function buildTenantSupportContext(db: Database.Database, customerId: string) {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as any;
  const wallet = db.prepare('SELECT * FROM customer_wallets WHERE customer_id = ?').get(customerId) as any;
  const subscription = db
    .prepare(
      'SELECT s.*, p.name as product_name FROM subscriptions s JOIN products p ON p.id = s.product_id WHERE s.customer_id = ? LIMIT 1'
    )
    .get(customerId) as any;
  const invoices = db
    .prepare('SELECT invoice_number, total_usd, amount_paid_usd, status, due_at FROM invoices WHERE customer_id = ? ORDER BY issued_at DESC LIMIT 5')
    .all(customerId);
  const usage = db
    .prepare(
      `SELECT SUM(input_tokens) as input_tokens, SUM(output_tokens) as output_tokens,
              SUM(billed_amount_usd) as total_billed, COUNT(*) as requests
       FROM api_usage_events WHERE customer_id = ?`
    )
    .get(customerId);
  const keys = db
    .prepare('SELECT id, name, key_prefix, status, rpm_limit, monthly_token_quota FROM api_keys WHERE customer_id = ?')
    .all(customerId);

  return {
    customer: customer
      ? {
          id: customer.id,
          organizationName: customer.organization_name,
          category: customer.category,
          currency: customer.currency,
          status: customer.status,
        }
      : null,
    wallet,
    subscription,
    recentInvoices: invoices,
    usageSummary: usage,
    apiKeys: keys,
  };
}

/**
 * Builds authorized platform-wide telemetry snapshot for Executive Commercial Operations Agent.
 */
export function buildCommercialOpsContext(db: Database.Database) {
  const topCustomers = db
    .prepare(
      `SELECT c.id, c.organization_name, c.category, c.health_score, c.churn_risk_level, c.churn_probability,
              COALESCE(SUM(u.billed_amount_usd), 0) as usage_revenue_usd,
              COALESCE(SUM(u.margin_usd), 0) as gross_margin_usd
       FROM customers c
       LEFT JOIN api_usage_events u ON u.customer_id = c.id
       GROUP BY c.id
       ORDER BY gross_margin_usd DESC`
    )
    .all();

  const modelProfitability = db
    .prepare(
      `SELECT m.id, m.name, p.name as provider,
              COALESCE(SUM(u.input_tokens + u.output_tokens), 0) as total_tokens,
              COALESCE(SUM(u.billed_amount_usd), 0) as revenue_usd,
              COALESCE(SUM(u.wholesale_cost_usd), 0) as cost_usd,
              COALESCE(SUM(u.margin_usd), 0) as margin_usd
       FROM ai_models m
       JOIN ai_providers p ON p.id = m.provider_id
       LEFT JOIN api_usage_events u ON u.model_id = m.id
       GROUP BY m.id
       ORDER BY margin_usd DESC`
    )
    .all();

  const gpuSummary = db
    .prepare(
      'SELECT cloud_provider, gpu_type, gpu_quantity, available_gpus, gpu_utilization_pct, hourly_cost_usd, status FROM gpu_resources'
    )
    .all();

  const openAlerts = db
    .prepare("SELECT id, customer_id, scenario, risk_score, severity, estimated_exposure_usd, status FROM fraud_alerts WHERE status = 'open'")
    .all();

  const pricingDrafts = db
    .prepare(
      `SELECT pr.id, m.name as model_name, pr.current_output_per_1m, pr.recommended_output_per_1m,
              pr.est_revenue_impact_usd, pr.est_margin_impact_pct, pr.status
       FROM pricing_recommendations pr JOIN ai_models m ON m.id = pr.model_id`
    )
    .all();

  const overdueInvoices = db
    .prepare(
      "SELECT i.invoice_number, c.organization_name, i.total_usd, i.due_at FROM invoices i JOIN customers c ON c.id = i.customer_id WHERE i.status = 'overdue'"
    )
    .all();

  return {
    actualHistoricalAndCurrent: {
      topCustomersByMargin: topCustomers,
      modelProfitability,
      gpuClusterCapacity: gpuSummary,
      openFraudAlerts: openAlerts,
      overdueInvoices,
    },
    aiRecommendations: {
      pendingPricingRecommendations: pricingDrafts,
    },
  };
}
