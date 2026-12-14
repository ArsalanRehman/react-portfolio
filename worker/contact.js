/**
 * Contact form: checks a submission and turns it into an e-mail for the Email Service binding.
 * Kept free of Cloudflare imports so it can be tested with plain Node.
 */

export const LIMITS = {
    name: [2, 100],
    email: [3, 254],
    subject: [2, 150],
    message: [10, 5000]
}

export const MAX_BODY_BYTES = 16 * 1024

const EMAIL_PATTERN = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/

/** One line of text: control characters (line breaks included) become spaces. */
const singleLine = (value) => value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()

/** Running text: keeps line breaks, drops other control characters. */
const multiLine = (value) => value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .trim()

/**
 * @param {unknown} body parsed JSON from the browser
 * @return {{ok: true, spam: boolean, data?: object} | {ok: false, field: string}}
 */
export const validateSubmission = (body) => {
    if(!body || typeof body !== 'object' || Array.isArray(body))
        return { ok: false, field: 'body' }

    // Hidden field that people never see; bots fill it in.
    if(typeof body.website === 'string' && body.website.trim() !== '')
        return { ok: true, spam: true }

    const data = {}
    for(const field of Object.keys(LIMITS)) {
        const raw = body[field]
        if(typeof raw !== 'string')
            return { ok: false, field }

        const value = field === 'message' ? multiLine(raw) : singleLine(raw)
        const [min, max] = LIMITS[field]
        if(value.length < min || value.length > max)
            return { ok: false, field }

        data[field] = value
    }

    if(!EMAIL_PATTERN.test(data.email))
        return { ok: false, field: 'email' }

    return { ok: true, spam: false, data }
}

/**
 * @param {{name: string, email: string, subject: string, message: string}} data checked submission
 * @param {{from: string, to: string}} addresses
 */
export const buildEmail = (data, addresses) => ({
    from: { email: addresses.from, name: 'Portfolio contact form' },
    to: addresses.to,
    replyTo: { email: data.email, name: data.name },
    subject: `Portfolio: ${data.subject}`,
    text: [
        `Name: ${data.name}`,
        `E-mail: ${data.email}`,
        `Topic: ${data.subject}`,
        '',
        data.message,
        '',
        '-- ',
        'Sent from the contact form on arsalanrehman.online. The sender confirmed this e-mail address with a code.',
        'Reply to this e-mail to answer them.'
    ].join('\n')
})

const CODE_TEXT = {
    en: {
        subject: (code) => `Your confirmation code: ${code}`,
        text: (code) => [
            `Your confirmation code is: ${code}`,
            '',
            'Enter it on arsalanrehman.online within 15 minutes to send your message to Arsalan Rehman.',
            '',
            'If you did not use the contact form, ignore this e-mail. Nothing will be sent.'
        ].join('\n')
    },
    tr: {
        subject: (code) => `Onay kodunuz: ${code}`,
        text: (code) => [
            `Onay kodunuz: ${code}`,
            '',
            'Mesajınızı Arsalan Rehman’a göndermek için bu kodu 15 dakika içinde arsalanrehman.online sayfasına girin.',
            '',
            'İletişim formunu siz kullanmadıysanız bu e-postayı dikkate almayın. Hiçbir şey gönderilmeyecek.'
        ].join('\n')
    }
}

/**
 * The code e-mail goes to an address typed by a stranger, so it carries no text from the form:
 * nobody can use it to send their own words to someone else.
 */
export const buildCodeEmail = (to, code, lang, from) => {
    const copy = CODE_TEXT[lang] || CODE_TEXT.en
    return {
        from: { email: from, name: 'Arsalan Rehman' },
        to,
        subject: copy.subject(code),
        text: copy.text(code)
    }
}
