import { useState, type ReactNode } from 'react'

const icons = {
  shield: 'ee9effa9099ec38f', heroSpark: '6b3c6a26cb5da02c', heroSearch: 'ac424217836073c1',
  buttonSpark: '8b158d0f3c33a891', layers: 'a22344f6db557843', code: 'de97a687db746f51',
  media: '8ee4b557795299fa', lockTile: '7d0222d090452c1a', red: '8d138db10c69c246',
  yellow: '997e9654ae5b0aae', green: 'b6d50df229b7193c', footerShield: '3ea766972fa3a191',
  search: 'a00c8b7b372c2a75', clock: 'f1898908ca34429e', authShield: '0a3aea19229bb746',
  authSpark: '2615cbc8f7418e38', authEscrow: 'e2ddc0b179cd5682', authAnalytics: '801bfb487d6005db',
  authDot: '805511440cdf4400', mail: 'ee2f5e211d45aad5', lock: '179b3ea1e62631a4',
  eye: 'f197bb78f2eeb630', check: '8dbcc09aa579ceff',
} as const
export type IconName = keyof typeof icons
export function Icon({ name }: { name: IconName }) {
  const [failed, setFailed] = useState(false)
  return failed ? <span aria-hidden="true">◇</span> : <img aria-hidden="true" alt="" className="block shrink-0 max-w-none" src={`${import.meta.env.BASE_URL}assets/${icons[name]}.svg`} onError={() => setFailed(true)} />
}

export const wide = 'mx-auto w-[calc(100%-32px)] max-w-[1280px] sm:w-[calc(100%-64px)] xl:w-[calc(100%-160px)]'
export const content = 'mx-auto w-[calc(100%-32px)] max-w-[1200px] sm:w-[calc(100%-64px)] xl:w-[calc(100%-240px)]'
export const card = 'rounded-[22px] border border-line bg-white'
export const field = 'min-h-11 w-full min-w-0 rounded-xl border border-line px-3.5 text-[14px]'
const variants = {
  dark: 'bg-ink text-white', primary: 'bg-accent text-white', white: 'border border-line bg-white text-ink',
  soft: 'bg-wash text-ink', plain: 'text-ink',
}
type ActionProps = { children: ReactNode; kind?: keyof typeof variants; className?: string; square?: boolean }
export function Action({ children, kind = 'dark', className = '', square, href, onClick, type = 'button', disabled }: ActionProps & {
  href?: string; onClick?: () => void; type?: 'button' | 'submit'; disabled?: boolean
}) {
  const classes = `inline-flex min-h-11 items-center justify-center gap-2 px-4 text-center font-semi text-[13px] font-semibold leading-tight hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60 ${square ? 'rounded-xl' : 'rounded-full'} ${variants[kind]} ${className}`
  return href ? <a className={classes} href={href}>{children}</a> : <button className={classes} type={type} onClick={onClick} disabled={disabled}>{children}</button>
}

const tones = {
  green: 'bg-[#ecfdf5] text-[#047857]', violet: 'bg-[#eef2ff] text-accent',
  amber: 'bg-[#fffbeb] text-[#9a4600]', purple: 'bg-[#f5f3ff] text-[#6d28d9]',
  white: 'bg-white text-ink', blue: 'bg-accent text-white',
}
export function Badge({ children, tone = 'violet' }: { children: ReactNode; tone?: keyof typeof tones }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 font-semi text-[11px] font-semibold leading-tight ${tones[tone]}`}>{children}</span>
}

export function Logo({ variant = 'market', subtitle }: { variant?: 'market' | 'simple' | 'auth' | 'footer'; subtitle?: string }) {
  return <a href="#/" aria-label="VeriGig home" className={`inline-flex min-h-11 shrink-0 items-center gap-2.5 ${variant === 'market' ? 'text-accent' : variant === 'simple' ? 'text-ink' : 'text-white'}`}>
    <span className={`grid shrink-0 place-items-center bg-accent text-white ${variant === 'auth' ? 'size-10 rounded-xl' : variant === 'simple' ? 'size-9 rounded-[10px]' : 'size-8 rounded-[10px]'}`}>
      {variant === 'simple' ? <span className="font-extra text-lg font-extrabold">V</span> : <Icon name={variant === 'auth' ? 'authShield' : variant === 'footer' ? 'footerShield' : 'shield'} />}
    </span>
    <span className="leading-tight"><strong className="block text-xl">VeriGig</strong>{subtitle && <span className="block font-semi text-[9px] font-semibold tracking-[.5px] text-[#c7d2fe]">{subtitle}</span>}</span>
  </a>
}

export function MarketHeader({ browse = false }: { browse?: boolean }) {
  return <header className={browse ? 'border-b border-[#f0ece6] bg-white' : ''}>
    <div className={`${wide} grid grid-cols-[1fr_auto] items-center gap-x-3 py-3 md:grid-cols-[1fr_auto_1fr] sm:py-[14px]`}>
      <Logo />
      <nav aria-label="Main navigation" className="col-span-2 row-start-2 flex items-center justify-center gap-7 text-[13px] md:col-span-1 md:col-start-2 md:row-start-1">
        <a href="#/" aria-current={!browse ? 'page' : undefined} className={`inline-flex min-h-11 items-center ${browse ? 'text-[#3f3f4b]' : 'font-semi font-semibold'}`}>Home</a>
        <a href={browse ? '#/skills' : '#skill-offerings'} aria-current={browse ? 'page' : undefined} className={`relative inline-flex min-h-11 items-center ${browse ? 'font-semi font-semibold after:absolute after:bottom-1 after:left-1/4 after:h-0.5 after:w-1/2 after:bg-accent' : 'text-[#3f3f4b]'}`}>Skill Offerings</a>
      </nav>
      <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-start-3 md:gap-3"><Action kind="plain" className="px-2 sm:px-4" href="/login">Log in</Action><Action className="px-3 sm:px-4" href="/signup#sign-up">Post a skill</Action></div>
    </div>
  </header>
}
