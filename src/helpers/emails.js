const _status = {
    didInit: false,
    config: null
}

export const useEmails = () => {
    /**
     * @param {{endpoint: string}} config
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
     * Sends the contact form to the site's own Worker (worker/index.js), which e-mails it.
     * @param {string} fromName
     * @param {string} fromEmail
     * @param {string} customSubject
     * @param {string} message
     * @param {string} website hidden field, empty for people
     * @return {Promise<boolean>}
     */
    const sendContactEmail = async (fromName, fromEmail, customSubject, message, website) => {
        if(!isInitialized())
            return false

        try {
            const response = await fetch(_status.config.endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: fromName,
                    email: fromEmail,
                    subject: customSubject,
                    message: message,
                    website: website || ''
                })
            })
            return response.ok
        } catch (error) {
            return false
        }
    }

    return {
        init,
        isInitialized,
        sendContactEmail
    }
}
