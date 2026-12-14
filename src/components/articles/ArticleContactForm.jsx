import React, {useEffect, useState} from 'react'
import Article from "/src/components/wrappers/Article.jsx"
import {useParser} from "/src/helpers/parser.js"
import {Col} from "react-bootstrap"
import FormInput from "/src/components/forms/FormInput.jsx"
import {useLanguage} from "/src/providers/LanguageProvider.jsx"
import FormTextArea from "/src/components/forms/FormTextArea.jsx"
import Form from "/src/components/forms/Form.jsx"
import {useEmails} from "/src/helpers/emails.js"
import StatusMessage from "/src/components/generic/StatusMessage.jsx"
import {useTheme} from "/src/providers/ThemeProvider.jsx"
import {useFeedbacks} from "/src/providers/FeedbacksProvider.jsx"

function ArticleContactForm({ data }) {
    const parser = useParser()
    const emails = useEmails()
    const {showActivitySpinner, hideActivitySpinner, displayNotification} = useFeedbacks()
    const {getString} = useLanguage()
    const {getSelectedTheme} = useTheme()

    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [subject, setSubject] = useState('')
    const [message, setMessage] = useState('')
    const [website, setWebsite] = useState('')
    const [didSubmitMessage, setDidSubmitMessage] = useState(false)

    const parsedData = parser.parseArticleData(data)

    useEffect(() => {
        _resetForm()
    }, [getSelectedTheme()])

    const _resetForm = () => {
        const form = document.getElementById('contact-form')
        if(form) {
            form.reset()
        }
        setName('')
        setEmail('')
        setSubject('')
        setMessage('')
        setWebsite('')
    }

    const _onSubmitButton = (e) => {
        e.preventDefault()
        showActivitySpinner('submitting')


        setTimeout(async () => {
            await _submitMessage()
        }, 300)
    }

    const _submitMessage = async () => {
        if(!emails.isInitialized()) {
            hideActivitySpinner('submitting')
            _onSubmitError()
            return
        }

        window.scrollTo({top: 260, behavior: 'instant'})

        const success = await emails.sendContactEmail(name, email, subject, message, website)
        if(success) {
            _onSubmitSuccess()
        }
        else {
            _onSubmitError()
        }
    }

    const _onSubmitSuccess = () => {
        hideActivitySpinner('submitting')
        setDidSubmitMessage(true)
    }

    const _onSubmitError = () => {
        hideActivitySpinner('submitting')
        displayNotification('error', getString('uhOh'), getString('message_sent_error'))
    }

    return(
        <Article className={`article-contact-form pb-2`} title={ parsedData.title }>
            {!didSubmitMessage && (
                <Form id={`contact-form`}
                      submitIcon={`fa-solid fa-envelope`}
                      submitLabel={getString('send_message')}
                      onSubmit={_onSubmitButton}>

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

                    {/* Hidden from people; bots that fill it in are ignored by the Worker. */}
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

            {didSubmitMessage && (
                <StatusMessage title={getString('yay')}
                               faIcon={`fa-solid fa-check`}
                               type={`success`}
                               message={getString('message_sent_success')}/>
            )}
        </Article>
    )
}

export default ArticleContactForm