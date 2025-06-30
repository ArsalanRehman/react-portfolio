import './Preloader.scss'
import React, { useEffect, useState, useRef } from 'react'
import { useUtils } from '/src/helpers/utils.js'
import { useScheduler } from '/src/helpers/scheduler.js'

const Status = {
  ANIMATING: 'animating',
  SHOWN: 'shown',
  HIDING: 'hiding',
  HIDDEN: 'hidden',
}

const SCHEDULER_TAG = 'fs-loader'

// enforce minimum 1.5s and maximum 4s on-screen
const MIN_DURATION = 1500 // ms
const MAX_DURATION = 3000 // ms

function Preloader({ children }) {
  const utils = useUtils()
  const scheduler = useScheduler()
  const startTimeRef = useRef(0)

  const [visible, setVisible] = useState(false)
  const [didLoadSvg, setDidLoadSvg] = useState(false)
  const [didLoadLogo, setDidLoadLogo] = useState(false)
  const [settings, setSettings] = useState(null)
  const [spinnerClass, setSpinnerClass] = useState('spinner-hidden')
  const [contentInfoClass, setContentInfoClass] = useState(
    'loader-content-info-hidden'
  )
  const [status, setStatus] = useState(Status.ANIMATING)

  const title = settings?.preloader.title || ''
  const subtitle = settings?.preloader.subtitle || ''

  // fetch settings.json on mount
  useEffect(() => {
    const path = utils.resolvePath('/data/settings.json')
    fetch(path)
      .then((r) => r.json())
      .then((json) => setSettings(json))
      .catch(() => _skip())
  }, [])

  // when settings, SVG, or logo load status changes
  useEffect(() => {
    if (!settings) return

    const enabled = settings.preloader.enabled
    setVisible(enabled)

    if (!enabled) {
      _skip()
      return
    }

    // once both images are loaded, start the animation
    if (didLoadSvg && didLoadLogo) {
      _tweenIn()
    }
  }, [settings, didLoadSvg, didLoadLogo])

  // clean up on unmount
  useEffect(() => {
    return () => {
      scheduler.clearAllWithTag(SCHEDULER_TAG)
    }
  }, [])

  const _tweenIn = () => {
    scheduler.clearAllWithTag(SCHEDULER_TAG)
    setVisible(true)
    startTimeRef.current = Date.now()

    // fade in spinner
    scheduler.schedule(() => setSpinnerClass(''), 100, SCHEDULER_TAG)
    // fade in logo/title block
    scheduler.schedule(() => setContentInfoClass(''), 500, SCHEDULER_TAG)
    // mark as shown
    scheduler.schedule(
      () => {
        setStatus(Status.SHOWN)
        utils.addClassToBody('body-with-image')
      },
      900,
      SCHEDULER_TAG
    )

    // start polling immediately
    scheduler.schedule(
      () => {
        _checkCompletion()
      },
      0,
      SCHEDULER_TAG
    )

    // hard hide after MAX_DURATION
    scheduler.schedule(
      () => {
        _hide()
      },
      MAX_DURATION,
      SCHEDULER_TAG
    )
  }

  const _checkCompletion = () => {
    scheduler.interval(
      () => {
        const elapsed = Date.now() - startTimeRef.current

        // only hide if both loaded and at least MIN_DURATION has passed
        if (utils.didLoadAllImages() && elapsed >= MIN_DURATION) {
          _hide()
        }
        // else, wait for next interval or for the hard MAX_DURATION
      },
      200,
      SCHEDULER_TAG
    )
  }

  const _hide = () => {
    scheduler.clearAllWithTag(SCHEDULER_TAG)
    setStatus(Status.HIDING)
    scheduler.schedule(
      () => {
        setStatus(Status.HIDDEN)
        setVisible(false)
      },
      400,
      SCHEDULER_TAG
    )
  }

  const _skip = () => {
    utils.addClassToBody('body-with-image')
    scheduler.clearAllWithTag(SCHEDULER_TAG)
    setStatus(Status.HIDDEN)
    setVisible(false)
  }

  return (
    <>
      {visible && (
        <div
          className={`loader loader-${
            status === Status.ANIMATING || status === Status.SHOWN
              ? 'visible'
              : 'hidden'
          }`}
        >
          <div className='loader-content text-white'>
            <img
              src={utils.resolvePath(`/images/svg/pacman.svg`)}
              onLoad={() => setDidLoadSvg(true)}
              className={`spinner ${spinnerClass}`}
              alt='loader'
            />

            <div className={`loader-content-info ${contentInfoClass}`}>
              <div className='title-wrapper'>
                <img
                  src={utils.resolvePath(`/images/svg/logo.svg`)}
                  onLoad={() => setDidLoadLogo(true)}
                  className='logo me-3'
                  alt='logo'
                />
                <h5 dangerouslySetInnerHTML={{ __html: title }} />
              </div>

              <p
                className='opacity-50 text-4 text-center'
                dangerouslySetInnerHTML={{ __html: subtitle }}
              />
            </div>
          </div>
        </div>
      )}

      {status !== Status.ANIMATING && children}
    </>
  )
}

export default Preloader
