import { useEffect, useState } from 'react'

type Result = {
  id: string
  url: string
  title: string
  snippet: string
  score: number
  host?: string
  crawledAt?: number
}

const API = (import.meta.env.VITE_ORBIT_SEARCH_API as string | undefined) ?? 'http://127.0.0.1:4174'

export function App() {
  const params = new URLSearchParams(window.location.search)
  const initial = params.get('q') ?? ''
  const [query, setQuery] = useState(initial)
  const [results, setResults] = useState<Result[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [crawlUrl, setCrawlUrl] = useState('')
  const [crawlMsg, setCrawlMsg] = useState('')

  useEffect(() => {
    setQuery(initial)
  }, [initial])

  useEffect(() => {
    const q = initial.trim()
    if (!q) {
      setResults([])
      setStatus('idle')
      return
    }
    let cancelled = false
    setStatus('loading')
    fetch(`${API}/api/search?q=${encodeURIComponent(q)}&limit=20`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return (await r.json()) as { results: Result[] }
      })
      .then((data) => {
        if (cancelled) return
        setResults(data.results ?? [])
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) {
          setResults([])
          setStatus('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [initial])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    const next = new URL(window.location.href)
    if (q) next.searchParams.set('q', q)
    else next.searchParams.delete('q')
    window.location.href = next.toString()
  }

  const enqueue = async (crawlNow: boolean) => {
    const url = crawlUrl.trim()
    if (!url) return
    setCrawlMsg('Working...')
    try {
      const r = await fetch(`${API}/api/crawl`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url, crawlNow }),
      })
      const data = await r.json()
      setCrawlMsg(r.ok ? `Enqueued: ${data.enqueued ?? url}` : `Error: ${data.error ?? r.status}`)
    } catch (e) {
      setCrawlMsg(`Error: ${String(e)}`)
    }
  }

  const runCrawl = async () => {
    setCrawlMsg('Crawling...')
    try {
      const r = await fetch(`${API}/api/crawl/run`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ steps: 3 }) })
      const data = await r.json()
      setCrawlMsg(r.ok ? `Crawled. docs=${data.docs} queued=${data.queued}` : `Error: ${data.error ?? r.status}`)
    } catch (e) {
      setCrawlMsg(`Error: ${String(e)}`)
    }
  }

  return (
    <main className="page">
      <div className="hero">
        <div className="mark" aria-hidden="true">
          <span className="ring" />
          <span className="dot" />
        </div>
        <h1>Orbit Search</h1>
        <p className="sub">A calm search surface. Local-first, honest about what it knows.</p>
      </div>

      <form className="search" onSubmit={submit}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the web index"
          aria-label="Search"
          autoFocus
        />
        <button type="submit">Search</button>
      </form>

      {initial ? <p className="meta">Results for “{initial}”</p> : null}
      {status === 'loading' ? <p className="meta">Searching…</p> : null}
      {status === 'error' ? <p className="meta error">Search service unavailable. Start the Orbit search service and try again.</p> : null}

      <div className="results">
        {results.map((r) => (
          <a key={r.id} className="result" href={r.url}>
            <span className="result-title">{r.title}</span>
            <span className="result-url">{r.url}</span>
            <span className="result-snippet">{r.snippet}</span>
            {r.crawledAt ? <span className="result-url">Indexed {new Date(r.crawledAt).toLocaleString()}</span> : null}
          </a>
        ))}
        {status === 'ready' && initial && results.length === 0 ? (
          <p className="meta">No indexed results yet for this query. Enqueue a URL below to crawl it.</p>
        ) : null}
      </div>

      <section className="crawl-controls">
        <h2 className="crawl-title">Index controls</h2>
        <div className="crawl-row">
          <input value={crawlUrl} onChange={(e) => setCrawlUrl(e.target.value)} placeholder="https://example.com/page" aria-label="URL to crawl" />
          <button type="button" onClick={() => void enqueue(true)}>Crawl URL</button>
          <button type="button" onClick={() => void runCrawl()}>Run queue</button>
        </div>
        {crawlMsg ? <p className="meta">{crawlMsg}</p> : null}
      </section>
    </main>
  )
}
