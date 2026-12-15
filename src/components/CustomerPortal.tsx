import React, { useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Copy, Play, Plus, Send } from 'lucide-react';
import { apiFetch, formatCurrencyExact, formatTokens } from '../lib/api';

interface CustomerPortalProps {
  customerId?: string | null;
  isInternalPreview?: boolean;
  availableCustomers?: Array<{ id: string; organization_name: string }>;
  onChangePreviewCustomer?: (id: string) => void;
}

export const CustomerPortal: React.FC<CustomerPortalProps> = ({
  customerId,
  isInternalPreview,
  availableCustomers,
  onChangePreviewCustomer,
}) => {
  const [tab, setTab] = useState<'overview' | 'models' | 'keys' | 'playground' | 'billing' | 'support'>('overview');
  const [data, setData] = useState<any>(null);
  const [newKeyName, setNewKeyName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [topUpUsd, setTopUpUsd] = useState('500');

  // Playground
  const [pgModelId, setPgModelId] = useState('mod_gemini_hydrogen');
  const [pgPrompt, setPgPrompt] = useState('Summarize the top 3 security best practices for enterprise LLM API keys.');
  const [pgOutput, setPgOutput] = useState<any>(null);
  const [pgBusy, setPgBusy] = useState(false);
  const [pgError, setPgError] = useState<string | null>(null);

  // Tenant-Isolated RAG Support
  const [supQuestion, setSupQuestion] = useState('');
  const [supMessages, setSupMessages] = useState<Array<{ role: string; text: string; sources?: string[] }>>([]);
  const [supBusy, setSupBusy] = useState(false);

  // Ticket Form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');

  const targetCustomerParam = customerId ? `?customerId=${encodeURIComponent(customerId)}` : '';

  const load = async () => {
    const res = await apiFetch(`/portal/overview${targetCustomerParam}`);
    setData(res);
  };

  useEffect(() => {
    load();
  }, [customerId]);

  if (!data) {
    return <div className="h-72 bg-white border border-[#DCE5EF] rounded-xl animate-pulse" />;
  }

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/keys', {
      method: 'POST',
      body: JSON.stringify({ customerId: data.customer.id, name: newKeyName || 'Portal Key' }),
    });
    setRevealedKey(res.plaintextKeyOnce);
    setNewKeyName('');
    load();
  };

  const handleTopUp = async () => {
    await apiFetch('/billing/credits/purchase', {
      method: 'POST',
      body: JSON.stringify({ customerId: data.customer.id, amountUsd: Number(topUpUsd) }),
    });
    load();
  };

  const handleSubscribe = async (productId: string) => {
    await apiFetch('/subscriptions/change', {
      method: 'POST',
      body: JSON.stringify({ customerId: data.customer.id, productId, billingCycle: 'monthly' }),
    });
    load();
  };

  const handlePayInvoice = async (invoiceId: string) => {
    await apiFetch(`/billing/invoices/${invoiceId}/pay`, { method: 'POST', body: JSON.stringify({ method: 'Portal Card' }) });
    load();
  };

  const handleRunPlayground = async (e: React.FormEvent) => {
    e.preventDefault();
    setPgBusy(true);
    setPgError(null);
    try {
      const res = await apiFetch('/gateway/playground', {
        method: 'POST',
        body: JSON.stringify({ customerId: data.customer.id, modelId: pgModelId, prompt: pgPrompt }),
      });
      setPgOutput(res);
      load();
    } catch (err: any) {
      setPgError(err?.message || 'Playground call failed');
    } finally {
      setPgBusy(false);
    }
  };

  const handleAskSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supQuestion.trim()) return;
    const q = supQuestion;
    setSupMessages((prev) => [...prev, { role: 'user', text: q }]);
    setSupQuestion('');
    setSupBusy(true);
    try {
      const res = await apiFetch('/agents/support', {
        method: 'POST',
        body: JSON.stringify({ customerId: data.customer.id, question: q }),
      });
      setSupMessages((prev) => [...prev, { role: 'assistant', text: res.answer, sources: res.sources }]);
    } catch (err: any) {
      setSupMessages((prev) => [...prev, { role: 'assistant', text: err?.message || 'Assistant error' }]);
    } finally {
      setSupBusy(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/support/tickets', {
      method: 'POST',
      body: JSON.stringify({
        customerId: data.customer.id,
        subject: ticketSubject,
        description: ticketDesc,
        priority: 'medium',
      }),
    });
    setTicketSubject('');
    setTicketDesc('');
    load();
  };

  return (
    <div className="space-y-6">
      {/* Tenant Context & Navigation Bar */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            {isInternalPreview ? 'Staff Customer Portal Preview' : 'Self-Service Customer Portal'} ·{' '}
            {data.customer.category} · {data.customer.currency}
          </p>
          <h2 className="text-base font-semibold text-slate-900">{data.customer.organization_name}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isInternalPreview && availableCustomers && onChangePreviewCustomer && (
            <select
              value={data.customer.id}
              onChange={(e) => onChangePreviewCustomer(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#DCE5EF] rounded-lg bg-slate-50"
            >
              {availableCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  Preview: {c.organization_name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1 p-1 bg-[#EFF4F9] rounded-lg">
            {(['overview', 'models', 'keys', 'playground', 'billing', 'support'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                  tab === t ? 'bg-white text-[#0068B7] shadow-sm' : 'text-slate-600 hover:text-[#14422B]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
              <p className="text-xs text-slate-500">Available Prepaid Credits</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
                {formatCurrencyExact(data.wallet?.prepaid_balance_usd)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Credit Limit {formatCurrencyExact(data.wallet?.credit_limit_usd)}
              </p>
            </div>
            <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
              <p className="text-xs text-slate-500">Active Subscription Plan</p>
              <p className="mt-1.5 text-lg font-semibold text-slate-900">
                {data.subscription?.product_name || 'Pay-As-You-Go'}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {formatCurrencyExact(data.subscription?.monthly_recurring_usd)}/mo · Renews {data.subscription?.renews_at}
              </p>
            </div>
            <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
              <p className="text-xs text-slate-500">Active API Keys</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-slate-900">
                {data.apiKeys.filter((k: any) => k.status === 'active').length}
              </p>
              <p className="mt-1 text-xs text-slate-500">Tenant-isolated credentials</p>
            </div>
          </div>

          <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">Daily Token Consumption &amp; Spend</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.usageSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => formatTokens(v)} />
                  <Tooltip formatter={(v: any) => [formatTokens(Number(v)), '']} />
                  <Area type="monotone" dataKey="input_tokens" name="Input Tokens" stroke="#0068B7" fill="#93C5FD" fillOpacity={0.35} />
                  <Area type="monotone" dataKey="output_tokens" name="Output Tokens" stroke="#3F8E5B" fill="#A7F3D0" fillOpacity={0.4} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {tab === 'models' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE5EF]">
              <h3 className="text-sm font-semibold text-slate-900">Available AI Models &amp; Published Pricing</h3>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-slate-50 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Model · Provider</th>
                  <th className="py-2.5 px-4 font-medium">Category</th>
                  <th className="py-2.5 px-4 font-medium text-right">Input / 1M</th>
                  <th className="py-2.5 px-4 font-medium text-right">Output / 1M</th>
                  <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.models.map((m: any) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {m.name} <span className="font-normal text-slate-500">· {m.provider_name}</span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{m.service_category}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">${m.retail_input_per_1m.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">${m.retail_output_per_1m.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">{m.avg_latency_ms}ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.products.map((p: any) => (
              <div key={p.id} className="bg-white border border-[#DCE5EF] rounded-xl p-5 flex flex-col justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">{p.name}</h4>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{formatCurrencyExact(p.monthly_fee_usd)}/mo</p>
                  <p className="mt-2 text-xs text-slate-600">{p.description}</p>
                </div>
                <button
                  onClick={() => handleSubscribe(p.id)}
                  className="mt-4 w-full py-2 px-3 text-xs font-medium bg-[#0068B7] text-white rounded-lg hover:bg-[#005291]"
                >
                  {data.subscription?.product_id === p.id ? 'Current Active Plan' : 'Switch to Plan'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'keys' && (
        <div className="space-y-4">
          {revealedKey && (
            <div className="bg-[#14422B] text-white rounded-xl p-4 flex items-center justify-between text-xs">
              <div>
                <p className="text-amber-300 font-semibold">New API Key (Shown Once)</p>
                <p className="font-mono mt-1">{revealedKey}</p>
              </div>
              <button
                onClick={() => navigator.clipboard?.writeText(revealedKey)}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white text-slate-900 rounded-lg font-medium"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </button>
            </div>
          )}

          <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
            <form onSubmit={handleCreateKey} className="flex flex-wrap gap-3 items-center text-xs mb-4">
              <input
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="New API key label (e.g. Staging Backend)"
                className="flex-1 min-w-60 px-3 py-2 border border-[#DCE5EF] rounded-lg"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291]"
              >
                <Plus className="w-3.5 h-3.5" />
                Generate Key
              </button>
            </form>

            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EF] text-slate-500">
                  <th className="py-2 font-medium">Name</th>
                  <th className="py-2 font-medium">Prefix</th>
                  <th className="py-2 font-medium">Rate Limit</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.apiKeys.map((k: any) => (
                  <tr key={k.id}>
                    <td className="py-2.5 font-medium text-slate-900">{k.name}</td>
                    <td className="py-2.5 font-mono text-slate-600">{k.key_prefix}</td>
                    <td className="py-2.5 font-mono tabular-nums">{k.rpm_limit} RPM</td>
                    <td className="py-2.5 text-emerald-700 font-medium">{k.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'playground' && (
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">API Testing Playground (Live Metered Execution)</h3>
            <p className="text-xs text-slate-500">
              Executes against the server-side AI Gateway, meters token usage deterministically, and updates your wallet balance
            </p>
          </div>
          <form onSubmit={handleRunPlayground} className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-3">
              <select
                value={pgModelId}
                onChange={(e) => setPgModelId(e.target.value)}
                className="px-3 py-2 border border-[#DCE5EF] rounded-lg"
              >
                {data.models.map((m: any) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (${m.retail_input_per_1m}/${m.retail_output_per_1m} per 1M)
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={pgBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291] disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {pgBusy ? 'Executing...' : 'Run Inference'}
              </button>
            </div>
            <textarea
              rows={3}
              value={pgPrompt}
              onChange={(e) => setPgPrompt(e.target.value)}
              className="w-full p-3 border border-[#DCE5EF] rounded-lg font-mono text-xs"
            />
          </form>
          {pgError && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{pgError}</div>}
          {pgOutput && (
            <div className="p-4 bg-slate-50 border border-[#DCE5EF] rounded-lg space-y-2 text-xs">
              <div className="flex flex-wrap justify-between text-slate-500 font-mono">
                <span>
                  Latency: {pgOutput.latencyMs}ms · Tokens: {pgOutput.inputTokens} in / {pgOutput.outputTokens} out
                </span>
                <span>
                  Charge: {formatCurrencyExact(pgOutput.billedAmountUsd)} · Balance:{' '}
                  {formatCurrencyExact(pgOutput.walletBalanceAfterUsd)}
                </span>
              </div>
              <div className="text-slate-800 whitespace-pre-wrap leading-relaxed pt-2 border-t border-[#DCE5EF]">
                {pgOutput.output}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Purchase Prepaid Token Credits</h3>
              <p className="text-slate-500">Current Balance: {formatCurrencyExact(data.wallet?.prepaid_balance_usd)}</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={topUpUsd}
                onChange={(e) => setTopUpUsd(e.target.value)}
                className="w-32 px-3 py-2 border border-[#DCE5EF] rounded-lg font-mono"
              />
              <button
                onClick={handleTopUp}
                className="px-4 py-2 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291]"
              >
                Add Credits
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
              <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Organization Invoices</h4>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-slate-50 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Invoice #</th>
                  <th className="py-2.5 px-4 font-medium">Due Date</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.invoices.map((inv: any) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">{inv.invoice_number}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{inv.due_at}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatCurrencyExact(inv.total_usd)}</td>
                    <td className="py-2.5 px-4 font-medium">{inv.status}</td>
                    <td className="py-2.5 px-4 text-right">
                      {inv.status !== 'paid' && (
                        <button
                          onClick={() => handlePayInvoice(inv.id)}
                          className="px-2.5 py-1 bg-[#0068B7] text-white rounded hover:bg-[#005291]"
                        >
                          Pay Now
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-[#DCE5EF] rounded-xl flex flex-col h-[460px]">
            <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
              <h3 className="text-sm font-semibold text-slate-900">AI Support Assistant (Tenant-Isolated)</h3>
              <p className="text-xs text-slate-500">Answers strictly using your organization billing ledger and public docs</p>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {supMessages.map((m, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-lg ${
                    m.role === 'user' ? 'bg-[#0068B7] text-white ml-8' : 'bg-slate-50 border border-[#DCE5EF] mr-6'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.text}</div>
                  {m.sources && <p className="mt-1.5 text-slate-500">Sources: {m.sources.join(' · ')}</p>}
                </div>
              ))}
              {supBusy && <p className="text-xs text-slate-500">Searching knowledge base...</p>}
            </div>
            <form onSubmit={handleAskSupport} className="p-3 border-t border-[#DCE5EF] flex gap-2">
              <input
                value={supQuestion}
                onChange={(e) => setSupQuestion(e.target.value)}
                placeholder="Ask about your balance, invoices, rate limits, or API setup..."
                className="flex-1 px-3 py-2 text-xs border border-[#DCE5EF] rounded-lg"
              />
              <button type="submit" className="px-3.5 py-2 bg-[#0068B7] text-white rounded-lg text-xs hover:bg-[#005291]">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Submit Support Ticket</h3>
            <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
              <input
                required
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Ticket subject"
                className="w-full px-3 py-2 border border-[#DCE5EF] rounded-lg"
              />
              <textarea
                required
                rows={3}
                value={ticketDesc}
                onChange={(e) => setTicketDesc(e.target.value)}
                placeholder="Describe your technical or billing issue..."
                className="w-full px-3 py-2 border border-[#DCE5EF] rounded-lg"
              />
              <button type="submit" className="w-full py-2 bg-[#0068B7] text-white rounded-lg font-medium hover:bg-[#005291]">
                Submit Ticket
              </button>
            </form>
            <div className="pt-3 border-t border-[#DCE5EF] space-y-2 text-xs">
              {data.tickets.map((t: any) => (
                <div key={t.id} className="flex justify-between">
                  <span className="text-slate-800 truncate max-w-48">{t.subject}</span>
                  <span className="text-slate-500">{t.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
