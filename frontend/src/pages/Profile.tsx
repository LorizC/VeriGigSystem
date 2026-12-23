import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Action, Badge, Logo, card, field, wide } from '../components/ui'

export type Profile = {
  firstName: string; lastName: string; headline: string; rate: string; location: string
  availability: string; bio: string; skills: string[]; photo: string
}
export const initialProfile: Profile = {
  firstName: 'Loriz Neil', lastName: 'Carlos', headline: 'Full-Stack Web Developer & UI Designer',
  rate: '₱15,000 / project', location: 'Pangasinan, Philippines', availability: 'Available for new projects',
  bio: 'Building clean, responsive websites and interfaces with verified credentials and milestone escrow protection.',
  skills: ['React', 'Tailwind CSS', 'Figma', 'Website Building'], photo: '',
}
export type OpenAction = (title: string, action?: 'book' | 'message' | 'wallet' | 'log-out') => void
const nameOf = (profile: Profile) => `${profile.firstName} ${profile.lastName}`
const fields = [
  ['First Name', 'firstName'], ['Last Name', 'lastName'], ['Headline / Role', 'headline'],
  ['Starting Project Rate', 'rate'], ['Location', 'location'], ['Availability', 'availability'],
] as const
const profileOfferings = [
  ['I can build a modern website (React / Next.js)', 'From ₱15,000', 'Responsive business site, contact forms, mobile-ready, and clean source code.', '7–10 Days · 2 Escrow Milestones · Linked: BSCS Diploma'],
  ['I can design clean mobile & web UI in Figma', 'From ₱8,000', 'Complete user flows, clean auto-layout screens, and ready-to-code components.', '5 Days · 2 Escrow Milestones · Linked: UI/UX Cert'],
]
const reviews = [
  ['"Clean responsive site, delivered on time with smooth MetaMask escrow release."', 'Bien Mari Tinte · StudioHub PH · 5.0 ★'],
  ['"Verified credentials gave us confidence right away. Great work!"', 'Kape Lokal · Escrow Completed · 4.9 ★'],
]

