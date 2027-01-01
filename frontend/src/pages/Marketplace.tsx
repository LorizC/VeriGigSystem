import { useEffect, useState } from 'react'
import { Action, Badge, Icon, Logo, MarketHeader, content, type IconName } from '../components/ui'
import { useCatalog, money, skillLink, profileLink, colorOf, type Offer } from '../data/offers'
import { useReveal } from '../lib/motion'
import { BookDialog } from '../components/MarketDialog'

function Search({ landing = false, initial = '', onSearch }: { landing?: boolean; initial?: string; onSearch: (query: string) => void }) {
  const [query, setQuery] = useState(initial)
  return <form role="search" onSubmit={event => { event.preventDefault(); onSearch(query.trim()) }} className={`flex w-full items-center gap-2 rounded-full border border-[#e8e3dc] bg-white p-1 pl-3.5 shadow-[0_4px_16px_#0d0a1a0d] sm:gap-3 sm:pl-5 ${landing ? 'max-w-[680px]' : 'max-w-[620px]'}`}>
    <Icon name={landing ? 'heroSearch' : 'search'} />
    <input aria-label="Search skill offerings" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={landing ? 'Search skills, services, or verified freelancers...' : 'Search design, writing, video editing, virtual assistance...'} className="min-h-11 min-w-0 flex-1 rounded-md text-[14px] placeholder:text-[#777789]" />
    <Action type="submit" className="shrink-0 px-3 sm:px-6">{landing && <Icon name="buttonSpark" />}{landing ? 'Find AI Matches' : 'Search'}</Action>
  </form>
}

// Skeleton shapes shown while live figures and offerings load.
const Bone = ({ className = '' }: { className?: string }) => <span className={`block animate-pulse bg-[#e9e6e0] ${className.includes('rounded') ? '' : 'rounded-md'} ${className}`} />
const Loading = ({ children }: { children: string }) => <p role="status" className="sr-only">{children}</p>

const heading = 'font-extra text-[clamp(30px,3.3vw,42px)] font-extrabold leading-[1.15] tracking-[-1.5px]'
const tiles: { title: string; description: string; style: string; icon: IconName; iconStyle: string; tag?: string; tagStyle?: string; category: string[] }[] = [
  { title: 'Design & Creative', description: 'Logos, brand identities, social media kits, UI design, and pitch decks from verified creatives.', style: 'bg-accent text-white lg:row-span-2', icon: 'layers', iconStyle: 'size-14 rounded-2xl bg-white/16', tag: 'Verified Talent', tagStyle: 'bg-[#4338ca]', category: ['Design & Creative'] },
  { title: 'Writing, Marketing & Growth', description: 'Copywriting, SEO articles, social media management, and digital campaigns delivered per milestone.', style: 'bg-[#ffb515] sm:col-span-2', icon: 'code', iconStyle: 'size-12 rounded-[14px] bg-ink/10', tag: 'Milestone Escrow Ready', tagStyle: 'bg-ink text-white', category: ['Writing & Copy', 'Marketing'] },
  { title: 'Video, Audio & Media', description: 'Short-form reels, YouTube editing, podcast production, and voiceovers.', style: 'bg-[#7c5cff] text-white', icon: 'media', iconStyle: 'size-11 rounded-[14px] bg-white/14', category: ['Video & Media'] },
  { title: 'Tech, Web & Admin', description: 'Websites, automation, virtual assistance, bookkeeping, and research.', style: 'bg-[#b8f036]', icon: 'lockTile', iconStyle: 'size-11 rounded-[14px] bg-ink/14', category: ['Tech & Web', 'Virtual Assistance'] },
]
const steps = [
  ['Post Skill', 'Freelancers create verified profiles and publish the skills they offer.', 'Brand Identity Kit', 'Live', 'bg-[#fff1ee]', 'text-accent'],
  ['AI Match', 'AI recommends matching projects and freelancers from skills & credentials.', 'Verified freelancer', 'Skill match', 'bg-[#fcf4e2]', 'text-[#6d28d9]'],
  ['Lock Escrow', 'Clients fund a blockchain escrow smart contract before work starts.', '🔒 Milestone Escrow', 'Locked', 'bg-[#eee9ff]', 'text-accent'],
  ['Release', 'Approve agreed milestones to release payouts and update analytics.', '✓ Milestone Done', 'Released', 'bg-[#ecf6d8]', 'text-[#047857]'],
]
type Stats = { registered: number; satisfaction: number | null; rating: number | null; verified: number }

