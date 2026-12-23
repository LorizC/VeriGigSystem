import { useEffect, useState } from 'react'
import { Action, Badge, Icon, Logo, MarketHeader, content, type IconName } from '../components/ui'
import { categories, offers, money, skillLink } from '../data/offers'

function Search({ landing = false, initial = '', onSearch }: { landing?: boolean; initial?: string; onSearch: (query: string) => void }) {
  const [query, setQuery] = useState(initial)
  return <form role="search" onSubmit={event => { event.preventDefault(); onSearch(query.trim()) }} className={`flex w-full items-center gap-2 rounded-full border border-[#e8e3dc] bg-white p-1 pl-3.5 shadow-[0_4px_16px_#0d0a1a0d] sm:gap-3 sm:pl-5 ${landing ? 'max-w-[680px]' : 'max-w-[620px]'}`}>
    <Icon name={landing ? 'heroSearch' : 'search'} />
    <input aria-label="Search skill offerings" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={landing ? 'Search skills, services, or verified freelancers...' : 'Search design, writing, video editing, virtual assistance...'} className="min-h-11 min-w-0 flex-1 rounded-md text-[14px] placeholder:text-[#777789]" />
    <Action type="submit" className="shrink-0 px-3 sm:px-6">{landing && <Icon name="buttonSpark" />}{landing ? 'Find AI Matches' : 'Search'}</Action>
  </form>
}

const heading = 'font-extra text-[clamp(30px,3.3vw,42px)] font-extrabold leading-[1.15] tracking-[-1.5px]'
const tiles: { title: string; description: string; style: string; icon: IconName; iconStyle: string; tag?: string; tagStyle?: string; category: number }[] = [
  { title: 'Design & Creative', description: 'Logos, brand identities, social media kits, UI design, and pitch decks from verified creatives.', style: 'bg-accent text-white lg:row-span-2', icon: 'layers', iconStyle: 'size-14 rounded-2xl bg-white/16', tag: 'Verified Talent', tagStyle: 'bg-[#4338ca]', category: 1 },
  { title: 'Writing, Marketing & Growth', description: 'Copywriting, SEO articles, social media management, and digital campaigns delivered per milestone.', style: 'bg-[#ffb515] sm:col-span-2', icon: 'code', iconStyle: 'size-12 rounded-[14px] bg-ink/10', tag: 'Milestone Escrow Ready', tagStyle: 'bg-ink text-white', category: 2 },
  { title: 'Video, Audio & Media', description: 'Short-form reels, YouTube editing, podcast production, and voiceovers.', style: 'bg-[#7c5cff] text-white', icon: 'media', iconStyle: 'size-11 rounded-[14px] bg-white/14', category: 3 },
  { title: 'Tech, Web & Admin', description: 'Websites, automation, virtual assistance, bookkeeping, and research.', style: 'bg-[#b8f036]', icon: 'lockTile', iconStyle: 'size-11 rounded-[14px] bg-ink/14', category: 6 },
]
const steps = [
  ['Post Skill', 'Freelancers create verified profiles and publish the skills they offer.', 'Brand Identity Kit', 'Live', 'bg-[#fff1ee]', 'text-accent'],
  ['AI Match', 'AI recommends matching projects and freelancers from skills & credentials.', 'Philip C. · Verified', '97% Match', 'bg-[#fcf4e2]', 'text-[#6d28d9]'],
  ['Lock Escrow', 'Clients fund a blockchain escrow smart contract before work starts.', '🔒 Milestone Escrow', 'Locked', 'bg-[#eee9ff]', 'text-accent'],
  ['Release', 'Approve agreed milestones to release payouts and update analytics.', '✓ Milestone Done', 'Released', 'bg-[#ecf6d8]', 'text-[#047857]'],
]
type Stats = { active: number; satisfaction: number | null; rating: number | null; verified: number }

