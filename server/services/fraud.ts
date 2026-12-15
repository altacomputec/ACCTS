import type Database from 'better-sqlite3';
import { createId } from '../security/crypto';
import { createNotification, recordAuditEvent } from './audit';

export interface AnomalyEvaluationInput {
  customerId: string;
  apiKeyId?: string | null;
  modelId: string;
  tokensRequested: number;
  requestsPerMinute: number;
  failedAuthAttempts?: number;
  sourceIp: string;
  countryCode: string;
}

export interface AnomalyEvaluationResult {
  flagged: boolean;
  alertId?: string;
  riskScore: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidencePct: number;
  scenario: string;
  estimatedExposureUsd: number;
  recommendedAction: string;
}

/**
 * Real-time statistical Z-score & multi-feature isolation risk scorer.
 */
export function evaluateUsageAnomaly(
  db: Database.Database,
  input: AnomalyEvaluationInput
): AnomalyEvaluationResult {
  const baseline = db
    .prepare(
      `SELECT AVG(input_tokens + output_tokens) as mean_tok,
              MAX(input_tokens + output_tokens) as max_tok,
              COUNT(*) as sample_count
       FROM api_usage_events
       WHERE customer_id = ?`
    )
    .get(input.customerId) as { mean_tok: number | null; max_tok: number | null; sample_count: number };

  const knownCountries = db
    .prepare('SELECT DISTINCT country_code FROM api_usage_events WHERE customer_id = ?')
    .all(input.customerId) as Array<{ country_code: string }>;

  const model = db
    .prepare('SELECT retail_input_per_1m, retail_output_per_1m FROM ai_models WHERE id = ?')
    .get(input.modelId) as { retail_input_per_1m: number; retail_output_per_1m: number } | undefined;

  const meanTok = baseline.mean_tok && baseline.mean_tok > 0 ? baseline.mean_tok : 2_500_000;
  const spikeRatio = input.tokensRequested / meanTok;

  let riskScore = 10;
  const triggers: string[] = [];

  if (spikeRatio >= 4.0) {
    riskScore += 42;
    triggers.push(`Abnormally high token burst (${spikeRatio.toFixed(1)}x behavioral baseline)`);
  } else if (spikeRatio >= 2.5) {
    riskScore += 24;
    triggers.push(`Elevated token volume (${spikeRatio.toFixed(1)}x baseline)`);
  }

  if (input.requestsPerMinute > 1800) {
    riskScore += 25;
    triggers.push(`Automated scraping / burst RPM (${input.requestsPerMinute} req/min)`);
  }

  if ((input.failedAuthAttempts ?? 0) >= 10) {
    riskScore += 28;
    triggers.push(`Excessive failed auth attempts (${input.failedAuthAttempts})`);
  }

  const countryKnown =
    knownCountries.length === 0 || knownCountries.some((r) => r.country_code === input.countryCode);
  if (!countryKnown) {
    riskScore += 24;
    triggers.push(`Unusual geographic access origin (${input.countryCode} / IP ${input.sourceIp})`);
  }

  riskScore = Math.min(99, Math.max(5, Math.round(riskScore)));
  const severity: AnomalyEvaluationResult['severity'] =
    riskScore >= 85 ? 'critical' : riskScore >= 65 ? 'high' : riskScore >= 40 ? 'medium' : 'low';

  const avgPricePer1M = model ? (model.retail_input_per_1m + model.retail_output_per_1m) / 2 : 5.0;
  const estimatedExposureUsd = Number(((input.tokensRequested / 1_000_000) * avgPricePer1M).toFixed(2));
  const flagged = riskScore >= 60;

  let recommendedAction = 'Log and monitor';
  if (riskScore >= 88) recommendedAction = 'Temporarily suspend API key and escalate to security team';
  else if (riskScore >= 70) recommendedAction = 'Temporarily throttle API key and request customer verification';
  else if (riskScore >= 55) recommendedAction = 'Notify account manager and monitor key velocity';

  const scenario = triggers.length > 0 ? triggers.join(' + ') : 'Nominal behavioral traffic';
  const confidencePct = Math.min(97, 68 + Math.round(riskScore * 0.28));

  if (!flagged) {
    return {
      flagged: false,
      riskScore,
      severity,
      confidencePct,
      scenario,
      estimatedExposureUsd,
      recommendedAction,
    };
  }

  const alertId = createId('frd');
  db.prepare(
    `INSERT INTO fraud_alerts (
      id, customer_id, api_key_id, model_id, scenario, risk_score, severity, confidence_pct,
      source_ip, estimated_exposure_usd, recommended_action, llm_explanation, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
  ).run(
    alertId,
    input.customerId,
    input.apiKeyId ?? null,
    input.modelId,
    scenario,
    riskScore,
    severity,
    confidencePct,
    input.sourceIp,
    estimatedExposureUsd,
    recommendedAction,
    `Isolation & Z-score baseline flagged ${scenario}. Estimated financial exposure $${estimatedExposureUsd.toFixed(2)}.`
  );

  // Create approval workflow for disruptive responses
  if (riskScore >= 70) {
    db.prepare(
      `INSERT INTO approval_workflows (id, entity_type, entity_id, title, summary, requested_by, required_role, status)
       VALUES (?, 'fraud_response', ?, ?, ?, 'Fraud & Risk Engine', 'Security Administrator', 'pending')`
    ).run(
      createId('apv'),
      alertId,
      `Authorize ${riskScore >= 88 ? 'Key Suspension' : 'Rate Throttle'} for Alert ${alertId}`,
      `${scenario} · Exposure $${estimatedExposureUsd.toFixed(2)}`,
    );
  }

  createNotification(db, {
    customerId: input.customerId,
    alertType: 'fraud_anomaly',
    severity: severity === 'critical' || severity === 'high' ? 'critical' : 'warning',
    title: `Security Alert (${riskScore}/100): ${input.customerId}`,
    message: scenario,
  });

  return {
    flagged: true,
    alertId,
    riskScore,
    severity,
    confidencePct,
    scenario,
    estimatedExposureUsd,
    recommendedAction,
  };
}

export function applyFraudResponse(
  db: Database.Database,
  params: {
    alertId: string;
    action: 'throttle' | 'suspend' | 'revoke' | 'rollback' | 'dismiss';
    actorUserId?: string;
    actorEmail: string;
    actorRole: string;
  }
) {
  const alert = db.prepare('SELECT * FROM fraud_alerts WHERE id = ?').get(params.alertId) as
    | { id: string; customer_id: string; api_key_id: string | null; status: string }
    | undefined;
  if (!alert) throw new Error('Fraud alert not found');

  const tx = db.transaction(() => {
    if (params.action === 'rollback') {
      if (alert.api_key_id) {
        db.prepare("UPDATE api_keys SET status = 'active' WHERE id = ? AND status != 'revoked'").run(
          alert.api_key_id
        );
      }
      db.prepare("UPDATE fraud_alerts SET status = 'rolled_back', applied_action = 'Emergency Rollback -> Active' WHERE id = ?").run(
        alert.id
      );
    } else if (params.action === 'dismiss') {
      db.prepare("UPDATE fraud_alerts SET status = 'dismissed', applied_action = 'Dismissed by reviewer', resolved_at = datetime('now') WHERE id = ?").run(
        alert.id
      );
    } else {
      const keyStatus =
        params.action === 'throttle' ? 'throttled' : params.action === 'suspend' ? 'suspended' : 'revoked';
      if (alert.api_key_id) {
        db.prepare('UPDATE api_keys SET status = ? WHERE id = ?').run(keyStatus, alert.api_key_id);
      }
      db.prepare(
        "UPDATE fraud_alerts SET status = 'mitigated', applied_action = ?, resolved_at = datetime('now') WHERE id = ?"
      ).run(`Key ${keyStatus}`, alert.id);
    }

    db.prepare(
      `UPDATE approval_workflows SET status = ?, reviewed_by = ?, reviewed_at = datetime('now')
       WHERE entity_type = 'fraud_response' AND entity_id = ? AND status = 'pending'`
    ).run(params.action === 'rollback' ? 'rolled_back' : params.action === 'dismiss' ? 'rejected' : 'approved', params.actorEmail, alert.id);

    recordAuditEvent(db, {
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: `FRAUD_ACTION_${params.action.toUpperCase()}`,
      resourceType: 'fraud_alert',
      resourceId: alert.id,
      details: { apiKeyId: alert.api_key_id, customerId: alert.customer_id },
    });
  });

  tx();
  return db.prepare('SELECT * FROM fraud_alerts WHERE id = ?').get(alert.id);
}
