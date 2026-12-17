import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  Printer,
  Send,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, downloadCsv } from '../lib/api';

interface AgentsSupportReportsAdminProps {
  mode: 'assistant' | 'support' | 'reports' | 'admin';
}

interface AgentMessage {
  id?: string;
  role: string;
  text: string;
  sources?: string[];
  confidence?: number;
  feedback?: string;
  securityContext?: any;
  metering?: any;
  ragChunks?: Array<{ citationTag: string; title: string; sourceType: string; score: number }>;
}

export const AgentsSupportReportsAdmin: React.FC<AgentsSupportReportsAdminProps> = ({ mode }) => {
  // Commercial Ops Agent
  const [opsMessages, setOpsMessages] = useState<AgentMessage[]>([]);
  const [opsPrompt, setOpsPrompt] = useState('');
  const [opsSessionId, setOpsSessionId] = useState<string | undefined>(undefined);
  const [opsBusy, setOpsBusy] = useState(false);
  const [opsError, setOpsError] = useState<string | null>(null);
  const [opsSourceScope, setOpsSourceScope] = useState<'all' | 'internal' | 'external'>('all');
  const [opsSimulateFailover, setOpsSimulateFailover] = useState(false);
  const [agentApiKey, setAgentApiKey] = useState('');

  // Support & RAG Assistant
  const [supportData, setSupportData] = useState<any>(null);
  const [ragQuestion, setRagQuestion] = useState('');
  const [ragMessages, setRagMessages] = useState<AgentMessage[]>([]);
  const [ragBusy, setRagBusy] = useState(false);
  const [ragError, setRagError] = useState<string | null>(null);
  const [ragSourceScope, setRagSourceScope] = useState<'all' | 'internal' | 'external'>('all');
  const [ragSimulateFailover, setRagSimulateFailover] = useState(false);

  // Reports
  const [reportType, setReportType] = useState('customer_profitability');
  const [reportData, setReportData] = useState<any>(null);

  // Admin
  const [adminData, setAdminData] = useState<any>(null);
  const [showNewUser, setShowNewUser] = useState(false);
  const [userForm, setUserForm] = useState({ email: '', fullName: '', roleId: 'role_cfo', password: '' });
  const [adminMsg, setAdminMsg] = useState<string | null>(null);

  const loadModeData = async () => {
    if (mode === 'support') {
      const res = await apiFetch('/support/overview');
      setSupportData(res);
    } else if (mode === 'reports') {
      const res = await apiFetch(`/reports/data?type=${encodeURIComponent(reportType)}`);
      setReportData(res);
    } else if (mode === 'admin') {
      const res = await apiFetch('/admin/overview');
      setAdminData(res);
    }
  };

  useEffect(() => {
    loadModeData();
  }, [mode, reportType]);

  const askCommercialAgent = async (q: string) => {
    if (!q.trim()) return;
    setOpsError(null);
    setOpsMessages((prev) => [...prev, { role: 'user', text: q }]);
    setOpsPrompt('');
    setOpsBusy(true);
    try {
      const headers: Record<string, string> = {};
      if (agentApiKey.trim()) headers['x-api-key'] = agentApiKey.trim();
      const res = await apiFetch('/agents/commercial-ops', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question: q,
          sessionId: opsSessionId,
          sourceScope: opsSourceScope,
          simulatePrimaryFailure: opsSimulateFailover,
        }),
      });
      setOpsSessionId(res.sessionId);
      setOpsMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.answer,
          sources: res.sources,
          confidence: res.confidencePct,
          securityContext: res.securityContext,
          metering: res.metering,
          ragChunks: res.ragChunks,
        },
      ]);
    } catch (err: any) {
      setOpsError(err?.message || 'Agent request failed');
    } finally {
      setOpsBusy(false);
    }
  };

  const askSupportRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragQuestion.trim()) return;
    const q = ragQuestion;
    setRagError(null);
    setRagMessages((prev) => [...prev, { role: 'user', text: q }]);
    setRagQuestion('');
    setRagBusy(true);
    try {
      const headers: Record<string, string> = {};
      if (agentApiKey.trim()) headers['x-api-key'] = agentApiKey.trim();
      const res = await apiFetch('/agents/support', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question: q,
          sourceScope: ragSourceScope,
          simulatePrimaryFailure: ragSimulateFailover,
        }),
      });
      setRagMessages((prev) => [
        ...prev,
        {
          id: res.messageId,
          role: 'assistant',
          text: res.answer,
          sources: res.sources,
          confidence: res.confidencePct,
          securityContext: res.securityContext,
          metering: res.metering,
          ragChunks: res.ragChunks,
        },
      ]);
    } catch (err: any) {
      setRagError(err?.message || 'Support assistant unavailable');
    } finally {
      setRagBusy(false);
    }
  };

  const sendFeedback = async (msgId: string, feedback: 'helpful' | 'unhelpful') => {
    await apiFetch('/agents/feedback', {
      method: 'POST',
      body: JSON.stringify({ messageId: msgId, feedback }),
    });
    setRagMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, feedback } : m)));
  };

  const handleResolveTicket = async (id: string) => {
    await apiFetch(`/support/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'resolved' }),
    });
    loadModeData();
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/users', { method: 'POST', body: JSON.stringify(userForm) });
    setShowNewUser(false);
    setUserForm({ email: '', fullName: '', roleId: 'role_cfo', password: '' });
    setAdminMsg('Staff user created and audited.');
    loadModeData();
  };

  const handleBackupDownload = async () => {
    const snap = await apiFetch('/admin/backup');
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stratum-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setAdminMsg('Disaster recovery snapshot exported.');
    loadModeData();
  };

  const handleResilienceCheck = async () => {
    const res = await apiFetch('/admin/resilience-check', { method: 'POST' });
    setAdminMsg(
      `Integrity: ${res.integrity} · Gateway SLO ${res.sloTargets.gatewayAvailability} · RPO ${res.sloTargets.rpoMinutes}m / RTO ${res.sloTargets.rtoMinutes}m`
    );
    loadModeData();
  };

  if (mode === 'assistant') {
    const quickQuestions = [
      'Which customers generate the highest gross margin?',
      'Which AI models are most profitable?',
      'What is our projected token demand and GPU capacity requirement next month?',
      'Which customers are likely to churn and what actions are pending?',
      'Where are we experiencing fraud exposure or overdue revenue leakage?',
    ];

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Executive Prompts &amp; Security Controls</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Grounded in live SQLite telemetry, RAG sources, and guarded by the 11-capability Security Layer
            </p>
          </div>
          <div className="p-3 bg-slate-50 border border-[#DCE5EF] rounded-lg space-y-2.5 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">RAG Source Scope</label>
              <select
                value={opsSourceScope}
                onChange={(e) => setOpsSourceScope(e.target.value as any)}
                className="w-full px-2.5 py-1.5 bg-white border border-[#DCE5EF] rounded-md text-xs"
              >
                <option value="all">All Knowledge (Internal + External)</option>
                <option value="internal">Internal Docs &amp; Runbooks Only</option>
                <option value="external">External Advisories &amp; Intel Only</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Optional API Key (x-api-key)</label>
              <input
                type="password"
                value={agentApiKey}
                onChange={(e) => setAgentApiKey(e.target.value)}
                placeholder="sk_strat_... (optional when key policy off)"
                className="w-full px-2.5 py-1.5 bg-white border border-[#DCE5EF] rounded-md text-xs font-mono"
              />
            </div>
            <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={opsSimulateFailover}
                onChange={(e) => setOpsSimulateFailover(e.target.checked)}
              />
              <span>Simulate Primary Outage (Test Failover Control)</span>
            </label>
          </div>
          <div className="space-y-2">
            {quickQuestions.map((q) => (
              <button
                key={q}
                onClick={() => askCommercialAgent(q)}
                className="w-full text-left p-3 text-xs text-slate-700 bg-slate-50 border border-[#DCE5EF] rounded-lg hover:bg-[#EFF4F9] transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-[#DCE5EF] rounded-xl flex flex-col h-[640px]">
          <div className="px-5 py-4 border-b border-[#DCE5EF] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">AI Commercial Operations Agent</h3>
              <p className="text-xs text-slate-500">
                RBAC-verified, threat-screened, token-metered, and grounded in internal &amp; external RAG chunks
              </p>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md text-[11px] font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              Security + RAG Active
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {opsMessages.length === 0 && (
              <div className="text-center py-16 text-xs text-slate-500">
                Select an executive prompt or ask a custom commercial, pricing, churn, or capacity question below.
              </div>
            )}
            {opsMessages.map((m, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-xl text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#0068B7] text-white ml-12'
                    : 'bg-slate-50 border border-[#DCE5EF] text-slate-800 mr-8'
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>
                {m.metering && (
                  <div className="mt-2.5 pt-2 border-t border-[#DCE5EF] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-600">
                    <span>
                      Tokens: {m.metering.inputTokens} in / {m.metering.outputTokens} out ({m.metering.latencyMs}ms)
                    </span>
                    <span>Model: {m.metering.executedModel}</span>
                    {m.metering.failoverTriggered && (
                      <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded font-sans font-medium">
                        Failover Recovered
                      </span>
                    )}
                    {m.securityContext && (
                      <span className="font-sans text-emerald-700">
                        RBAC: {m.securityContext.rbacRole} · Threat: {m.securityContext.threatSeverity}
                        {m.securityContext.encryptedAtRest ? ' · AES-256-GCM' : ''}
                      </span>
                    )}
                  </div>
                )}
                {m.sources && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Sources: {m.sources.join(' · ')} · Confidence {m.confidence}%
                  </p>
                )}
              </div>
            ))}
            {opsBusy && <p className="text-xs text-slate-500">Screening security policy, retrieving RAG chunks &amp; generating brief...</p>}
            {opsError && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{opsError}</div>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askCommercialAgent(opsPrompt);
            }}
            className="p-4 border-t border-[#DCE5EF] flex gap-2"
          >
            <input
              value={opsPrompt}
              onChange={(e) => setOpsPrompt(e.target.value)}
              placeholder="Ask about customer margin, GPU procurement, pricing elasticity, or churn..."
              className="flex-1 px-3.5 py-2 text-xs border border-[#DCE5EF] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
            />
            <button
              type="submit"
              disabled={opsBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0068B7] text-white text-xs font-medium rounded-lg hover:bg-[#005291] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Ask Agent
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (mode === 'support') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#DCE5EF] rounded-xl flex flex-col h-[580px]">
          <div className="px-5 py-3.5 border-b border-[#DCE5EF] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">RAG Knowledge &amp; Support Assistant</h3>
              <p className="text-xs text-slate-500">
                Retrieves internal docs &amp; external advisories with citations, token metering, and failover protection
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <select
                value={ragSourceScope}
                onChange={(e) => setRagSourceScope(e.target.value as any)}
                className="px-2 py-1 border border-[#DCE5EF] rounded-md bg-slate-50 text-xs"
              >
                <option value="all">All RAG Sources</option>
                <option value="internal">Internal Only</option>
                <option value="external">External Only</option>
              </select>
              <label className="flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ragSimulateFailover}
                  onChange={(e) => setRagSimulateFailover(e.target.checked)}
                />
                <span>Failover drill</span>
              </label>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {ragMessages.length === 0 && (
              <div className="text-xs text-slate-500 py-10 text-center">
                Ask about API key rotation, HTTP 429 rate limits, prompt caching discounts, external model advisories, or prepaid billing policy.
              </div>
            )}
            {ragMessages.map((m, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-xl text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#0068B7] text-white ml-10'
                    : 'bg-slate-50 border border-[#DCE5EF] text-slate-800 mr-6'
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>
                {m.metering && (
                  <div className="mt-2 pt-2 border-t border-[#DCE5EF] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-600">
                    <span>
                      Tokens: {m.metering.inputTokens} in / {m.metering.outputTokens} out · {m.metering.executedModel}
                    </span>
                    {m.metering.failoverTriggered && (
                      <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded font-sans font-medium">
                        Failover Recovered
                      </span>
                    )}
                    {m.securityContext && (
                      <span className="font-sans text-emerald-700">
                        Verified ({m.securityContext.rbacRole})
                      </span>
                    )}
                  </div>
                )}
                {m.sources && (
                  <div className="mt-2 pt-2 border-t border-[#DCE5EF] flex items-center justify-between text-slate-500">
                    <span>
                      Refs: {m.sources.join(' · ')} · Conf {m.confidence}%
                    </span>
                    {m.id && (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => sendFeedback(m.id!, 'helpful')}
                          className={m.feedback === 'helpful' ? 'text-emerald-700' : 'hover:text-slate-800'}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => sendFeedback(m.id!, 'unhelpful')}
                          className={m.feedback === 'unhelpful' ? 'text-red-700' : 'hover:text-slate-800'}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            {ragBusy && <p className="text-xs text-slate-500">Retrieving knowledge chunks &amp; verifying security layer...</p>}
            {ragError && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{ragError}</div>}
          </div>
          <form onSubmit={askSupportRag} className="p-4 border-t border-[#DCE5EF] flex gap-2">
            <input
              value={ragQuestion}
              onChange={(e) => setRagQuestion(e.target.value)}
              placeholder="Ask support or policy question..."
              className="flex-1 px-3.5 py-2 text-xs border border-[#DCE5EF] rounded-lg"
            />
            <button
              type="submit"
              disabled={ragBusy}
              className="px-4 py-2 bg-[#0068B7] text-white text-xs font-medium rounded-lg"
            >
              Send
            </button>
          </form>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
              <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Support Ticket Queue</h4>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {(supportData?.tickets || []).map((t: any) => (
                <div key={t.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{t.organization_name}</span>
                    <span className={t.status === 'resolved' ? 'text-emerald-700' : 'text-amber-700 font-medium'}>
                      {t.priority} · {t.status}
                    </span>
                  </div>
                  <p className="font-medium text-slate-800">{t.subject}</p>
                  <p className="text-slate-600">{t.description}</p>
                  {t.status !== 'resolved' && (
                    <button
                      onClick={() => handleResolveTicket(t.id)}
                      className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 bg-[#0068B7] text-white rounded text-xs"
                    >
                      <Check className="w-3 h-3" />
                      Mark Resolved
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
              <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Indexed RAG Knowledge Base</h4>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {(supportData?.knowledgeDocs || []).map((d: any) => (
                <div key={d.id} className="px-4 py-3">
                  <p className="font-medium text-slate-900">{d.title}</p>
                  <p className="text-slate-500">
                    {d.category} · {d.visibility} · <span className="font-mono">{d.source_ref}</span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'reports') {
    const reportOptions = [
      { id: 'customer_profitability', label: 'Customer Profitability & CLV' },
      { id: 'model_profitability', label: 'AI Model Margin & Provider Cost' },
      { id: 'daily_consumption', label: 'Daily Token Consumption Ledger' },
      { id: 'gpu_utilization', label: 'GPU & Capacity Utilization' },
      { id: 'fraud_abuse', label: 'Fraud & Abuse Exposure' },
      { id: 'financial_reconciliation', label: 'Financial Invoice Reconciliation' },
    ];

    const rows = reportData?.rows || [];
    const cols = rows.length > 0 ? Object.keys(rows[0]) : [];

    return (
      <div className="space-y-5">
        <div className="bg-white border border-[#DCE5EF] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="flex flex-wrap items-center gap-2">
            {reportOptions.map((opt) => (
              <button
                key={opt.id}
                onClick={() => setReportType(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  reportType === opt.id
                    ? 'bg-[#0068B7] text-white'
                    : 'bg-[#EFF4F9] text-slate-700 hover:bg-[#DCE5EF]/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => downloadCsv(`stratum-${reportType}.csv`, rows)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0068B7] text-white rounded-lg font-medium hover:bg-[#005291]"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel / CSV
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#DCE5EF] text-slate-700 rounded-lg font-medium hover:bg-slate-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / PDF
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EF] flex justify-between items-center">
            <h3 className="text-sm font-semibold text-slate-900">
              {reportOptions.find((r) => r.id === reportType)?.label}
            </h3>
            <span className="text-xs text-slate-500 font-mono">Generated {reportData?.generatedAt?.slice(0, 19)} UTC</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-slate-50/60 text-slate-500">
                  {cols.map((c) => (
                    <th key={c} className="py-2.5 px-4 font-medium capitalize">
                      {c.replace(/_/g, ' ')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r: any, idx: number) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {cols.map((c) => (
                      <td key={c} className="py-2.5 px-4 font-mono tabular-nums text-slate-800">
                        {String(r[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Administration & Governance Center
  return (
    <div className="space-y-6">
      {adminMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium flex justify-between">
          <span>{adminMsg}</span>
          <button onClick={() => setAdminMsg(null)}>Dismiss</button>
        </div>
      )}

      {/* Governance & Disaster Recovery Controls */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Enterprise Governance, RBAC &amp; Disaster Recovery</h3>
          <p className="text-xs text-slate-500">
            13-role access matrix, pending policy approvals, immutable audit logs, and database integrity verification
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={handleResilienceCheck}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#DCE5EF] rounded-lg font-medium text-slate-700 hover:bg-slate-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Run Integrity &amp; SLO Check
          </button>
          <button
            onClick={handleBackupDownload}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#DCE5EF] rounded-lg font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export DR Backup
          </button>
          <button
            onClick={() => setShowNewUser(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0068B7] text-white rounded-lg font-medium hover:bg-[#005291]"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Staff User
          </button>
        </div>
      </div>

      {/* Staff & Roles Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
            <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Users &amp; Assigned Roles</h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-slate-50/60 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">User</th>
                  <th className="py-2.5 px-4 font-medium">Role</th>
                  <th className="py-2.5 px-4 font-medium">Scope</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(adminData?.users || []).map((u: any) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{u.full_name}</p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800">{u.role_name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{u.scope}</td>
                    <td className="py-2.5 px-4 text-emerald-700 font-medium">{u.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
            <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
              Approval Workflows Queue
            </h4>
          </div>
          <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
            {(adminData?.approvals || []).map((a: any) => (
              <div key={a.id} className="p-3.5 space-y-1">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-900">{a.title}</span>
                  <span className="text-slate-600 font-medium">{a.status}</span>
                </div>
                <p className="text-slate-600">{a.summary}</p>
                <p className="text-slate-400">
                  Required: {a.required_role} · Requested by {a.requested_by}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Immutable Audit Trail */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
          <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Immutable System Audit Log</h4>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCE5EF] bg-slate-50/60 text-slate-500">
                <th className="py-2 px-4 font-medium">Timestamp</th>
                <th className="py-2 px-4 font-medium">Actor</th>
                <th className="py-2 px-4 font-medium">Role</th>
                <th className="py-2 px-4 font-medium">Action</th>
                <th className="py-2 px-4 font-medium">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(adminData?.auditLogs || []).map((log: any) => (
                <tr key={log.id}>
                  <td className="py-2 px-4 font-mono tabular-nums text-slate-500">{log.created_at}</td>
                  <td className="py-2 px-4 text-slate-800">{log.actor_email}</td>
                  <td className="py-2 px-4 text-slate-600">{log.actor_role}</td>
                  <td className="py-2 px-4 font-mono font-medium text-slate-900">{log.action}</td>
                  <td className="py-2 px-4 font-mono text-slate-600">
                    {log.resource_type}:{log.resource_id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showNewUser && (
        <div className="fixed inset-0 bg-[#14422B]/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE5EF] rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE5EF]">
              <h3 className="text-base font-semibold text-slate-900">Provision Internal Staff Account</h3>
              <button onClick={() => setShowNewUser(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateStaff} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  required
                  value={userForm.fullName}
                  onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">RBAC Role</label>
                <select
                  value={userForm.roleId}
                  onChange={(e) => setUserForm({ ...userForm, roleId: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                >
                  {(adminData?.roles || [])
                    .filter((r: any) => r.scope === 'internal')
                    .map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewUser(false)}
                  className="px-4 py-2 border border-[#CBD7E6] rounded-lg text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0068B7] text-white rounded-lg hover:bg-[#005291]">
                  Create Staff User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
