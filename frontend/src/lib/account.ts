export type Role = 'freelancer' | 'client'

export type Registration = {
  role: Role
  email: string
  password: string
  confirm: string
  acceptedTerms: boolean
} & ({ firstName: string; lastName: string } | { fullName: string; business: string })

// Supply a real implementation to App's `api` prop when the backend is available.
// These methods should reject on errors and resolve only after a real server response.
export interface AccountApi {
  signIn(input: { email: string; password: string; remember: boolean }): Promise<{ redirectTo?: string }>
  register(input: Registration): Promise<void>
  google(input: { credential: string; role?: Role; terms: boolean; remember: boolean; business: string }): Promise<void>
  requestPasswordReset(email: string): Promise<void>
  verifyEmail(input: { email: string; code: string }): Promise<{ next: 'credentials' | 'sign-in' }>
  resendCode(email: string): Promise<void>
  submitCredentials(files: readonly File[]): Promise<void>
}

export const sampleEmail = 'philip.cabangon@verigig.io'
export const offlineMessage = 'This action needs a connected backend. Nothing was submitted.'
