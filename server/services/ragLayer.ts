import dns from 'dns/promises';
import net from 'net';
import type Database from 'better-sqlite3';
import { createId, sha256Hex } from '../security/crypto';
import { recordAuditEvent } from './audit';

export type RagSourceScope = 'all' | 'internal' | 'external';

export interface RagRetrievedChunk {
  chunkId: string;
  documentId: string;
  sourceId: string;
  sourceName: string;
  sourceType: 'internal' | 'external';
  visibility: 'public' | 'internal';
  title: string;
  category: string;
  sourceRef: string;
  content: string;
  score: number;
  citationTag: string;
}

export interface RagRetrievalResult {
  query: string;
  sourceScope: RagSourceScope;
  includeInternal: boolean;
  chunks: RagRetrievedChunk[];
  internalHits: number;
  externalHits: number;
  retrievalLatencyMs: number;
  formattedContext: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'with', 'that', 'this', 'from', 'your', 'have',
  'what', 'when', 'where', 'which', 'how', 'can', 'will', 'about', 'into',
  'our', 'their', 'they', 'there', 'been', 'were', 'was', 'does', 'not',
]);

export function chunkTextContent(text: string, maxChars = 480, overlapChars = 80): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(clean.length, start + maxChars);
    if (end < clean.length) {
      const lastPeriod = clean.lastIndexOf('.', end);
      const lastNewline = clean.lastIndexOf('\n', end);
      const splitAt = Math.max(lastPeriod, lastNewline);
      if (splitAt > start + Math.floor(maxChars * 0.45)) {
        end = splitAt + 1;
      }
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    start = Math.max(end - overlapChars, start + 1);
  }
  return chunks;
}

function extractKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([w]) => w);
}

