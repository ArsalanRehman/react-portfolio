/**
 * Cloudflare Worker for arsalanrehman.online.
 * Static files are served by Workers Static Assets; only /api/* reaches this code (see wrangler.jsonc).
 *
 * Contact form in two steps, so a message only arrives from an address its sender can read:
 *   POST /api/contact/start    form fields (+ Turnstile token) -> e-mails a 6-digit code, returns a signed token
 *   POST /api/contact/confirm  { token, code }                  -> e-mails the message to the site owner
 */
import { MAX_BODY_BYTES, buildCodeEmail, buildEmail, validateSubmission } from './contact.js'
import { generateCode, hasUsableSecret, issueToken, peekTokenId, redeemToken } from './verification.js'

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

const json = (status, body) => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
})

/** Same-origin JSON POST only; returns the parsed body or an error response. */
const readJson = async (request) => {
    if(request.method !== 'POST')
        return { error: json(405, { ok: false, error: 'method_not_allowed' }) }

    // Other sites are refused, and their JSON requests need a CORS preflight this Worker never approves.
    const origin = request.headers.get('origin')
    if(origin && origin !== new URL(request.url).origin)
        return { error: json(403, { ok: false, error: 'forbidden' }) }

    if(!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json'))
        return { error: json(415, { ok: false, error: 'unsupported_media_type' }) }

    const text = await request.text()
    if(new TextEncoder().encode(text).length > MAX_BODY_BYTES)
        return { error: json(413, { ok: false, error: 'too_large' }) }

    try {
        return { body: JSON.parse(text) }
    }
    catch {
        return { error: json(400, { ok: false, error: 'invalid', field: 'body' }) }
    }
}

const allowed = async (limiter, key) => {
    if(!limiter)
        return true
    const { success } = await limiter.limit({ key })
    return success
}

const passesTurnstile = async (env, token, ip) => {
    if(!env.TURNSTILE_SECRET)
        return true
    if(typeof token !== 'string' || token === '' || token.length > 2048)
        return false

    try {
        const response = await fetch(TURNSTILE_VERIFY_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip })
        })
        const outcome = await response.json()
        return outcome.success === true
    }
    catch {
        return false
    }
}

const sendOrFail = async (binding, message, label) => {
    try {
        await binding.send(message)
        return true
    }
    catch (error) {
        // Log the error code only, never addresses or message text.
        console.error(`contact form: ${label} failed`, error && error.code ? error.code : 'unknown')
        return false
    }
}

const handleStart = async (request, env) => {
    const read = await readJson(request)
    if(read.error)
        return read.error

    if(!hasUsableSecret(env.CONTACT_SECRET)) {
        console.error('contact form: CONTACT_SECRET is missing or shorter than 32 characters')
        return json(503, { ok: false, error: 'not_configured' })
    }

    const ip = request.headers.get('cf-connecting-ip') || 'unknown'
    if(!await allowed(env.CONTACT_LIMIT, `start:${ip}`))
        return json(429, { ok: false, error: 'too_many_requests' })

    const result = validateSubmission(read.body)
    if(!result.ok)
        return json(400, { ok: false, error: 'invalid', field: result.field })

    if(!await passesTurnstile(env, read.body && read.body.turnstileToken, ip))
        return json(403, { ok: false, error: 'challenge_failed' })

    // Bots that fill the hidden field get a token that can never be confirmed.
    const code = generateCode()
    const { token } = await issueToken(env.CONTACT_SECRET, result.spam ? { spam: true } : result.data, code, Date.now())
    if(result.spam)
        return json(200, { ok: true, token })

    const lang = read.body.lang === 'tr' ? 'tr' : 'en'
    if(!await sendOrFail(env.CODE_EMAIL, buildCodeEmail(result.data.email, code, lang, env.CONTACT_FROM), 'code e-mail'))
        return json(502, { ok: false, error: 'send_failed' })

    return json(200, { ok: true, token })
}

const handleConfirm = async (request, env) => {
    const read = await readJson(request)
    if(read.error)
        return read.error

    if(!hasUsableSecret(env.CONTACT_SECRET))
        return json(503, { ok: false, error: 'not_configured' })

    const { token, code } = read.body || {}
    const ip = request.headers.get('cf-connecting-ip') || 'unknown'
    const id = peekTokenId(token)
    if(!await allowed(env.CONFIRM_LIMIT, `confirm:${ip}`) || (id && !await allowed(env.CONFIRM_LIMIT, `token:${id}`)))
        return json(429, { ok: false, error: 'too_many_requests' })

    const redeemed = await redeemToken(env.CONTACT_SECRET, token, typeof code === 'string' ? code.trim() : code, Date.now())
    if(!redeemed.ok)
        return json(400, { ok: false, error: redeemed.reason })
    if(redeemed.data.spam)
        return json(400, { ok: false, error: 'wrong_code' })

    if(!await sendOrFail(env.CONTACT_EMAIL, buildEmail(redeemed.data, { from: env.CONTACT_FROM, to: env.CONTACT_TO }), 'message e-mail'))
        return json(502, { ok: false, error: 'send_failed' })

    return json(200, { ok: true })
}

export default {
    async fetch(request, env) {
        const { pathname } = new URL(request.url)
        if(pathname === '/api/contact/start')
            return handleStart(request, env)
        if(pathname === '/api/contact/confirm')
            return handleConfirm(request, env)

        return json(404, { ok: false, error: 'not_found' })
    }
}
