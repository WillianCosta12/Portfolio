// As regras do formulário de contato, iguais no navegador (components/site/hooks.ts) e no servidor
// (app/api/contact/route.ts): o servidor confere tudo de novo, porque um pedido pode não vir do formulário.

export type Field = 'name' | 'email' | 'message'

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The longest each field may be: enough for any real message, too short to be abused as a relay. */
export const FIELD_MAX: Record<Field, number> = { name: 120, email: 254, message: 4000 }
/** The subject chosen in the form ("Tenho um projeto" / "Tenho uma vaga", in either language). */
export const TOPIC_MAX = 60

/**
 * The name of the field people never see: only a bot fills it in (see the form in chapters.tsx).
 * A name with no meaning on purpose: browsers and password managers autofill fields called "website",
 * "url", "phone" and the like, and a person whose browser did that would be taken for a bot.
 */
export const TRAP_FIELD = 'c_ref_x7'

/** Where the form posts. */
export const CONTACT_ENDPOINT = '/api/contact'

/** What the form sends to the server. */
export type ContactPayload = { name: string; email: string; message: string; topic: string; [TRAP_FIELD]?: string }

/**
 * What the server answers. 'unavailable': no mail service set up here (no key), said plainly, never a fake success.
 */
export type ContactResult = { ok: true } | { ok: false; error: 'invalid' | 'unavailable' | 'failed' | 'busy' }
