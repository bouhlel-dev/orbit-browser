import { useEffect, useState } from 'react'
import { hostOf, isInternalUrl, monogramOf } from '@orbit/shared'
import { OrbitMark, OrbitProgress } from '@orbit/ui-theme'

export function SiteIcon({
  url,
  faviconUrl,
  size = 16,
  loading = false,
}: {
  url: string
  faviconUrl?: string
  size?: number
  loading?: boolean
}) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [faviconUrl, url])

  const host = hostOf(url)
  const fallback = isInternalUrl(url) ? (
    <OrbitMark size={Math.round(size * 0.95)} />
  ) : (
    <span className="site-icon__monogram" style={{ fontSize: Math.round(size * 0.62) }}>
      {monogramOf(url)}
    </span>
  )
  const source = faviconUrl ?? (host ? `https://${host}/favicon.ico` : null)

  return (
    <OrbitProgress size={size + 6} active={loading} className="site-icon">
      {source && !failed ? (
        <img
          src={source}
          alt=""
          width={size}
          height={size}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        fallback
      )}
    </OrbitProgress>
  )
}
