import type { FilterList } from './types'

/** Bundled, offline lists. They are intentionally small and predictable. */
export const FILTER_LISTS: FilterList[] = [
  {
    id: 'orbit-base',
    name: 'Orbit Base',
    description: 'Common advertising endpoints and tracking pixels.',
    rules: [
      '! Orbit Base filter list',
      '||doubleclick.net^',
      '||googlesyndication.com^',
      '||googleadservices.com^',
      '||adservice.google.com^',
      '||amazon-adsystem.com^',
      '||adnxs.com^',
      '||criteo.com^',
      '||taboola.com^',
      '||outbrain.com^',
      '||scorecardresearch.com^',
      '||quantserve.com^',
      '||ads.pubmatic.com^',
      '||casalemedia.com^',
      'example.com##.ad-banner',
    ],
  },
  {
    id: 'orbit-privacy',
    name: 'Orbit Privacy',
    description: 'Analytics and social widgets that follow you across sites.',
    rules: [
      '! Orbit Privacy filter list',
      '||google-analytics.com^',
      '||analytics.google.com^',
      '||googletagmanager.com^',
      '||connect.facebook.net^$script',
      '||facebook.net^$script',
      '||platform.twitter.com^$script',
      '||static.ads-twitter.com^',
      '||bat.bing.com^',
      '||pixel.quora.com^',
      '||segment.io^',
      '||mixpanel.com^',
      '||hotjar.com^',
      '||newrelic.com^$script',
      'example.org##.social-widget',
    ],
  },
]

export const DEFAULT_ENABLED_LISTS = FILTER_LISTS.map((list) => list.id)
