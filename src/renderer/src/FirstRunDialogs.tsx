/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */
import { Crown, LogIn } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function FirstRunSignInDialog({ onSignIn, onSkip }: {
  onSignIn: () => void
  onSkip: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="assistant-modal-backdrop agreement-backdrop">
      <section className="agreement-modal first-run-signin-modal" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <p>{t('about.productName')}</p>
            <h2>{t('account.title')}</h2>
          </div>
          <LogIn size={20} aria-hidden="true" />
        </header>
        <div className="first-run-dialog-body">
          <p>{t('account.introduction')}</p>
          <small>{t('account.skipHint')}</small>
          <small>{t('account.allowanceNote')}</small>
        </div>
        <div className="agreement-actions">
          <button className="secondary-action" type="button" onClick={onSkip}>{t('account.skipSignIn')}</button>
          <button className="primary-action" type="button" onClick={onSignIn}>{t('account.signIn')}</button>
        </div>
      </section>
    </div>
  )
}

export function GoldThemeOfferDialog({ onAccept, onDecline }: {
  onAccept: () => void
  onDecline: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="assistant-modal-backdrop agreement-backdrop">
      <section className="agreement-modal first-run-signin-modal" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <p>{t('about.productName')}</p>
            <h2>{t('account.goldOfferTitle')}</h2>
          </div>
          <Crown size={20} aria-hidden="true" />
        </header>
        <div className="first-run-dialog-body">
          <p>{t('account.goldOfferBody')}</p>
          <small>{t('account.allowanceNote')}</small>
        </div>
        <div className="agreement-actions">
          <button className="secondary-action" type="button" onClick={onDecline}>{t('account.notNow')}</button>
          <button className="primary-action" type="button" onClick={onAccept}>{t('account.switchGold')}</button>
        </div>
      </section>
    </div>
  )
}
