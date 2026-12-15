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

export function openWhatsApp(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}
