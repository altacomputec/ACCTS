import React, { useEffect, useState } from 'react';
import { BookOpen, Database, Globe, Plus, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';

export const RagKnowledgeModule: React.FC = () => {
  const [overview, setOverview] = useState<any>(null);
  const [queryText, setQueryText] = useState('How does prompt caching reduce token spend and protect against prompt injection?');
  const [sourceScope, setSourceScope] = useState<'all' | 'internal' | 'external'>('all');
  const [queryResult, setQueryResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Internal Document Ingestion
  const [docForm, setDocForm] = useState({
    title: '',
    category: 'Platform Policy',
    visibility: 'public',
    sourceRef: '',
    content: '',
  });

  // External Source Sync
  const [extForm, setExtForm] = useState({
    name: '',
    category: 'External Intelligence',
    visibility: 'public',
    endpointUrl: '',
    inlineContent: '',
  });

  const load = async () => {
    const res = await apiFetch('/rag/overview');
    setOverview(res);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleRunRetrieval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await apiFetch('/rag/query', {
        method: 'POST',
        body: JSON.stringify({ query: queryText, sourceScope, limit: 5 }),
      });
      setQueryResult(res);
      await load();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'RAG retrieval failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleIngestInternalDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiFetch('/rag/documents', {
        method: 'POST',
        body: JSON.stringify({ ...docForm, sourceType: 'internal' }),
      });
      setDocForm({ title: '', category: 'Platform Policy', visibility: 'public', sourceRef: '', content: '' });
      setBanner({ type: 'ok', text: `Ingested internal document and indexed ${res.chunksCreated} semantic chunk(s).` });
      await load();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'Document ingestion failed' });
    }
  };

  const handleSyncExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiFetch('/rag/external-sources', {
        method: 'POST',
        body: JSON.stringify(extForm),
      });
      setExtForm({ name: '', category: 'External Intelligence', visibility: 'public', endpointUrl: '', inlineContent: '' });
      setBanner({
        type: 'ok',
        text: `Synced external knowledge source (${res.chunksCreated} semantic chunk(s) indexed).`,
      });
      await load();
    } catch (err: any) {
      setBanner({ type: 'err', text: err?.message || 'External source sync failed' });
    }
  };

  if (!overview) {
    return <div className="h-72 bg-white border border-[#DCE5EF] rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
          <p className="text-xs text-slate-500">Indexed Semantic Chunks</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {overview.stats?.total_chunks || 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">BM25 + phrase relevance</p>
        </div>
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
          <p className="text-xs text-slate-500">Internal Knowledge Chunks</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[#14422B]">
            {overview.stats?.internal_chunks || 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">Runbooks, billing, SLA docs</p>
        </div>
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
          <p className="text-xs text-slate-500">External Knowledge Chunks</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[#0068B7]">
            {overview.stats?.external_chunks || 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">SSRF-validated HTTPS &amp; feeds</p>
        </div>
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-4">
          <p className="text-xs text-slate-500">Connected Sources</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {(overview.sources || []).length}
          </p>
          <p className="mt-1 text-xs text-emerald-700 font-medium">Tenant visibility enforced</p>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex justify-between ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Interactive RAG Retrieval Workbench */}
      <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              RAG Retrieval Pipeline Tester (Internal &amp; External Sources)
            </h3>
            <p className="text-xs text-slate-500">
              Inspect exact semantic chunks, provenance tags, BM25 scores, and visibility filtering used by all AI agents
            </p>
          </div>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#DCE5EF] rounded-lg text-xs text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Index
          </button>
        </div>

        <form onSubmit={handleRunRetrieval} className="flex flex-wrap gap-2 text-xs">
          <select
            value={sourceScope}
            onChange={(e) => setSourceScope(e.target.value as any)}
            className="px-3 py-2 border border-[#CBD7E6] rounded-lg bg-slate-50"
          >
            <option value="all">All Sources (Internal + External)</option>
            <option value="internal">Internal Sources Only</option>
            <option value="external">External Sources Only</option>
          </select>
          <input
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Enter a knowledge retrieval query..."
            className="flex-1 min-w-64 px-3.5 py-2 border border-[#CBD7E6] rounded-lg"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291]"
          >
            <Search className="w-3.5 h-3.5" />
            {busy ? 'Retrieving...' : 'Retrieve Chunks'}
          </button>
        </form>

        {queryResult && (
          <div className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono">
              <span>Retrieved: {queryResult.chunks.length} chunks</span>
              <span>·</span>
              <span>Internal Hits: {queryResult.internalHits}</span>
              <span>·</span>
              <span>External Hits: {queryResult.externalHits}</span>
              <span>·</span>
              <span>Latency: {queryResult.retrievalLatencyMs}ms</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {queryResult.chunks.map((c: any) => (
                <div key={c.chunkId} className="p-3.5 bg-slate-50 border border-[#DCE5EF] rounded-lg text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#0068B7]">
                      {c.citationTag} · {c.sourceType.toUpperCase()} ({c.visibility})
                    </span>
                    <span className="font-mono text-slate-500">Score: {c.score}</span>
                  </div>
                  <p className="font-semibold text-slate-900">{c.title}</p>
                  <p className="text-slate-700 leading-relaxed">{c.content}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {c.sourceName} · {c.sourceRef}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Ingestion Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#14422B]" />
            <h3 className="text-sm font-semibold text-slate-900">Ingest Internal Knowledge Document</h3>
          </div>
          <form onSubmit={handleIngestInternalDoc} className="space-y-3 text-xs">
            <input
              required
              value={docForm.title}
              onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
              placeholder="Document title (e.g. Dedicated H200 Failover SLA)"
              className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                value={docForm.category}
                onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                placeholder="Category"
                className="px-3 py-2 border border-[#CBD7E6] rounded-lg"
              />
              <select
                value={docForm.visibility}
                onChange={(e) => setDocForm({ ...docForm, visibility: e.target.value })}
                className="px-3 py-2 border border-[#CBD7E6] rounded-lg"
              >
                <option value="public">Public (Customers + Staff)</option>
                <option value="internal">Internal (Staff Only)</option>
              </select>
              <input
                value={docForm.sourceRef}
                onChange={(e) => setDocForm({ ...docForm, sourceRef: e.target.value })}
                placeholder="docs/ref.md"
                className="px-3 py-2 border border-[#CBD7E6] rounded-lg font-mono"
              />
            </div>
            <textarea
              required
              rows={3}
              value={docForm.content}
              onChange={(e) => setDocForm({ ...docForm, content: e.target.value })}
              placeholder="Paste internal documentation or policy text (automatically chunked & hashed)..."
              className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#14422B] text-white font-medium rounded-lg hover:bg-[#1D5639]"
            >
              <Plus className="w-3.5 h-3.5" />
              Chunk &amp; Index Internal Doc
            </button>
          </form>
        </div>

        <div className="bg-white border border-[#DCE5EF] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0068B7]" />
            <h3 className="text-sm font-semibold text-slate-900">Connect External Knowledge Source</h3>
          </div>
          <form onSubmit={handleSyncExternal} className="space-y-3 text-xs">
            <input
              required
              value={extForm.name}
              onChange={(e) => setExtForm({ ...extForm, name: e.target.value })}
              placeholder="External source name (e.g. NIST AI RMF Advisory)"
              className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={extForm.category}
                onChange={(e) => setExtForm({ ...extForm, category: e.target.value })}
                placeholder="Category"
                className="px-3 py-2 border border-[#CBD7E6] rounded-lg"
              />
              <select
                value={extForm.visibility}
                onChange={(e) => setExtForm({ ...extForm, visibility: e.target.value })}
                className="px-3 py-2 border border-[#CBD7E6] rounded-lg"
              >
                <option value="public">Public (Customers + Staff)</option>
                <option value="internal">Internal (Staff Only)</option>
              </select>
            </div>
            <input
              value={extForm.endpointUrl}
              onChange={(e) => setExtForm({ ...extForm, endpointUrl: e.target.value })}
              placeholder="Optional HTTPS endpoint URL (SSRF-protected)"
              className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg font-mono"
            />
            <textarea
              rows={2}
              value={extForm.inlineContent}
              onChange={(e) => setExtForm({ ...extForm, inlineContent: e.target.value })}
              placeholder="Or paste external advisory / benchmark content directly..."
              className="w-full px-3 py-2 border border-[#CBD7E6] rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0068B7] text-white font-medium rounded-lg hover:bg-[#005291]"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Validate &amp; Sync External Source
            </button>
          </form>
        </div>
      </div>

      {/* Sources & Indexed Documents */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5EF] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#0068B7]" />
            <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">Knowledge Sources</h4>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {(overview.sources || []).map((s: any) => (
              <div key={s.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{s.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[11px] ${
                      s.source_type === 'external'
                        ? 'bg-blue-50 text-[#0068B7]'
                        : 'bg-emerald-50 text-[#14422B]'
                    }`}
                  >
                    {s.source_type} · {s.visibility}
                  </span>
                </div>
                <p className="text-slate-600">{s.description}</p>
                {s.endpoint_url && <p className="font-mono text-[11px] text-slate-400 truncate">{s.endpoint_url}</p>}
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE5EF]">
            <h4 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
              Indexed Documents &amp; Recent RAG Retrievals
            </h4>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE5EF] bg-slate-50 text-slate-500">
                  <th className="py-2 px-4 font-medium">Title</th>
                  <th className="py-2 px-4 font-medium">Source</th>
                  <th className="py-2 px-4 font-medium">Visibility</th>
                  <th className="py-2 px-4 font-medium text-right">Chunks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(overview.documents || []).map((d: any) => (
                  <tr key={d.id}>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{d.title}</p>
                      <p className="font-mono text-[11px] text-slate-500">{d.source_ref}</p>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">{d.source_type}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{d.visibility}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{d.chunk_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
