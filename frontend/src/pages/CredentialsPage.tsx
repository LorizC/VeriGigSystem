import { settings } from '../lib/server'
import Notification from '../components/Notification'
import { useRef, useState, type FormEvent } from 'react'
import OnboardingLayout, { Badge } from '../components/OnboardingLayout'
import { Feedback, Submit } from '../components/Controls'
import { offlineMessage, type AccountApi } from '../lib/account'

const exampleFiles = [
  { name: 'BS_Computer_Science_Diploma.pdf', description: 'University Diploma · 2.4 MB', status: 'Verified' },
  { name: 'AWS_Web_Developer_Certificate.pdf', description: 'Professional Certificate · 1.1 MB', status: 'Pending Check' },
]
const gate = [
  ['1. Upload Diploma / Certs', 'Academic degree, TESDA/industry certs, or portfolio proof.'],
  ['2. Document Authenticity Check', 'An authorized reviewer checks your documents.'],
  ['3. Post Skill Offerings', 'Unlocked immediately once at least 1 credential is verified.'],
]
const size = (file: File) => file.size < 1048576 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1048576).toFixed(1)} MB`

export default function CredentialsPage({ api }: { api?: AccountApi }) {
  const [welcome, setWelcome] = useState(settings.welcome === 'yes')
  const [submitted, setSubmitted] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [showExamples, setShowExamples] = useState(!api)
  const fileInput = useRef<HTMLInputElement>(null)

  function add(list: FileList | null) {
    if (!list?.length) return
    const incoming = Array.from(list)
    const allowed = incoming.filter(file => /\.(pdf|png|jpe?g)$/i.test(file.name) && file.size <= Number(settings.limit || 10) * 1048576 && file.size > 0 && (!api || settings.formats?.split(', ').includes(file.name.split('.').pop()!.toUpperCase().replace(/^JPG$/, 'JPEG'))))
    setMessage(allowed.length !== incoming.length ? 'Check the supported file formats and size limit.' : '')
    if (allowed.length) {
      setShowExamples(false)
      setFiles(previous => [...previous, ...allowed.filter((file, index) => [...previous, ...allowed.slice(0, index)].every(candidate => candidate.name !== file.name || candidate.size !== file.size))])
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!api) { setMessage(offlineMessage); return }
    if (!files.length) { setMessage('Select a supporting document first.'); return }
    setPending(true)
    try {
      await api.submitCredentials(files)
      setSubmitted(true)
      setFiles([])
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not submit the documents. Please try again.')
    } finally { setPending(false) }
  }

  const rows = showExamples ? exampleFiles : files.map(file => ({ name: file.name, description: size(file), status: 'Ready to submit' }))

  return (
    <OnboardingLayout credentials>
      {welcome && <Notification title="Email verified" message="Your freelancer account is ready. Upload your credentials for review." action="Continue" onClose={() => setWelcome(false)} />}
      {submitted && <Notification title="Documents submitted" message="You can track the review status in My credentials." action="View credentials" onClose={() => window.location.assign('/dashboard/credentials')} />}
      <main className="mx-auto flex max-w-[1128px] flex-col gap-6 px-4 pt-8 pb-14 sm:px-6 sm:pt-11">
        <div className="flex flex-col items-start gap-2">
          <Badge>Required Before Posting Skill Offerings</Badge>
          <h1 tabIndex={-1} className="font-bold-face text-[30px] font-bold">Verify your credentials &amp; documents</h1>
          <p className="text-[15px] text-muted">Upload your diploma, professional certificates, or government ID so clients can trust your verified skills.</p>
        </div>
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_minmax(255px,33.333%)]">
          <form onSubmit={submit} className="flex flex-col gap-[18px] rounded-[22px] border border-line bg-white p-5 sm:p-7">
            <h2 className="font-bold-face text-[18px] font-bold">1. Upload Supporting Documents</h2>
            <input ref={fileInput} type="file" accept=".pdf,.png,.jpg,.jpeg" multiple hidden onChange={event => { add(event.target.files); event.target.value = '' }} />
            <button type="button" onClick={() => fileInput.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files) }} className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-accent px-4 py-9 text-center hover:bg-indigo-100 sm:px-6 ${dragging ? 'bg-indigo-100' : 'bg-indigo-wash'}`}>
              <span className="font-bold-face text-[15px] font-bold text-accent">Drop your Diploma, Certificate, or License here</span>
              <span className="text-[12px] text-[#525260]">Supports {settings.formats || "PDF, PNG, JPG"} up to {settings.limit || 10} MB per file</span>
            </button>
            {rows.map((row, index) => (
              <div key={`${row.name}-${index}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl bg-paper px-4 py-3.5">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold-face text-[14px] font-semibold break-all">{row.name}</p>
                  <p className="text-[12px] text-muted">{row.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={row.status === 'Verified' ? 'green' : showExamples ? 'amber' : 'indigo'}>{row.status}</Badge>
                  {!showExamples && <button type="button" aria-label={`Remove ${row.name}`} className="text-[14px] text-accent hover:underline" onClick={() => setFiles(previous => previous.filter((_, i) => i !== index))}>Remove</button>}
                </div>
              </div>
            ))}
            <Submit square pending={pending || submitted}>Submit for review</Submit>
            {api && <a href="/dashboard" className="text-center text-sm font-semibold text-accent hover:underline">Go to dashboard</a>}
            <Feedback>{message}</Feedback>
          </form>
          <aside className="flex flex-col gap-4 rounded-[22px] bg-ink p-6">
            <Badge tone="green">Why Verification Matters</Badge>
            <h2 className="font-bold-face text-[20px] font-bold text-white">Credential Gate</h2>
            <p className="text-[13px] text-[#8e8e9e]">Only verified freelancers can publish skill offerings (e.g. "I can build a website") to keep AI recommendations trustworthy for clients.</p>
            {gate.map(([title, detail]) => (
              <div key={title} className="space-y-1 rounded-xl bg-[#1c1c26] px-3.5 py-3">
                <h3 className="font-semibold-face text-[13px] font-semibold text-white">{title}</h3>
                <p className="text-[12px] text-[#8e8e9e]">{detail}</p>
              </div>
            ))}
          </aside>
        </div>
      </main>
    </OnboardingLayout>
  )
}
