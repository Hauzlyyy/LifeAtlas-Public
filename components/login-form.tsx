'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { labels, translate, type Word } from '@/lib/i18n';
import type { Language } from '@/lib/model';
import { reportSessionChange } from '@/lib/session-events';
import { Brand, PhotoCredit } from './brand';
import { Button } from './ui';

type PasswordLink = { token: string; type: 'invite' | 'recovery' };
const errors: Word[] = ['credentials', 'invalid', 'storage', 'configuration', 'inviteRequired', 'passwordRules', 'linkExpired', 'forbidden'];

export function LoginForm({ link, expired = false, updated = false, recovery = false, denied = false }: {
  link?: PasswordLink; expired?: boolean; updated?: boolean; recovery?: boolean; denied?: boolean;
}) {
  const router = useRouter();
  const [language, setLanguage] = useState<Language>('id');
  const [recovering, setRecovering] = useState(recovery);
  const [error, setError] = useState<Word>();
  const [success, setSuccess] = useState<Word>();
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const t = translate(language);
  const invalidLink = expired || error === 'linkExpired';
  const heading = invalidLink ? 'expiredTitle' : link?.type === 'invite' ? 'acceptInvite' : link ? 'resetPassword' : recovering ? 'forgotPassword' : 'signIn';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    if (link) {
      const validation = password !== form.get('confirmation') ? 'passwordMismatch' :
        new TextEncoder().encode(password).length > 72 ? 'passwordRules' : undefined;
      if (validation) { setError(validation); return; }
    }
    const route = link ? '/api/auth/password' : recovering ? '/api/auth/recover' : '/api/auth';
    const body = link ? { ...link, password } : recovering ? { email: form.get('email') } : { email: form.get('email'), password };
    setBusy(true);
    setError(undefined);
    setSuccess(undefined);
    try {
      const result = await fetch(route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!result.ok) {
        const { error: code } = await result.json();
        setError(errors.includes(code) ? code : 'storage');
      } else if (recovering) {
        setSuccess('recoverySent');
      } else if (link) {
        router.replace('/login?password=updated');
      } else {
        reportSessionChange();
        window.location.replace('/atlas');
      }
    } catch { setError('storage'); }
    finally { setBusy(false); }
  }

  return <main className="access-screen" lang={language === 'zh' ? 'zh-Hans' : language}>
    <aside className="access-image" aria-label="Gunung Bromo">
      <Image src="/bromo.webp" alt="" fill preload sizes="(max-width: 780px) 100vw, 58vw" />
      <div className="access-image-caption"><p>Mapping My Dreams,<br /><em>Creating My Future.</em></p><PhotoCredit /></div>
    </aside>
    <section className="access-panel">
      <div className="access-header"><Brand />
        <select aria-label={t('language')} value={language} onChange={event => setLanguage(event.target.value as Language)}>
          {(Object.keys(labels) as Language[]).map(value => <option key={value} value={value}>{labels[value]}</option>)}
        </select>
      </div>
      <div className="access-content">
        <p className="eyebrow"><LockKeyhole size={14} /> {t('workspace')}</p>
        <h1>{t(heading)}</h1>
        {invalidLink ? <>
          <p role="alert">{t(link?.type === 'invite' ? 'expiredInvite' : 'linkExpired')}</p>
          {link?.type !== 'invite' && <Link replace className="button button-primary" href="/login?recover=1">
            {t('requestNewLink')} <ArrowRight size={16} />
          </Link>}
        </> : <p>{t(link ? 'passwordRules' : recovering ? 'recoveryHint' : 'loginPrivate')}</p>}
        {denied && !recovering && <p role="alert" className="error-text">{t('inviteRequired')}</p>}
        {updated && !recovering && <p role="status" className="auth-message">{t('passwordUpdated')}</p>}
        {!invalidLink && <form className="form-stack" onSubmit={submit}>
          {!link && <label>{t('email')}<input type="email" name="email" maxLength={254} autoComplete="username" required /></label>}
          {!recovering && <div className="access-password-group"><label htmlFor="access-password">{t('password')}</label><span className="access-password">
            <input id="access-password" type={showPassword ? 'text' : 'password'} name="password" autoComplete={link ? 'new-password' : 'current-password'}
              minLength={link ? 12 : 1} maxLength={link ? 72 : 256} required />
            <Button type="button" variant="icon" aria-pressed={showPassword} aria-label={t(showPassword ? 'passwordHide' : 'passwordShow')}
              onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</Button>
          </span></div>}
          {link && <label>{t('confirm')} · {t('password')}<input type={showPassword ? 'text' : 'password'} name="confirmation" autoComplete="new-password" minLength={12} maxLength={72} required /></label>}
          {error && <p role="alert" className="error-text">{t(error)}</p>}
          {success && <p role="status" className="auth-message">{t(success)}</p>}
          <Button type="submit" disabled={busy}>{t(busy ? 'loading' : link ? 'save' : recovering ? 'sendRecovery' : 'signIn')}<ArrowRight size={16} /></Button>
        </form>}
        {link || expired ? <Link replace className="text-link access-toggle" href="/login">{t('signIn')}</Link> :
          <button type="button" className="text-link access-toggle" disabled={busy} onClick={() => {
            setRecovering(value => !value); setError(undefined); setSuccess(undefined); setShowPassword(false);
          }}>{t(recovering ? 'signIn' : 'forgotPassword')}</button>}
      </div>
    </section>
  </main>;
}
