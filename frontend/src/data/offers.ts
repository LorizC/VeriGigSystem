import { useEffect, useState } from 'react'

// Live skill offerings from /api/public-offerings: only Live offerings from freelancers who show
// their profile on the marketplace, with a still-verified credential. Names, cities and ratings
// already follow each freelancer's privacy settings on the server.
export type Offer = {
  id: string; owner: string; name: string; initials: string; city: string; title: string; description: string
  price: number; delivery: string; days: number | null; milestones: number; category: string
  credential: string; rating: number | null; reviews: number; bookable: boolean; related?: boolean
  // AI match (0-100) to the search, or to a signed-in client's open projects; null with nothing to match.
  match: number | null
}
export type Catalog = { categories: string[]; currency: string; offerings: Offer[]; counts: Record<string, number>; total: number; matchedOn: 'search' | 'projects' | null }

const requests = new Map<string, Promise<Catalog | null>>()
const loadCatalog = (query: string) => {
  if (!requests.has(query)) requests.set(query, fetch('/api/public-offerings' + (query && '?' + query), { credentials: 'same-origin' })
    .then(response => response.ok ? response.json() as Promise<Catalog> : null)
    .catch(() => null))
  return requests.get(query)!
}

// Live offerings, searched and filtered on the server. undefined while loading, null on failure.
export function useCatalog(q = '', category = '') {
  const query = new URLSearchParams({ ...(q && { q }), ...(category && { category }) }).toString()
  const [state, setState] = useState<{ query: string; catalog: Catalog | null } | null>(null)
  useEffect(() => { let live = true; loadCatalog(query).then(catalog => { if (live) setState({ query, catalog }) }); return () => { live = false } }, [query])
  return state?.query === query ? state.catalog : undefined
}

export const money = (amount: number, currency = 'PHP') =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
export const skillLink = (query = '', category = '') =>
  `#/skills?${new URLSearchParams({ ...(query && { q: query }), ...(category && { category }) })}`
// A freelancer's marketplace profile; signing in is required to open it and book.
export const profileLink = (offer: Offer) => `/dashboard/member?role=freelancer&id=${encodeURIComponent(offer.owner)}`
const palette = ['#4f46e5', '#d97706', '#7c3aed', '#059669', '#2563eb', '#0f172a', '#db2777', '#0891b2']
export const colorOf = (key: string) => palette[[...key].reduce((sum, c) => sum + c.charCodeAt(0), 0) % palette.length]
