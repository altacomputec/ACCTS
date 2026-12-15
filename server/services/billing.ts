import type Database from 'better-sqlite3';
import { createId } from '../security/crypto';
import { createNotification, recordAuditEvent } from './audit';

export interface UsageIngestionInput {
  idempotencyKey: string;
  customerId: string;
  apiKeyId?: string | null;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
  latencyMs?: number;
  statusCode?: number;
  sourceIp?: string;
  countryCode?: string;
}

export interface UsageIngestionResult {
  duplicate: boolean;
  eventId: string;
  wholesaleCostUsd: number;
  billedAmountUsd: number;
  marginUsd: number;
  walletBalanceAfterUsd: number;
}

export function calculateTokenCharges(params: {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  wholesaleInPer1M: number;
  wholesaleOutPer1M: number;
  wholesaleCachedPer1M: number;
  retailInPer1M: number;
  retailOutPer1M: number;
  retailCachedPer1M: number;
  contractDiscountPct?: number;
}): { wholesaleCostUsd: number; billedAmountUsd: number; marginUsd: number } {
  const safeCached = Math.min(Math.max(0, params.cachedTokens), Math.max(0, params.inputTokens));
  const uncachedInput = Math.max(0, params.inputTokens - safeCached);
  const safeOutput = Math.max(0, params.outputTokens);

  const wholesaleCostUsd = Number(
    (
      (uncachedInput / 1_000_000) * params.wholesaleInPer1M +
      (safeCached / 1_000_000) * params.wholesaleCachedPer1M +
      (safeOutput / 1_000_000) * params.wholesaleOutPer1M
    ).toFixed(6)
  );

  const grossRetail =
    (uncachedInput / 1_000_000) * params.retailInPer1M +
    (safeCached / 1_000_000) * params.retailCachedPer1M +
    (safeOutput / 1_000_000) * params.retailOutPer1M;

  const discountMult = 1 - Math.min(50, Math.max(0, params.contractDiscountPct ?? 0)) / 100;
  const billedAmountUsd = Number((grossRetail * discountMult).toFixed(6));
  const marginUsd = Number((billedAmountUsd - wholesaleCostUsd).toFixed(6));

  return { wholesaleCostUsd, billedAmountUsd, marginUsd };
}

/**
 * Deterministic, idempotent usage ingestion & wallet credit deduction.
 */
