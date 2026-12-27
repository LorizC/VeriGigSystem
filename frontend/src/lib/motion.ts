import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const easing = 'cubic-bezier(.2,.8,.3,1)'

// Shakes a field that needs attention (public/motion.js).
export const shake = (field: Element | null) =>
  (window as Window & { vgMotion?: { shake(field: Element | null): void } }).vgMotion?.shake(field)

// Animates a list as React changes it: new items fade in, removed ones fade out, the rest slide.
export function useListMotion<T extends HTMLElement>(): RefObject<T | null> {
  const list = useRef<T>(null)
  const last = useRef<{ list: T; places: Map<HTMLElement, [number, number, number, number]> } | null>(null)
  useLayoutEffect(() => {
    const box = list.current
    if (!box) { last.current = null; return }
    // Offsets ignore scrolling and animations that are still running.
    const places = new Map([...box.children].map(child => {
      const item = child as HTMLElement
      return [item, [item.offsetLeft - box.offsetLeft, item.offsetTop - box.offsetTop, item.offsetWidth, item.offsetHeight]] as const
    }) as [HTMLElement, [number, number, number, number]][])
    const before = last.current?.list === box ? last.current.places : null
    last.current = { list: box, places }
    if (!before || still()) return
    for (const [item, [x, y]] of places) {
      const was = before.get(item)
      if (!was) item.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 260, easing })
      else if (was[0] !== x || was[1] !== y) item.animate([{ translate: `${was[0] - x}px ${was[1] - y}px` }, { translate: '0 0' }], { duration: 260, easing })
    }
    const corner = box.getBoundingClientRect()
    for (const [item, [x, y, width, height]] of before) {
      if (places.has(item)) continue
      const ghost = item.cloneNode(true) as HTMLElement
      for (const node of [ghost, ...ghost.querySelectorAll('[id],[name]')]) { node.removeAttribute('id'); node.removeAttribute('name') }
      ghost.inert = true
      ghost.setAttribute('role', 'presentation')
      ghost.setAttribute('aria-hidden', 'true')
      Object.assign(ghost.style, { position: 'fixed', zIndex: 5, margin: 0, left: `${corner.left + x}px`, top: `${corner.top + y}px`, width: `${width}px`, height: `${height}px`, pointerEvents: 'none' })
      document.body.append(ghost)
      ghost.animate([{ opacity: 1 }, { opacity: 0, scale: '.97' }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).onfinish = () => ghost.remove()
    }
  })
  return list
}

// Sections below the first screen rise in once, the first time they are scrolled to.
export function useReveal<T extends HTMLElement>(): RefObject<T | null> {
  const root = useRef<T>(null)
  useEffect(() => {
    if (!root.current || still()) return
    const waiting = ([...root.current.children] as HTMLElement[]).filter(section => section.getBoundingClientRect().top > innerHeight)
    const observer = new IntersectionObserver(entries => {
      for (const { isIntersecting, boundingClientRect, target } of entries) {
        if (!isIntersecting && boundingClientRect.top > 0) continue
        observer.unobserve(target)
        const section = target as HTMLElement
        section.style.opacity = ''
        if (isIntersecting) section.animate([{ opacity: 0, translate: '0 18px' }, { opacity: 1, translate: '0 0' }], { duration: 420, easing })
      }
    }, { rootMargin: '0px 0px -10% 0px' })
    for (const section of waiting) { section.style.opacity = '0'; observer.observe(section) }
    return () => { observer.disconnect(); for (const section of waiting) section.style.opacity = '' }
  }, [])
  return root
}

// The bar along the top of the page (public/loading.js) while something is on its way.
export function useLoadingBar(active: boolean) {
  useEffect(() => {
    if (!active) return
    return (window as { vgLoading?: { start(): () => void } }).vgLoading?.start()
  }, [active])
}

// Changes the page as one movement: the form card grows or shrinks into the next one (.auth-card).
export function morph(change: () => void) {
  if (still() || !document.startViewTransition) return change()
  const root = document.documentElement
  root.classList.add('auth-moving')
  const transition = document.startViewTransition(change)
  transition.ready.catch(() => {}) // Skipped, such as in a hidden tab: the change itself still happens.
  void transition.finished.finally(() => root.classList.remove('auth-moving'))
}

// Escape stops a page that is loading, so a form waiting for it becomes usable again.
export function useStopped(stopped: () => void) {
  const latest = useRef(stopped)
  latest.current = stopped
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) latest.current() }
    const shown = () => latest.current()
    window.addEventListener('keydown', key)
    window.addEventListener('pageshow', shown)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pageshow', shown) }
  }, [])
}
