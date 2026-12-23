const namePattern = /^\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*$/u
const emailPattern = /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i
export const blockedPassword = /[^\p{L}0-9!@^~.]/u

export function cleanValue(name: string, value: string) {
  if (name === 'email') return value.replace(/[^a-zA-Z0-9@._+%-]/g, '')
  if (['firstName', 'lastName', 'fullName'].includes(name))
    return value.replace(/[^\p{L}\p{M} ’'-]/gu, '').replace(/^./u, letter => letter.toUpperCase())
  return value
}

function validName(value: string) {
  return value.length >= 2 && value.length <= 50 && namePattern.test(value)
}

export function warning(name: string, value: string, minimum: number, password?: string) {
  if (!value) return ''
  const nameHelp = 'Use 2–50 characters. Put spaces, hyphens or apostrophes between letters.'
  switch (name) {
    case 'firstName':
    case 'lastName':
      return validName(value) ? '' : nameHelp
    case 'fullName': {
      const split = value.lastIndexOf(' ')
      return split > 0 && validName(value.slice(0, split)) && validName(value.slice(split + 1))
        ? '' : 'Enter both first and last name. ' + nameHelp
    }
    case 'email':
      return value.length <= 254 && emailPattern.test(value) ? '' : 'Enter a valid email such as you@example.com.'
    case 'confirm':
      return value === password ? '' : 'Passwords must match.'
    case 'password':
      if (value.length < minimum || value.length > 50 || blockedPassword.test(value) ||
          !/\p{L}/u.test(value) || !/[0-9]/.test(value) || !/[!@^~.]/.test(value))
        return `Use ${minimum}–50 characters with a letter, a number and at least one symbol from . ! @ ^ ~.`
  }
  return ''
}
