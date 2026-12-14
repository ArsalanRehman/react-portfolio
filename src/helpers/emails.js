const _status = {
    didInit: false,
    config: null
}

const _post = async (url, body) => {
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        })
        let data = {}
        try {
            data = await response.json()
        } catch (error) {
            data = {}
        }
        return { ok: response.ok && data.ok === true, status: response.status, error: data.error || null, ...data }
    } catch (error) {
        return { ok: false, status: 0, error: 'network' }
    }
}

export const useEmails = () => {
    /**
     * @param {{endpoint: string, turnstileSiteKey?: string}} config
     */
    const init = (config) => {
        _status.config = config
        _status.didInit = Boolean(config && config.endpoint)
    }

    /**
     * @return {boolean}
     */
    const isInitialized = () => {
        return _status.didInit
    }

    /**
     * @return {string|null} public Turnstile site key, when the form uses Turnstile
     */
    const getTurnstileSiteKey = () => {
        return (_status.config && _status.config.turnstileSiteKey) || null
    }

    /**
     * Step 1: the Worker e-mails a confirmation code to fields.email and returns a signed token.
     * @param {{name: string, email: string, subject: string, message: string, website: string}} fields
     * @param {string} lang
     * @param {string|null} turnstileToken
     * @return {Promise<{ok: boolean, status: number, error: string|null, token?: string}>}
     */
    const requestCode = async (fields, lang, turnstileToken) => {
        if(!isInitialized())
            return { ok: false, status: 0, error: 'not_configured' }

        return _post(`${_status.config.endpoint}/start`, { ...fields, lang, turnstileToken })
    }

    /**
     * Step 2: with the right code, the Worker delivers the message.
     * @param {string} token
     * @param {string} code
     * @return {Promise<{ok: boolean, status: number, error: string|null}>}
     */
    const confirmCode = async (token, code) => {
        if(!isInitialized())
            return { ok: false, status: 0, error: 'not_configured' }

        return _post(`${_status.config.endpoint}/confirm`, { token, code })
    }

    return {
        init,
        isInitialized,
        getTurnstileSiteKey,
        requestCode,
        confirmCode
    }
}