export function ingestApiUsageEvent(
  db: Database.Database,
  input: UsageIngestionInput
): UsageIngestionResult {
  const existing = db
    .prepare(
      'SELECT id, wholesale_cost_usd, billed_amount_usd, margin_usd FROM api_usage_events WHERE idempotency_key = ?'
    )
    .get(input.idempotencyKey) as
    | { id: string; wholesale_cost_usd: number; billed_amount_usd: number; margin_usd: number }
    | undefined;

  if (existing) {
    const wallet = db
      .prepare('SELECT prepaid_balance_usd FROM customer_wallets WHERE customer_id = ?')
      .get(input.customerId) as { prepaid_balance_usd: number } | undefined;
    return {
      duplicate: true,
      eventId: existing.id,
      wholesaleCostUsd: existing.wholesale_cost_usd,
      billedAmountUsd: existing.billed_amount_usd,
      marginUsd: existing.margin_usd,
      walletBalanceAfterUsd: wallet?.prepaid_balance_usd ?? 0,
    };
  }

  const model = db.prepare('SELECT * FROM ai_models WHERE id = ?').get(input.modelId) as
    | {
        id: string;
        wholesale_input_per_1m: number;
        wholesale_output_per_1m: number;
        wholesale_cached_per_1m: number;
        retail_input_per_1m: number;
        retail_output_per_1m: number;
        retail_cached_per_1m: number;
      }
    | undefined;

  if (!model) {
    throw new Error(`Unknown AI model: ${input.modelId}`);
  }

  const contract = db
    .prepare("SELECT discount_pct FROM contracts WHERE customer_id = ? AND status = 'active' LIMIT 1")
    .get(input.customerId) as { discount_pct: number } | undefined;

  const charges = calculateTokenCharges({
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    cachedTokens: input.cachedTokens ?? 0,
    wholesaleInPer1M: model.wholesale_input_per_1m,
    wholesaleOutPer1M: model.wholesale_output_per_1m,
    wholesaleCachedPer1M: model.wholesale_cached_per_1m,
    retailInPer1M: model.retail_input_per_1m,
    retailOutPer1M: model.retail_output_per_1m,
    retailCachedPer1M: model.retail_cached_per_1m,
    contractDiscountPct: contract?.discount_pct ?? 0,
  });

  const eventId = createId('usg');

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO api_usage_events (
        id, idempotency_key, customer_id, api_key_id, model_id,
        input_tokens, output_tokens, cached_tokens, latency_ms, status_code,
        source_ip, country_code, wholesale_cost_usd, billed_amount_usd, margin_usd
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      eventId,
      input.idempotencyKey,
      input.customerId,
      input.apiKeyId ?? null,
      input.modelId,
      Math.max(0, Math.round(input.inputTokens)),
      Math.max(0, Math.round(input.outputTokens)),
      Math.max(0, Math.round(input.cachedTokens ?? 0)),
      Math.max(10, Math.round(input.latencyMs ?? 240)),
      input.statusCode ?? 200,
      input.sourceIp ?? '198.51.100.12',
      input.countryCode ?? 'US',
      charges.wholesaleCostUsd,
      charges.billedAmountUsd,
      charges.marginUsd
    );

    if (input.apiKeyId) {
      db.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").run(input.apiKeyId);
    }

    const wallet = db
      .prepare('SELECT prepaid_balance_usd FROM customer_wallets WHERE customer_id = ?')
      .get(input.customerId) as { prepaid_balance_usd: number } | undefined;

    let balanceAfter = wallet?.prepaid_balance_usd ?? 0;
    if (wallet && charges.billedAmountUsd > 0) {
      const deduct = Math.min(wallet.prepaid_balance_usd, charges.billedAmountUsd);
      if (deduct > 0) {
        balanceAfter = Number((wallet.prepaid_balance_usd - deduct).toFixed(4));
        db.prepare(
          "UPDATE customer_wallets SET prepaid_balance_usd = ?, updated_at = datetime('now') WHERE customer_id = ?"
        ).run(balanceAfter, input.customerId);

        db.prepare(
          `INSERT INTO credit_transactions (id, customer_id, tx_type, amount_usd, balance_after_usd, reference_id, description)
           VALUES (?, ?, 'usage_deduction', ?, ?, ?, ?)`
        ).run(
          createId('ctx'),
          input.customerId,
          -Number(deduct.toFixed(4)),
          balanceAfter,
          eventId,
          `Metered token usage for ${input.modelId}`
        );

        if (balanceAfter < 250) {
          createNotification(db, {
            customerId: input.customerId,
            alertType: 'low_credit_balance',
            severity: balanceAfter < 50 ? 'critical' : 'warning',
            title: 'Low Prepaid Credit Balance',
            message: `Customer ${input.customerId} prepaid balance dropped to $${balanceAfter.toFixed(2)}.`,
          });
        }
      }
    }

    return balanceAfter;
  });

  const walletBalanceAfterUsd = tx();
  return {
    duplicate: false,
    eventId,
    wholesaleCostUsd: charges.wholesaleCostUsd,
    billedAmountUsd: charges.billedAmountUsd,
    marginUsd: charges.marginUsd,
    walletBalanceAfterUsd,
  };
}

/**
 * Deterministic invoice generation aggregating unbilled subscription & token usage.
 */
