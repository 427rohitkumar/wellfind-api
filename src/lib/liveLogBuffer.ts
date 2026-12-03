export type LogLevel = 'info' | 'warn' | 'error' | 'debug'

export interface LiveLogEntry {
  id: number
  ts: string
  level: LogLevel
  message: string
}

interface LiveLogStore {
  initialized: boolean
  seq: number
  entries: LiveLogEntry[]
  listeners: Set<(entry: LiveLogEntry) => void>
}

const MAX_LOGS = 2000

const globalForLogs = globalThis as typeof globalThis & {
  __wellfindLiveLogStore?: LiveLogStore
}

function getStore(): LiveLogStore {
  if (!globalForLogs.__wellfindLiveLogStore) {
    globalForLogs.__wellfindLiveLogStore = {
      initialized: false,
      seq: 0,
      entries: [],
      listeners: new Set(),
    }
  }
  return globalForLogs.__wellfindLiveLogStore
}

// eslint-disable-next-line no-control-regex
const ANSI_RE = /\x1B\[[0-9;]*[a-zA-Z]/g

const HTTP_LOG_RE = /^\s*(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\S+\s+(\d{3})\b/

function detectLevel(msg: string, fallback: LogLevel = 'info'): LogLevel {
  const httpMatch = msg.match(HTTP_LOG_RE)
  if (httpMatch) {
    const status = Number(httpMatch[1])
    if (status >= 500) return 'error'
    if (status >= 400) return 'warn'
    return 'info'
  }

  const lower = msg.toLowerCase()
  if (lower.includes('error') || lower.includes('exception') || lower.includes('fatal') || lower.includes('unhandled')) {
    return 'error'
  }
  if (lower.includes('warn') || lower.includes('deprecated')) {
    return 'warn'
  }
  if (lower.includes('debug')) {
    return 'debug'
  }
  return fallback
}

export function pushLiveLog(raw: string, fallbackLevel: LogLevel = 'info'): void {
  const store = getStore()
  const cleaned = raw.replace(ANSI_RE, '')
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0)
  for (const line of lines) {
    const entry: LiveLogEntry = {
      id: ++store.seq,
      ts: new Date().toISOString(),
      level: detectLevel(line, fallbackLevel),
      message: line.slice(0, 4000),
    }
    store.entries.push(entry)
    if (store.entries.length > MAX_LOGS) {
      store.entries.shift()
    }
    for (const listener of store.listeners) {
      try {
        listener(entry)
      } catch {
        // ignore listener errors
      }
    }
  }
}

export function initLiveLogCapture(): void {
  const store = getStore()
  if (store.initialized) return
  store.initialized = true

  const origStdoutWrite = process.stdout.write.bind(process.stdout)
  const origStderrWrite = process.stderr.write.bind(process.stderr)

  process.stdout.write = ((chunk: Uint8Array | string, encoding?: BufferEncoding, cb?: (err?: Error | null) => void) => {
    try {
      const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString(encoding || 'utf8')
      pushLiveLog(text, 'info')
    } catch {
      // ignore capture failures
    }
    return origStdoutWrite(chunk, encoding as any, cb)
  }) as typeof process.stdout.write

  process.stderr.write = ((chunk: Uint8Array | string, encoding?: BufferEncoding, cb?: (err?: Error | null) => void) => {
    try {
      const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString(encoding || 'utf8')
      pushLiveLog(text, 'error')
    } catch {
      // ignore capture failures
    }
    return origStderrWrite(chunk, encoding as any, cb)
  }) as typeof process.stderr.write

  pushLiveLog(`[wellfind-api] Live in-memory server log capture initialized (PID ${process.pid}, Node ${process.version})`, 'info')
}

export function getLiveLogs(opts?: {
  tail?: number
  level?: string
  q?: string
  order?: 'asc' | 'desc'
  sinceId?: number
}): {
  logs: LiveLogEntry[]
  totalBuffered: number
  lastId: number
  runtime: {
    pid: number
    nodeVersion: string
    uptimeSeconds: number
    rssMb: number
    heapUsedMb: number
  }
} {
  initLiveLogCapture()
  const store = getStore()
  const level = opts?.level && opts.level !== 'all' ? opts.level.toLowerCase() : null
  const q = opts?.q ? opts.q.trim().toLowerCase() : ''
  const sinceId = typeof opts?.sinceId === 'number' && Number.isFinite(opts.sinceId) ? opts.sinceId : 0
  const tail = Math.min(Math.max(Number(opts?.tail || 250), 1), MAX_LOGS)

  let filtered = store.entries.map((e) =>
    HTTP_LOG_RE.test(e.message) ? { ...e, level: detectLevel(e.message, e.level) } : e,
  )
  if (sinceId > 0) {
    filtered = filtered.filter((e) => e.id > sinceId)
  }
  if (level) {
    filtered = filtered.filter((e) => e.level === level)
  }
  if (q) {
    filtered = filtered.filter(
      (e) => e.message.toLowerCase().includes(q) || e.level.includes(q) || e.ts.toLowerCase().includes(q),
    )
  }

  const sliced = filtered.slice(-tail)
  const ordered = opts?.order === 'asc' ? sliced : [...sliced].reverse()
  const mem = process.memoryUsage()

  return {
    logs: ordered,
    totalBuffered: store.entries.length,
    lastId: store.seq,
    runtime: {
      pid: process.pid,
      nodeVersion: process.version,
      uptimeSeconds: Math.floor(process.uptime()),
      rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
    },
  }
}

export function subscribeLiveLogs(listener: (entry: LiveLogEntry) => void): () => void {
  initLiveLogCapture()
  const store = getStore()
  store.listeners.add(listener)
  return () => {
    store.listeners.delete(listener)
  }
}
