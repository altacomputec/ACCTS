import React, { useEffect, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, RotateCcw, Sparkles, X } from 'lucide-react';
import { apiFetch, formatCurrency, formatTokens } from '../lib/api';

interface ForecastingPricingModuleProps {
  mode: 'forecasting' | 'pricing';
}

export const ForecastingPricingModule: React.FC<ForecastingPricingModuleProps> = ({ mode }) => {
  // Forecasting State
  const [horizon, setHorizon] = useState<'24h' | '7d' | '30d' | '90d' | '12m'>('30d');
  const [algorithm, setAlgorithm] = useState<'Ensemble' | 'Prophet-Seasonal' | 'XGBoost-Features' | 'TimeSeries-Holt'>(
    'Ensemble'
  );
  const [dimensionType, setDimensionType] = useState<'overall' | 'model' | 'segment'>('overall');
  const [dimensionKey, setDimensionKey] = useState('all');
  const [forecast, setForecast] = useState<any>(null);

  // Dynamic Pricing State
  const [pricingData, setPricingData] = useState<any>(null);
  const [models, setModels] = useState<any[]>([]);
  const [genModelId, setGenModelId] = useState('mod_gpt_5');
  const [targetMargin, setTargetMargin] = useState('40');
  const [pricingError, setPricingError] = useState<string | null>(null);

  const loadForecast = async () => {
    const res = await apiFetch(
      `/forecasts?horizon=${horizon}&algorithm=${algorithm}&dimensionType=${dimensionType}&dimensionKey=${dimensionKey}`
    );
    setForecast(res);
  };

  const loadPricing = async () => {
    const [pRes, mRes] = await Promise.all([apiFetch('/pricing/overview'), apiFetch('/models')]);
    setPricingData(pRes);
    setModels(mRes.models);
  };

  useEffect(() => {
    if (mode === 'forecasting') {
      loadForecast();
    } else {
      loadPricing();
    }
  }, [mode, horizon, algorithm, dimensionType, dimensionKey]);

  const handleRecAction = async (id: string, status: 'approved' | 'dismissed') => {
    await apiFetch(`/forecasts/recommendations/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    loadForecast();
  };

  const handleGeneratePricingDraft = async () => {
    setPricingError(null);
    await apiFetch('/pricing/recommendations/generate', {
      method: 'POST',
      body: JSON.stringify({ modelId: genModelId, targetMarginPct: Number(targetMargin) }),
    });
    loadPricing();
  };

  const handlePricingAction = async (id: string, action: 'approve' | 'reject' | 'rollback') => {
    setPricingError(null);
    try {
      await apiFetch(`/pricing/recommendations/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      loadPricing();
    } catch (err: any) {
      setPricingError(err?.message || 'Pricing governance action failed');
    }
  };

  if (mode === 'forecasting') {
    if (!forecast) {
      return <div className="h-80 bg-white border border-[#DCE5EF] rounded-xl animate-pulse" />;
    }

    return (
      <div className="space-y-6">
        {/* Controls */}
        <div className="bg-white border border-[#DCE5EF] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#EFF4F9] rounded-lg">
              {(['24h', '7d', '30d', '90d', '12m'] as const).map((h) => (
                <button
                  key={h}
                  onClick={() => setHorizon(h)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    horizon === h ? 'bg-white text-[#0068B7] shadow-sm' : 'text-slate-600 hover:text-[#14422B]'
                  }`}
                >
                  {h.toUpperCase()}
                </button>
              ))}
            </div>

            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as any)}
              className="px-3 py-1.5 text-xs font-medium border border-[#DCE5EF] rounded-lg bg-white text-slate-700"
            >
              <option value="Ensemble">Adaptive Ensemble (Auto-Best)</option>
              <option value="Prophet-Seasonal">Prophet-Style Trend + Seasonal</option>
              <option value="XGBoost-Features">Gradient-Boosted Feature Regression</option>
              <option value="TimeSeries-Holt">Holt Exponential Smoothing</option>
            </select>

            <select
              value={`${dimensionType}:${dimensionKey}`}
              onChange={(e) => {
                const [t, k] = e.target.value.split(':');
                setDimensionType(t as any);
                setDimensionKey(k);
              }}
              className="px-3 py-1.5 text-xs font-medium border border-[#DCE5EF] rounded-lg bg-white text-slate-700"
            >
              <option value="overall:all">All Platform Demand</option>
              <option value="segment:Enterprise">Segment: Enterprise</option>
              <option value="segment:Institutional">Segment: Institutional</option>
              <option value="segment:SME">Segment: SME</option>
              <option value="model:mod_claude_sonnet">Model: Claude Sonnet 4</option>
              <option value="model:mod_gemini_hydrogen">Model: Gemini 4 Hydrogen</option>
              <option value="model:mod_llama_405b">Model: Llama 3.3 405B Dedicated</option>
            </select>
          </div>

          <span className="text-xs text-slate-500 font-mono">
            {forecast.modelVersion} · MAPE {forecast.mapePct}% · Freshness: {forecast.dataFreshness}
          </span>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
            <p className="text-xs text-slate-500">Projected Token Demand</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {formatTokens(forecast.summary.projectedTokens)}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Confidence {forecast.confidencePct}%
            </p>
          </div>
          <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
            <p className="text-xs text-slate-500">Peak Daily Demand</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {formatTokens(forecast.summary.projectedPeakDailyTokens)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Tokens / 24h peak</p>
          </div>
          <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
            <p className="text-xs text-slate-500">Projected Revenue</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {formatCurrency(forecast.summary.projectedRevenueUsd)}
            </p>
            <p className="mt-1 text-xs text-emerald-700 tabular-nums">
              {forecast.summary.projectedGrossMarginPct}% Forecast Margin
            </p>
          </div>
          <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
            <p className="text-xs text-slate-500">Projected Model Cost</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {formatCurrency(forecast.summary.projectedCostUsd)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Wholesale obligation</p>
          </div>
          <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
            <p className="text-xs text-slate-500">Required GPU Hours</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {forecast.summary.projectedGpuHours.toLocaleString()} hrs
            </p>
            <p className="mt-1 text-xs text-slate-500">H100 / H200 equivalent</p>
          </div>
        </div>

        {/* Confidence Band Chart + Key Influencing Variables */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-[#DCE5EF] rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Token Demand Forecast with 95% Confidence Interval ({horizon.toUpperCase()})
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Historical actuals transitioning into predicted trajectory with upper/lower uncertainty bounds
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={forecast.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => formatTokens(v)} />
                  <Tooltip formatter={(val: any) => [formatTokens(Number(val)), '']} />
                  <Area type="monotone" dataKey="upperBound" name="Upper 95%" stroke="none" fill="#BFDBFE" fillOpacity={0.35} />
                  <Area type="monotone" dataKey="lowerBound" name="Lower 95%" stroke="none" fill="#ffffff" fillOpacity={1} />
                  <Line type="monotone" dataKey="predictedTokens" name="Predicted Tokens" stroke="#0068B7" strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="actualTokens" name="Actual Historical" stroke="#3F8E5B" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Key Influencing Variables</h3>
              <p className="text-xs text-slate-500">Feature attribution drivers in current horizon</p>
            </div>
            <div className="divide-y divide-slate-100">
              {forecast.influencingVariables.map((v: any) => (
                <div key={v.factor} className="py-3 flex items-center justify-between text-xs gap-2">
                  <span className="text-slate-700">{v.factor}</span>
                  <span
                    className={`font-mono tabular-nums font-semibold whitespace-nowrap ${
                      v.direction === 'up' ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {v.impactPct >= 0 ? '+' : ''}
                    {v.impactPct}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Explainable Capacity Recommendations */}
        <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EF]">
            <h3 className="text-sm font-semibold text-slate-900">Intelligent Capacity &amp; Procurement Recommendations</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {forecast.recommendations.map((rec: any) => (
              <div key={rec.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl">
                  <p className="text-xs text-slate-500">
                    Priority: <span className={rec.priority === 'high' ? 'text-red-700 font-semibold' : 'text-amber-700 font-medium'}>{rec.priority}</span>
                    <span className="mx-1.5">·</span>
                    Target: {rec.targetResource}
                    <span className="mx-1.5">·</span>
                    Estimated Impact: <span className="font-mono font-semibold text-emerald-700">{formatCurrency(rec.estimatedImpactUsd)}</span>
                  </p>
                  <h4 className="mt-1 text-sm font-semibold text-slate-900">{rec.actionType}</h4>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{rec.explanation}</p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {rec.status === 'pending' ? (
                    <>
                      <button
                        onClick={() => handleRecAction(rec.id, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0068B7] text-white rounded-lg font-medium hover:bg-[#005291]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve Action
                      </button>
                      <button
                        onClick={() => handleRecAction(rec.id, 'dismissed')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#DCE5EF] text-slate-600 rounded-lg hover:bg-slate-50"
                      >
                        Dismiss
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-500 font-medium capitalize">{rec.status}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Dynamic Pricing Engine & Governance
  return (
    <div className="space-y-6">
      {pricingError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
          {pricingError}
        </div>
      )}

      {/* Generate Pricing Draft Control */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">AI Dynamic Pricing Recommendation Engine</h3>
          <p className="text-xs text-slate-500">
            Pricing drafts never auto-publish. Requires CFO / Commercial Manager approval and enforces a 20% gross margin floor.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={genModelId}
            onChange={(e) => setGenModelId(e.target.value)}
            className="px-3 py-2 border border-[#DCE5EF] rounded-lg"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={targetMargin}
            onChange={(e) => setTargetMargin(e.target.value)}
            className="w-20 px-3 py-2 border border-[#DCE5EF] rounded-lg font-mono"
            title="Target Margin %"
          />
          <span className="text-slate-500">% target margin</span>
          <button
            onClick={handleGeneratePricingDraft}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Generate Pricing Draft
          </button>
        </div>
      </div>

      {/* Recommendations Governance Queue */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5EF]">
          <h3 className="text-sm font-semibold text-slate-900">Pricing Proposals &amp; Governance Approvals</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {(pricingData?.recommendations || []).map((rec: any) => (
            <div key={rec.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">
                    {rec.provider_name} · Status:{' '}
                    <span className="font-semibold text-slate-800">{rec.status.replace(/_/g, ' ')}</span>
                  </p>
                  <h4 className="mt-0.5 text-sm font-semibold text-slate-900">{rec.model_name}</h4>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {rec.status === 'pending_approval' && (
                    <>
                      <button
                        onClick={() => handlePricingAction(rec.id, 'approve')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0068B7] text-white rounded-lg font-medium hover:bg-[#005291]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve &amp; Publish
                      </button>
                      <button
                        onClick={() => handlePricingAction(rec.id, 'reject')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#DCE5EF] text-slate-700 rounded-lg hover:bg-slate-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </>
                  )}
                  {rec.status === 'approved' && (
                    <button
                      onClick={() => handlePricingAction(rec.id, 'rollback')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-red-200 text-red-700 rounded-lg hover:bg-red-50 font-medium"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Emergency Rollback
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-slate-50 border border-[#DCE5EF] rounded-lg p-3">
                <div>
                  <span className="text-slate-500 block">Current Price (In / Out)</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    ${rec.current_input_per_1m.toFixed(2)} / ${rec.current_output_per_1m.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Recommended Price</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    ${rec.recommended_input_per_1m.toFixed(2)} / ${rec.recommended_output_per_1m.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Est. Monthly Impact</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-700">
                    {rec.est_revenue_impact_usd >= 0 ? '+' : ''}
                    {formatCurrency(rec.est_revenue_impact_usd)} ({rec.est_margin_impact_pct >= 0 ? '+' : ''}
                    {rec.est_margin_impact_pct}% margin)
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Risk Assessment</span>
                  <span className="text-slate-700">{rec.risk_assessment}</span>
                </div>
              </div>

              <p className="text-xs text-slate-600">
                <span className="font-medium text-slate-800">Rationale:</span> {rec.rationale} ·{' '}
                <span className="font-medium text-slate-800">Expected Response:</span> {rec.expected_customer_response}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Pricing Version History */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
          <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Pricing Version Audit History</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCE5EF] bg-slate-50/60 text-slate-500">
                <th className="py-2.5 px-4 font-medium">Model</th>
                <th className="py-2.5 px-4 font-medium">Ver</th>
                <th className="py-2.5 px-4 font-medium">Strategy</th>
                <th className="py-2.5 px-4 font-medium text-right">In / Out ($/1M)</th>
                <th className="py-2.5 px-4 font-medium">Approved By</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(pricingData?.versions || []).slice(0, 12).map((v: any) => (
                <tr key={v.id}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{v.model_name}</td>
                  <td className="py-2.5 px-4 font-mono">v{v.version_number}</td>
                  <td className="py-2.5 px-4 text-slate-600">{v.strategy}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    ${v.retail_input_per_1m.toFixed(2)} / ${v.retail_output_per_1m.toFixed(2)}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{v.approved_by || 'Pending'}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-800">{v.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
