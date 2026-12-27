import { useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { blockedPassword, cleanValue, warning } from '../lib/validation'
import { art } from '../content/brand'
import { useLoadingBar } from '../lib/motion'

export function Icon({ name }: { name: keyof typeof art }) {
  const [failed, setFailed] = useState(false)
  const [source, size] = art[name]
  return failed
    ? <span aria-hidden="true" style={{ width: size, height: size }} className="inline-grid shrink-0 place-items-center">·</span>
    : <img src={`${import.meta.env.BASE_URL}assets/${source}`} width={size} height={size} className="shrink-0" alt="" onError={() => setFailed(true)} />
}

const action = 'inline-flex w-full items-center justify-center text-center min-h-11 px-3 py-[13px] font-semibold-face font-semibold text-[14px] text-white disabled:cursor-wait disabled:opacity-70'

export function Submit({ children, dark, square, pending, waiting = 'Please wait…' }: { waiting?: string; children: ReactNode; dark?: boolean; square?: boolean; pending?: boolean }) {
  useLoadingBar(!!pending)
  return <button type="submit" disabled={pending} className={`${action} ${dark ? 'bg-ink hover:bg-[#252533]' : 'bg-accent hover:bg-[#4138d1]'} ${square ? 'rounded-xl' : 'rounded-full'}`}>{pending ? <><span className="spinner" aria-hidden="true" />{waiting}</> : children}</button>
}

export const textLink = 'font-semibold-face font-semibold text-accent hover:underline'

export function Field({ label, icon, extra, roomy, type = 'text', match, defaultValue, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string; icon?: 'email' | 'lock'; extra?: ReactNode; roomy?: boolean; match?: string }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(String(defaultValue ?? ''))
  const value = String(input.value ?? draft)
  const name = input.name || ''
  const error = input.autoComplete === 'current-password' ? '' : warning(name, value, input.minLength || 8, match)
  useLayoutEffect(() => { ref.current?.setCustomValidity(error) }, [error])
  const secret = type === 'password'
  const toggle = (visible ? 'Hide ' : 'Show ') + (name === 'confirm' ? 'password confirmation' : 'password')
  return (
    <div className={`flex min-w-0 flex-col ${roomy ? 'gap-1.5' : 'gap-[5px]'}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 font-semibold-face text-[12px] font-semibold text-[#3f3f4b]">
        <label htmlFor={id}>{label}</label>{extra}
      </div>
      <div data-shake className={`relative flex items-center gap-2.5 rounded-xl border border-field bg-white px-3.5 focus-within:border-accent ${roomy ? 'min-h-[43px]' : 'min-h-[38px]'} max-sm:min-h-11`}>
        {icon && <Icon name={icon} />}
        <input {...input} ref={ref} id={id} type={visible && secret ? 'text' : type} value={value}
          aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined}
          onBeforeInput={event => { if (secret && blockedPassword.test(event.data)) event.preventDefault() }}
          onPaste={event => { if (secret && blockedPassword.test(event.clipboardData.getData('text'))) event.preventDefault() }}
          onDrop={event => { if (secret && blockedPassword.test(event.dataTransfer.getData('text'))) event.preventDefault() }}
          onChange={event => {
            if (secret && blockedPassword.test(event.target.value)) return
            const clean = cleanValue(name, event.target.value)
            if (clean !== event.target.value) event.target.value = clean
            if (input.value === undefined) setDraft(clean)
            input.onChange?.(event)
          }}
          className={`w-full min-w-0 self-stretch py-1 font-regular text-[13px] text-ink outline-none placeholder:text-muted focus-visible:outline-none ${secret ? 'pr-8' : ''} ${error ? 'mr-6' : ''}`} />
        {error && <button type="button" aria-label={error} className={`peer absolute text-lg text-red-700 ${secret ? 'right-11' : 'right-3'}`}>⚠</button>}
        {error && <span role="tooltip" id={id + '-error'} className="absolute bottom-full right-0 z-10 mb-1 hidden w-60 max-w-full rounded-lg bg-ink p-2 text-xs text-white peer-hover:block peer-focus:block">{error}</span>}
        {type === 'password' && (
          <button type="button" aria-label={toggle} title={toggle} aria-pressed={visible} onClick={() => setVisible(!visible)} className={`absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-xl ${visible ? 'bg-indigo-wash' : ''}`}><Icon name="eye" /></button>
        )}
      </div>
    </div>
  )
}

export function Checkbox({ children, name, required }: { children: ReactNode; name: string; required?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#525260] max-sm:min-h-11">
      <span className="relative grid size-4 shrink-0 place-items-center">
        <input name={name} type="checkbox" required={required} defaultChecked={!required && !document.body.dataset.csrf} className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-[5px] border border-field checked:border-accent checked:bg-accent" />
        <span className="pointer-events-none relative hidden peer-checked:block"><Icon name="check" /></span>
      </span>
      {children}
    </label>
  )
}

export function Feedback({ children }: { children?: ReactNode }) {
  return children ? <p role="status" className="text-[14px] leading-snug text-muted">{children}</p> : null
}
