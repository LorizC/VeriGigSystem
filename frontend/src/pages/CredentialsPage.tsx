import { shake, useListMotion } from '../lib/motion'
import { fileFormat, settings } from '../lib/server'
import Notification from '../components/Notification'
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import OnboardingLayout, { Badge } from '../components/OnboardingLayout'
import { Feedback, Field, Submit } from '../components/Controls'
import { offlineMessage, type AccountApi, type CredentialRecord, type CredentialStatus } from '../lib/account'

const exampleRecords: CredentialRecord[] = [
  { id: 'example-1', title: 'BS Computer Science Diploma', format: 'PDF', status: 'Verified', submitted: '' },
  { id: 'example-2', title: 'AWS Web Developer Certificate', format: 'PDF', status: 'Pending', submitted: '' },
]
const gate = [
  ['1. Upload Diploma / Certs', 'Academic degree, TESDA/industry certs, or portfolio proof.'],
  ['2. Document Authenticity Check', 'An authorized reviewer checks your documents.'],
  ['3. Post Skill Offerings', 'Unlocked immediately once at least 1 credential is verified.'],
]
const statusLabel: Record<CredentialStatus, string> = { Pending: 'Pending review', Verified: 'Verified', Rejected: 'Rejected', Expired: 'Expired' }
const statusTone = { Pending: 'amber', Verified: 'green', Rejected: 'red', Expired: 'red' } as const
const size = (file: File) => file.size < 1048576 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1048576).toFixed(1)} MB`
const actionButton = 'inline-flex items-center rounded-lg px-2.5 py-1.5 font-semibold-face text-[13px] font-semibold text-accent hover:bg-indigo-wash disabled:cursor-wait disabled:opacity-60 max-sm:min-h-11'
const removeButton = 'inline-flex items-center rounded-lg px-2.5 py-1.5 font-semibold-face text-[13px] font-semibold text-[#b91c1c] hover:bg-[#fef2f2] disabled:cursor-wait disabled:opacity-60 max-sm:min-h-11'

type Draft = { key: string; file: File; title: string; url: string }
type Viewing = { title: string; format: string; url: string; note: string }
type Confirm = { title: string; message: string; action: string; danger?: boolean; run: () => void }

function initialRecords(api?: AccountApi): CredentialRecord[] {
  if (!api) return exampleRecords
  try { return JSON.parse(settings.documents || '[]') } catch { return [] }
}

function FormatTile({ format }: { format: string }) {
  return <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-wash font-bold-face text-[11px] font-bold text-accent">{format === 'JPEG' ? 'JPG' : format || 'FILE'}</span>
}

function Row({ format, children, actions }: { format: string; children: ReactNode; actions: ReactNode }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3.5 gap-y-2 rounded-2xl border border-line bg-paper p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <FormatTile format={format} />
      <div className="flex min-w-0 flex-col gap-2.5">{children}</div>
      <div className="col-start-2 -ml-2.5 flex flex-wrap items-center gap-0.5 sm:col-start-3 sm:ml-0 sm:justify-end">{actions}</div>
    </li>
  )
}

function ConfirmDialog({ confirm, onClose }: { confirm: Confirm; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => { dialog.current!.showModal() }, [])
  return (
    <dialog ref={dialog} aria-labelledby={id} aria-describedby={id + '-message'} onClose={onClose}
      className="m-auto w-[min(92%,392px)] rounded-[26px] border border-line bg-white px-6 py-8 text-center text-ink shadow-[0_12px_36px_#0d0a1a12] backdrop:bg-[#120f1d]/55 sm:px-9">
      <Badge tone={confirm.danger ? 'red' : 'amber'}>Please confirm</Badge>
      <h2 id={id} className="mt-4 font-extra-face text-[23px] font-extrabold tracking-[-0.7px]">{confirm.title}</h2>
      <p id={id + '-message'} className="mt-2 text-[14px] leading-[21px] break-words text-muted">{confirm.message}</p>
      <div className="mt-6 flex flex-col gap-2.5">
        <button type="button" autoFocus className={`min-h-11 w-full rounded-full px-4 font-semibold-face text-sm font-semibold text-white ${confirm.danger ? 'bg-[#b91c1c] hover:bg-[#991b1b]' : 'bg-accent hover:bg-[#4138d1]'}`}
          onClick={() => { confirm.run(); dialog.current?.close() }}>{confirm.action}</button>
        <button type="button" className="min-h-11 w-full rounded-full border border-line px-4 font-semibold-face text-sm font-semibold text-ink hover:bg-paper"
          onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </dialog>
  )
}

// A Verifiable Credential as readable text: pretty JSON, or a VC-JWT's decoded header and payload.
function readableVc(raw: string) {
  const text = raw.trim()
  const json = (value: unknown) => JSON.stringify(value, null, 2)
  const part = (piece: string) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(piece.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(piece.length / 4) * 4, '=')), c => c.charCodeAt(0))))
  try {
    if (text.startsWith('{')) return json(JSON.parse(text))
    const [header, payload] = text.split('.')
    return `// VC-JWT header\n${json(part(header))}\n\n// VC-JWT payload\n${json(part(payload))}`
  } catch { return text }
}

