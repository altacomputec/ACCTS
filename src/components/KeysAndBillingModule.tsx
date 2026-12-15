import React, { useEffect, useState } from 'react';
import { Copy, KeyRound, Plus, RotateCw, ShieldOff, X, Zap } from 'lucide-react';
import { apiFetch, formatCurrency, formatCurrencyExact, formatTokens } from '../lib/api';

interface KeysAndBillingModuleProps {
  mode: 'keys' | 'subscriptions' | 'billing';
}

export const KeysAndBillingModule: React.FC<KeysAndBillingModuleProps> = ({ mode }) => {
  const [keys, setKeys] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [models, setModels] = useState<any[]>([]);
  const [billingData, setBillingData] = useState<any>(null);

  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [showNewKey, setShowNewKey] = useState(false);
  const [keyForm, setKeyForm] = useState({
    customerId: 'cust_meridian',
    name: '',
    rpmLimit: '1200',
    monthlyTokenQuota: '150000000',
    monthlySpendLimitUsd: '8000',
  });

  // Idempotent Usage Simulator
  const [simForm, setSimForm] = useState({
    customerId: 'cust_meridian',
    modelId: 'mod_claude_sonnet',
    inputTokens: '125000',
    outputTokens: '42000',
    cachedTokens: '25000',
    idempotencyKey: `idem_${Date.now()}`,
  });
  const [simResult, setSimResult] = useState<any>(null);

  // Invoice & Credits
  const [invCustomerId, setInvCustomerId] = useState('cust_meridian');
  const [applyCredits, setApplyCredits] = useState(true);
  const [creditAmount, setCreditAmount] = useState('2500');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = async () => {
    const [kRes, cRes, mRes, bRes] = await Promise.all([
      apiFetch('/keys'),
      apiFetch('/customers'),
      apiFetch('/models'),
      apiFetch('/billing/overview'),
    ]);
    setKeys(kRes.keys);
    setCustomers(cRes.customers);
    setModels(mRes.models);
    setBillingData(bRes);
  };

  useEffect(() => {
    load();
  }, [mode]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/keys', { method: 'POST', body: JSON.stringify(keyForm) });
    setRevealedSecret(res.plaintextKeyOnce);
    setShowNewKey(false);
    setKeyForm({ ...keyForm, name: '' });
    load();
  };

  const handleRotateKey = async (id: string) => {
    const res = await apiFetch(`/keys/${id}/rotate`, { method: 'POST' });
    setRevealedSecret(res.plaintextKeyOnce);
    load();
  };

  const handleRevokeKey = async (id: string) => {
    await apiFetch(`/keys/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'revoked' }) });
    load();
  };

  const handleIngestUsage = async (e: React.FormEvent) => {
    e.preventDefault();
    const matchingKey = keys.find((k) => k.customer_id === simForm.customerId && k.status === 'active');
    const res = await apiFetch('/usage/ingest', {
      method: 'POST',
      body: JSON.stringify({
        ...simForm,
        apiKeyId: matchingKey?.id || null,
        inputTokens: Number(simForm.inputTokens),
        outputTokens: Number(simForm.outputTokens),
        cachedTokens: Number(simForm.cachedTokens),
      }),
    });
    setSimResult(res);
    load();
  };

  const handleGenerateInvoice = async () => {
    const res = await apiFetch('/billing/invoices/generate', {
      method: 'POST',
      body: JSON.stringify({ customerId: invCustomerId, applyAvailableCredits: applyCredits }),
    });
    setStatusMsg(`Generated invoice ${res.invoice.invoice_number} for ${formatCurrencyExact(res.invoice.total_usd)}`);
    load();
  };

  const handlePayInvoice = async (invoiceId: string) => {
    await apiFetch(`/billing/invoices/${invoiceId}/pay`, { method: 'POST', body: JSON.stringify({ method: 'Corporate Wire' }) });
    setStatusMsg('Payment recorded and subscription reconciled.');
    load();
  };

  const handleBuyCredits = async () => {
    await apiFetch('/billing/credits/purchase', {
      method: 'POST',
      body: JSON.stringify({ customerId: invCustomerId, amountUsd: Number(creditAmount) }),
    });
    setStatusMsg(`Credited ${formatCurrency(Number(creditAmount))} to customer prepaid wallet.`);
    load();
  };

  if (mode === 'keys') {
    return (
      <div className="space-y-6">
        {revealedSecret && (
          <div className="bg-[#14422B] text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-amber-300">
                One-Time Secret Display — Copy Now (Never Stored in Plaintext)
              </p>
              <p className="mt-1 font-mono text-sm break-all">{revealedSecret}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigator.clipboard?.writeText(revealedSecret)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white text-slate-900 rounded-lg"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Key
              </button>
              <button onClick={() => setRevealedSecret(null)} className="px-3 py-1.5 text-xs text-slate-300">
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Usage Ingestion Tester */}
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Idempotent API Usage Metering Tester</h3>
              <p className="text-xs text-slate-500">
                Record token consumption with idempotency keys to verify deterministic pricing, wallet deduction, and duplicate protection
              </p>
            </div>
          </div>
          <form onSubmit={handleIngestUsage} className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end text-xs">
            <div>
              <label className="block text-slate-600 mb-1">Customer</label>
              <select
                value={simForm.customerId}
                onChange={(e) => setSimForm({ ...simForm, customerId: e.target.value })}
                className="w-full px-2.5 py-2 border border-[#DCE5EF] rounded-lg"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.organization_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">AI Model</label>
              <select
                value={simForm.modelId}
                onChange={(e) => setSimForm({ ...simForm, modelId: e.target.value })}
                className="w-full px-2.5 py-2 border border-[#DCE5EF] rounded-lg"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Input Tokens</label>
              <input
                type="number"
                value={simForm.inputTokens}
                onChange={(e) => setSimForm({ ...simForm, inputTokens: e.target.value })}
                className="w-full px-2.5 py-2 border border-[#DCE5EF] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Output Tokens</label>
              <input
                type="number"
                value={simForm.outputTokens}
                onChange={(e) => setSimForm({ ...simForm, outputTokens: e.target.value })}
                className="w-full px-2.5 py-2 border border-[#DCE5EF] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Idempotency Key</label>
              <input
                value={simForm.idempotencyKey}
                onChange={(e) => setSimForm({ ...simForm, idempotencyKey: e.target.value })}
                className="w-full px-2.5 py-2 border border-[#DCE5EF] rounded-lg font-mono"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#0068B7] text-white rounded-lg font-medium hover:bg-[#005291] whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                Ingest Event
              </button>
            </div>
          </form>
          {simResult && (
            <div className="mt-3 p-3 bg-slate-50 border border-[#DCE5EF] rounded-lg text-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="font-semibold text-slate-900">
                  {simResult.duplicate ? 'Duplicate Idempotency Key Prevented' : 'Usage Recorded & Billed'}
                </span>
                <span className="text-slate-400 mx-2">·</span>
                <span className="font-mono tabular-nums">
                  Billed: {formatCurrencyExact(simResult.billedAmountUsd)} · Cost:{' '}
                  {formatCurrencyExact(simResult.wholesaleCostUsd)} · Margin:{' '}
                  {formatCurrencyExact(simResult.marginUsd)} · Wallet After:{' '}
                  {formatCurrencyExact(simResult.walletBalanceAfterUsd)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSimForm({ ...simForm, idempotencyKey: `idem_${Date.now()}` })}
                className="text-slate-700 underline font-medium"
              >
                New Idempotency Key
              </button>
            </div>
          )}
        </div>

        {/* API Keys Table */}
        <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EF] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">API Keys &amp; Per-Key Profitability</h3>
              <p className="text-xs text-slate-500">SHA-256 hashed secrets, RPM/TPM rate limits, quotas, and real-time profit</p>
            </div>
            <button
              onClick={() => setShowNewKey(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0068B7] rounded-lg hover:bg-[#005291]"
            >
              <Plus className="w-3.5 h-3.5" />
              Generate API Key
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-slate-50/60 text-slate-500">
                  <th className="py-3 px-4 font-medium">Key Name · Prefix</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Limits</th>
                  <th className="py-3 px-4 font-medium text-right">Tokens Used</th>
                  <th className="py-3 px-4 font-medium text-right">Revenue · Profit</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {keys.map((k) => (
                  <tr key={k.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                        {k.name}
                      </p>
                      <p className="font-mono text-slate-500 mt-0.5">{k.key_prefix}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{k.organization_name}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                      {k.rpm_limit} RPM · {formatTokens(k.monthly_token_quota)}/mo
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                      {formatTokens(k.tokens_used)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      <span className="text-slate-900">{formatCurrency(k.revenue_usd)}</span>
                      <span className="text-slate-400 mx-1">/</span>
                      <span className="text-emerald-700">{formatCurrency(k.profit_usd)}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          k.status === 'active'
                            ? 'text-emerald-700 font-medium'
                            : k.status === 'throttled'
                              ? 'text-amber-700 font-medium'
                              : 'text-red-700 font-medium'
                        }
                      >
                        {k.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => handleRotateKey(k.id)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 font-medium"
                      >
                        <RotateCw className="w-3 h-3" />
                        Rotate
                      </button>
                      {k.status !== 'revoked' && (
                        <button
                          onClick={() => handleRevokeKey(k.id)}
                          className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-medium"
                        >
                          <ShieldOff className="w-3 h-3" />
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {showNewKey && (
          <div className="fixed inset-0 bg-[#14422B]/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white border border-[#DCE5EF] rounded-xl max-w-md w-full p-6">
              <div className="flex items-center justify-between pb-3 border-b border-[#DCE5EF]">
                <h3 className="text-base font-semibold text-slate-900">Generate Scoped API Key</h3>
                <button onClick={() => setShowNewKey(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateKey} className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Customer Organization</label>
                  <select
                    value={keyForm.customerId}
                    onChange={(e) => setKeyForm({ ...keyForm, customerId: e.target.value })}
                    className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.organization_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Key Label</label>
                  <input
                    required
                    value={keyForm.name}
                    onChange={(e) => setKeyForm({ ...keyForm, name: e.target.value })}
                    placeholder="Production Inference Cluster"
                    className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">RPM Limit</label>
                    <input
                      type="number"
                      value={keyForm.rpmLimit}
                      onChange={(e) => setKeyForm({ ...keyForm, rpmLimit: e.target.value })}
                      className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Monthly Spend Cap ($)</label>
                    <input
                      type="number"
                      value={keyForm.monthlySpendLimitUsd}
                      onChange={(e) => setKeyForm({ ...keyForm, monthlySpendLimitUsd: e.target.value })}
                      className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg font-mono"
                    />
                  </div>
                </div>
                <div className="pt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewKey(false)}
                    className="px-4 py-2 border border-[#CBD7E6] rounded-lg text-slate-700"
                  >
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 bg-[#0068B7] text-white rounded-lg">
                    Create Secret Key
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'subscriptions') {
    return (
      <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5EF]">
          <h3 className="text-sm font-semibold text-slate-900">Active Customer Subscriptions &amp; Commitments</h3>
          <p className="text-xs text-slate-500">Recurring monthly/annual plans, token allocations, and renewal dates</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCE5EF] bg-slate-50/60 text-slate-500">
                <th className="py-3 px-4 font-medium">Organization</th>
                <th className="py-3 px-4 font-medium">Subscription Package</th>
                <th className="py-3 px-4 font-medium">Cycle</th>
                <th className="py-3 px-4 font-medium text-right">Committed Tokens</th>
                <th className="py-3 px-4 font-medium text-right">MRR</th>
                <th className="py-3 px-4 font-medium">Renews</th>
                <th className="py-3 px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(billingData?.subscriptions || []).map((s: any) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-semibold text-slate-900">{s.organization_name}</td>
                  <td className="py-3 px-4 text-slate-700">{s.product_name}</td>
                  <td className="py-3 px-4 text-slate-600">{s.billing_cycle}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {s.committed_tokens > 0 ? formatTokens(s.committed_tokens) : `${s.committed_gpu_hours} GPU hrs`}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatCurrency(s.monthly_recurring_usd)}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{s.renews_at}</td>
                  <td className="py-3 px-4">
                    <span className={s.status === 'active' ? 'text-emerald-700 font-medium' : 'text-red-700 font-semibold'}>
                      {s.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Billing & Revenue Management
  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium flex justify-between">
          <span>{statusMsg}</span>
          <button onClick={() => setStatusMsg(null)}>Dismiss</button>
        </div>
      )}

      {/* Deterministic Billing Action Bar */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Deterministic Invoice Generator</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Aggregates metered usage, contract discounts, taxes, and prepaid credits deterministically
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <select
              value={invCustomerId}
              onChange={(e) => setInvCustomerId(e.target.value)}
              className="px-3 py-2 border border-[#DCE5EF] rounded-lg"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.organization_name}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={applyCredits}
                onChange={(e) => setApplyCredits(e.target.checked)}
                className="rounded border-[#CBD7E6]"
              />
              Auto-apply prepaid credits
            </label>
            <button
              onClick={handleGenerateInvoice}
              className="px-4 py-2 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291]"
            >
              Generate Invoice
            </button>
          </div>
        </div>

        <div className="lg:border-l lg:border-[#DCE5EF] lg:pl-6">
          <h3 className="text-sm font-semibold text-slate-900">Allocate Prepaid Token Credits</h3>
          <p className="text-xs text-slate-500 mt-0.5">Post prepaid balance top-up to selected customer wallet</p>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <input
              type="number"
              value={creditAmount}
              onChange={(e) => setCreditAmount(e.target.value)}
              className="w-36 px-3 py-2 border border-[#DCE5EF] rounded-lg font-mono"
            />
            <button
              onClick={handleBuyCredits}
              className="px-4 py-2 border border-[#CBD7E6] text-slate-800 font-medium rounded-lg hover:bg-slate-50"
            >
              Credit Customer Wallet
            </button>
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE5EF]">
          <h3 className="text-sm font-semibold text-slate-900">Customer Invoices &amp; Reconciliation Ledger</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCE5EF] bg-slate-50/60 text-slate-500">
                <th className="py-3 px-4 font-medium">Invoice #</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium text-right">Subtotal</th>
                <th className="py-3 px-4 font-medium text-right">Discount · Tax</th>
                <th className="py-3 px-4 font-medium text-right">Credits Applied</th>
                <th className="py-3 px-4 font-medium text-right">Total Due</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(billingData?.invoices || []).map((inv: any) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900">{inv.invoice_number}</td>
                  <td className="py-3 px-4 text-slate-700">{inv.organization_name}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrencyExact(inv.subtotal_usd)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                    -{formatCurrencyExact(inv.discount_usd)} / +{formatCurrencyExact(inv.tax_usd)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {formatCurrencyExact(inv.credits_applied_usd)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatCurrencyExact(inv.total_usd)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={
                        inv.status === 'paid'
                          ? 'text-emerald-700 font-medium'
                          : inv.status === 'overdue'
                            ? 'text-red-700 font-semibold'
                            : 'text-amber-700 font-medium'
                      }
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {inv.status !== 'paid' ? (
                      <button
                        onClick={() => handlePayInvoice(inv.id)}
                        className="px-2.5 py-1 bg-[#0068B7] text-white rounded font-medium hover:bg-[#005291]"
                      >
                        Mark Paid
                      </button>
                    ) : (
                      <span className="text-slate-400">Settled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Wallets & Recent Ledger Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
            <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Customer Prepaid Wallets</h4>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(billingData?.wallets || []).map((w: any) => (
              <div key={w.customer_id} className="px-5 py-3 flex items-center justify-between">
                <span className="font-medium text-slate-800">{w.organization_name}</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatCurrencyExact(w.prepaid_balance_usd)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
            <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Recent Credit Ledger Entries</h4>
          </div>
          <div className="divide-y divide-slate-100 text-xs max-h-80 overflow-y-auto">
            {(billingData?.transactions || []).slice(0, 12).map((t: any) => (
              <div key={t.id} className="px-5 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-800">{t.organization_name}</p>
                  <p className="text-slate-500">{t.description}</p>
                </div>
                <span
                  className={`font-mono tabular-nums font-medium ${
                    t.amount_usd >= 0 ? 'text-emerald-700' : 'text-slate-700'
                  }`}
                >
                  {t.amount_usd >= 0 ? '+' : ''}
                  {formatCurrencyExact(t.amount_usd)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
