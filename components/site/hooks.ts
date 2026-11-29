'use client'

// Formulário de contato do site. Envia de verdade, pela rota do servidor (app/api/contact, Resend);
// "enviado" só depois do envio. As regras dos campos ficam em lib/contact.ts, iguais às do servidor.
// O idioma não troca aqui: cada idioma é uma página (/ e /en), ver lang-provider.tsx.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CONTACT_ENDPOINT, EMAIL_RE, FIELD_MAX, TRAP_FIELD, type ContactPayload, type ContactResult, type Field } from '@/lib/contact'
import { track } from './track'

export const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export type { Field }
export type FormStatus = 'idle' | 'sending' | 'sent' | 'failed' | 'unavailable' | 'busy'

export function useContactForm() {
  const { t, i18n } = useTranslation()
  const [values, setValues] = useState<Record<Field, string>>({ name: '', email: '', message: '' })
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [status, setStatus] = useState<FormStatus>('idle')
  const [showSending, setShowSending] = useState(false)
  const [errorCount, setErrorCount] = useState(0)
  // what the message is about (index into site.topics: a project or a role); set in the form or by a CTA
  const [topic, setTopic] = useState<number | null>(null)
  const refs = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    message: useRef<HTMLTextAreaElement>(null),
  }

  const validate = () => {
    const e: Partial<Record<Field, string>> = {}
    if (!values.name.trim()) e.name = t('contact.errors.name')
    if (!values.email.trim()) e.email = t('contact.errors.email_required')
    else if (!EMAIL_RE.test(values.email.trim())) e.email = t('contact.errors.email_invalid')
    if (!values.message.trim()) e.message = t('contact.errors.message')
    for (const field of ['name', 'email', 'message'] as const) {
      if (values[field].length > FIELD_MAX[field]) e[field] = t('contact.errors.too_long', { max: FIELD_MAX[field] })
    }
    return e
  }

  const onSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    const failed = Object.keys(e) as Field[]
    setErrorCount(failed.length)
    if (failed.length) {
      setStatus('idle')
      refs[failed[0]].current?.focus()
      return
    }
    // a bot filled the field people never see: nothing is sent, and it is told so (never a fake success)
    const trap = (ev.currentTarget as HTMLFormElement).elements.namedItem(TRAP_FIELD) as HTMLInputElement | null
    if (trap?.value) {
      console.warn('contato: o campo-armadilha veio preenchido (robô ou preenchimento automático); nada foi enviado')
      setStatus('failed')
      return
    }
    setStatus('sending')
    const slow = window.setTimeout(() => setShowSending(true), 300)
    // the subject (a project or a role) goes into the email's subject line, on the server
    const topics = t('site.topics', { returnObjects: true }) as string[]
    const payload: ContactPayload & { lang: string } = {
      name: values.name.trim(),
      email: values.email.trim(),
      message: values.message.trim(),
      topic: topic !== null ? topics[topic] : '',
      lang: i18n.language,
    }
    try {
      const res = await fetch(CONTACT_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = (await res.json().catch(() => ({ ok: false, error: 'failed' }))) as ContactResult
      if (result.ok) {
        setStatus('sent')
        track('contact_sent', { topic: topic === null ? 'none' : topic === 0 ? 'project' : 'role' })
        setValues({ name: '', email: '', message: '' })
      } else {
        // no mail service set up on this server, or too many messages just now: each said plainly, never a fake
        // success; everything typed stays in the fields
        setStatus(result.error === 'unavailable' || result.error === 'busy' ? result.error : 'failed')
        console.error('contato: envio falhou', res.status, result.error)
      }
    } catch (err) {
      console.error('contato: envio falhou', err)
      setStatus('failed') // everything typed stays in the fields
    } finally {
      window.clearTimeout(slow)
      setShowSending(false)
    }
  }

  const onChange = (field: Field) => (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setValues((v) => ({ ...v, [field]: ev.target.value }))
    if (status === 'sent' || status === 'failed' || status === 'unavailable' || status === 'busy') setStatus('idle')
  }

  const statusText =
    errorCount > 0 && status === 'idle'
      ? t('contact.errors_count', { count: errorCount })
      : status === 'sending'
        ? showSending
          ? t('contact.sending')
          : ''
        : status === 'sent'
          ? t('contact.sent')
          : status === 'failed'
            ? t('contact.failed')
            : status === 'unavailable'
              ? t('contact.unavailable')
              : status === 'busy'
                ? t('contact.busy')
                : ''

  const fieldProps = (field: Field, prefix: string) => ({
    id: `${prefix}-${field}`,
    name: field,
    value: values[field],
    maxLength: FIELD_MAX[field],
    onChange: onChange(field),
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `${prefix}-${field}-error` : undefined,
  })

  return { values, errors, status, statusText, refs, onSubmit, fieldProps, topic, setTopic }
}
