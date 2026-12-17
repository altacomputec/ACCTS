PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS knowledge_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK(source_type IN ('internal', 'external')),
  connector_kind TEXT NOT NULL DEFAULT 'manual_doc' CHECK(connector_kind IN ('manual_doc', 'platform_db', 'https_feed', 'provider_advisory')),
  endpoint_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'internal')),
  sync_status TEXT NOT NULL DEFAULT 'synced' CHECK(sync_status IN ('synced', 'syncing', 'error')),
  last_synced_at TEXT NOT NULL DEFAULT (datetime('now')),
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES knowledge_sources(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK(source_type IN ('internal', 'external')),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public', 'internal')),
  chunk_index INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  content TEXT NOT NULL,
  keywords_json TEXT NOT NULL DEFAULT '[]',
  token_count INTEGER NOT NULL DEFAULT 0,
  content_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_kchunks_doc ON knowledge_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_kchunks_visibility ON knowledge_chunks(visibility, source_type);

CREATE TABLE IF NOT EXISTS rag_retrieval_logs (
  id TEXT PRIMARY KEY,
  agent_type TEXT NOT NULL,
  user_id TEXT NOT NULL,
  customer_id TEXT,
  query_text TEXT NOT NULL,
  source_scope TEXT NOT NULL DEFAULT 'all',
  chunks_retrieved INTEGER NOT NULL DEFAULT 0,
  internal_hits INTEGER NOT NULL DEFAULT 0,
  external_hits INTEGER NOT NULL DEFAULT 0,
  top_score REAL NOT NULL DEFAULT 0,
  retrieval_latency_ms INTEGER NOT NULL DEFAULT 0,
  sources_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rag_logs_created ON rag_retrieval_logs(created_at DESC);
