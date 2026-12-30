'use client';

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowDownToLine, RefreshCw, WifiOff } from 'lucide-react';
import type { Language } from '@/lib/model';

type InstallEvent = Event & { prompt: () => Promise<unknown> };
type PwaState = { install: (() => void) | null; update: (() => void) | null };
const Pwa = createContext<PwaState>({ install: null, update: null });

function subscribe(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => { window.removeEventListener('online', listener); window.removeEventListener('offline', listener); };
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [offer, setOffer] = useState<InstallEvent | null>(null);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const reload = useRef(false);
  useEffect(() => {
    const prompt = (event: Event) => {
      event.preventDefault();
      setOffer(event as InstallEvent);
    };
    const installed = () => setOffer(null);
    window.addEventListener('beforeinstallprompt', prompt);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', prompt);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || !window.isSecureContext) return;
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    let worker: ServiceWorker | null = null;
    const check = () => {
      if (active && registration?.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
    };
    const updateFound = () => {
      worker?.removeEventListener('statechange', check);
      worker = registration?.installing ?? null;
      worker?.addEventListener('statechange', check);
      check();
    };
    const controllerChanged = () => {
      setWaiting(null);
      if (reload.current) window.location.reload();
    };
    const checkOnFocus = () => {
      if (document.visibilityState === 'visible' && registration && navigator.onLine) void registration.update().catch(() => {});
    };
    navigator.serviceWorker.addEventListener('controllerchange', controllerChanged);
    document.addEventListener('visibilitychange', checkOnFocus);
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(result => {
      if (!active) return;
      registration = result;
      registration.addEventListener('updatefound', updateFound);
      updateFound();
    }).catch(() => {});
    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener('controllerchange', controllerChanged);
      document.removeEventListener('visibilitychange', checkOnFocus);
      registration?.removeEventListener('updatefound', updateFound);
      worker?.removeEventListener('statechange', check);
    };
  }, []);
  return <Pwa value={{
    install: offer ? () => { setOffer(null); void offer.prompt().catch(() => {}); } : null,
    update: waiting ? () => { reload.current = true; waiting.postMessage({ type: 'LIFEATLAS_ACTIVATE' }); } : null,
  }}>{children}</Pwa>;
}

const copy = {
  id: { install: 'Instal LifeAtlas', update: 'Pembaruan tersedia · Muat ulang', offline: 'Offline · Sambungkan kembali untuk menyimpan perubahan.' },
  en: { install: 'Install LifeAtlas', update: 'Update available · Reload', offline: 'Offline · Reconnect to save changes.' },
  zh: { install: '安装 LifeAtlas', update: '有可用更新 · 重新加载', offline: '当前离线 · 请重新连接以保存更改。' },
};

export function PwaControls({ lang = 'id', busy = false }: { lang?: Language; busy?: boolean }) {
  const { install, update } = useContext(Pwa);
  const labels = copy[lang];
  if (!install && !update) return null;
  return <div className="pwa-controls">
    {install && <button type="button" className="button button-secondary" onClick={install}><ArrowDownToLine size={16} aria-hidden="true" />{labels.install}</button>}
    {update && <button type="button" className="button button-secondary" onClick={update} disabled={busy}><RefreshCw size={16} aria-hidden="true" />{labels.update}</button>}
  </div>;
}

export function OfflineNotice({ lang = 'id' }: { lang?: Language }) {
  return useOnline() ? null : <p className="offline-notice" role="status"><WifiOff size={16} aria-hidden="true" />{copy[lang].offline}</p>;
}
