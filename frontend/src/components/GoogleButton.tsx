import { useEffect, useRef, useState } from 'react'
import { settings } from '../lib/server'

type Response = { credential: string }
type Identity = {
  initialize(options: { client_id: string; nonce: string; callback: (result: Response) => void }): void
  renderButton(container: HTMLElement, options: Record<string, string | number>): void
}

let loading: Promise<Identity> | undefined
let callback: ((credential: string) => void) | undefined

function loadIdentity() {
  return loading ??= new Promise<Identity>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onerror = () => reject(new Error('Google unavailable'))
    script.onload = () => {
      try {
        const id = (window as Window & { google?: { accounts: { id: Identity } } }).google?.accounts.id
        if (!id) return reject(new Error('Google unavailable'))
        id.initialize({ client_id: settings.google!, nonce: settings.nonce!,
          callback: result => callback?.(result.credential) })
        resolve(id)
      } catch (error) { reject(error) }
    }
    document.head.append(script)
  })
}

export default function GoogleButton({ onCredential, hidden }: {
  /** Kept loaded while out of sight, so coming back to it doesn't blink. */
  hidden?: boolean
  onCredential: (credential: string, form: HTMLFormElement) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const handler = useRef(onCredential)
  handler.current = onCredential
  useEffect(() => {
    const element = container.current
    if (!element || !settings.google) return
    let active = true
    let observer: ResizeObserver | undefined
    loadIdentity().then(id => {
      if (!active) return
      callback = credential => handler.current(credential, element.closest('form')!)
      let previous = 0
      const render = () => {
        const width = Math.min(400, element.clientWidth)
        // The sign-in and sign-up cards differ by a few pixels: not worth reloading Google's button for.
        if (!active || !width || (previous && width >= previous && width - previous < 24)) return
        if (!previous && !matchMedia('(prefers-reduced-motion: reduce)').matches)
          element.animate({ opacity: [0, 1] }, 250)
        previous = width
        element.replaceChildren()
        id.renderButton(element, { type: 'standard', size: 'large', theme: 'outline', shape: 'pill',
          text: 'continue_with', width })
      }
      render()
      observer = new ResizeObserver(render)
      observer.observe(element)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false; observer?.disconnect(); callback = undefined; element.replaceChildren() }
  }, [])
  if (!settings.google || failed)
    return <p role="status" hidden={hidden} className="text-center text-sm text-muted">Google sign-in is unavailable. Use email and password.</p>
  return <div hidden={hidden} className="google-slot flex justify-center min-h-10 w-full min-w-0 overflow-x-clip" ref={container} />
}
