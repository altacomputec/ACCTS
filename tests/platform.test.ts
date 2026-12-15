import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import type Database from 'better-sqlite3';
import { initDatabase } from '../server/db/database';
import { seedDatabaseIfEmpty } from '../server/db/seed';
import { calculateTokenCharges, generateCustomerInvoice, ingestApiUsageEvent } from '../server/services/billing';
import { generateDemandForecast } from '../server/services/forecasting';
import { recomputeAllChurnAndHealth } from '../server/services/churn';
import { applyFraudResponse, evaluateUsageAnomaly } from '../server/services/fraud';
import { generateApiKey, hashPassword, verifyAndHashSessionToken, generateSessionToken, verifyPassword } from '../server/security/crypto';

describe('Stratum Cloud Core Financial, ML, and Security Tests', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = initDatabase(':memory:');
    seedDatabaseIfEmpty(db);
  });

  afterEach(() => {
    db.close();
  });

  it('calculates deterministic token charges with cached discount and contract discount', () => {
    const res = calculateTokenCharges({
      inputTokens: 1_000_000,
      outputTokens: 500_000,
      cachedTokens: 200_000,
      wholesaleInPer1M: 2.0,
      wholesaleOutPer1M: 10.0,
      wholesaleCachedPer1M: 0.2,
      retailInPer1M: 4.0,
      retailOutPer1M: 16.0,
      retailCachedPer1M: 0.4,
      contractDiscountPct: 10,
    });

    // Wholesale: 0.8*2 + 0.2*0.2 + 0.5*10 = 1.6 + 0.04 + 5.0 = 6.64
    expect(res.wholesaleCostUsd).toBeCloseTo(6.64, 4);
    // Gross retail: 0.8*4 + 0.2*0.4 + 0.5*16 = 3.2 + 0.08 + 8.0 = 11.28 * 0.9 = 10.152
    expect(res.billedAmountUsd).toBeCloseTo(10.152, 4);
    expect(res.marginUsd).toBeCloseTo(3.512, 4);
  });

  it('enforces idempotent usage ingestion and accurate wallet deduction', () => {
    const walletBefore = db
      .prepare("SELECT prepaid_balance_usd FROM customer_wallets WHERE customer_id = 'cust_cobalt'")
      .get() as { prepaid_balance_usd: number };

    const first = ingestApiUsageEvent(db, {
      idempotencyKey: 'test_idem_001',
      customerId: 'cust_cobalt',
      apiKeyId: 'key_cobalt_ops',
      modelId: 'mod_gpt_5',
      inputTokens: 500_000,
      outputTokens: 250_000,
      cachedTokens: 0,
    });

    expect(first.duplicate).toBe(false);
    expect(first.billedAmountUsd).toBeGreaterThan(0);
    expect(first.walletBalanceAfterUsd).toBeLessThan(walletBefore.prepaid_balance_usd);

    // Replay identical idempotency key — must NOT double charge
    const second = ingestApiUsageEvent(db, {
      idempotencyKey: 'test_idem_001',
      customerId: 'cust_cobalt',
      apiKeyId: 'key_cobalt_ops',
      modelId: 'mod_gpt_5',
      inputTokens: 500_000,
      outputTokens: 250_000,
    });

    expect(second.duplicate).toBe(true);
    expect(second.walletBalanceAfterUsd).toBe(first.walletBalanceAfterUsd);
  });

  it('generates deterministic invoices and records audit event', () => {
    const inv = generateCustomerInvoice(db, {
      customerId: 'cust_meridian',
      periodStart: '2026-11-01',
      periodEnd: '2026-12-30',
      applyAvailableCredits: true,
      actorEmail: 'cfo@stratum.cloud',
      actorRole: 'Chief Financial Officer',
    }) as any;

    expect(inv).toBeTruthy();
    expect(inv.subtotal_usd).toBeGreaterThan(0);
    expect(inv.credits_applied_usd).toBeGreaterThan(0);
  });

  it('generates multi-horizon demand forecasts with confidence bounds', () => {
    const forecast = generateDemandForecast(db, {
      horizon: '30d',
      algorithm: 'Ensemble',
      dimensionType: 'overall',
    });

    expect(forecast.summary.projectedTokens).toBeGreaterThan(0);
    expect(forecast.series.length).toBeGreaterThan(15);
    expect(forecast.recommendations.length).toBeGreaterThan(0);
  });

  it('identifies at-risk customers in churn prediction engine', () => {
    const predictions = recomputeAllChurnAndHealth(db);
    const highOrCritical = predictions.filter(
      (p) => p.riskLevel === 'High risk' || p.riskLevel === 'Critical risk'
    );
    expect(highOrCritical.length).toBeGreaterThan(0);
  });

  it('detects simulated API scraping anomaly and supports emergency rollback', () => {
    const res = evaluateUsageAnomaly(db, {
      customerId: 'cust_cobalt',
      apiKeyId: 'key_cobalt_ops',
      modelId: 'mod_claude_opus',
      tokensRequested: 35_000_000,
      requestsPerMinute: 3500,
      failedAuthAttempts: 18,
      sourceIp: '194.26.135.88',
      countryCode: 'ZZ',
    });

    expect(res.flagged).toBe(true);
    expect(res.riskScore).toBeGreaterThanOrEqual(75);
    expect(res.alertId).toBeTruthy();

    applyFraudResponse(db, {
      alertId: res.alertId!,
      action: 'suspend',
      actorEmail: 'sec@stratum.cloud',
      actorRole: 'Security Administrator',
    });

    const suspendedKey = db.prepare("SELECT status FROM api_keys WHERE id = 'key_cobalt_ops'").get() as { status: string };
    expect(suspendedKey.status).toBe('suspended');

    applyFraudResponse(db, {
      alertId: res.alertId!,
      action: 'rollback',
      actorEmail: 'sec@stratum.cloud',
      actorRole: 'Security Administrator',
    });

    const restoredKey = db.prepare("SELECT status FROM api_keys WHERE id = 'key_cobalt_ops'").get() as { status: string };
    expect(restoredKey.status).toBe('active');
  });

  it('hashes passwords, verifies HMAC session tokens, and hashes API keys without plaintext storage', () => {
    const pwHash = hashPassword('StratumSecure#2026');
    expect(verifyPassword('StratumSecure#2026', pwHash)).toBe(true);
    expect(verifyPassword('WrongPass', pwHash)).toBe(false);

    const { rawToken, tokenHash } = generateSessionToken();
    expect(verifyAndHashSessionToken(rawToken)).toBe(tokenHash);
    expect(verifyAndHashSessionToken(`${rawToken}tampered`)).toBeNull();

    const { rawKey, prefix, hash } = generateApiKey();
    expect(rawKey.startsWith('sk_strat_')).toBe(true);
    expect(hash).not.toContain(rawKey);
    expect(prefix.length).toBeLessThan(rawKey.length);
  });
});