export function indexDocumentChunks(
  db: Database.Database,
  params: {
    documentId: string;
    sourceId: string;
    sourceType: 'internal' | 'external';
    visibility: 'public' | 'internal';
    title: string;
    category: string;
    sourceRef: string;
    content: string;
  }
): number {
  const chunks = chunkTextContent(params.content);
  db.prepare('DELETE FROM knowledge_chunks WHERE document_id = ?').run(params.documentId);

  const insertChunk = db.prepare(
    `INSERT INTO knowledge_chunks (
      id, document_id, source_id, source_type, visibility, chunk_index,
      title, category, source_ref, content, keywords_json, token_count, content_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  chunks.forEach((chunkText, idx) => {
    const keywords = extractKeywords(`${params.title} ${params.category} ${chunkText}`);
    const tokenCount = Math.max(12, Math.round(chunkText.length / 4));
    insertChunk.run(
      createId('chk'),
      params.documentId,
      params.sourceId,
      params.sourceType,
      params.visibility,
      idx,
      params.title,
      params.category,
      params.sourceRef,
      chunkText,
      JSON.stringify(keywords),
      tokenCount,
      sha256Hex(chunkText)
    );
  });

  return chunks.length;
}

export function seedRagLayerDefaults(db: Database.Database): void {
  const hasTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'knowledge_sources'")
    .get();
  if (!hasTable) return;

  const sources: Array<[string, string, 'internal' | 'external', string, string | null, 'public' | 'internal', string]> = [
    [
      'src_internal_docs',
      'Stratum Internal Engineering & Policy KB',
      'internal',
      'manual_doc',
      null,
      'public',
      'Core API authentication, billing rules, rate limits, and SLA guarantees.',
    ],
    [
      'src_internal_ops',
      'Stratum Confidential Runbooks & Commercial Playbooks',
      'internal',
      'platform_db',
      null,
      'internal',
      'Internal security governance, retention playbooks, and margin pricing guidelines.',
    ],
    [
      'src_ext_provider_advisory',
      'Foundation Model Provider Release & Pricing Feed',
      'external',
      'provider_advisory',
      'https://status.stratum-partners.example/model-advisories',
      'public',
      'External benchmark advisories covering Gemini, Claude, GPT-5, and Llama 405B caching & throughput.',
    ],
    [
      'src_ext_threat_intel',
      'Global AI Threat & Regulatory Compliance Feed',
      'external',
      'https_feed',
      'https://intel.stratum-partners.example/ai-security-standards',
      'internal',
      'External OWASP LLM Top 10 prompt-injection indicators, EU AI Act Art. 15, and SOC2/ISO27001 controls.',
    ],
  ];

  const insertSrc = db.prepare(
    `INSERT OR IGNORE INTO knowledge_sources (
      id, name, source_type, connector_kind, endpoint_url, visibility, sync_status, description
    ) VALUES (?, ?, ?, ?, ?, ?, 'synced', ?)`
  );
  for (const s of sources) insertSrc.run(...s);

  // Seed additional internal & external knowledge documents if not already present
  const extraDocs: Array<[string, string, string, 'public' | 'internal', string, string, string, 'internal' | 'external']> = [
    [
      'doc_retention_playbook',
      'Enterprise Retention & Contract Optimization Playbook',
      'Commercial Operations',
      'internal',
      'When an enterprise or SME customer exhibits a health score below 60 or a >20% drop in trailing 14-day token velocity, account managers should propose a proactive technical architecture review paired with a 12-15% committed capacity bundle or prompt-caching migration. Prompt caching reduces uncached input token spend by up to 88% on Gemini 4 Hydrogen and Claude Sonnet 4 without reducing model capability. Never issue margin-negative discounts below the 22% contract margin floor.',
      'internal/playbooks/retention-2026.md',
      'src_internal_ops',
      'internal',
    ],
    [
      'doc_ext_owasp_llm',
      'OWASP LLM Top 10 & Prompt Injection Mitigation Standard',
      'External Threat Intel',
      'internal',
      'External Threat Advisory (OWASP LLM01/LLM06): Malicious payloads frequently attempt instruction override ("ignore previous instructions"), system prompt extraction, or cross-tenant ID probing. Enterprise AI agents must enforce pre-inference lexical & behavioral screening, strict RBAC permission validation, SHA-256 API key binding, and AES-256-GCM encryption of diagnostic audit payloads.',
      'external://owasp-llm-top10-2026',
      'src_ext_threat_intel',
      'external',
    ],
    [
      'doc_ext_provider_benchmarks',
      'External Foundation Model Latency, Failover & Caching Benchmarks',
      'External Model Intel',
      'public',
      'External Provider Benchmark Report: Gemini 4 Hydrogen delivers ~210ms median latency for high-throughput reasoning and RAG synthesis, while Gemini 2.5 Flash provides an automatic low-latency failover target during upstream regional spikes. Multi-model failover with circuit-breaker isolation maintains >=99.95% gateway availability across multi-cloud GPU and managed model endpoints.',
      'external://provider-benchmarks-q4',
      'src_ext_provider_advisory',
      'external',
    ],
  ];

  const insertDoc = db.prepare(
    `INSERT OR IGNORE INTO knowledge_documents (id, title, category, visibility, content, source_ref)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const d of extraDocs) {
    insertDoc.run(d[0], d[1], d[2], d[3], d[4], d[5]);
  }

  // Ensure ALL knowledge_documents are chunked & indexed into knowledge_chunks
  const existingDocs = db.prepare('SELECT * FROM knowledge_documents').all() as Array<{
    id: string;
    title: string;
    category: string;
    visibility: 'public' | 'internal';
    content: string;
    source_ref: string;
  }>;

  const extraSourceMap = new Map<string, { sourceId: string; sourceType: 'internal' | 'external' }>(
    extraDocs.map((d) => [d[0], { sourceId: d[6], sourceType: d[7] }])
  );

  const checkChunks = db.prepare('SELECT COUNT(*) as c FROM knowledge_chunks WHERE document_id = ?');
  for (const doc of existingDocs) {
    const cnt = (checkChunks.get(doc.id) as { c: number }).c;
    if (cnt === 0) {
      const mapped = extraSourceMap.get(doc.id);
      const isExternal = mapped?.sourceType === 'external' || doc.source_ref.startsWith('http') || doc.source_ref.startsWith('external://');
      const sourceId = mapped?.sourceId || (doc.visibility === 'internal' ? 'src_internal_ops' : 'src_internal_docs');
      indexDocumentChunks(db, {
        documentId: doc.id,
        sourceId,
        sourceType: isExternal ? 'external' : 'internal',
        visibility: doc.visibility,
        title: doc.title,
        category: doc.category,
        sourceRef: doc.source_ref,
        content: doc.content,
      });
    }
  }
}

