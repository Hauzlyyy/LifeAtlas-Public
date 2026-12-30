'use client';

import { useId, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Route, X } from 'lucide-react';
import { destinationTitle } from '@/lib/geography';
import type { Translate } from '@/lib/i18n';
import { travelRouteSchema, type Entry, type Language, type TravelRoute } from '@/lib/model';
import { Modal, useDraftGuard } from './editor';
import { Button } from './ui';

function RouteEditor({ route, places, lang, t, busy, close, save }: {
  route: TravelRoute; places: Entry[]; lang: Language; t: Translate; busy: boolean;
  close: () => void; save: (route: TravelRoute) => Promise<boolean>;
}) {
  const formId = useId();
  const [stops, setStops] = useState(route.stops);
  const [choice, setChoice] = useState('');
  const [error, setError] = useState(false);
  const [edited, setEdited] = useState(false);
  const changedStops = stops.length !== route.stops.length || stops.some((id, index) => id !== route.stops[index]);
  const requestClose = useDraftGuard(edited || changedStops, busy, close, t);
  const names = new Map(places.map(entry => [entry.id, destinationTitle(entry, lang)]));
  function move(index: number, step: number) {
    const next = [...stops];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    setStops(next);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const number = (key: string) => form.get(key) ? Number(form.get(key)) : null;
    const parsed = travelRouteSchema.safeParse({
      ...route, name: form.get('name'), stops,
      notes: form.get('notes'), targetAge: number('age'), targetYear: number('year'),
    });
    setError(!parsed.success);
    if (parsed.success && await save(parsed.data)) close();
  }
  return <Modal className="route-dialog" title={route.name ? t('edit') : t('newTravelRoute')} t={t} close={requestClose}>
    <form id={formId} className="editor-form" onSubmit={submit} onChange={event => {
      if (!(event.target instanceof HTMLSelectElement)) setEdited(true);
    }}>
      <fieldset className="form-stack route-editor" disabled={busy}>
        <label>{t('travelRouteName')}<input name="name" defaultValue={route.name} required maxLength={120} /></label>
        <div className="route-targets">
          <label>{t('target_age')}<input name="age" type="number" min={0} max={150} defaultValue={route.targetAge ?? ''} /></label>
          <label>{t('target_year')}<input name="year" type="number" min={1} max={9999} defaultValue={route.targetYear ?? ''} /></label>
        </div>
        <label>{t('notes')}<textarea name="notes" rows={3} maxLength={2000} defaultValue={route.notes} /></label>
        <ol className="route-stops">{stops.map((stop, index) => <li key={stop}>
          <span>{names.get(stop) ?? t('routeMissingStop')}</span>
          <Button type="button" variant="icon" disabled={index === 0} aria-label={t('moveStopUp')} onClick={() => move(index, -1)}><ArrowUp size={16} /></Button>
          <Button type="button" variant="icon" disabled={index === stops.length - 1} aria-label={t('moveStopDown')} onClick={() => move(index, 1)}><ArrowDown size={16} /></Button>
          <Button type="button" variant="icon" aria-label={t('remove')} onClick={() => setStops(stops.filter(id => id !== stop))}><X size={16} /></Button>
        </li>)}</ol>
        <div className="route-targets">
          <label>{t('routeStop')}<select value={choice} onChange={event => setChoice(event.target.value)}>
            <option value="">—</option>
            {[...names].filter(([id]) => !stops.includes(id)).sort((a, b) => a[1].localeCompare(b[1], lang)).map(([id, name]) =>
              <option value={id} key={id}>{name}</option>)}
          </select></label>
          <Button type="button" variant="secondary" disabled={!choice || stops.length >= 30}
            onClick={() => { setStops([...stops, choice]); setChoice(''); }}>{t('addStop')}</Button>
        </div>
      </fieldset>
    </form>
    <footer className="dialog-actions">
      {error && <p className="error-text" role="alert">{t('invalid')}</p>}
      <Button variant="secondary" type="button" disabled={busy} onClick={requestClose}>{t('cancel')}</Button>
      <Button form={formId} type="submit" disabled={busy || stops.length < 2}>{t(busy ? 'savingNow' : 'save')}</Button>
    </footer>
  </Modal>;
}

export function TravelRoutes({ routes, places, active, select, save, busy, lang, t }: {
  routes: TravelRoute[]; places: Entry[]; active?: TravelRoute; select: (id: string) => void;
  save: (routes: TravelRoute[]) => Promise<boolean>; busy: boolean; t: Translate; lang: Language;
}) {
  const [draft, setDraft] = useState<TravelRoute>();
  return <section className="panel-section travel-routes">
    <div className="section-heading"><h2><Route size={19} aria-hidden="true" /> {t('travelRoutes')}</h2>
      <Button type="button" variant="secondary" disabled={busy || routes.length >= 50}
        onClick={() => setDraft({ id: crypto.randomUUID(), name: '', stops: [] })}><Plus size={16} />{t('newTravelRoute')}</Button>
    </div>
    <label>{t('travelRoutes')}<select aria-label={t('travelRoutes')} value={active?.id ?? ''} onChange={event => select(event.target.value)}>
      <option value="">{t('routeNone')}</option>
      {routes.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}
    </select></label>
    {active && <>
      <p>{t('routeIllustration')}</p>
      <ol className="route-stops route-summary">{active.stops.map(id => {
        const entry = places.find(place => place.id === id);
        return <li key={id}>{entry ? destinationTitle(entry, lang) : t('routeMissingStop')}</li>;
      })}</ol>
      {(active.targetAge != null || active.targetYear != null) && <p>{[
        active.targetAge != null && `${t('target_age')} ${active.targetAge}`,
        active.targetYear != null && `${t('target_year')} ${active.targetYear}`,
      ].filter(Boolean).join(' · ')}</p>}
      {active.notes && <p className="preserve-lines">{active.notes}</p>}
      <div className="route-actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={() => setDraft(active)}>{t('edit')}</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => {
          if (window.confirm(t('routeDeleteConfirm'))) void save(routes.filter(route => route.id !== active.id)).then(ok => { if (ok) select(''); });
        }}>{t('remove')}</Button>
      </div>
    </>}
    {draft && <RouteEditor key={draft.id} route={draft} {...{ places, lang, busy, t }} close={() => setDraft(undefined)} save={async route => {
      const next = routes.some(current => current.id === route.id) ? routes.map(current => current.id === route.id ? route : current) : [...routes, route];
      const saved = await save(next);
      if (saved) select(route.id);
      return saved;
    }} />}
  </section>;
}
