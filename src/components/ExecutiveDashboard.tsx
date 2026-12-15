import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, RefreshCw } from 'lucide-react';
import { apiFetch, downloadCsv, formatCurrency, formatTokens } from '../lib/api';

interface ExecutiveDashboardProps {
  onSelectCustomer?: (customerId: string) => void;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({ onSelectCustomer }) => {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [providerId, setProviderId] = useState('all');
  const [segment, setSegment] = useState('all');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/executive/dashboard?days=${days}&providerId=${encodeURIComponent(providerId)}&segment=${encodeURIComponent(segment)}`
      );
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load executive metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [days, providerId, segment]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-[#DCE5EF] rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-white border border-[#DCE5EF] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-white border border-red-200 rounded-xl text-sm text-red-700">
        {error}
      </div>
    );
  }

  const f = data.financial;
  const c = data.consumption;
  const inf = data.infrastructure;
  const cust = data.customers;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-[#DCE5EF] rounded-xl px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#EFF4F9] rounded-lg">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  days === d ? 'bg-white text-[#0068B7] shadow-sm' : 'text-slate-600 hover:text-[#14422B]'
                }`}
              >
                {d} Days
              </button>
            ))}
          </div>

          <select
            value={providerId}
            onChange={(e) => setProviderId(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#DCE5EF] rounded-lg text-slate-700"
          >
            <option value="all">All AI Providers</option>
            <option value="prov_anthropic">Anthropic</option>
            <option value="prov_google">Google Vertex / Gemini</option>
            <option value="prov_openai">OpenAI Enterprise</option>
            <option value="prov_stratum_gpu">Stratum Dedicated GPU</option>
          </select>

          <select
            value={segment}
            onChange={(e) => setSegment(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#DCE5EF] rounded-lg text-slate-700"
          >
            <option value="all">All Segments</option>
            <option value="Enterprise">Enterprise</option>
            <option value="Institutional">Institutional</option>
            <option value="SME">SME</option>
            <option value="Developer">Developer</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#DCE5EF] rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            onClick={() => downloadCsv(`executive-daily-${days}d.csv`, data.charts.dailySeries)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0068B7] rounded-lg hover:bg-[#005291] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Primary Financial KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Revenue ({days}d)</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(f.totalRevenueUsd)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            MRR {formatCurrency(f.mrrUsd)} · ARR {formatCurrency(f.arrUsd)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Gross Profit &amp; Margin</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrency(f.grossProfitUsd)}
          </p>
          <p className="mt-1.5 text-xs text-emerald-700 font-medium tabular-nums">
            {f.grossMarginPct}% Gross Margin · Model Cost {formatCurrency(f.modelConsumptionCostUsd)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Token Volume ({days}d)</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {formatTokens(c.totalTokens)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            In {formatTokens(c.inputTokens)} · Out {formatTokens(c.outputTokens)} · Cached {formatTokens(c.cachedTokens)}
          </p>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">GPU &amp; Fleet Utilization</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums">
            {inf.gpuUtilizationPct}%
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {inf.reservedGpus}/{inf.totalGpus} GPUs Reserved · {inf.avgLatencyMs}ms Avg Latency
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#DCE5EF] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Daily Revenue vs. Wholesale Model Cost</h3>
              <p className="text-xs text-slate-500">Metered token revenue, wholesale cost, and realized gross margin</p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">Peak Window: {c.peakPeriodLabel}</span>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => v.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  formatter={(value: any) => [`$${Number(value).toFixed(2)}`, '']}
                  contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="revenue_usd" name="Revenue" stroke="#0068B7" fill="#93C5FD" fillOpacity={0.32} strokeWidth={2} />
                <Area type="monotone" dataKey="cost_usd" name="Wholesale Cost" stroke="#14422B" fill="#A7F3D0" fillOpacity={0.18} strokeWidth={1.5} />
                <Area type="monotone" dataKey="margin_usd" name="Gross Margin" stroke="#3F8E5B" fill="#A7F3D0" fillOpacity={0.3} strokeWidth={1.75} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#DCE5EF] rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">Revenue by Foundation Model</h3>
          <p className="text-xs text-slate-500 mb-4">Top commercial token revenue drivers</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.byModel.slice(0, 6)} layout="vertical" margin={{ left: 10, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `$${v}`} />
                <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip formatter={(value: any) => [`$${Number(value).toFixed(2)}`, 'Revenue']} />
                <Bar dataKey="revenue_usd" fill="#0068B7" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4-Domain Operational Ledger Grid (Zero Nested Cards, Hairline Dividers) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Financial Ledger</h4>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Revenue / Customer</span><span className="font-mono tabular-nums text-slate-900">{formatCurrency(f.revenuePerCustomerUsd)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Avg Rev / 1M Tokens</span><span className="font-mono tabular-nums text-slate-900">${f.avgRevenuePer1MTokensUsd}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Deferred Prepaid</span><span className="font-mono tabular-nums text-slate-900">{formatCurrency(f.deferredPrepaidCreditsUsd)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Outstanding A/R</span><span className="font-mono tabular-nums text-amber-700">{formatCurrency(f.outstandingBalancesUsd)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Leakage Exposure</span><span className="font-mono tabular-nums text-red-700">{formatCurrency(f.revenueLeakageEstimateUsd)}</span></div>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Consumption Metrics</h4>
          <div className="flex justify-between text-xs"><span className="text-slate-500">API Requests</span><span className="font-mono tabular-nums text-slate-900">{c.totalRequests.toLocaleString()}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Active API Keys</span><span className="font-mono tabular-nums text-slate-900">{c.activeApiKeys}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Avg Tokens / Req</span><span className="font-mono tabular-nums text-slate-900">{formatTokens(c.avgTokensPerRequest)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Cached Input</span><span className="font-mono tabular-nums text-slate-900">{formatTokens(c.cachedTokens)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Infra Cost (30d)</span><span className="font-mono tabular-nums text-slate-900">{formatCurrency(f.gpuInfraCostUsd)}</span></div>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Infrastructure Health</h4>
          <div className="flex justify-between text-xs"><span className="text-slate-500">GPU Memory Util</span><span className="font-mono tabular-nums text-slate-900">{inf.gpuMemoryUtilizationPct}%</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Compute Hours (30d)</span><span className="font-mono tabular-nums text-slate-900">{inf.computeHours30d.toLocaleString()} hrs</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">API Availability</span><span className="font-mono tabular-nums text-emerald-700">{inf.apiAvailabilityPct}%</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Failed / 429 Reqs</span><span className="font-mono tabular-nums text-amber-700">{inf.failedRequests}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Saturation Alerts</span><span className="font-mono tabular-nums text-red-700">{inf.capacityAlerts}</span></div>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Customer Portfolio</h4>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Active / Total</span><span className="font-mono tabular-nums text-slate-900">{cust.activeCustomers} / {cust.totalCustomers}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">At-Risk Accounts</span><span className="font-mono tabular-nums text-red-700">{cust.atRiskCustomers}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Average CLV</span><span className="font-mono tabular-nums text-slate-900">{formatCurrency(cust.avgClvUsd)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Average CAC</span><span className="font-mono tabular-nums text-slate-900">{formatCurrency(cust.avgCacUsd)}</span></div>
          <div className="flex justify-between text-xs"><span className="text-slate-500">Retention Rate</span><span className="font-mono tabular-nums text-emerald-700">{cust.retentionRatePct}%</span></div>
        </div>
      </div>

      {/* Customer & Plan Drill-Down Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EF] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Top Customers by Token Revenue &amp; Margin</h3>
            <span className="text-xs text-slate-500">Click any row for 360° profile</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE5EF] text-xs text-slate-500 bg-slate-50/60">
                  <th className="py-2.5 px-4 font-medium">Organization</th>
                  <th className="py-2.5 px-4 font-medium">Segment</th>
                  <th className="py-2.5 px-4 font-medium text-right">Tokens</th>
                  <th className="py-2.5 px-4 font-medium text-right">Usage Revenue</th>
                  <th className="py-2.5 px-4 font-medium text-right">Gross Margin</th>
                  <th className="py-2.5 px-4 font-medium text-right">Health</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {data.charts.byCustomer.map((row: any) => (
                  <tr
                    key={row.id}
                    onClick={() => onSelectCustomer?.(row.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900">{row.organization_name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{row.category}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {formatTokens(row.total_tokens)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatCurrency(row.revenue_usd)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatCurrency(row.margin_usd)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      <span
                        className={
                          row.health_score >= 75
                            ? 'text-emerald-700 font-medium'
                            : row.health_score >= 55
                              ? 'text-amber-700 font-medium'
                              : 'text-red-700 font-medium'
                        }
                      >
                        {row.health_score}/100
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EF]">
            <h3 className="text-sm font-semibold text-slate-900">MRR by Subscription Plan</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {data.charts.byPlan.map((p: any) => (
              <div key={p.plan_name} className="px-5 py-3.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-medium text-slate-900">{p.plan_name}</p>
                  <p className="text-slate-500 mt-0.5">{p.subscriber_count} active orgs</p>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatCurrency(p.mrr_usd)}/mo
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