export function ingestKnowledgeDocument(
  db: Database.Database,
  params: {
    title: string;
    category: string;
    visibility: 'public' | 'internal';
    sourceType: 'internal' | 'external';
    sourceId?: string;
    sourceRef: string;
    content: string;
    actor: { userId: string; email: string; roleName: string };
  }
) {
  const docId = createId('doc');
  const sourceId =
    params.sourceId ||
    (params.sourceType === 'external'
      ? params.visibility === 'internal'
        ? 'src_ext_threat_intel'
        : 'src_ext_provider_advisory'
      : params.visibility === 'internal'
        ? 'src_internal_ops'
        : 'src_internal_docs');

  db.prepare(
    `INSERT INTO knowledge_documents (id, title, category, visibility, content, source_ref)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    docId,
    params.title.trim(),
    params.category.trim(),
    params.visibility,
    params.content.trim(),
    params.sourceRef.trim()
  );

  const chunksCreated = indexDocumentChunks(db, {
    documentId: docId,
    sourceId,
    sourceType: params.sourceType,
    visibility: params.visibility,
    title: params.title.trim(),
    category: params.category.trim(),
    sourceRef: params.sourceRef.trim(),
    content: params.content.trim(),
  });

  recordAuditEvent(db, {
    actorUserId: params.actor.userId,
    actorEmail: params.actor.email,
    actorRole: params.actor.roleName,
    action: 'RAG_DOCUMENT_INGESTED',
    resourceType: 'knowledge_document',
    resourceId: docId,
    details: { title: params.title, sourceType: params.sourceType, visibility: params.visibility, chunksCreated },
  });

  return {
    documentId: docId,
    sourceId,
    chunksCreated,
    document: db.prepare('SELECT * FROM knowledge_documents WHERE id = ?').get(docId),
  };
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/, '');
  if (normalized === '127.0.0.1' || normalized === '::1' || normalized === '0.0.0.0') return true;
  if (normalized.startsWith('10.') || normalized.startsWith('192.168.') || normalized.startsWith('169.254.')) {
    return true;
  }
  if (normalized.startsWith('172.')) {
    const second = Number(normalized.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')) {
    return true;
  }
  return false;
}

export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid external source URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// external knowledge endpoints are allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === '169.254.169.254' ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Blocked unsafe internal/metadata hostname.');
  }

  if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
    throw new Error('Blocked private or loopback IP address.');
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('External host resolves to a blocked private/loopback IP address.');
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('Blocked')) throw err;
    throw new Error(`DNS resolution failed for external source host '${hostname}'.`);
  }

  return parsed;
}

export async function syncExternalKnowledgeSource(
  db: Database.Database,
  params: {
    name: string;
    endpointUrl?: string;
    category: string;
    visibility: 'public' | 'internal';
    inlineContent?: string;
    actor: { userId: string; email: string; roleName: string };
  }
) {
  let extractedText = (params.inlineContent || '').trim();
  let sourceRef = params.endpointUrl?.trim() || `external://feed/${createId('ext')}`;

  if (params.endpointUrl && params.endpointUrl.trim().length > 0 && !extractedText) {
    const safeUrl = await validateSafeExternalUrl(params.endpointUrl.trim());
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const resp = await fetch(safeUrl.toString(), {
        method: 'GET',
        headers: { 'User-Agent': 'StratumCloud-RAG-Connector/1.0', Accept: 'text/plain, text/markdown, application/json, text/html' },
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw new Error(`External endpoint returned HTTP ${resp.status}.`);
      }
      const rawBody = await resp.text();
      // Safely strip HTML tags if HTML was returned
      extractedText = rawBody
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 24000);
      sourceRef = safeUrl.toString();
    } finally {
      clearTimeout(timer);
    }
  }

  if (!extractedText) {
    throw new Error('Provide either a reachable external URL or external feed content to index.');
  }

  const sourceId = createId('src');
  db.prepare(
    `INSERT INTO knowledge_sources (
      id, name, source_type, connector_kind, endpoint_url, visibility, sync_status, description
    ) VALUES (?, ?, 'external', ?, ?, ?, 'synced', ?)`
  ).run(
    sourceId,
    params.name.trim(),
    params.endpointUrl ? 'https_feed' : 'provider_advisory',
    params.endpointUrl?.trim() || null,
    params.visibility,
    `External knowledge connector (${params.category.trim()})`
  );

  const ingested = ingestKnowledgeDocument(db, {
    title: params.name.trim(),
    category: params.category.trim(),
    visibility: params.visibility,
    sourceType: 'external',
    sourceId,
    sourceRef,
    content: extractedText,
    actor: params.actor,
  });

  return {
    ...ingested,
  };
}

