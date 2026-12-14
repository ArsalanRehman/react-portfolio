/**
 * Confirmation codes without storage.
 *
 * Step 1 gives the browser a signed token that holds the checked message, an expiry and a keyed
 * hash of a 6-digit code; the code itself goes only to the visitor's e-mail address.
 * Step 2 accepts the token back with the code. The token cannot be changed without breaking the
 * signature, and the code cannot be guessed from it because the hash needs CONTACT_SECRET.
 */

export const CODE_TTL_MS = 15 * 60 * 1000
export const MIN_SECRET_LENGTH = 32

const enc = new TextEncoder()
const dec = new TextDecoder()

const toB64url = (bytes) => {
    let binary = ''
    for(const byte of bytes)
        binary += String.fromCharCode(byte)
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const fromB64url = (text) => {
    if(!/^[A-Za-z0-9_-]*$/.test(text))
        throw new Error('bad base64url')
    const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
    return Uint8Array.from(atob(padded), c => c.charCodeAt(0))
}

const importKey = (secret) => crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
)

const hmac = async (key, text) => toB64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text))))

const sameText = (a, b) => {
    if(typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length)
        return false
    let diff = 0
    for(let i = 0; i < a.length; i++)
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
    return diff === 0
}

/** Uniform 6-digit code from the platform's secure random source. */
export const generateCode = () => {
    const limit = 4294967296 - (4294967296 % 1000000)
    const buffer = new Uint32Array(1)
    do {
        crypto.getRandomValues(buffer)
    } while(buffer[0] >= limit)
    return String(buffer[0] % 1000000).padStart(6, '0')
}

export const hasUsableSecret = (secret) => typeof secret === 'string' && secret.length >= MIN_SECRET_LENGTH

/**
 * @param {string} secret CONTACT_SECRET
 * @param {object} data checked submission
 * @param {string} code
 * @param {number} now milliseconds
 * @return {Promise<{token: string, id: string}>}
 */
export const issueToken = async (secret, data, code, now) => {
    const key = await importKey(secret)
    const id = toB64url(crypto.getRandomValues(new Uint8Array(16)))
    const payload = {
        v: 1,
        id,
        exp: now + CODE_TTL_MS,
        d: data,
        ch: await hmac(key, `code:${id}:${code}`)
    }
    const body = toB64url(enc.encode(JSON.stringify(payload)))
    return { token: `${body}.${await hmac(key, `token:${body}`)}`, id }
}

/** Reads the id without trusting anything else, for rate limiting before the full check. */
export const peekTokenId = (token) => {
    try {
        const payload = JSON.parse(dec.decode(fromB64url(String(token).split('.')[0])))
        return typeof payload.id === 'string' ? payload.id.slice(0, 64) : null
    }
    catch {
        return null
    }
}

/**
 * @return {Promise<{ok: true, data: object} | {ok: false, reason: 'invalid'|'expired'|'wrong_code'}>}
 */
export const redeemToken = async (secret, token, code, now) => {
    if(typeof token !== 'string' || token.length > 32768 || typeof code !== 'string' || !/^\d{6}$/.test(code))
        return { ok: false, reason: typeof code === 'string' && !/^\d{6}$/.test(code) ? 'wrong_code' : 'invalid' }

    const parts = token.split('.')
    if(parts.length !== 2)
        return { ok: false, reason: 'invalid' }

    const key = await importKey(secret)
    let signature
    try {
        signature = fromB64url(parts[1])
    }
    catch {
        return { ok: false, reason: 'invalid' }
    }
    const valid = await crypto.subtle.verify('HMAC', key, signature, enc.encode(`token:${parts[0]}`))
    if(!valid)
        return { ok: false, reason: 'invalid' }

    let payload
    try {
        payload = JSON.parse(dec.decode(fromB64url(parts[0])))
    }
    catch {
        return { ok: false, reason: 'invalid' }
    }
    if(payload.v !== 1 || typeof payload.exp !== 'number' || !payload.d)
        return { ok: false, reason: 'invalid' }
    if(now > payload.exp)
        return { ok: false, reason: 'expired' }
    if(!sameText(await hmac(key, `code:${payload.id}:${code}`), payload.ch))
        return { ok: false, reason: 'wrong_code' }

    return { ok: true, data: payload.d }
}
