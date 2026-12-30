'use client';

import { useState, type FormEvent } from 'react';
import { Dialog } from 'radix-ui';
import { LockKeyhole } from 'lucide-react';
import type { Translate, Word } from '@/lib/i18n';
import { jsonRequest } from './atlas-data';
import { Button } from './ui';

export function SessionLock({ owner, t, resume }: { owner: string; t: Translate; resume: () => void }) {
  const [error, setError] = useState<Word>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      await jsonRequest('/api/auth', 'POST', {
        email: form.get('email'), password: form.get('password'), expectedOwner: owner,
      });
      resume();
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : '';
      setError(code === 'credentials' || code === 'accountMismatch' || code === 'inviteRequired' ? code : 'storage');
      setBusy(false);
    }
  }

  return <Dialog.Root open>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay session-curtain" />
      <Dialog.Content className="dialog-content session-lock" onEscapeKeyDown={event => event.preventDefault()}
        onInteractOutside={event => event.preventDefault()}>
        <div className="eyebrow"><LockKeyhole size={16} />LifeAtlas</div>
        <Dialog.Title>{t('sessionEnded')}</Dialog.Title>
        <Dialog.Description>{t('resumeHint')}</Dialog.Description>
        <form className="form-stack" onSubmit={submit}>
          <label>{t('email')}<input type="email" name="email" autoComplete="username" maxLength={254} required /></label>
          <label>{t('password')}<input type="password" name="password" autoComplete="current-password" maxLength={256} required /></label>
          {error && <p role="alert" className="error-text">{t(error)}</p>}
          <Button type="submit" disabled={busy}>{t(busy ? 'loading' : 'resumeSession')}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => {
            if (window.confirm(t('discardSession'))) window.location.replace('/login');
          }}>{t('leaveSession')}</Button>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
