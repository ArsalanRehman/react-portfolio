import React, {useEffect, useRef, useState} from 'react'
import Article from "/src/components/wrappers/Article.jsx"
import {useParser} from "/src/helpers/parser.js"
import {Col} from "react-bootstrap"
import FormInput from "/src/components/forms/FormInput.jsx"
import {useLanguage} from "/src/providers/LanguageProvider.jsx"
import FormTextArea from "/src/components/forms/FormTextArea.jsx"
import Form from "/src/components/forms/Form.jsx"
import {useEmails} from "/src/helpers/emails.js"
import StatusMessage from "/src/components/generic/StatusMessage.jsx"
import {useFeedbacks} from "/src/providers/FeedbacksProvider.jsx"

const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

/** Loads Cloudflare Turnstile once, only on pages that show the form. */
const _loadTurnstile = () => {
    if(window.turnstile)
        return Promise.resolve(window.turnstile)
    if(!window.__turnstileLoading) {
        window.__turnstileLoading = new Promise((resolve, reject) => {
            const script = document.createElement('script')
            script.src = TURNSTILE_SCRIPT
            script.async = true
            script.onload = () => resolve(window.turnstile)
            script.onerror = reject
            document.head.appendChild(script)
        })
    }
    return window.__turnstileLoading
}