// The file behind a credential, in a popup: PDFs in the browser's viewer, images as pictures and
// Verifiable Credentials as readable JSON. Opens with a pop-in and closes with the reverse.
function FileDialog({ viewing, onClose }: { viewing: Viewing; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [closing, setClosing] = useState(false)
  const [source, setSource] = useState<string | null>(null)
  useEffect(() => { dialog.current!.showModal() }, [])
  useEffect(() => {
    if (viewing.format !== 'VC') return
    const controller = new AbortController()
    fetch(viewing.url, { signal: controller.signal }).then(response => response.ok ? response.text() : Promise.reject())
      .then(text => setSource(readableVc(text)))
      .catch(() => { if (!controller.signal.aborted) setSource('This credential could not be loaded. Try again.') })
    return () => controller.abort()
  }, [viewing])
  const close = () => {
    if (closing) return
    setClosing(true)
    window.setTimeout(() => dialog.current?.close(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170)
  }
  const body = viewing.format === 'PDF'
    ? <iframe src={viewing.url + '#view=FitH'} title={viewing.title} className="h-[min(70dvh,720px)] w-full rounded-xl border border-line bg-paper" />
    : viewing.format === 'VC'
      ? <pre className="max-h-[min(70dvh,720px)] overflow-auto rounded-xl border border-line bg-paper p-4 text-left text-[12px] leading-[18px] whitespace-pre-wrap break-words">{source ?? 'Loading…'}</pre>
      : <div className="grid max-h-[min(70dvh,720px)] place-items-center overflow-auto rounded-xl border border-line bg-paper p-3">
          <img src={viewing.url} alt={viewing.title} className="max-h-[min(66dvh,700px)] max-w-full rounded-lg object-contain" /></div>
  return (
    <dialog ref={dialog} aria-labelledby={id} onClose={onClose} onCancel={event => { event.preventDefault(); close() }}
      onClick={event => { if (event.target === dialog.current) close() }}
      className={`terms-card m-auto max-h-[94dvh] w-[min(94%,880px)] overflow-hidden rounded-[26px] border border-line bg-white p-0 text-ink shadow-[0_18px_48px_#0d0a1a24] ${closing ? 'is-closing' : ''}`}>
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 pt-5 pb-4 sm:px-7">
          <div className="min-w-0">
            <p className="font-semibold-face text-[11px] font-semibold tracking-[0.8px] text-accent">{viewing.format === 'VC' ? 'VERIFIABLE CREDENTIAL' : `${viewing.format === 'JPEG' ? 'JPG' : viewing.format} DOCUMENT`}</p>
            <h2 id={id} className="mt-1 truncate font-extra-face text-[20px] leading-tight font-extrabold tracking-[-0.5px]" title={viewing.title}>{viewing.title}</h2>
            {viewing.note && <p className="mt-1 text-[12px] text-muted">{viewing.note}</p>}
          </div>
          <button type="button" onClick={close} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-[20px] leading-none hover:bg-paper">×</button>
        </header>
        <div className="overflow-auto px-5 py-4 sm:px-7">{body}</div>
        <footer className="flex justify-center border-t border-line px-5 py-4 sm:px-7">
          <button type="button" onClick={close} className="min-h-11 w-full max-w-[240px] rounded-full bg-accent px-4 font-semibold-face text-sm font-semibold text-white hover:bg-[#4138d1]">Close</button>
        </footer>
      </div>
    </dialog>
  )
}

export default function CredentialsPage({ api }: { api?: AccountApi }) {
  const [welcome, setWelcome] = useState(settings.welcome === 'yes')
  const [submitted, setSubmitted] = useState(0)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [records, setRecords] = useState<CredentialRecord[]>(() => initialRecords(api))
  const [message, setMessage] = useState('')
  const [listMessage, setListMessage] = useState('')
  const [pending, setPending] = useState(false)
  const draftList = useListMotion<HTMLUListElement>()
  const recordList = useListMotion<HTMLUListElement>()
  const [busy, setBusy] = useState('')
  const [dragging, setDragging] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [viewing, setViewing] = useState<Viewing | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)
  const replaceTarget = useRef<{ draft: string } | { record: CredentialRecord } | null>(null)
  const urls = useRef(new Set<string>())
  const limit = Number(settings.limit || 10)
  const formats = settings.formats || 'PDF, PNG, JPEG'

  useEffect(() => () => urls.current.forEach(url => URL.revokeObjectURL(url)), [])

  function preview(file: File) {
    const url = URL.createObjectURL(file)
    urls.current.add(url)
    return url
  }
  function discard(draft: Draft) {
    URL.revokeObjectURL(draft.url)
    urls.current.delete(draft.url)
  }
  function acceptable(file: File) {
    return /\.(pdf|png|jpe?g|json|jsonld|jwt)$/i.test(file.name) && file.size > 0 && file.size <= limit * 1048576 &&
      (!api || fileFormat(file) === 'VC' || formats.split(', ').includes(fileFormat(file)))
  }

  function add(list: FileList | null) {
    if (!list?.length) return
    const incoming = Array.from(list)
    const allowed = incoming.filter(acceptable)
    setMessage(allowed.length !== incoming.length ? `Some files were skipped. Use ${formats} up to ${limit} MB.` : '')
    setDrafts(previous => {
      const fresh = allowed.filter((file, index) => [...previous.map(draft => draft.file), ...allowed.slice(0, index)]
        .every(candidate => candidate.name !== file.name || candidate.size !== file.size))
      return [...previous, ...fresh.map(file => ({ key: crypto.randomUUID(), file, title: '', url: preview(file) }))]
    })
  }

  function removeDraft(key: string) {
    setDrafts(previous => previous.filter(draft => draft.key !== key || (discard(draft), false)))
  }

  function chooseReplacement(target: { draft: string } | { record: CredentialRecord }) {
    replaceTarget.current = target
    replaceInput.current?.click()
  }

  async function replace(file: File | undefined) {
    const target = replaceTarget.current
    replaceTarget.current = null
    if (!file || !target) return
    if (!acceptable(file)) {
      const text = `Choose a ${formats} file up to ${limit} MB.`
      return 'draft' in target ? setMessage(text) : setListMessage(text)
    }
    if ('draft' in target) {
      setMessage('')
      setDrafts(previous => previous.map(draft => draft.key === target.draft ? (discard(draft), { ...draft, file, url: preview(file) }) : draft))
      return
    }
    if (!api) { setListMessage(offlineMessage); return }
    setBusy(target.record.id)
    setListMessage('')
    try {
      const record = await api.replaceCredential(target.record.id, file, target.record.title)
      setRecords(previous => previous.map(item => item.id === record.id ? record : item))
      setListMessage(`“${record.title}” was replaced and sent back for review.`)
    } catch (error) {
      setListMessage(error instanceof Error ? error.message : 'Could not replace the file. Please try again.')
    } finally { setBusy('') }
  }

  async function removeRecord(record: CredentialRecord) {
    if (!api) { setListMessage(offlineMessage); return }
    setBusy(record.id)
    setListMessage('')
    try {
      await api.removeCredential(record.id)
      setRecords(previous => previous.filter(item => item.id !== record.id))
      setListMessage(`“${record.title}” was removed.`)
    } catch (error) {
      setListMessage(error instanceof Error ? error.message : 'Could not remove the credential. Please try again.')
    } finally { setBusy('') }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!api) { setMessage(offlineMessage); return }
    if (!drafts.length) { setMessage('Select a supporting document first.'); return }
    const untitled = drafts.find(draft => !draft.title.trim())
    if (untitled) {
      setMessage('Give each document a credential title.')
      const field = document.querySelector<HTMLInputElement>(`input[data-draft="${untitled.key}"]`)
      field?.focus()
      shake(field)
      return
    }
    setPending(true)
    setMessage('')
    const queue = [...drafts]
    try {
      const saved = await api.submitCredentials(queue.map(({ file, title }) => ({ file, title })), record => {
        const draft = queue.shift()!
        discard(draft)
        setDrafts(previous => previous.filter(item => item.key !== draft.key))
        setRecords(previous => [...previous, record])
      })
      setSubmitted(saved.length)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not submit the documents. Please try again.')
    } finally { setPending(false) }
  }

  return (
    <OnboardingLayout credentials nav={!!api}>
      {welcome && <Notification title="Email verified" message="Your freelancer account is ready. Upload your credentials for review." action="Continue" onClose={() => setWelcome(false)} />}
      {submitted > 0 && <Notification title="Documents submitted" message={`${submitted === 1 ? 'Your credential is' : `${submitted} credentials are`} now waiting for review. You can view, replace or remove ${submitted === 1 ? 'it' : 'them'} under Submitted credentials.`} action="Continue" onClose={() => setSubmitted(0)} />}
      {confirm && <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />}
      {viewing && <FileDialog viewing={viewing} onClose={() => setViewing(null)} />}
      <input ref={fileInput} type="file" accept=".pdf,.png,.jpg,.jpeg,.json,.jsonld,.jwt" multiple hidden onChange={event => { add(event.target.files); event.target.value = '' }} />
      <input ref={replaceInput} type="file" accept=".pdf,.png,.jpg,.jpeg,.json,.jsonld,.jwt" hidden onChange={event => { void replace(event.target.files?.[0]); event.target.value = '' }} />
      <main className={api ? 'ws-main flex flex-col gap-6' : 'mx-auto flex max-w-[1128px] flex-col gap-6 px-4 pt-8 pb-14 sm:px-6 sm:pt-11'}>
        <div className="flex flex-col items-start gap-2">
          <Badge>Step 2 · Required Before Posting Skill Offerings</Badge>
          <h1 tabIndex={-1} className="font-bold-face text-[clamp(24px,6vw,30px)] leading-tight font-bold">Verify your credentials &amp; documents</h1>
          <p className="max-w-[640px] text-[15px] text-muted">Upload your diploma, professional certificates, or government ID so clients can trust your verified skills.</p>
        </div>
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_minmax(255px,33.333%)]">
          <div className="flex min-w-0 flex-col gap-6">
            <form noValidate onSubmit={submit} className="flex flex-col gap-[18px] rounded-[22px] border border-line bg-white p-5 sm:p-7">
              <div className="space-y-1">
                <h2 className="font-bold-face text-[18px] font-bold">1. Upload supporting documents</h2>
                <p className="text-[13px] text-muted">Give each file a clear title, such as “BS Computer Science Diploma”, so reviewers know what it proves.</p>
              </div>
              <button type="button" onClick={() => fileInput.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files) }} className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-accent px-4 py-9 text-center hover:bg-indigo-100 sm:px-6 ${dragging ? 'bg-indigo-100' : 'bg-indigo-wash'}`}>
                <span className="font-bold-face text-[15px] font-bold text-accent">Drop your Diploma, Certificate, or License here</span>
                <span className="text-[12px] text-[#525260]">or click to browse · {formats} up to {limit} MB per file · or a W3C Verifiable Credential (.json, .jwt)</span>
              </button>
              {drafts.length > 0 && (
                <ul ref={draftList} aria-label="Files ready to submit" className="flex flex-col gap-3">
                  {drafts.map(draft => (
                    <Row key={draft.key} format={fileFormat(draft.file)} actions={<>
                      <button type="button" className={actionButton} aria-label={`View ${draft.file.name}`}
                        onClick={() => setViewing({ title: draft.title.trim() || draft.file.name, format: fileFormat(draft.file), url: draft.url, note: `${draft.file.name} · ${size(draft.file)} · Not submitted yet` })}>View</button>
                      <button type="button" disabled={pending} className={actionButton} aria-label={`Replace ${draft.file.name}`} onClick={() => chooseReplacement({ draft: draft.key })}>Replace</button>
                      <button type="button" disabled={pending} className={removeButton} aria-label={`Remove ${draft.file.name}`} onClick={() => removeDraft(draft.key)}>Remove</button>
                    </>}>
                      <div className="min-w-0">
                        <p className="truncate font-semibold-face text-[14px] font-semibold" title={draft.file.name}>{draft.file.name}</p>
                        <p className="text-[12px] text-muted">{size(draft.file)} · Ready to submit</p>
                      </div>
                      <Field data-draft={draft.key} label="Credential title" name="credentialTitle" required maxLength={100}
                        placeholder="e.g. BS Computer Science Diploma" value={draft.title} disabled={pending}
                        onChange={event => { const title = event.target.value; setDrafts(previous => previous.map(item => item.key === draft.key ? { ...item, title } : item)) }} />
                    </Row>
                  ))}
                </ul>
              )}
              <Submit square pending={pending} waiting="Uploading…">{drafts.length > 1 ? `Submit ${drafts.length} documents for review` : 'Submit for review'}</Submit>
              <Feedback>{message}</Feedback>
            </form>

            <section aria-labelledby="submitted-heading" className="flex flex-col gap-4 rounded-[22px] border border-line bg-white p-5 sm:p-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="submitted-heading" className="font-bold-face text-[18px] font-bold">2. Submitted credentials</h2>
                <span className="text-[13px] text-muted">{records.length} {records.length === 1 ? 'document' : 'documents'}</span>
              </div>
              {records.length ? (
                <ul ref={recordList} className="flex flex-col gap-3">
                  {records.map(record => {
                    const working = busy === record.id
                    return <Row key={record.id} format={record.format} actions={<>
                      {api
                        ? <button type="button" className={actionButton} aria-label={`View ${record.title}`}
                            onClick={() => setViewing({ title: record.title, format: record.format, url: `/dashboard/documents/${record.id}?view=1`,
                              note: [statusLabel[record.status], record.badge && record.status === 'Verified' ? `Public badge “${record.badge}”` : '', record.submitted ? `Submitted ${new Date(record.submitted).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''].filter(Boolean).join(' · ') })}>View</button>
                        : <button type="button" className={actionButton} onClick={() => setListMessage(offlineMessage)}>View</button>}
                      {record.status === 'Pending' && <button type="button" disabled={working} className={actionButton} aria-label={`Replace ${record.title}`}
                        onClick={() => chooseReplacement({ record })}>Replace</button>}
                      <button type="button" disabled={working} className={removeButton} aria-label={`Remove ${record.title}`}
                        onClick={() => setConfirm({ title: 'Remove this credential?', message: record.status === 'Verified'
                          ? `“${record.title}” will be deleted and its public badge${record.badge ? ` “${record.badge}”` : ''} will disappear from your profile. To get it back you'll need to upload it and be verified again.`
                          : `“${record.title}” will be deleted and reviewers will no longer see it.`, action: 'Remove credential', danger: true, run: () => void removeRecord(record) })}>Remove</button>
                    </>}>
                      <div className="flex min-w-0 flex-col items-start gap-1.5">
                        <p className="max-w-full truncate font-semibold-face text-[14px] font-semibold" title={record.title}>{record.title}</p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
                          <Badge tone={statusTone[record.status]}>{working ? 'Updating…' : statusLabel[record.status]}</Badge>
                          <span>{record.format}{record.submitted && ` · ${new Date(record.submitted).toLocaleDateString(undefined, { dateStyle: 'medium' })}`}</span>
                        </div>
                        {record.status === 'Verified' && <p className="text-[12px] text-muted">{record.badge ? <>Public badge: <b className="font-semibold-face font-semibold text-ink">✓ {record.badge}</b> · </> : null}Clients can open this file from your badge. Reviewed files can't be replaced.</p>}
                        {record.status === 'Verified' && (record.skills?.length
                          ? <div className="grid gap-1.5">
                              <p className="text-[12px] text-muted">Skills it shows · these count toward your AI Match and clients see them on your badge</p>
                              <ul className="flex flex-wrap gap-1.5" aria-label="Skills this credential shows">{record.skills.map(skill =>
                                <li key={skill} className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold-face font-semibold text-emerald-700">{skill}</li>)}</ul>
                            </div>
                          : <p className="text-[12px] text-muted">No skills were recognised in this file, so it doesn't add to your AI Match.</p>)}
                        {(record.status === 'Rejected' || record.status === 'Expired') && <p className="text-[12px] text-muted">Reviewed files can't be replaced. Remove it and upload a new file to submit again.</p>}
                      </div>
                    </Row>
                  })}
                </ul>
              ) : (
                <p className="rounded-2xl bg-paper px-4 py-6 text-center text-[14px] text-muted">No credentials submitted yet. Upload a file above to start your review.</p>
              )}
              <Feedback>{listMessage}</Feedback>
              {api && <a href="/dashboard" className="text-center text-sm font-semibold text-accent hover:underline">Go to dashboard</a>}
            </section>
          </div>
          <aside className="flex flex-col gap-4 rounded-[22px] bg-ink p-6 md:sticky md:top-6">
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
