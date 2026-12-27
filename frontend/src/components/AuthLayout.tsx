import type { ReactNode } from 'react'
import { brand } from '../content/brand'
import { Icon } from './Controls'

type Variant = keyof typeof brand
const icons = ['spark', 'escrow', 'chart'] as const
const iconColors = ['bg-[#2a1e4d]', 'bg-[#0a362c]', 'bg-[#1e1b4b]']
const stepColors = ['border-[#4f46e5] bg-[#4f46e538]', 'border-[#7c5cff] bg-[#7c5cff38]', 'border-[#10b981] bg-[#10b98138]']

export default function AuthLayout({ variant, children, roleTransition }: { variant: Variant; children: ReactNode; roleTransition: boolean }) {
  const copy = brand[variant]
  const swap = roleTransition ? `role-swap role-swap-${variant}` : ''
  return (
    <div className="grid min-h-dvh bg-[#faf9f7] md:grid-cols-[44.444%_minmax(0,1fr)]">
      <aside className="contents md:flex md:flex-col md:items-start md:justify-between md:gap-10 md:bg-[#120f1d] md:px-[clamp(28px,3.889vw,56px)] md:pt-12 md:pb-11">
        <div className="auth-brand bg-[#120f1d] px-5 py-5 text-white md:p-0">
          <a href="/" aria-label="VeriGig home" className="inline-flex min-h-11 items-center gap-[11px] rounded-xl">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent font-extra-face text-[21px] font-extrabold leading-none">V</span>
            <span className="flex flex-col gap-px">
              <span className="font-extra-face text-[21px] font-extrabold tracking-[-0.5px]">VeriGig</span>
              <span key={variant} className={`font-semibold-face text-[9px] font-semibold tracking-[0.7px] text-[#a5b4fc] ${swap}`}>{variant === 'client' ? 'FOR CLIENTS & HIRING TEAMS' : 'AI MATCHING + SECURED ESCROW'}</span>
            </span>
          </a>
        </div>
        <div className="order-2 bg-[#120f1d] px-5 py-8 md:order-0 md:p-0">
          <div key={variant} className={`auth-copy flex flex-col items-start gap-[22px] ${swap}`}>
          <p className={`rounded-full bg-[#1f1b2e] px-3 py-[5px] font-semibold-face text-[10px] font-semibold whitespace-pre-wrap ${variant === 'freelancer' ? 'text-[#a5b4fc]' : 'text-[#6ee7b7]'}`}>{copy.badge}</p>
          <h2 className="font-extra-face text-[clamp(32px,3.3vw,42px)] leading-[1.19] font-extrabold tracking-[-1.4px] text-white">{copy.title.map(line => <span key={line} className="block">{line}</span>)}</h2>
          <p className="max-w-[490px] text-[14px] leading-[22px] text-[#a5a3b5]">{copy.description}</p>
          <ul className={`flex flex-col pt-1.5 ${variant === 'sign-in' ? 'gap-3.5' : 'gap-4'}`}>
            {copy.features.map(([title, description], index) => (
              <li key={title} className="flex items-center gap-3.5">
                <span className={`grid size-10 shrink-0 place-items-center rounded-xl font-bold-face text-[13px] font-bold text-white ${variant === 'sign-in' ? iconColors[index] : `border ${stepColors[index]}`}`}>
                  {variant === 'sign-in' ? <Icon name={icons[index]} /> : `0${index + 1}`}
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold-face text-[14px] font-semibold text-white">{title}</span>
                  <span className="text-[12px] leading-[17px] text-[#9493a8]">{description}</span>
                </span>
              </li>
            ))}
          </ul>
          </div>
        </div>
        <div className="order-3 flex items-center gap-[9px] bg-[#120f1d] px-5 pb-6 font-medium-face text-[12px] font-medium whitespace-pre-wrap text-[#9493a8] md:order-0 md:p-0"><Icon name="dot" /><span key={variant} className={swap}>{copy.footer}</span></div>
      </aside>
      <main className="order-1 grid grid-cols-1 min-w-0 place-items-center bg-linear-to-b from-[#fff6ee] via-[#faf9f7] via-[55%] to-white px-4 py-8 sm:px-7 md:order-0 lg:px-12">
        {children}
      </main>
    </div>
  )
}
