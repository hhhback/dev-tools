CREATE TABLE IF NOT EXISTS schema_migrations (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sets (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  tool_call_id TEXT NOT NULL,
  tool_effect_key TEXT NOT NULL,
  exercise TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  reps INTEGER NOT NULL,
  sets INTEGER NOT NULL,
  rpe REAL,
  notes TEXT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(session_id, request_id, tool_effect_key)
);

CREATE TABLE IF NOT EXISTS body_metrics (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  tool_call_id TEXT NOT NULL,
  tool_effect_key TEXT NOT NULL,
  metric TEXT NOT NULL,
  value REAL NOT NULL,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(session_id, request_id, tool_effect_key)
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  keywords TEXT NOT NULL DEFAULT '',
  user_info TEXT,
  update_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hierarchy (
  path TEXT PRIMARY KEY,
  parent_path TEXT,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 3)
);

CREATE TABLE IF NOT EXISTS chat_turns (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  user_message TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('started', 'tools_ready', 'finished', 'failed', 'cancelled')),
  tool_messages TEXT NOT NULL DEFAULT '{"schema_version":1,"entries":[],"dropped_tool_calls":0}',
  assistant_text TEXT,
  last_error TEXT,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(session_id, request_id),
  UNIQUE(session_id, turn_id)
);

CREATE TABLE IF NOT EXISTS llm_trace (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  session_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('chat', 'extract')),
  call_kind TEXT NOT NULL CHECK (call_kind IN ('chat_primary', 'chat_tool_followup', 'extract')),
  attempt INTEGER NOT NULL CHECK (attempt >= 1),
  input_tokens INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  first_token_ms INTEGER CHECK (first_token_ms IS NULL OR first_token_ms >= 0),
  timeout_ms INTEGER NOT NULL CHECK (timeout_ms > 0),
  status TEXT NOT NULL CHECK (status IN ('in_flight', 'ok', 'error', 'cancelled')),
  error TEXT
);

CREATE TABLE IF NOT EXISTS raw_extractions (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL DEFAULT (datetime('now')),
  session_id TEXT NOT NULL,
  source_turn_id TEXT NOT NULL,
  source_text TEXT NOT NULL,
  user_info TEXT NOT NULL,
  explicit_preferences TEXT NOT NULL,
  implicit_preferences TEXT NOT NULL,
  context_render TEXT NOT NULL,
  UNIQUE(session_id, source_turn_id)
);

CREATE TABLE IF NOT EXISTS knowledge_chapter (
  id INTEGER PRIMARY KEY,
  chapter_no INTEGER NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  keywords TEXT NOT NULL,
  summary TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_chapter_fts USING fts5(
  title,
  content,
  keywords,
  summary,
  content='knowledge_chapter',
  content_rowid='id',
  tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS knowledge_chapter_ai
AFTER INSERT ON knowledge_chapter
BEGIN
  INSERT INTO knowledge_chapter_fts(rowid, title, content, keywords, summary)
  VALUES (new.id, new.title, new.content, new.keywords, new.summary);
END;

CREATE TRIGGER IF NOT EXISTS knowledge_chapter_ad
AFTER DELETE ON knowledge_chapter
BEGIN
  INSERT INTO knowledge_chapter_fts(knowledge_chapter_fts, rowid, title, content, keywords, summary)
  VALUES ('delete', old.id, old.title, old.content, old.keywords, old.summary);
END;

CREATE INDEX IF NOT EXISTS idx_raw_extractions_session_ts
  ON raw_extractions(session_id, ts DESC);

CREATE INDEX IF NOT EXISTS idx_chat_turns_session_state
  ON chat_turns(session_id, state, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_llm_trace_session_turn_ts
  ON llm_trace(session_id, turn_id, ts DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_llm_trace_request_kind_attempt
  ON llm_trace(request_id, call_kind, attempt);
