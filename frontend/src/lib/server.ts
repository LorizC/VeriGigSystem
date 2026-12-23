import type { AccountApi } from './account'

export const settings = document.body.dataset
const csrf = settings.csrf || ''
// Native POST navigation preserves the server's redirects, session rotation and error pages.
function post(action: string, values: Record<string, string>): Promise<never> {
  const form = document.createElement('form')
  form.method = 'post'
  form.action = action
  for (const [name, value] of Object.entries({ ...values, csrf })) {
    const field = document.createElement('input')
    field.type = 'hidden'
    field.name = name
    field.value = value
    form.append(field)
  }
  document.body.append(form)
  form.submit()
  return new Promise<never>(() => {})
}

const submitted = new WeakSet<File>()
export const api: AccountApi = {
  signIn: ({email, password, remember}) => post('/login', {email, password, remember: String(remember)}),
  register(input) {
    const names = 'fullName' in input ? input.fullName.split(/\s+/) : [input.firstName, input.lastName]
    const lastName = names.pop() || ''
    if (!names.length) throw new Error('Enter both your first and last name.')
    return post('/signup', {
      firstName: names.join(' '), lastName, business: 'business' in input ? input.business : '',
      role: input.role, email: input.email, password: input.password, confirm: input.confirm,
      terms: String(input.acceptedTerms),
    })
  },
  google: ({ credential, role, terms, remember, business }) => post('/auth/google', {
    credential, role: role || '', terms: String(terms), remember: String(remember), business,
  }),
  requestPasswordReset: email => post('/forgot-password', {email}),
  verifyEmail: ({code}) => post('/verify', {
    ...Object.fromEntries([...code].map((digit,i) => ['digit'+i, digit])),
    linkGoogle: settings.linking || '',
  }),
  resendCode: email => settings.back === '/forgot-password'
    ? post('/forgot-password', {email})
    : post('/resend-code', {}),
  async submitCredentials(files) {
    for (const file of files) {
      if (submitted.has(file)) continue
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const format = file.name.split('.').pop()!.toUpperCase().replace(/^JPG$/, 'JPEG')
      const response = await fetch('/dashboard/documents', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({csrf, title:file.name.slice(0,100), format, file:data}),
      })
      if (response.status !== 201) {
        const detail = response.headers.get('content-type')?.includes('application/json')
          ? (await response.json()).message : ''
        if (detail) throw new Error(detail)
        if (response.redirected || response.status === 401 || response.status === 403)
          throw new Error('Your session changed or expired. Reload this page and sign in again.')
        if (response.status === 413) throw new Error(`Choose a file no larger than ${settings.limit} MB.`)
        if (response.status === 409) throw new Error('Remove an older credential before uploading another one.')
        if (response.status === 429) throw new Error('Too many uploads. Wait a minute before retrying.')
        throw new Error(`The server could not save the document (HTTP ${response.status}). Please try again.`)
      }
      submitted.add(file)
    }
  },
}
