// O formulário de contato no servidor: confere o pedido de novo e envia pelo Resend.
// A chave (RESEND_API_KEY) fica só aqui, nunca no navegador.
//
// Sem domínio próprio, o Resend envia de onboarding@resend.dev e só entrega no e-mail da conta do Resend:
// por isso a mensagem vai para o próprio Willian (CONTACT.email), com "responder para" no e-mail do visitante.
// Com um domínio verificado no Resend, basta definir RESEND_FROM (ex.: "wcosta.dev <contato@dominio>").

import { CONTACT } from '@/lib/content'
import { EMAIL_RE, FIELD_MAX, TOPIC_MAX, TRAP_FIELD, type ContactResult } from '@/lib/contact'

const RESEND_URL = 'https://api.resend.com/emails'
const FROM = process.env.RESEND_FROM || 'wcosta.dev <onboarding@resend.dev>'
const TO = process.env.CONTACT_TO_EMAIL || CONTACT.email
const BODY_MAX = 16_000

// a few messages per visitor in a short time, then a pause: keeps a script from spending the daily quota.
// Only messages that went out count, and a refused try does not push the pause further (best effort: each
// server instance keeps its own count)
const WINDOW_MS = 10 * 60_000
const PER_WINDOW = 5
const sent = new Map<string, number[]>()
const recentSends = (ip: string) => (sent.get(ip) ?? []).filter((t) => Date.now() - t < WINDOW_MS)
function recordSend(ip: string) {
  if (sent.size > 5000) sent.clear()
  sent.set(ip, [...recentSends(ip), Date.now()])
}

const reply = (result: ContactResult, status: number) => Response.json(result, { status })
/** One line, no line breaks: what goes into the subject. */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim()

export async function POST(req: Request) {
  // only the site's own pages post here
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) return reply({ ok: false, error: 'invalid' }, 403)

  const key = process.env.RESEND_API_KEY
  // no mail service set up here: say so plainly, never pretend it was sent (checked first, so a bad request
  // answers 400 only where the form can really send: a quick way to see that the key is set)
  if (!key) return reply({ ok: false, error: 'unavailable' }, 503)

  const raw = await req.text()
  if (raw.length > BODY_MAX) return reply({ ok: false, error: 'invalid' }, 413)
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw)
  } catch {
    return reply({ ok: false, error: 'invalid' }, 400)
  }
  const text = (k: string) => (typeof data[k] === 'string' ? (data[k] as string).trim() : '')
  const name = text('name')
  const email = text('email')
  const message = text('message')
  const topic = text('topic')
  const lang = text('lang') === 'en' ? 'en' : 'pt'

  // a bot filled the field people never see: nothing is sent, and it is told it failed
  if (text(TRAP_FIELD)) return reply({ ok: false, error: 'failed' }, 400)
  if (
    !name ||
    !email ||
    !message ||
    !EMAIL_RE.test(email) ||
    name.length > FIELD_MAX.name ||
    email.length > FIELD_MAX.email ||
    message.length > FIELD_MAX.message ||
    topic.length > TOPIC_MAX
  )
    return reply({ ok: false, error: 'invalid' }, 400)

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  if (recentSends(ip).length >= PER_WINDOW) return reply({ ok: false, error: 'busy' }, 429)

  const subject = oneLine(`Contato pelo portfólio${topic ? `: ${topic}` : ''} · ${name}`).slice(0, 180)
  const body = [
    `Nome: ${name}`,
    `E-mail: ${email}`,
    `Assunto: ${topic || '(não escolhido)'}`,
    `Página: ${lang === 'en' ? 'inglês (/en)' : 'português (/)'}`,
    '',
    message,
    '',
    '--',
    'Enviado pelo formulário de williancosta.vercel.app. Responda este e-mail para falar com a pessoa.',
  ].join('\n')

  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [TO], reply_to: email, subject, text: body }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      // the reason stays in the server log (Vercel → Logs): a wrong key, a recipient the account may not send to, the quota
      console.error('contato: o Resend recusou', res.status, (await res.text().catch(() => '')).slice(0, 300))
      return reply({ ok: false, error: 'failed' }, 502)
    }
    recordSend(ip)
    return reply({ ok: true }, 200)
  } catch (err) {
    console.error('contato: envio falhou', err)
    return reply({ ok: false, error: 'failed' }, 502)
  }
}
