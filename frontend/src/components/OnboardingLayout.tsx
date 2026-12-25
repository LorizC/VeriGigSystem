import type { CSSProperties, ReactNode } from 'react'

const tones = {
  indigo: 'bg-indigo-wash text-accent',
  green: 'bg-[#ecfdf5] text-[#047857]',
  amber: 'bg-[#fffbeb] text-[#d97706]',
  red: 'bg-[#fef2f2] text-[#b91c1c]',
}

export function Badge({ children, tone = 'indigo' }: { children: ReactNode; tone?: keyof typeof tones }) {
  return <span className={`inline-block self-start rounded-full px-2.5 py-1 font-semibold-face text-[11px] font-semibold ${tones[tone]}`}>{children}</span>
}

// The signed-in freelancer workspace menu, matching the dashboard header.
const workspaceLinks = [
  ['/dashboard', 'Dashboard'], ['/dashboard/board', 'Find Projects'], ['/dashboard/skills', 'My Skills'],
  ['/dashboard/contracts', 'Escrow'], ['/dashboard/earnings', 'Analytics'],
]

type MenuItem = { href: string; label: string; icon: string; current?: boolean; badge?: number }
type Account = { name: string; initials: string; photo: string; wallet: string; verified: boolean; messages: number; notices: boolean
  groups: { title: string; items: MenuItem[] }[]; settings: string; logout: string; chat: string; bell: string }

function readAccount(): Account | null {
  try { return document.body.dataset.account ? JSON.parse(document.body.dataset.account) as Account : null } catch { return null }
}

