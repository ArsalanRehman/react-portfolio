/**
 * Cloudflare Worker for arsalanrehman.online.
 * Static files are served by Workers Static Assets; only /api/* reaches this code (see wrangler.jsonc).
 */
import { MAX_BODY_BYTES, buildEmail, validateSubmission } from './contact.js'

const json = (status, body) => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
})

const handleContact = async (request, env) => {
    if(request.method !== 'POST')
        return json(405, { ok: false, error: 'method_not_allowed' })

    // Only the site itself may post: other origins are refused, and JSON requests from them
    // need a CORS preflight that this Worker never approves.
    const origin = request.headers.get('origin')
    if(origin && origin !== new URL(request.url).origin)
        return json(403, { ok: false, error: 'forbidden' })

    if(!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json'))
        return json(415, { ok: false, error: 'unsupported_media_type' })

    const ip = request.headers.get('cf-connecting-ip') || 'unknown'
    if(env.CONTACT_LIMIT) {
        const { success } = await env.CONTACT_LIMIT.limit({ key: `contact:${ip}` })
        if(!success)
            return json(429, { ok: false, error: 'too_many_requests' })
    }

    const text = await request.text()
    if(new TextEncoder().encode(text).length > MAX_BODY_BYTES)
        return json(413, { ok: false, error: 'too_large' })

    let body
    try {
        body = JSON.parse(text)
    }
    catch {
        return json(400, { ok: false, error: 'invalid', field: 'body' })
    }

    const result = validateSubmission(body)
    if(!result.ok)
        return json(400, { ok: false, error: 'invalid', field: result.field })

    // Answer bots as if it worked, so they do not retry.
    if(result.spam)
        return json(200, { ok: true })

    try {
        await env.CONTACT_EMAIL.send(buildEmail(result.data, { from: env.CONTACT_FROM, to: env.CONTACT_TO }))
    }
    catch (error) {
        // Log the error code only, never the visitor's message.
        console.error('contact form: send failed', error && error.code ? error.code : 'unknown')
        return json(502, { ok: false, error: 'send_failed' })
    }

    return json(200, { ok: true })
}

export default {
    async fetch(request, env) {
        const { pathname } = new URL(request.url)
        if(pathname === '/api/contact')
            return handleContact(request, env)

        return json(404, { ok: false, error: 'not_found' })
    }
}