export default function Marketplace() {
  const [data, setData] = useState<Stats | null>()
  const reveal = useReveal<HTMLElement>()
  const catalog = useCatalog()
  const offerings = catalog?.offerings ?? []
  const count = (names: string[]) => names.reduce((sum, name) => sum + (catalog?.counts[name] ?? 0), 0)
  // Popular chips: the categories with the most live offerings.
  const popular = Object.entries(catalog?.counts ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 5)
  // Top verified freelancers: one offering per person, best rated first.
  const top = [...new Map(offerings.map(offer => [offer.owner, offer])).values()]
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviews - a.reviews).slice(0, 3)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/marketplace-stats', { signal: controller.signal, credentials: 'omit' })
      .then(response => response.ok ? response.json() : null)
      .then(setData)
      .catch(() => { if (!controller.signal.aborted) setData(null) }) // Keep unavailable figures blank rather than inventing counts.
    return () => controller.abort()
  }, [])
  const stats = [
    [data?.registered.toLocaleString() ?? '—', 'Registered Users', 'text-accent'],
    [data?.satisfaction == null ? '—' : Math.round(data.satisfaction) + '%', 'Satisfied Clients', 'text-[#059669]'],
    [data?.rating == null ? '—' : data.rating.toFixed(1) + '/5', 'Average User Rating', 'text-[#d97706]'],
    [data?.verified.toLocaleString() ?? '—', 'Verified Freelancers', 'text-[#7c3aed]'],
  ]
  return <>
    <div className="bg-linear-to-b from-[#fff6ee] via-[#fffbf7] via-[48%] to-white">
      <MarketHeader />
      <section className="mx-auto flex w-[calc(100%-32px)] max-w-[1120px] flex-col items-center gap-6 pt-10 pb-14 text-center sm:pt-[52px] sm:pb-[72px]">
        <div className="flex items-center gap-2 rounded-full border border-[#ece8e2] bg-white px-3 py-2 text-[12px] text-[#3f3f4b] shadow-sm"><Icon name="heroSpark" />AI Skill Matching · Secured Milestone Escrow</div>
        <h1 className="font-extra text-[clamp(36px,4.5vw,56px)] leading-[1.14] font-extrabold tracking-[-0.035em]">Post your skills.<br />Get paid with <span className="text-accent">secured escrow.</span></h1>
        <p className="max-w-[690px] text-[16px] leading-6 text-muted">VeriGig helps freelancers post verified skills, discover AI-recommended projects, protect milestone payments via blockchain escrow, and track earnings.</p>
        <Search landing onSearch={query => { window.location.hash = skillLink(query) }} />
        {popular.length > 0 && <div className="flex flex-wrap items-center justify-center gap-2 text-[12px] text-muted"><span>Popular:</span>{popular.map(([name]) => <Action key={name} kind="white" href={skillLink('', name)} className="px-3 text-[12px]">{name}</Action>)}</div>}
      </section>
    </div>
    <main ref={reveal}>
      <section id="skill-offerings" className={`${content} flex scroll-mt-4 flex-col gap-8 pt-10 pb-16 sm:pt-16 sm:pb-[72px]`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2 className={heading}>Skills posted by freelancers.<br />Matched by AI. Secured on-chain.</h2><p className="mt-2.5 text-[15px] text-muted">Independent digital workers publish what they offer, backed by verified credentials and escrow milestones.</p></div>
          <Action href={skillLink()} kind="white" className="px-[22px]">Browse skill offerings →</Action>
        </div>
        <div className="grid gap-[18px] sm:grid-cols-2 lg:grid-cols-[.98fr_1fr_1fr]">
          {tiles.map((tile, index) => <a href={skillLink('', tile.category.find(name => catalog?.categories.includes(name)) ?? '')} key={tile.title} className={`flex min-h-[220px] flex-col justify-between gap-6 rounded-[24px] p-6 hover:brightness-[.97] sm:p-7 ${tile.style}`}>
            <div><h3 className={`font-extra leading-tight font-extrabold tracking-[-.5px] ${index < 2 ? 'text-[28px]' : 'text-[24px]'}`}>{index === 0 ? <>Design &amp;<br />Creative</> : tile.title}</h3><p className={`mt-2 max-w-[520px] text-[14px] leading-[21px] ${index === 0 ? 'text-[#e0e7ff]' : index === 2 ? 'text-[#f5f2ff]' : ''}`}>{tile.description}</p></div>
            <div className="flex items-center justify-between gap-2">{catalog ? <span className={`rounded-full px-3.5 py-1.5 font-semi text-[12px] font-semibold ${tile.tagStyle ?? (index === 2 ? 'bg-white/16' : 'bg-ink/10')}`}>{count(tile.category)} live {count(tile.category) === 1 ? 'offering' : 'offerings'}</span> : tile.tag && <span className={`rounded-full px-3.5 py-1.5 font-semi text-[12px] font-semibold ${tile.tagStyle}`}>{tile.tag}</span>}<span className={`grid shrink-0 place-items-center ${tile.iconStyle}`}><Icon name={tile.icon} /></span></div>
          </a>)}
        </div>
      </section>
      <section id="ai-matching" className={`${content} pt-3 pb-[72px]`}>
        <div className="rounded-[32px] border border-[#efece7] bg-[#faf9f7] p-5 shadow-[0_8px_28px_#0d0a1a0a] sm:p-10 xl:p-12">
          <h2 className={`${heading} text-center`}>AI matches skills to <span className="text-accent">verified opportunities.</span></h2>
          <div className="mt-9 grid items-start gap-6 lg:grid-cols-2">
            <article className="rounded-[20px] border border-[#efece7] bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2 font-semi text-[12px] font-semibold text-muted"><Icon name="red" /><Icon name="yellow" /><Icon name="green" />VeriGig AI Recommendation Engine</div>
              <div className="mt-4 rounded-xl bg-[#f4f3f8] p-4"><span className="font-boldface text-[11px] font-bold tracking-wide text-accent">PROJECT REQUIREMENT</span><p className="mt-1 text-[13px]">“Looking for a verified freelance creative to refresh our brand logo, social media templates, and launch copy — paid securely by milestone.”</p></div>
              <div className="mt-4 flex flex-wrap gap-2"><Badge tone="purple">✦ Skills &amp; Experience</Badge><Badge tone="green">✓ Verified Credentials</Badge><Badge>🔒 Smart Escrow</Badge></div>
            </article>
            <article className="rounded-[20px] border border-[#efece7] bg-white p-5">
              <div className="flex items-center justify-between gap-2"><b className="text-[13px] text-accent">Top verified freelancers</b><Badge>{top.length} live</Badge></div>
              <p className="mt-2.5 font-semi text-[13px] font-semibold">Freelancers with live offerings, ranked by client ratings.</p>
              <div className="mt-3 grid gap-2.5">{top.map(offer => <div key={offer.owner} className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[#efece7] bg-[#faf9f7] px-3 py-2">
                <span className="grid size-[34px] shrink-0 place-items-center rounded-full font-boldface text-[11px] font-bold text-white" style={{ background: colorOf(offer.owner) }}>{offer.initials}</span>
                <div className="min-w-0 flex-1"><b className="block text-[13px]">{offer.name}</b><p className="text-[11px] text-muted">{offer.category} · ✓ {offer.credential}{offer.rating != null && ` · ${offer.rating.toFixed(1)}\u00a0★`}</p></div><Badge tone="green">✓ Verified</Badge><Action href={profileLink(offer)} className="px-3.5 text-[11px]">View</Action>
              </div>)}
                {catalog === undefined && <><Loading>Loading freelancers…</Loading>{[1, 2, 3].map(key => <div key={key} aria-hidden="true" className="flex items-center gap-2 rounded-[12px] border border-[#efece7] bg-[#faf9f7] px-3 py-2.5">
                  <Bone className="size-[34px] shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Bone className="h-3 w-2/5" /><Bone className="h-2.5 w-3/5" /></div><Bone className="h-6 w-16 rounded-full" />
                </div>)}</>}
                {catalog !== undefined && !top.length && <p className="text-[13px] text-muted">No live offerings yet. Verified freelancers will appear here once they publish one.</p>}
              </div>
            </article>
          </div>
        </div>
      </section>
      <section id="how-it-works" className={`${content} pt-5 pb-[72px]`}>
        <h2 className={`${heading} sm:text-[44px]`}>How VeriGig works.</h2><p className="mt-2 text-[16px] text-muted">From posting verified skills and AI recommendations to milestone escrow and earnings analytics.</p>
        <div className="mt-8 grid gap-[18px] sm:grid-cols-2 lg:grid-cols-4">{steps.map(([title, description, label, status, bg, color]) => <article key={title} className={`flex min-h-[250px] flex-col justify-between gap-6 rounded-[24px] p-[22px] lg:min-h-[290px] ${bg}`}><div><h3 className="font-extra text-[26px] font-extrabold leading-tight">{title}</h3><p className="mt-2 text-[13px] text-muted">{description}</p></div><div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-[12px]"><b>{label}</b><b className={color}>{status}</b></div></article>)}</div>
      </section>
      <section aria-label="VeriGig in numbers" className="bg-wash py-9"><div className={`${content} grid grid-cols-2 gap-y-6 text-center md:grid-cols-4`}>{stats.map(([number, label, color], index) => <div key={label} className={index ? 'md:border-l md:border-line' : ''}><strong className={`font-extra text-[36px] leading-tight font-extrabold sm:text-[40px] ${color}`}>{data === undefined ? <Bone className="mx-auto my-1.5 h-9 w-24" /> : number}</strong><p className="mt-1 text-[14px] text-muted">{label}</p></div>)}</div></section>
    </main>
    <footer className="bg-night py-14 text-[#a4a2b5]">
      <div className={`${content} grid gap-10`}>
        <div className="grid gap-[18px] sm:grid-cols-2">
          {[['For Freelancers & Digital Workers', 'Post the skills you offer, showcase verified credentials, manage milestones, and track earnings in one dashboard.', 'Post a skill →', '/signup#sign-up', 'bg-[#fff1ee]'], ['For Clients', 'Discover AI-matched freelancers, fund milestone escrow smart contracts, and approve work.', 'Browse skills →', '/signup#client-sign-up', 'bg-[#eee9ff]']].map(([title, body, action, href, bg], index) => <section key={title} className={`rounded-[24px] p-[26px] text-ink ${bg}`}><h3 className="font-extra text-[22px] font-extrabold leading-tight">{title}</h3><p className="mt-2 max-w-[450px] text-[13px] text-[#5a5a6b]">{body}</p><Action href={href} kind={index ? 'dark' : 'primary'} className="mt-2">{action}</Action></section>)}
        </div>
        <div className="grid gap-6 sm:grid-cols-[1.35fr_1fr_auto]">
          <div><Logo variant="footer" /><p className="text-[13px]">Intelligent Freelancer Recommendation &amp;<br /> Secured Work Escrow Platform.</p></div>
          {[['Platform', [['Skill Offerings', '#skill-offerings'], ['AI Recommendations', '#ai-matching'], ['Blockchain Escrow', '#how-it-works'], ['Analytics Dashboard', '/dashboard/earnings']]], ['Resources', [['Escrow Protection', '#how-it-works'], ['Ethereum Smart Contracts', '#how-it-works'], ['Help & Support', '/login'], ['User Manual', '#how-it-works']]]].map(([title, links]) => <nav key={title as string} aria-label={title as string}><b className="text-[13px] text-white">{title}</b><ul>{(links as string[][]).map(([label, href]) => <li key={label}><a className="inline-flex min-h-8 items-center text-[13px] hover:text-white" href={href}>{label}</a></li>)}</ul></nav>)}
        </div>
        <p className="text-[12px]">Escrow uses test credits with no cash value.</p>
        <p className="text-[12px]">© 2026 VeriGig. All rights reserved.</p>
      </div>
    </footer>
  </>
}

export function Browse({ query, category }: { query: string; category: string }) {
  const [booking, setBooking] = useState<Offer | null>(null)
  const catalog = useCatalog(query, category)
  const all = useCatalog()
  const visible: Offer[] = catalog?.offerings ?? []
  const filters = ['', ...(all?.categories ?? catalog?.categories ?? [])]
  return <><MarketHeader browse /><main className={`${content} grid grid-cols-1 gap-[26px] pt-8 pb-16`}>
    <section className="flex flex-col items-start gap-3.5 rounded-[26px] bg-linear-to-r from-[#fff0ea] via-[#fff8eb] via-[55%] to-[#ebf6ff] px-5 py-[34px] shadow-[0_8px_28px_#0d0a1a0d] sm:px-10">
      <p className="font-boldface text-[12px] font-bold tracking-[1px] text-accent">BROWSE SKILL OFFERINGS</p><h1 className={heading}>Hire verified freelancers for the job.</h1>
      <p className="text-[15px] text-[#5a5a6b]">Live services from verified freelancers. Sign in as a client to open a profile and book with escrow.</p>
      <Search key={query} initial={query} onSearch={text => { window.location.hash = skillLink(text, category) }} />
    </section>
    <div role="group" aria-label="Filter by skill category" className="flex flex-wrap gap-2.5">{filters.map(name => <button key={name || 'all'} type="button" aria-pressed={name === category} onClick={() => { window.location.hash = skillLink(query, name) }} className={`min-h-11 rounded-full px-4 font-medium text-[13px] font-medium ${name === category ? 'bg-ink text-white' : 'bg-wash text-[#3f3f4b]'}`}>{name || 'Best AI Match'}</button>)}</div>
    {catalog?.matchedOn && <p className="-mt-3 text-[12px] text-muted">{catalog.matchedOn === 'search' ? '✦ Offerings naming your search first, then ones about the same kind of work (AI meaning match).' : '✦ Ranked by AI match to your open projects.'}</p>}
    <section aria-label="Skill search results" className="grid grid-cols-1 gap-x-5 gap-y-[26px] md:grid-cols-2 xl:grid-cols-3">
      {visible.map((offer, index) => <article key={offer.id} style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }} className="motion-safe:animate-rise flex min-w-0 flex-col gap-3 rounded-[22px] border border-[#efece7] bg-white px-[22px] pt-[22px] pb-5 shadow-[0_6px_20px_#0d0a1a0d]">
        <div className="flex items-start justify-between gap-2"><div className="flex min-w-0 items-center gap-3"><span className="grid size-[42px] shrink-0 place-items-center rounded-full font-boldface text-[13px] font-bold text-white" style={{ background: colorOf(offer.owner) }}>{offer.initials}</span><div><a href={profileLink(offer)} className="font-boldface text-[14px] font-bold hover:underline">{offer.name}</a><p className="text-[11px] text-[#047857]">✓ Verified{offer.city && ` · ${offer.city}`}{offer.rating != null && <span className="whitespace-nowrap text-[#b45309]"> · {offer.rating.toFixed(1)} ★ ({offer.reviews})</span>}</p></div></div><strong className="shrink-0 font-extra text-[21px] font-extrabold">{money(offer.price, catalog?.currency)}</strong></div>
        <h2 className="font-extra text-[17px] font-extrabold tracking-[-.35px]">{offer.title}</h2>
        <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1 text-[11px] text-muted"><Icon name="clock" />{offer.days ? `${offer.days} days` : offer.delivery}</span>{offer.related && <Badge tone="violet">≈ Related to your search</Badge>}{offer.match != null && <Badge tone="purple">✦ {offer.match}% Match</Badge>}<Badge tone="violet">{offer.category}</Badge>{offer.bookable && <Badge tone="green">Escrow Ready</Badge>}<Badge tone="violet">✓ {offer.credential}</Badge></div>
        <p className="flex-1 text-[12px] leading-[18px] text-muted">{offer.description}</p>
        {offer.bookable
          ? <Action className="w-full text-[12px]" onClick={() => setBooking(offer)}>Book with Escrow &rarr;</Action>
          : <Action className="w-full text-[12px]" href={profileLink(offer)}>View profile &rarr;</Action>}
      </article>)}
      {catalog === undefined && <><Loading>Loading skill offerings…</Loading>{[1, 2, 3, 4, 5, 6].map(key => <div key={key} aria-hidden="true" className="flex min-w-0 flex-col gap-3.5 rounded-[22px] border border-[#efece7] bg-white px-[22px] pt-[22px] pb-5">
        <div className="flex items-center gap-3"><Bone className="size-[42px] shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Bone className="h-3 w-1/2" /><Bone className="h-2.5 w-1/3" /></div></div>
        <Bone className="h-4 w-4/5" /><Bone className="h-2.5 w-2/5" /><div className="space-y-2"><Bone className="h-2.5 w-full" /><Bone className="h-2.5 w-3/4" /></div><Bone className="mt-2 h-11 w-full rounded-full" />
      </div>)}</>}
      {catalog === null && <p className="col-span-full text-muted">Skill offerings couldn't be loaded. Refresh the page to try again.</p>}
      {catalog && !visible.length && <div className="col-span-full rounded-2xl border border-line p-6"><p>{query || category ? 'No skill offerings match your search.' : 'No live skill offerings yet.'}</p>{(query || category) && <Action kind="soft" href={skillLink()} className="mt-3">Clear filters</Action>}</div>}
    </section>
  </main>{booking && <BookDialog offer={booking} currency={catalog?.currency} onClose={() => setBooking(null)} />}</>
}
