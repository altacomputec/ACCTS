import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Plus, RefreshCw, RotateCcw, ShieldAlert, Sparkles, X } from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/api';

interface ChurnFraudInfraModuleProps {
  mode: 'intelligence' | 'fraud' | 'infrastructure';
}

export const ChurnFraudInfraModule: React.FC<ChurnFraudInfraModuleProps> = ({ mode }) => {
  const [churnList, setChurnList] = useState<any[]>([]);
  const [draftLoadingId, setDraftLoadingId] = useState<string | null>(null);
  const [churnError, setChurnError] = useState<string | null>(null);

  const [fraudData, setFraudData] = useState<any>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [simCustomerId, setSimCustomerId] = useState('cust_halcyon');
  const [simScenario, setSimScenario] = useState('scraping');
  const [fraudBusyId, setFraudBusyId] = useState<string | null>(null);
  const [fraudError, setFraudError] = useState<string | null>(null);

  const [clusters, setClusters] = useState<any[]>([]);
  const [showAddCluster, setShowAddCluster] = useState(false);
  const [clusterForm, setClusterForm] = useState({
    cloudProvider: 'CoreWeave',
    environmentType: 'Dedicated GPU',
    region: 'us-west-2',
    gpuType: 'NVIDIA H200 141GB',
    gpuQuantity: '16',
    hourlyCostUsd: '3.20',
    hourlyRetailUsd: '5.35',
  });

  const load = async () => {
    if (mode === 'intelligence') {
      const res = await apiFetch('/churn');
      setChurnList(res.predictions);
    } else if (mode === 'fraud') {
      const [fRes, cRes] = await Promise.all([apiFetch('/fraud/overview'), apiFetch('/customers')]);
      setFraudData(fRes);
      setCustomers(cRes.customers);
    } else {
      const res = await apiFetch('/infrastructure');
      setClusters(res.clusters);
    }
  };

  useEffect(() => {
    load();
  }, [mode]);

  const handleDraftRetention = async (customerId: string) => {
    setDraftLoadingId(customerId);
    setChurnError(null);
    try {
      await apiFetch(`/churn/${customerId}/draft-retention`, { method: 'POST' });
      await load();
    } catch (err: any) {
      setChurnError(err?.message || 'Unable to generate retention draft');
    } finally {
      setDraftLoadingId(null);
    }
  };

  const handleApproveRetention = async (customerId: string, action: 'approve' | 'dismiss') => {
    await apiFetch(`/churn/${customerId}/approve-retention`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    load();
  };

  const handleSimulateFraud = async () => {
    setFraudError(null);
    await apiFetch('/fraud/simulate', {
      method: 'POST',
      body: JSON.stringify({ customerId: simCustomerId, scenarioType: simScenario }),
    });
    load();
  };

  const handleFraudAction = async (alertId: string, action: 'throttle' | 'suspend' | 'revoke' | 'rollback' | 'dismiss') => {
    setFraudError(null);
    try {
      await apiFetch(`/fraud/alerts/${alertId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      load();
    } catch (err: any) {
      setFraudError(err?.message || 'Fraud policy action failed');
    }
  };

  const handleInvestigate = async (alertId: string) => {
    setFraudBusyId(alertId);
    setFraudError(null);
    try {
      await apiFetch(`/fraud/alerts/${alertId}/investigate`, { method: 'POST' });
      await load();
    } catch (err: any) {
      setFraudError(err?.message || 'LLM investigation failed');
    } finally {
      setFraudBusyId(null);
    }
  };

  const handleAddCluster = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/infrastructure/clusters', { method: 'POST', body: JSON.stringify(clusterForm) });
    setShowAddCluster(false);
    load();
  };

  if (mode === 'intelligence') {
    const atRiskRev = churnList
      .filter((c) => c.riskLevel === 'High risk' || c.riskLevel === 'Critical risk')
      .reduce((s, c) => s + c.revenueAtRiskUsd, 0);

    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">AI Churn Prediction &amp; Automated Retention Agent</h3>
            <p className="text-xs text-slate-500">
              ML risk scoring across consumption velocity, payment defaults, support friction, and product adoption. Retention emails require human approval.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <div>
              <span className="text-slate-500 block">Revenue at High/Critical Risk</span>
              <span className="font-mono tabular-nums text-base font-semibold text-red-700">
                {formatCurrency(atRiskRev)}
              </span>
            </div>
            <button
              onClick={load}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#DCE5EF] rounded-lg font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Recompute Scores
            </button>
          </div>
        </div>

        {churnError && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
            {churnError}
          </div>
        )}

        <div className="space-y-4">
          {churnList.map((item) => (
            <div key={item.id} className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">
                    {item.category} · Health {item.healthScore}/100 · Window {item.predictedWindowDays} days
                  </p>
                  <h4 className="mt-0.5 text-sm font-semibold text-slate-900">{item.organizationName}</h4>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div className="text-right">
                    <span
                      className={`font-semibold ${
                        item.riskLevel === 'Critical risk' || item.riskLevel === 'High risk'
                          ? 'text-red-700'
                          : item.riskLevel === 'Medium risk'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {item.riskLevel} ({Math.round(item.churnProbability * 100)}%)
                    </span>
                    <p className="font-mono tabular-nums text-slate-500">
                      At Risk: {formatCurrency(item.revenueAtRiskUsd)}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDraftRetention(item.customerId)}
                    disabled={draftLoadingId === item.customerId}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0068B7] text-white rounded-lg font-medium hover:bg-[#005291] disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {draftLoadingId === item.customerId ? 'Drafting...' : 'Draft Retention Email'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                <div className="p-3 bg-slate-50 border border-[#DCE5EF] rounded-lg">
                  <p className="font-semibold text-slate-800 mb-1">Detected Risk Indicators</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                    {item.riskFactors.map((f: string, idx: number) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div className="p-3 bg-slate-50 border border-[#DCE5EF] rounded-lg">
                  <p className="font-semibold text-slate-800 mb-1">Recommended Retention Intervention</p>
                  <p className="text-slate-600 leading-relaxed">{item.recommendedIntervention}</p>
                </div>
              </div>

              {item.retentionDraftEmail && (
                <div className="p-4 border border-[#DCE5EF] rounded-lg bg-white space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">
                      AI Account Manager Draft · Approval Status: {item.retentionStatus.replace(/_/g, ' ')}
                    </span>
                    {item.retentionStatus === 'pending_approval' && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleApproveRetention(item.customerId, 'approve')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#3F8E5B] text-white rounded font-medium hover:bg-[#2D7046]"
                        >
                          <Check className="w-3 h-3" />
                          Approve &amp; Queue Send
                        </button>
                        <button
                          onClick={() => handleApproveRetention(item.customerId, 'dismiss')}
                          className="px-2.5 py-1 border border-[#DCE5EF] text-slate-600 rounded"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                  <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                    {item.retentionDraftEmail}
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'fraud') {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Real-Time Fraud, Abuse &amp; Revenue Leakage Center</h3>
            <p className="text-xs text-slate-500">
              Statistical Z-score &amp; multi-feature outlier detection with policy-gated key throttling, suspension, and emergency rollback
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={simCustomerId}
              onChange={(e) => setSimCustomerId(e.target.value)}
              className="px-3 py-2 border border-[#DCE5EF] rounded-lg"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.organization_name}
                </option>
              ))}
            </select>
            <select
              value={simScenario}
              onChange={(e) => setSimScenario(e.target.value)}
              className="px-3 py-2 border border-[#DCE5EF] rounded-lg"
            >
              <option value="scraping">Automated Scraping + Geo Anomaly</option>
              <option value="credential_stuffing">Credential Stuffing + Burst</option>
            </select>
            <button
              onClick={handleSimulateFraud}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-700 text-white font-medium rounded-lg hover:bg-red-800"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Simulate Suspicious API Traffic
            </button>
          </div>
        </div>

        {fraudError && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
            {fraudError}
          </div>
        )}

        <div className="space-y-4">
          {(fraudData?.alerts || []).map((a: any) => (
            <div key={a.id} className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">
                    {a.organization_name} · Key <span className="font-mono">{a.key_prefix || 'N/A'}</span> ({a.key_status || 'n/a'}) · IP{' '}
                    <span className="font-mono">{a.source_ip}</span> · {a.created_at}
                  </p>
                  <h4 className="mt-1 text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    {a.scenario}
                  </h4>
                </div>
                <div className="text-right font-mono tabular-nums text-xs">
                  <span
                    className={`font-bold text-sm ${
                      a.risk_score >= 80 ? 'text-red-700' : a.risk_score >= 60 ? 'text-amber-700' : 'text-slate-700'
                    }`}
                  >
                    Risk {a.risk_score}/100 ({a.severity})
                  </span>
                  <p className="text-slate-600">
                    Exposure {formatCurrency(a.estimated_exposure_usd)} · Conf {a.confidence_pct}%
                  </p>
                </div>
              </div>

              {a.llm_explanation && (
                <div className="p-3.5 bg-slate-50 border border-[#DCE5EF] rounded-lg text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {a.llm_explanation}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-600">
                  Status: <strong className="text-slate-900">{a.status}</strong> · Recommended: {a.recommended_action}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleInvestigate(a.id)}
                    disabled={fraudBusyId === a.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#DCE5EF] rounded-lg font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    {fraudBusyId === a.id ? 'Analyzing...' : 'AI Investigation Brief'}
                  </button>
                  {a.status === 'open' && (
                    <>
                      <button
                        onClick={() => handleFraudAction(a.id, 'throttle')}
                        className="px-2.5 py-1.5 bg-amber-600 text-white rounded-lg font-medium hover:bg-amber-700"
                      >
                        Throttle Key
                      </button>
                      <button
                        onClick={() => handleFraudAction(a.id, 'suspend')}
                        className="px-2.5 py-1.5 bg-red-700 text-white rounded-lg font-medium hover:bg-red-800"
                      >
                        Suspend Key
                      </button>
                      <button
                        onClick={() => handleFraudAction(a.id, 'dismiss')}
                        className="px-2.5 py-1.5 border border-[#DCE5EF] text-slate-600 rounded-lg"
                      >
                        Dismiss
                      </button>
                    </>
                  )}
                  {a.status === 'mitigated' && (
                    <button
                      onClick={() => handleFraudAction(a.id, 'rollback')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#CBD7E6] text-slate-800 rounded-lg font-medium hover:bg-slate-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Emergency Rollback
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // GPU & Cloud Infrastructure Capacity Management
  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#DCE5EF] rounded-xl px-5 py-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Multi-Cloud &amp; Dedicated GPU Fleet Management</h3>
          <p className="text-xs text-slate-500">
            Real-time compute utilization, VRAM saturation, deployed model pools, and unit economics across public, hybrid, and on-premises clusters
          </p>
        </div>
        <button
          onClick={() => setShowAddCluster(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0068B7] text-white text-xs font-medium rounded-lg hover:bg-[#005291]"
        >
          <Plus className="w-3.5 h-3.5" />
          Provision GPU Pool
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {clusters.map((g) => (
          <div key={g.id} className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs text-slate-500">
                  {g.cloud_provider} · {g.environment_type} · {g.region}
                </p>
                <h4 className="mt-0.5 text-base font-semibold text-slate-900">{g.gpu_type}</h4>
                <p className="text-xs text-slate-500 font-mono">{g.infra_account} · {g.commitment_type}</p>
              </div>
              <span
                className={`text-xs font-semibold ${
                  g.status === 'saturated'
                    ? 'text-red-700'
                    : g.status === 'high_load'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {g.status.replace(/_/g, ' ')}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs bg-slate-50 border border-[#DCE5EF] rounded-lg p-3">
              <div>
                <span className="text-slate-500 block">GPUs (Free / Total)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {g.available_gpus} / {g.gpu_quantity}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">GPU / VRAM Util</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {g.gpu_utilization_pct}% / {g.memory_utilization_pct}%
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Throughput</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {g.inference_throughput_tps.toLocaleString()} tok/s
                </span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-xs text-slate-600 tabular-nums">
              <div>CPU: <span className="font-mono text-slate-900">{g.cpu_utilization_pct}%</span></div>
              <div>RAM: <span className="font-mono text-slate-900">{g.ram_utilization_pct}%</span></div>
              <div>Disk: <span className="font-mono text-slate-900">{g.storage_utilization_pct}%</span></div>
              <div>Net: <span className="font-mono text-slate-900">{g.network_bandwidth_gbps} Gbps</span></div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                Cost <strong className="font-mono text-slate-900">${g.hourly_cost_usd.toFixed(2)}/hr</strong> · Retail{' '}
                <strong className="font-mono text-emerald-700">${g.hourly_retail_usd.toFixed(2)}/hr</strong>
              </span>
              <span className="font-mono tabular-nums text-slate-700">
                {g.compute_hours_30d.toLocaleString()} hrs (30d)
              </span>
            </div>
          </div>
        ))}
      </div>

      {showAddCluster && (
        <div className="fixed inset-0 bg-[#14422B]/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE5EF] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE5EF]">
              <h3 className="text-base font-semibold text-slate-900">Provision GPU Capacity Pool</h3>
              <button onClick={() => setShowAddCluster(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddCluster} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Provider</label>
                  <input
                    required
                    value={clusterForm.cloudProvider}
                    onChange={(e) => setClusterForm({ ...clusterForm, cloudProvider: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Environment</label>
                  <select
                    value={clusterForm.environmentType}
                    onChange={(e) => setClusterForm({ ...clusterForm, environmentType: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                  >
                    <option value="Dedicated GPU">Dedicated GPU</option>
                    <option value="Public Cloud">Public Cloud</option>
                    <option value="Private Cloud">Private Cloud</option>
                    <option value="On-Premises">On-Premises</option>
                    <option value="Hybrid Cloud">Hybrid Cloud</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">GPU Hardware</label>
                  <input
                    required
                    value={clusterForm.gpuType}
                    onChange={(e) => setClusterForm({ ...clusterForm, gpuType: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">GPU Count</label>
                  <input
                    type="number"
                    value={clusterForm.gpuQuantity}
                    onChange={(e) => setClusterForm({ ...clusterForm, gpuQuantity: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCluster(false)}
                  className="px-4 py-2 border border-[#CBD7E6] rounded-lg text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0068B7] text-white rounded-lg hover:bg-[#005291]">
                  Provision Pool
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