function Avatar({ profile, large = false }: { profile: Profile; large?: boolean }) {
  const [failed, setFailed] = useState('')
  const initials = `${profile.firstName.trim()[0] ?? ''}${profile.lastName.trim()[0] ?? ''}`.toUpperCase()
  return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-accent font-extra font-extrabold text-white ${large ? 'size-[84px] text-[30px]' : 'size-[68px] text-[24px]'}`}>
    {profile.photo && failed !== profile.photo ? <img src={profile.photo} alt={`${nameOf(profile)} profile`} className="size-full object-cover" onError={() => setFailed(profile.photo)} /> : initials}
  </span>
}

function ProfileMenu({ profile, openAction }: { profile: Profile; openAction: OpenAction }) {
  const [open, setOpen] = useState(false)
  const parent = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    parent.current?.querySelector<HTMLAnchorElement>('a')?.focus()
    const close = (event: PointerEvent) => { if (!parent.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const closeAndFocus = () => { setOpen(false); trigger.current?.focus() }
  return <div ref={parent} className="relative" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }} onKeyDown={event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); closeAndFocus() }
  }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls="profile-dropdown" className="min-h-11 rounded-full border border-accent bg-[#eef2ff] px-3 font-semi text-[12px] font-semibold text-accent" onClick={() => setOpen(!open)}>{`${profile.firstName[0] ?? ''}${profile.lastName[0] ?? ''}`.toUpperCase()} · {profile.firstName.split(' ')[0]} ▾</button>
    {open && <nav id="profile-dropdown" aria-label="Profile options" className="absolute top-full right-0 z-10 mt-2 grid w-[248px] gap-1 rounded-2xl border-[1.5px] border-line bg-white p-2.5 text-[13px] shadow-[0_12px_28px_#11111824]">
      <div className="border-b border-line px-2.5 pt-1.5 pb-2.5"><strong className="block text-[14px]">{nameOf(profile)}</strong><p className="font-semi text-[11px] font-semibold text-[#047857]">✓ Verified Freelancer</p></div>
      <a href="#/profile" className="flex min-h-11 items-center rounded-[10px] bg-[#eef2ff] px-2.5 font-semi font-semibold text-accent" onClick={() => setOpen(false)}>My Profile</a>
      <a href="/credentials" className="flex min-h-11 items-center rounded-[10px] px-2.5 font-medium hover:bg-wash" onClick={() => setOpen(false)}>Verified Documents</a>
      <a className="rounded-xl p-3 hover:bg-wash" href="/dashboard/earnings">Payment history</a>
      <a className="rounded-xl p-3 hover:bg-wash" href="/dashboard/account">My VeriGig account</a>
    </nav>}
  </div>
}

function ProfileHeader({ actions, children }: { actions: ReactNode; children: ReactNode }) {
  return <header className="border border-line bg-white"><div className={`${wide} flex min-h-[72px] flex-wrap items-center justify-between gap-x-4 gap-y-0 py-2`}><Logo variant="simple" />{children}<div className="order-2 flex items-center gap-2 sm:order-3">{actions}</div></div></header>
}

type Props = { profile: Profile; openAction: OpenAction }
export default function ProfilePreview({ profile, openAction }: Props) {
  const [share, setShare] = useState('')
  const isOriginal = profile === initialProfile
  async function copyLink() {
    const link = new URL(window.location.href)
    link.hash = '#/profile'
    try { await navigator.clipboard.writeText(link.href); setShare('Profile link copied.') }
    catch { setShare(link.href) }
  }
  return <div className="min-h-dvh bg-wash">
    <div className="bg-ink text-white"><div className={`${wide} flex flex-wrap items-center justify-between gap-2 py-1.5`}><div className="flex flex-wrap items-center gap-3"><Badge tone="blue">Sample Profile</Badge><p className="text-[13px]">Explore an example freelancer profile. Edits stay in this tab until you reload.</p></div><Action kind="white" href="#/edit-profile" className="text-[12px]">← Edit example</Action></div></div>
    <ProfileHeader actions={<Action kind="soft" onClick={copyLink} className="text-[12px]">Copy sample link</Action>}>
      <nav aria-label="Public navigation" className="order-3 flex w-full justify-center gap-6 text-[13px] sm:order-2 sm:w-auto"><a href="#/" className="inline-flex min-h-11 items-center text-muted">Home</a><a href="#/skills" className="inline-flex min-h-11 items-center font-semi font-semibold">Skill Offerings</a></nav>
    </ProfileHeader>
    <main className={`${wide} grid gap-6 pt-8 pb-12`}>
      {share && <p role="status" className="break-all text-sm text-muted">{share}</p>}
      <section className={`${card} flex flex-wrap items-center justify-between gap-5 px-5 py-[26px] sm:px-7`}>
        <div className="flex flex-wrap items-center gap-5 sm:flex-nowrap"><Avatar profile={profile} large /><div><div className="flex flex-wrap items-center gap-2.5"><h1 className="font-boldface text-[26px] leading-tight font-bold">{nameOf(profile)}</h1><Badge tone="green">✓ Verified Freelancer</Badge><Badge tone="amber">4.9 ★ (14 Reviews)</Badge></div><p className="mt-1 text-[14px] text-[#3f3f4b]">{profile.headline} · {isOriginal ? 'Pangasinan, PH · Available Now' : `${profile.location} · ${profile.availability}`}</p><p className="mt-1 text-[13px] text-muted">19 escrow-verified milestones completed · Diploma &amp; certifications verified by VeriGig</p></div></div>
        <div className="flex flex-wrap gap-2.5"><Action kind="soft" square onClick={() => openAction(`Message ${nameOf(profile)}`, 'message')} className="border border-line px-5 text-[14px]">Message</Action><Action kind="primary" square onClick={() => openAction(`Hire ${nameOf(profile)}`, 'book')} className="px-5 text-[14px]">Hire with Escrow →</Action></div>
      </section>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-5">
          <section className={`${card} grid gap-3.5 p-6`}><h2 className="font-boldface text-[18px] font-bold">Skill Offerings by {profile.firstName.split(' ')[0]}</h2>
            {profileOfferings.map(([title, rate, description, milestone], index) => <article key={title} className="grid gap-1.5 rounded-2xl bg-wash px-[18px] py-3.5"><div className="flex flex-wrap items-start justify-between gap-1.5"><h3 className="font-boldface text-[15px] font-bold">{title}</h3><b className="text-[15px] text-accent">{index === 0 && profile.rate !== initialProfile.rate ? `From ${profile.rate}` : rate}</b></div><p className="text-[13px] text-[#5a5a6b]">{description}</p><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[12px] text-[#5a5a6b]">{milestone}</p><Action kind="primary" className="text-[12px]" onClick={() => openAction(title, 'book')}>Book with Escrow</Action></div></article>)}
          </section>
          <section className={`${card} p-6`}><h2 className="font-boldface text-[17px] font-bold">Verified Credentials (Public Badge Summary)</h2><div className="mt-2.5 flex flex-wrap gap-2.5"><Badge tone="green">✓ BS Computer Science Diploma</Badge><Badge tone="green">✓ AWS Web Developer Cert</Badge><Badge>✓ Identity Verified</Badge></div></section>
        </div>
        <aside className="grid gap-[18px]">
          <section className="rounded-[22px] bg-ink p-[22px] text-white"><Badge tone="green">Escrow Protected Freelancer</Badge><h2 className="mt-2.5 font-boldface text-[17px] font-bold">Why Clients Trust {profile.firstName.split(' ')[0]}</h2><dl className="mt-2.5 grid gap-3">{[['On-Time Milestone Rate', '98.4%'], ['Completed Escrow Projects', '14 Projects'], ['Payment Disputes', '0 Disputes']].map(([label, value]) => <div key={label} className="flex justify-between gap-2 rounded-xl bg-[#1d1d27] px-3.5 py-2.5"><dt className="text-[12px] text-[#a7a5b7]">{label}</dt><dd className="font-boldface text-[13px] font-bold">{value}</dd></div>)}</dl></section>
          <section className={`${card} p-[22px]`}><h2 className="font-boldface text-[16px] font-bold">Recent Client Reviews</h2><div className="mt-2.5 grid gap-3">{reviews.map(([quote, credit]) => <figure key={credit} className="rounded-xl bg-wash px-3.5 py-3"><blockquote className="text-[12px] leading-tight">{quote}</blockquote><figcaption className="mt-1 font-medium text-[11px] text-[#5a5a6b]">{credit}</figcaption></figure>)}</div></section>
        </aside>
      </div>
    </main>
  </div>
}

export function EditProfile({ profile, save, openAction }: Props & { save: (profile: Profile) => void }) {
  const [draft, setDraft] = useState(profile)
  const [adding, setAdding] = useState(false)
  const [skill, setSkill] = useState('')
  const [photoError, setPhotoError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const update = (key: keyof Profile, value: string) => setDraft(current => ({ ...current, [key]: value }))
  function addSkill() {
    const value = skill.trim()
    if (!value) return
    setDraft(current => current.skills.some(item => item.toLowerCase() === value.toLowerCase()) ? current : { ...current, skills: [...current.skills, value] })
    setSkill('')
    setAdding(false)
  }
  function photoChanged(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type) || file.size > 5 * 1024 * 1024) {
      setPhotoError('Choose a PNG, JPG, WebP, or GIF up to 5 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') update('photo', reader.result) }
    reader.onerror = () => setPhotoError('This image could not be opened.')
    setPhotoError('')
    reader.readAsDataURL(file)
  }
  return <div className="min-h-dvh bg-wash">
    <ProfileHeader actions={<ProfileMenu profile={profile} openAction={openAction} />}>
      <nav aria-label="Freelancer navigation" className="order-3 flex w-full flex-wrap justify-center gap-x-5 text-[14px] text-muted xl:order-2 xl:w-auto xl:gap-x-9">
        {[['Dashboard','/dashboard'], ['Find Projects','/dashboard/board'], ['My Skills','/dashboard#skills'], ['Escrow','/dashboard/contracts'], ['Analytics','/dashboard/earnings']].map(([label, href]) => <a key={label} className="inline-flex min-h-11 items-center hover:text-ink" href={href}>{label}</a>)}
      </nav>
    </ProfileHeader>
    <main className={`${wide} grid gap-6 pt-8 pb-14`}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="font-boldface text-[28px] leading-tight font-bold">Edit Freelancer Profile</h1><p className="mt-1 text-[15px] text-muted">This is a sample profile. Your changes only affect this preview.</p></div><Action kind="white" href="#/profile" className="text-[12px]">← Back to Profile</Action></div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2.14fr)_minmax(0,1fr)]">
        <form className={`${card} grid gap-4 p-5 sm:p-7`} onSubmit={event => {
          event.preventDefault()
          save(draft)
          window.location.hash = '#/profile'
        }}>
          <div className="flex items-center gap-4"><Avatar profile={draft} /><div><h2 className="font-boldface text-[15px] font-bold">Profile Photo</h2><div className="mt-1 flex flex-wrap gap-2"><input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={photoChanged} /><Action className="text-[12px]" onClick={() => fileInput.current?.click()}>Upload New Photo</Action><Action kind="soft" className="text-[12px]" onClick={() => { update('photo', ''); setPhotoError('') }}>Remove</Action></div></div></div>
          {photoError && <p role="status" className="text-sm text-[#b91c1c]">{photoError}</p>}
          <div className="grid gap-x-3.5 gap-y-4 sm:grid-cols-2">{fields.map(([label, key]) => <label key={key} className="grid gap-1.5"><span className="font-semi text-[13px] font-semibold">{label}</span><input className={`${field} bg-wash`} value={draft[key]} required onChange={event => update(key, event.target.value)} /></label>)}</div>
          <label className="grid gap-1.5"><span className="font-semi text-[13px] font-semibold">Short Bio</span><textarea className={`${field} min-h-[66px] resize-y bg-wash py-3`} value={draft.bio} onChange={event => update('bio', event.target.value)} /></label>
          <div><p className="font-semi text-[13px] font-semibold">Skill Tags (Used for AI Recommendations)</p><div className="mt-1 flex flex-wrap items-center gap-2">{draft.skills.map(item => <button key={item} type="button" className="min-h-11 rounded-full bg-[#eef2ff] px-3 font-semi text-[12px] font-semibold text-accent" aria-label={`Remove ${item}`} onClick={() => setDraft(current => ({ ...current, skills: current.skills.filter(value => value !== item) }))}>{item} ×</button>)}<Action kind="soft" className="border border-line text-[12px]" onClick={() => setAdding(!adding)}>+ Add Skill</Action></div>
            {adding && <div className="mt-2 flex flex-wrap gap-2"><input autoFocus className={`${field} max-w-[240px]`} placeholder="Skill name" aria-label="New skill" value={skill} onChange={event => setSkill(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addSkill() } }} /><Action kind="white" onClick={addSkill}>Add</Action></div>}
          </div>
          <div className="flex flex-wrap justify-end gap-3"><Action kind="soft" square href="#/profile" className="px-5 text-[14px]">Cancel</Action><Action kind="primary" square type="submit" className="px-6 text-[14px]">Save Profile Changes</Action></div>
        </form>
        <aside className="grid gap-[18px]">
          <section className={`${card} p-[22px]`}><Badge tone="green">Verified Account</Badge><h2 className="mt-2.5 font-boldface text-[16px] font-bold">Verified Documents</h2><p className="mt-2.5 text-[13px] leading-tight text-muted">Your diploma and certificates are verified. Upload new credentials anytime to add more verified badges.</p><Action kind="soft" square href="/credentials" className="mt-3 w-full">Manage Credentials →</Action></section>
          <section className={card + " p-5"}><h2 className="font-bold">Your account</h2><p className="my-3 text-sm text-muted">To update your real profile, open your dashboard.</p><Action square href="/dashboard/account">Open my profile</Action></section>
        </aside>
      </div>
    </main>
  </div>
}
