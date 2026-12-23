import { useEffect, useRef, useState } from 'react'
import Marketplace, { Browse } from './pages/Marketplace'
import ProfilePreview, { EditProfile, initialProfile, type OpenAction } from './pages/Profile'
import { Action } from './components/ui'
import { categories } from './data/offers'

const routes: Record<string, string> = {
  'sign-in': '/login', 'sign-up': '/signup', 'client-sign-up': '/signup#client-sign-up',
  'verify-email': '/verify', credentials: '/credentials',
}
const titles: Record<string, string> = {
  skills: 'Browse skill offerings', profile: 'Sample freelancer profile', 'edit-profile': 'Edit sample profile',
}

function PreviewDialog({ title, close }: { title: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} onClose={close} aria-labelledby="service-title"
    className="m-auto w-[calc(100%-32px)] max-w-md rounded-[22px] border border-line bg-white p-6 text-ink backdrop:bg-ink/50">
    <h2 id="service-title" className="text-xl font-bold">{title}</h2>
    <p className="my-4 text-sm leading-relaxed text-muted">This example shows how a service appears on VeriGig. Open your client dashboard to find available freelancers and request a booking.</p>
    <div className="flex flex-wrap justify-end gap-3">
      <Action kind="white" onClick={() => dialog.current?.close()}>Close</Action>
      <Action kind="primary" href="/dashboard/bookings">Find freelancers →</Action>
    </div>
  </dialog>
}

export default function PublicSite() {
  const [hash, setHash] = useState(window.location.hash)
  const [profile, setProfile] = useState(initialProfile)
  const [dialog, setDialog] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const [path, search] = (hash.startsWith('#/') ? hash.slice(2) : '').split('?')
  const query = new URLSearchParams(search)
  const category = Number(query.get('category'))
  const openAction: OpenAction = title => setDialog(title)

  useEffect(() => {
    const update = () => { setHash(window.location.hash); setDialog('') }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => {
    if (Object.hasOwn(routes, path)) {
      window.location.replace(routes[path])
      return
    }
    document.title = Object.hasOwn(titles, path) ? titles[path] + ' | VeriGig' : 'VeriGig | Find freelance skills and projects'
    if (hash && !hash.startsWith('#/')) {
      document.getElementById(hash.slice(1))?.scrollIntoView()
    } else if (hash) {
      window.scrollTo(0, 0)
      root.current?.focus({ preventScroll: true })
    }
  }, [path, hash])

  return <>
    <div ref={root} tabIndex={-1} key={path} className="animate-dissolve outline-none">
      {path === 'skills' ? <Browse query={query.get('q') || ''} category={Number.isInteger(category) && categories[category] ? category : 0} book={setDialog} />
        : path === 'profile' ? <ProfilePreview profile={profile} openAction={openAction} />
        : path === 'edit-profile' ? <EditProfile profile={profile} save={setProfile} openAction={openAction} />
        : <Marketplace />}
    </div>
    {dialog && <PreviewDialog title={dialog} close={() => setDialog('')} />}
  </>
}
