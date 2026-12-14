import { apiSuccess, handleRouteError } from '@/lib/api'

export interface PatnaLocationItem {
  name: string
  type: string
  lat?: number
  lon?: number
}

const FALLBACK_PATNA_LOCATIONS: PatnaLocationItem[] = [
  'Agamkuan',
  'Anandpuri',
  'Anisabad',
  'Ashiana Nagar',
  'Bailey Road',
  'Boring Canal Road',
  'Boring Road',
  'Buddha Colony',
  'Chitkohra',
  'Daldali Road',
  'Danapur',
  'Digha',
  'Exhibition Road',
  'Fraser Road',
  'Gandhi Maidan',
  'Gardanibagh',
  'Gola Road',
  'Hanuman Nagar',
  'Jagdeo Path',
  'Kadamkuan',
  'Kankarbagh',
  'Khagaul',
  'Khajpura',
  'Kidwaipuri',
  'Kurji',
  'Lohanipur',
  'Mahendru',
  'Mithapur',
  'Nageshwar Colony',
  'Patliputra Colony',
  'Phulwari Sharif',
  'Rajabazar',
  'Rajapur',
  'Rajendra Nagar',
  'Rajiv Nagar',
  'Ramkrishna Nagar',
  'Saguna More',
  'Shastri Nagar',
  'Sheikhpura',
  'Sri Krishna Puri',
  'Yarpur',
].map((name) => ({ name, type: 'locality' }))

const CACHE_TTL_MS = 24 * 60 * 60 * 1000
let cachedLocations: PatnaLocationItem[] | null = null
let cachedAt = 0

async function fetchOpenStreetMapPatnaLocations(): Promise<{
  locations: PatnaLocationItem[]
  source: 'openstreetmap' | 'cache' | 'fallback'
}> {
  if (cachedLocations && Date.now() - cachedAt < CACHE_TTL_MS) {
    return { locations: cachedLocations, source: 'cache' }
  }

  // OpenStreetMap Overpass API: all named suburbs, neighbourhoods, quarters & localities in Patna, Bihar
  const overpassQuery = `
[out:json][timeout:10];
(
  node["place"~"suburb|neighbourhood|quarter|locality|town"](25.52,84.98,25.68,85.27);
  way["place"~"suburb|neighbourhood|quarter|locality|town"](25.52,84.98,25.68,85.27);
);
out center tags;
`.trim()

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': 'WellfindAcademic/1.0 (https://wellfindacademic.com)',
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: controller.signal,
    })
    clearTimeout(timer)

    if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`)
    const data = (await res.json()) as {
      elements?: Array<{
        lat?: number
        lon?: number
        center?: { lat: number; lon: number }
        tags?: { name?: string; 'name:en'?: string; place?: string }
      }>
    }

    const byKey = new Map<string, PatnaLocationItem>()
    for (const item of FALLBACK_PATNA_LOCATIONS) {
      byKey.set(item.name.toLowerCase(), item)
    }

    for (const el of data.elements || []) {
      const rawName = (el.tags?.['name:en'] || el.tags?.name || '').trim()
      if (!rawName || rawName.length < 2 || rawName.length > 60) continue
      const key = rawName.toLowerCase()
      const lat = el.lat ?? el.center?.lat
      const lon = el.lon ?? el.center?.lon
      byKey.set(key, {
        name: rawName,
        type: el.tags?.place || 'locality',
        ...(typeof lat === 'number' && typeof lon === 'number' ? { lat, lon } : {}),
      })
    }

    const merged = Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name))
    cachedLocations = merged
    cachedAt = Date.now()
    return { locations: merged, source: 'openstreetmap' }
  } catch {
    return { locations: FALLBACK_PATNA_LOCATIONS, source: 'fallback' }
  }
}

/**
 * GET /api/locations/patna?q=...
 * Returns Patna, Bihar localities sourced from OpenStreetMap Overpass API (with 24h cache + fallback).
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const q = new URL(request.url).searchParams.get('q')?.trim().toLowerCase() || ''
    const { locations, source } = await fetchOpenStreetMapPatnaLocations()
    const filtered = q
      ? locations.filter((loc) => loc.name.toLowerCase().includes(q))
      : locations

    return apiSuccess(
      {
        city: 'Patna',
        state: 'Bihar',
        source,
        total: filtered.length,
        locations: filtered,
      },
      'Patna locations loaded.',
    )
  } catch (err: unknown) {
    return handleRouteError(err, 'Failed to load Patna locations.')
  }
}