export default function Marketplace() {
  const [data, setData] = useState<Stats | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/marketplace-stats', { signal: controller.signal, credentials: 'omit' })
      .then(response => response.ok ? response.json() : null)
      .then(setData)
      .catch(() => {}) // Keep unavailable figures blank rather than inventing counts.
    return () => controller.abort()
  }, [])
  const stats = [
    [data?.active.toLocaleString() ?? '—', 'Active Users', 'text-accent'],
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
        <div className="flex flex-wrap items-center justify-center gap-2 text-[12px] text-muted"><span>Popular:</span>{['Logo design', 'Copywriting', 'Video editing', 'Virtual assistant', 'Social media'].map((label, index) => <Action key={label} kind="white" href={skillLink('', [1, 2, 3, 5, 4][index])} className="px-3 text-[12px]">{label}</Action>)}</div>
      </section>
    </div>
    <main>
      <section id="skill-offerings" className={`${content} flex scroll-mt-4 flex-col gap-8 pt-10 pb-16 sm:pt-16 sm:pb-[72px]`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2 className={heading}>Skills posted by freelancers.<br />Matched by AI. Secured on-chain.</h2><p className="mt-2.5 text-[15px] text-muted">Independent digital workers publish what they offer, backed by verified credentials and escrow milestones.</p></div>
          <Action href={skillLink()} kind="white" className="px-[22px]">Browse skill offerings →</Action>
        </div>
        <div className="grid gap-[18px] sm:grid-cols-2 lg:grid-cols-[.98fr_1fr_1fr]">
          {tiles.map((tile, index) => <a href={skillLink('', tile.category)} key={tile.title} className={`flex min-h-[220px] flex-col justify-between gap-6 rounded-[24px] p-6 hover:brightness-[.97] sm:p-7 ${tile.style}`}>
            <div><h3 className={`font-extra leading-tight font-extrabold tracking-[-.5px] ${index < 2 ? 'text-[28px]' : 'text-[24px]'}`}>{index === 0 ? <>Design &amp;<br />Creative</> : tile.title}</h3><p className={`mt-2 max-w-[520px] text-[14px] leading-[21px] ${index === 0 ? 'text-[#e0e7ff]' : index === 2 ? 'text-[#f5f2ff]' : ''}`}>{tile.description}</p></div>
            <div className="flex items-center justify-between gap-2">{tile.tag && <span className={`rounded-full px-3.5 py-1.5 font-semi text-[12px] font-semibold ${tile.tagStyle}`}>{tile.tag}</span>}<span className={`grid shrink-0 place-items-center ${tile.iconStyle}`}><Icon name={tile.icon} /></span></div>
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
              <div className="flex items-center justify-between gap-2"><b className="text-[13px] text-accent">Sample VeriGig matches</b><Badge>3 AI matches</Badge></div>
              <p className="mt-2.5 font-semi text-[13px] font-semibold">Top verified freelancers ranked by skills &amp; qualifications.</p>
              <div className="mt-3 grid gap-2.5">{offers.slice(0, 3).map((offer, index) => <div key={offer.name} className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[#efece7] bg-[#faf9f7] px-3 py-2">
                <span className="grid size-[34px] shrink-0 place-items-center rounded-full font-boldface text-[11px] font-bold text-white" style={{ background: ['#4f46e5', '#0f172a', '#7c3aed'][index] }}>{offer.initials}</span>
                <div className="min-w-0 flex-1"><b className="block text-[13px]">{offer.name}</b><p className="text-[11px] text-muted">{['Brand & Graphic Designer · 97% Match', 'Copywriter & Content Strategist · 94% Match', 'Digital Marketing & Research · 92% Match'][index]}</p></div><Badge tone="green">✓ Verified</Badge><Action href={skillLink(offer.name)} className="px-3.5 text-[11px]">View</Action>
              </div>)}</div>
            </article>
          </div>
        </div>
      </section>
      <section id="how-it-works" className={`${content} pt-5 pb-[72px]`}>
        <h2 className={`${heading} sm:text-[44px]`}>How VeriGig works.</h2><p className="mt-2 text-[16px] text-muted">From posting verified skills and AI recommendations to milestone escrow and earnings analytics.</p>
        <div className="mt-8 grid gap-[18px] sm:grid-cols-2 lg:grid-cols-4">{steps.map(([title, description, label, status, bg, color]) => <article key={title} className={`flex min-h-[250px] flex-col justify-between gap-6 rounded-[24px] p-[22px] lg:min-h-[290px] ${bg}`}><div><h3 className="font-extra text-[26px] font-extrabold leading-tight">{title}</h3><p className="mt-2 text-[13px] text-muted">{description}</p></div><div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-[12px]"><b>{label}</b><b className={color}>{status}</b></div></article>)}</div>
      </section>
      <section aria-label="VeriGig in numbers" className="bg-wash py-9"><div className={`${content} grid grid-cols-2 gap-y-6 text-center md:grid-cols-4`}>{stats.map(([number, label, color], index) => <div key={label} className={index ? 'md:border-l md:border-line' : ''}><strong className={`font-extra text-[36px] leading-tight font-extrabold sm:text-[40px] ${color}`}>{number}</strong><p className="mt-1 text-[14px] text-muted">{label}</p></div>)}</div></section>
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

const aliases = ['', 'logo design graphic design', 'copywriting seo writing', 'video editing reels media', 'social media marketing', 'virtual assistant virtual assistance admin', 'website react tech web']

export function Browse({ query, category, book }: { query: string; category: number; book: (title: string) => void }) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const visible = offers.filter(offer => (!category || offer.category === category) && terms.every(term => `${offer.name} ${offer.title} ${offer.description} ${aliases[offer.category]}`.toLowerCase().includes(term)))
  return <><MarketHeader browse /><main className={`${content} grid grid-cols-1 gap-[26px] pt-8 pb-16`}>
    <section className="flex flex-col items-start gap-3.5 rounded-[26px] bg-linear-to-r from-[#fff0ea] via-[#fff8eb] via-[55%] to-[#ebf6ff] px-5 py-[34px] shadow-[0_8px_28px_#0d0a1a0d] sm:px-10">
      <p className="font-boldface text-[12px] font-bold tracking-[1px] text-accent">BROWSE SKILL OFFERINGS</p><h1 className={heading}>Hire verified freelancers for the job.</h1>
      <p className="text-[15px] text-[#5a5a6b]">Explore sample services, rates and matches. Visit the booking directory for current availability.</p>
      <a href="/dashboard/bookings" className="text-sm font-semibold text-accent hover:underline">Open booking directory &rarr;</a>
      <Search key={query} initial={query} onSearch={text => { window.location.hash = skillLink(text, category) }} />
    </section>
    <div role="group" aria-label="Filter by skill category" className="flex flex-wrap gap-2.5">{categories.map((label, index) => <button key={label} type="button" aria-pressed={index === category} onClick={() => { window.location.hash = skillLink(query, index) }} className={`min-h-11 rounded-full px-4 font-medium text-[13px] font-medium ${index === category ? 'bg-ink text-white' : 'bg-wash text-[#3f3f4b]'}`}>{label}</button>)}</div>
    <section aria-label="Skill search results" className="grid grid-cols-1 gap-x-5 gap-y-[26px] md:grid-cols-2 xl:grid-cols-3">
      {visible.map(offer => <article key={offer.title} className="flex min-w-0 flex-col gap-3 rounded-[22px] border border-[#efece7] bg-white px-[22px] pt-[22px] pb-5 shadow-[0_6px_20px_#0d0a1a0d]">
        <div className="flex items-start justify-between gap-2"><div className="flex min-w-0 items-center gap-3"><span className="grid size-[42px] shrink-0 place-items-center rounded-full font-boldface text-[13px] font-bold text-white" style={{ background: offer.color }}>{offer.initials}</span><div>{offer.initials === 'LC' ? <a href="#/profile" className="font-boldface text-[14px] font-bold hover:underline">{offer.name}</a> : <b className="block text-[14px]">{offer.name}</b>}<p className="text-[11px] text-[#047857]">✓ Verified · {offer.city}, PH</p></div></div><strong className="shrink-0 font-extra text-[21px] font-extrabold">{money(offer.price)}</strong></div>
        <h2 className="font-extra text-[17px] font-extrabold tracking-[-.35px]">{offer.title}</h2>
        <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1 text-[11px] text-muted"><Icon name="clock" />{offer.days} days</span><Badge tone="purple">✦ {offer.match}% Match</Badge><Badge tone="green">Escrow Ready</Badge></div>
        <p className="flex-1 text-[12px] leading-[18px] text-muted">{offer.description}</p>
        <Action className="w-full text-[12px]" onClick={() => book(offer.title)}>Book with Escrow →</Action>
      </article>)}
      {!visible.length && <div className="col-span-full rounded-2xl border border-line p-6"><p>No skill offerings match your search.</p><Action kind="soft" href={skillLink()} className="mt-3">Clear filters</Action></div>}
    </section>
  </main></>
}