// Server-made icon markup (fixed SVG paths from dashboard.js), never user content.
const Icon = ({ svg, className = '' }: { svg: string; className?: string }) =>
  <span aria-hidden="true" className={`inline-grid size-[18px] place-items-center [&_svg]:size-full [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:[stroke-width:1.9] [&_svg]:[stroke-linecap:round] [&_svg]:[stroke-linejoin:round] ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />

function Avatar({ account, size = 'size-9' }: { account: Account; size?: string }) {
  return account.photo
    ? <img src={account.photo} alt="" className={`${size} rounded-full object-cover`} />
    : <span aria-hidden="true" className={`${size} grid place-items-center rounded-full bg-ink font-bold-face text-[13px] font-bold text-white`}>{account.initials}</span>
}

const short = (address: string) => address.slice(0, 6) + '…' + address.slice(-4)

// MetaMask, messages, notifications and the account menu, as on the dashboard header.
function AccountBar({ account }: { account: Account }) {
  return (
    <>
      <a className={`ws-credit ${account.wallet ? '' : 'off'}`} href="/dashboard/edit-profile#wallet" title={account.wallet || 'Link a MetaMask wallet'}>
        {account.wallet ? `MetaMask · ${short(account.wallet)}` : 'Connect MetaMask'}</a>
      <a href="/dashboard/inbox" className="ws-icon" aria-label={`Messages${account.messages ? `, ${account.messages} unread` : ''}`}>
        <Icon svg={account.chat} className="size-[17px]" />
        {account.messages > 0 && <span className="ws-count" aria-hidden="true">{account.messages > 9 ? '9+' : account.messages}</span>}
      </a>
      <a href="/dashboard/notifications" className={`ws-icon ${account.notices ? 'ws-dot' : ''}`} aria-label={`Notifications${account.notices ? ', unread updates' : ''}`}>
        <Icon svg={account.bell} className="size-[17px]" />
      </a>
      <button type="button" popoverTarget="account-menu" className="ws-menu" aria-label={`Account menu for ${account.name}`}>
        {account.photo ? <img className="ws-avatar" src={account.photo} alt="" /> : <b className="ws-avatar" aria-hidden="true">{account.initials}</b>}
        <span aria-hidden="true">▾</span>
      </button>
      <div id="account-menu" popover="auto" className="m-0 max-h-[calc(100dvh-70px)] w-[min(330px,calc(100vw-24px))] overflow-y-auto rounded-[18px] border border-line bg-white px-[18px] pt-4 pb-3 text-[14px] font-medium text-ink shadow-[0_16px_40px_#1111181a]" style={{ position: 'fixed', inset: 'auto', top: 57, right: 'max(12px, 5.55vw, (100vw - 1180px) / 2)' } as CSSProperties}>
        <div className="flex items-center gap-2.5 pb-3">
          <Avatar account={account} size="size-[31px]" />
          <div className="min-w-0 flex-1"><strong className="block truncate text-[14px] font-semibold">{account.name}</strong>
            <span className="text-[12px] font-semibold text-[#047857]">{account.verified ? '✓ Verified Freelancer' : 'Freelancer'}</span></div>
          <a href="/dashboard/preferences" aria-label="Settings" title="Settings" className="grid size-8 place-items-center rounded-[9px] text-ink hover:bg-indigo-wash hover:text-accent"><Icon svg={account.settings} /></a>
        </div>
        <nav aria-label="Workspace">
          {account.groups.map(group => (
            <div key={group.title || 'top'} role={group.title ? 'group' : undefined} aria-label={group.title || undefined}
              className={group.title ? 'mt-1.5 border-t border-line pt-2' : 'pb-1.5'}>
              {group.title && <h2 className="px-3 pb-1 pt-1 text-[10.5px] font-bold uppercase tracking-[.1em] text-muted">{group.title}</h2>}
              {group.items.map(item => (
                <a key={item.href} href={item.href} aria-current={item.current ? 'page' : undefined}
                  className="flex items-center gap-3 rounded-[9px] px-3 py-2 text-ink no-underline hover:bg-indigo-wash hover:text-[#463be6] aria-[current=page]:bg-indigo-wash aria-[current=page]:text-[#463be6]">
                  <Icon svg={item.icon} />{item.label}
                  {item.badge ? <span className="ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-[9px] bg-[#dc2626] px-[5px] text-[10px] font-bold text-white">{item.badge > 9 ? '9+' : item.badge}</span> : null}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <form method="post" action="/logout" className="mt-1.5 border-t border-line pt-2">
          <input type="hidden" name="csrf" value={document.body.dataset.csrf} />
          <button className="flex w-full items-center gap-3 rounded-[9px] px-3 py-2 text-left text-[14px] font-medium text-[#d92d20] hover:bg-[#fef3f2] hover:text-[#b42318]"><Icon svg={account.logout} />Log out</button>
        </form>
      </div>
    </>
  )
}

export default function OnboardingLayout({ credentials, signup = true, nav, children }: { credentials?: boolean; signup?: boolean; nav?: boolean; children: ReactNode }) {
  const account = nav ? readAccount() : null
  if (nav) return (
    <div className="min-h-dvh animate-dissolve bg-paper">
      <header className="ws-top">
        <a className="ws-logo" href="/dashboard"><b>V</b>VeriGig</a>
        <nav aria-label="Main navigation">
          {workspaceLinks.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
        </nav>
        {account && <AccountBar account={account} />}
      </header>
      {children}
    </div>
  )
  return (
    <div className="min-h-dvh animate-dissolve bg-paper">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-line bg-white px-4 py-[14px] sm:px-[clamp(24px,5.55vw,80px)] md:py-[18px]">
        <a href={document.body.dataset.csrf ? credentials ? "/dashboard" : "/login" : "#sign-in"} className="flex items-center gap-2.5 rounded-[10px] font-bold-face text-[20px] font-bold">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-[10px] bg-accent font-extra-face text-[18px] font-extrabold text-white">V</span>
          VeriGig
        </a>
        {(credentials || signup) && <div><Badge tone={credentials ? 'amber' : 'indigo'}>{credentials ? <>Step 2 of 3<span className="max-sm:hidden"> · Credential Verification Required</span></> : <>Step 1 of 3<span className="max-sm:hidden"> · Email Verification</span></>}</Badge></div>}
      </header>
      {children}
    </div>
  )
}