export function generateCustomerInvoice(
  db: Database.Database,
  params: {
    customerId: string;
    periodStart: string;
    periodEnd: string;
    applyAvailableCredits?: boolean;
    actorEmail: string;
    actorRole: string;
  }
) {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(params.customerId) as
    | { id: string; organization_name: string; currency: string; tax_rate_pct: number }
    | undefined;
  if (!customer) throw new Error('Customer not found');

  const sub = db
    .prepare(
      "SELECT s.*, p.name as product_name FROM subscriptions s JOIN products p ON p.id = s.product_id WHERE s.customer_id = ? AND s.status IN ('active','past_due') LIMIT 1"
    )
    .get(params.customerId) as { monthly_recurring_usd: number; product_name: string } | undefined;

  const usageAgg = db
    .prepare(
      `SELECT COALESCE(SUM(billed_amount_usd), 0) as usage_total,
              COALESCE(SUM(input_tokens + output_tokens), 0) as total_tokens
       FROM api_usage_events
       WHERE customer_id = ? AND date(created_at) BETWEEN date(?) AND date(?)`
    )
    .get(params.customerId, params.periodStart, params.periodEnd) as {
    usage_total: number;
    total_tokens: number;
  };

  const contract = db
    .prepare("SELECT discount_pct FROM contracts WHERE customer_id = ? AND status = 'active' LIMIT 1")
    .get(params.customerId) as { discount_pct: number } | undefined;

  const wallet = db
    .prepare('SELECT prepaid_balance_usd FROM customer_wallets WHERE customer_id = ?')
    .get(params.customerId) as { prepaid_balance_usd: number } | undefined;

  const subAmount = Number((sub?.monthly_recurring_usd ?? 0).toFixed(2));
  const usageAmount = Number(usageAgg.usage_total.toFixed(2));
  const subtotal = Number((subAmount + usageAmount).toFixed(2));
  const discountRate = (contract?.discount_pct ?? 0) / 100;
  const discountUsd = Number((subAmount * discountRate).toFixed(2));
  const taxableBase = Math.max(0, subtotal - discountUsd);
  const taxUsd = Number(((taxableBase * (customer.tax_rate_pct || 0)) / 100).toFixed(2));
  const preCreditTotal = Number((taxableBase + taxUsd).toFixed(2));

  let creditsApplied = 0;
  if (params.applyAvailableCredits && wallet && wallet.prepaid_balance_usd > 0) {
    creditsApplied = Number(Math.min(wallet.prepaid_balance_usd, preCreditTotal).toFixed(2));
  }

  const totalUsd = Number(Math.max(0, preCreditTotal - creditsApplied).toFixed(2));
  const invoiceId = createId('inv');
  const invoiceNumber = `INV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
  const status = totalUsd === 0 ? 'paid' : 'issued';

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO invoices (
        id, invoice_number, customer_id, billing_period_start, billing_period_end,
        currency, subtotal_usd, discount_usd, tax_usd, credits_applied_usd, total_usd,
        amount_paid_usd, status, due_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, date('now', '+15 days'))`
    ).run(
      invoiceId,
      invoiceNumber,
      params.customerId,
      params.periodStart,
      params.periodEnd,
      customer.currency,
      subtotal,
      discountUsd,
      taxUsd,
      creditsApplied,
      totalUsd,
      totalUsd === 0 ? 0 : 0,
      status
    );

    if (subAmount > 0) {
      db.prepare(
        `INSERT INTO invoice_items (id, invoice_id, description, category, quantity, unit_price_usd, amount_usd)
         VALUES (?, ?, ?, 'Subscription', 1, ?, ?)`
      ).run(createId('iit'), invoiceId, sub?.product_name ?? 'Platform Subscription', subAmount, subAmount);
    }
    if (usageAmount > 0) {
      db.prepare(
        `INSERT INTO invoice_items (id, invoice_id, description, category, quantity, unit_price_usd, amount_usd)
         VALUES (?, ?, ?, 'Token Consumption', ?, ?, ?)`
      ).run(
        createId('iit'),
        invoiceId,
        `API Token Consumption (${(usageAgg.total_tokens / 1_000_000).toFixed(2)}M tokens)`,
        Number((usageAgg.total_tokens / 1_000_000).toFixed(2)),
        usageAgg.total_tokens > 0 ? Number((usageAmount / (usageAgg.total_tokens / 1_000_000)).toFixed(4)) : 0,
        usageAmount
      );
    }

    if (creditsApplied > 0 && wallet) {
      const nextBal = Number((wallet.prepaid_balance_usd - creditsApplied).toFixed(2));
      db.prepare("UPDATE customer_wallets SET prepaid_balance_usd = ?, updated_at = datetime('now') WHERE customer_id = ?").run(
        nextBal,
        params.customerId
      );
      db.prepare(
        `INSERT INTO credit_transactions (id, customer_id, tx_type, amount_usd, balance_after_usd, reference_id, description)
         VALUES (?, ?, 'usage_deduction', ?, ?, ?, ?)`
      ).run(createId('ctx'), params.customerId, -creditsApplied, nextBal, invoiceId, `Credits applied to ${invoiceNumber}`);
    }

    recordAuditEvent(db, {
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: 'INVOICE_GENERATED',
      resourceType: 'invoice',
      resourceId: invoiceId,
      details: { invoiceNumber, customerId: params.customerId, totalUsd, creditsApplied },
    });
  });

  tx();
  return db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
}