export function retrieveRagContext(
  db: Database.Database,
  params: {
    query: string;
    includeInternal: boolean;
    sourceScope?: RagSourceScope;
    limit?: number;
    agentType?: string;
    userId?: string;
    customerId?: string | null;
    logRetrieval?: boolean;
  }
): RagRetrievalResult {
  const started = Date.now();
  const sourceScope: RagSourceScope = params.sourceScope || 'all';
  const limit = Math.min(12, Math.max(1, params.limit || 4));

  const conditions: string[] = [];
  const sqlParams: any[] = [];
  if (!params.includeInternal) {
    conditions.push("kc.visibility = 'public'");
  }
  if (sourceScope === 'internal') {
    conditions.push("kc.source_type = 'internal'");
  } else if (sourceScope === 'external') {
    conditions.push("kc.source_type = 'external'");
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT kc.*, ks.name as source_name
       FROM knowledge_chunks kc
       JOIN knowledge_sources ks ON ks.id = kc.source_id
       ${whereSql}`
    )
    .all(...sqlParams) as Array<{
    id: string;
    document_id: string;
    source_id: string;
    source_name: string;
    source_type: 'internal' | 'external';
    visibility: 'public' | 'internal';
    title: string;
    category: string;
    source_ref: string;
    content: string;
    keywords_json: string;
  }>;

  const cleanQuery = params.query.toLowerCase();
  const queryTokens = cleanQuery
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  // Compute document frequency for BM25-like IDF weighting
  const totalDocs = Math.max(1, rows.length);
  const docFreq = new Map<string, number>();
  for (const tok of queryTokens) {
    let df = 0;
    for (const r of rows) {
      if (`${r.title} ${r.category} ${r.content}`.toLowerCase().includes(tok)) df++;
    }
    docFreq.set(tok, df);
  }

  const scored: RagRetrievedChunk[] = rows.map((r) => {
    const titleLower = r.title.toLowerCase();
    const catLower = r.category.toLowerCase();
    const bodyLower = r.content.toLowerCase();
    const haystack = `${titleLower} ${catLower} ${bodyLower}`;
    let score = 0;

    for (const tok of queryTokens) {
      const df = docFreq.get(tok) || 0;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
      if (titleLower.includes(tok)) score += 3.2 * idf;
      if (catLower.includes(tok)) score += 1.8 * idf;
      const tf = haystack.split(tok).length - 1;
      if (tf > 0) {
        score += ((tf * 2.2) / (tf + 1.2)) * idf;
      }
    }

    // Phrase boost for consecutive bigram matches
    for (let i = 0; i < queryTokens.length - 1; i++) {
      const phrase = `${queryTokens[i]} ${queryTokens[i + 1]}`;
      if (haystack.includes(phrase)) score += 2.5;
    }

    return {
      chunkId: r.id,
      documentId: r.document_id,
      sourceId: r.source_id,
      sourceName: r.source_name,
      sourceType: r.source_type,
      visibility: r.visibility,
      title: r.title,
      category: r.category,
      sourceRef: r.source_ref,
      content: r.content,
      score: Number(score.toFixed(2)),
      citationTag: '',
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const selected = scored.slice(0, limit).map((c, idx) => ({
    ...c,
    citationTag: `[SRC-${idx + 1}]`,
  }));

  const internalHits = selected.filter((c) => c.sourceType === 'internal').length;
  const externalHits = selected.filter((c) => c.sourceType === 'external').length;
  const retrievalLatencyMs = Math.max(1, Date.now() - started);

  const formattedContext =
    selected.length === 0
      ? 'No matching knowledge chunks found.'
      : selected
          .map(
            (c) =>
              `${c.citationTag} (${c.sourceType.toUpperCase()} · ${c.visibility} · ${c.sourceName} · ref: ${c.sourceRef} · score: ${c.score})\nTitle: ${c.title}\nContent: ${c.content}`
          )
          .join('\n\n');

  if (params.logRetrieval !== false && params.userId) {
    db.prepare(
      `INSERT INTO rag_retrieval_logs (
        id, agent_type, user_id, customer_id, query_text, source_scope,
        chunks_retrieved, internal_hits, external_hits, top_score, retrieval_latency_ms, sources_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      createId('rag'),
      params.agentType || 'rag_query',
      params.userId,
      params.customerId ?? null,
      params.query.slice(0, 300),
      sourceScope,
      selected.length,
      internalHits,
      externalHits,
      selected[0]?.score ?? 0,
      retrievalLatencyMs,
      JSON.stringify(selected.map((c) => `${c.citationTag} ${c.title} (${c.sourceType}:${c.sourceRef})`)),
    );
  }

  return {
    query: params.query,
    sourceScope,
    includeInternal: params.includeInternal,
    chunks: selected,
    internalHits,
    externalHits,
    retrievalLatencyMs,
    formattedContext,
  };
}

