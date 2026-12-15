export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10) return `91${digits}`
  if (digits.length < 11) return ''
  return digits
}

export function whatsappChat(phone: string) {
  const number = whatsappNumber(phone)
  return number ? `https://wa.me/${number}` : ''
}

export function kycLink(kind: 'lead' | 'customer', id: string) {
  return `${window.location.origin}${window.location.pathname}#kyc/${kind}/${id}`
}

export function whatsappKyc(phone: string, name: string, link: string) {
  const number = whatsappNumber(phone)
  if (!number) return ''
  const text = `Hello ${name}, Pyro needs your KYC. Open this form and upload a government ID (PAN, passport, voter ID, or driving licence): ${link}`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export function whatsappKycDecision(phone: string, name: string, link: string, decision: 'Rejected' | 'On hold', reason: string) {
  const number = whatsappNumber(phone)
  if (!number) return ''
  const outcome = decision === 'Rejected' ? 'rejected' : 'put on hold'
  const text = `Hello ${name}, your KYC was ${outcome}. Reason: ${reason}. Please fill the form again: ${link}`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export function whatsappRenewalQuote(phone: string, name: string, policyNumber: string, line: string, end: string, premium: string) {
  const number = whatsappNumber(phone)
  if (!number) return ''
  const text = `Hello ${name}, here is the renewal quote for your ${line} policy ${policyNumber}. The next year starts on ${end} at ${premium}. Reply here to go ahead.`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export function whatsappRenewal(phone: string, name: string, policyNumber: string, line: string, end: string, premium: string) {
  const number = whatsappNumber(phone)
  if (!number) return ''
  const text = `Hello ${name}, a reminder that your ${line} policy ${policyNumber} expires on ${end}. The renewal premium is ${premium}. Reply here and we will renew it with you.`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export function quoteLink(kind: 'lead' | 'customer', id: string) {
  return `${window.location.origin}${window.location.pathname}#quote/${kind}/${id}`
}

export function whatsappQuotes(phone: string, name: string, link: string) {
  const number = whatsappNumber(phone)
  if (!number) return ''
  const text = `Hello ${name}, your quotes are ready. Open this link and accept the one you want: ${link}`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export function whatsappClaimDocs(phone: string, name: string, claimNumber: string, missing: string[]) {
  const number = whatsappNumber(phone)
  if (!number) return ''
  const list = missing.length ? missing.join(', ') : 'the remaining claim papers'
  const text = `Hello ${name}, claim ${claimNumber} is waiting on ${list}. Reply here when you can share them.`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}

export function openWhatsApp(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}