function ArticleContactForm({ data }) {
    const parser = useParser()
    const emails = useEmails()
    const {showActivitySpinner, hideActivitySpinner, displayNotification} = useFeedbacks()
    const {getString, selectedLanguageId} = useLanguage()

    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [subject, setSubject] = useState('')
    const [message, setMessage] = useState('')
    const [website, setWebsite] = useState('')

    // 'form' -> 'code' (code e-mailed, waiting for it) -> 'sent'
    const [step, setStep] = useState('form')
    const [token, setToken] = useState(null)
    const [code, setCode] = useState('')

    const turnstileSiteKey = emails.getTurnstileSiteKey()
    const turnstileContainer = useRef(null)
    const turnstileWidget = useRef(null)
    const [turnstileToken, setTurnstileToken] = useState(null)

    const parsedData = parser.parseArticleData(data)

    useEffect(() => {
        if(!turnstileSiteKey || step !== 'form' || !turnstileContainer.current)
            return

        let cancelled = false
        _loadTurnstile().then(turnstile => {
            if(cancelled || !turnstile || !turnstileContainer.current)
                return
            turnstileWidget.current = turnstile.render(turnstileContainer.current, {
                sitekey: turnstileSiteKey,
                theme: 'auto',
                language: selectedLanguageId || 'auto',
                callback: (value) => setTurnstileToken(value),
                'expired-callback': () => setTurnstileToken(null),
                'error-callback': () => setTurnstileToken(null)
            })
        }).catch(() => {})

        return () => {
            cancelled = true
            if(window.turnstile && turnstileWidget.current) {
                window.turnstile.remove(turnstileWidget.current)
                turnstileWidget.current = null
            }
            setTurnstileToken(null)
        }
    }, [turnstileSiteKey, step, selectedLanguageId])

    const _resetTurnstile = () => {
        setTurnstileToken(null)
        if(window.turnstile && turnstileWidget.current)
            window.turnstile.reset(turnstileWidget.current)
    }

    const _errorText = (error) => {
        switch(error) {
            case 'too_many_requests': return getString('too_many_attempts')
            case 'wrong_code': return getString('code_invalid')
            case 'expired': return getString('code_expired')
            case 'challenge_failed': return getString('challenge_required')
            default: return getString('message_sent_error')
        }
    }

    const _showError = (error) => {
        displayNotification('error', getString('uhOh'), _errorText(error))
    }

    const _onRequestCode = (e) => {
        e.preventDefault()
        if(turnstileSiteKey && !turnstileToken) {
            _showError('challenge_failed')
            return
        }

        showActivitySpinner('submitting')
        setTimeout(async () => {
            const result = await emails.requestCode(
                {name, email, subject, message, website},
                selectedLanguageId,
                turnstileToken
            )
            hideActivitySpinner('submitting')
            _resetTurnstile()

            if(!result.ok || !result.token) {
                _showError(result.error)
                return
            }
            setToken(result.token)
            setCode('')
            setStep('code')
        }, 300)
    }

    const _onConfirmCode = (e) => {
        e.preventDefault()
        showActivitySpinner('submitting')
        setTimeout(async () => {
            const result = await emails.confirmCode(token, code.trim())
            hideActivitySpinner('submitting')

            if(!result.ok) {
                _showError(result.error)
                if(result.error === 'expired' || result.error === 'invalid') {
                    setToken(null)
                    setStep('form')
                }
                return
            }
            setToken(null)
            setStep('sent')
        }, 300)
    }

    const _onEditMessage = () => {
        setToken(null)
        setCode('')
        setStep('form')
    }

    return(
        <Article className={`article-contact-form pb-2`} title={ parsedData.title }>
            {step === 'form' && (
                <Form id={`contact-form`}
                      submitIcon={`fa-solid fa-envelope`}
                      submitLabel={getString('send_code')}
                      onSubmit={_onRequestCode}>

                    <Col className={`col-12 col-xl-6`}>
                        <FormInput id={`name`}
                                   type={`text`}
                                   value={name}
                                   valueSetter={setName}
                                   faIcon={`fa-solid fa-signature`}
                                   placeholder={getString('name')}
                                   maxLength={100}
                                   autoComplete={`name`}
                                   required={true}/>

                        <FormInput id={`email`}
                                   type={`email`}
                                   value={email}
                                   valueSetter={setEmail}
                                   faIcon={`fa-solid fa-envelope`}
                                   placeholder={getString('email')}
                                   maxLength={254}
                                   autoComplete={`email`}
                                   required={true}/>

                        <FormInput id={`subject`}
                                   type={`text`}
                                   value={subject}
                                   valueSetter={setSubject}
                                   faIcon={`fa-solid fa-pen-to-square`}
                                   placeholder={getString('subject')}
                                   maxLength={150}
                                   required={true}/>
                    </Col>

                    <Col className={`col-12 col-xl-6 d-flex`}>
                        <FormTextArea   id={`message`}
                                        value={message}
                                        valueSetter={setMessage}
                                        placeholder={getString('message')}
                                        maxLength={5000}
                                        required={true}/>
                    </Col>

                    <Col className={`col-12 text-center text-3 opacity-75 mb-2`}>
                        {getString('code_notice')}
                    </Col>

                    {turnstileSiteKey && (
                        <Col className={`col-12 d-flex justify-content-center mb-2`}>
                            <div ref={turnstileContainer}/>
                        </Col>
                    )}

                    {/* Hidden from people; bots that fill it in never get a usable code. */}
                    <input type={`text`}
                           name={`website`}
                           value={website}
                           onChange={(e) => setWebsite(e.target.value)}
                           tabIndex={-1}
                           autoComplete={`off`}
                           aria-hidden={true}
                           style={{position: 'absolute', left: '-10000px', width: '1px', height: '1px', opacity: 0}}/>
                </Form>
            )}

            {step === 'code' && (
                <Form id={`contact-code-form`}
                      submitIcon={`fa-solid fa-check`}
                      submitLabel={getString('confirm_and_send')}
                      onSubmit={_onConfirmCode}>

                    <Col className={`col-12 text-center mb-3`}>
                        <p className={`mb-0`}>{getString('code_sent').replace('{x}', email)}</p>
                    </Col>

                    <Col className={`col-12 col-md-6 offset-md-3`}>
                        <FormInput id={`code`}
                                   type={`text`}
                                   value={code}
                                   valueSetter={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                                   faIcon={`fa-solid fa-key`}
                                   placeholder={getString('confirmation_code')}
                                   maxLength={6}
                                   autoComplete={`one-time-code`}
                                   inputMode={`numeric`}
                                   pattern={`\\d{6}`}
                                   required={true}/>
                    </Col>

                    <Col className={`col-12 text-center mb-2`}>
                        <button type={`button`} className={`btn btn-link text-3`} onClick={_onEditMessage}>
                            {getString('edit_message')}
                        </button>
                    </Col>
                </Form>
            )}

            {step === 'sent' && (
                <StatusMessage title={getString('yay')}
                               faIcon={`fa-solid fa-check`}
                               type={`success`}
                               message={getString('message_sent_success')}/>
            )}
        </Article>
    )
}

export default ArticleContactForm