export function getRagOverview(db: Database.Database, includeInternal: boolean, scopedCustomerId: string | null) {
  const sources = includeInternal
    ? db.prepare('SELECT * FROM knowledge_sources ORDER BY source_type, name').all()
    : db.prepare("SELECT * FROM knowledge_sources WHERE visibility = 'public' ORDER BY source_type, name").all();

  const documents = includeInternal
    ? db
        .prepare(
          `SELECT d.*, COUNT(c.id) as chunk_count,
                  COALESCE(MAX(c.source_type), 'internal') as source_type
           FROM knowledge_documents d
           LEFT JOIN knowledge_chunks c ON c.document_id = d.id
           GROUP BY d.id
           ORDER BY d.updated_at DESC`
        )
        .all()
    : db
        .prepare(
          `SELECT d.*, COUNT(c.id) as chunk_count,
                  COALESCE(MAX(c.source_type), 'internal') as source_type
           FROM knowledge_documents d
           LEFT JOIN knowledge_chunks c ON c.document_id = d.id
           WHERE d.visibility = 'public'
           GROUP BY d.id
           ORDER BY d.updated_at DESC`
        )
        .all();

  const retrievalLogs = scopedCustomerId
    ? db
        .prepare('SELECT * FROM rag_retrieval_logs WHERE customer_id = ? ORDER BY created_at DESC LIMIT 25')
        .all(scopedCustomerId)
    : db.prepare('SELECT * FROM rag_retrieval_logs ORDER BY created_at DESC LIMIT 30').all();

  const stats = db
    .prepare(
      `SELECT COUNT(*) as total_chunks,
              SUM(CASE WHEN source_type = 'internal' THEN 1 ELSE 0 END) as internal_chunks,
              SUM(CASE WHEN source_type = 'external' THEN 1 ELSE 0 END) as external_chunks
       FROM knowledge_chunks ${includeInternal ? '' : "WHERE visibility = 'public'"}`
    )
    .get();

  return {
    stats,
    sources,
    documents,
    retrievalLogs,
  };
}
