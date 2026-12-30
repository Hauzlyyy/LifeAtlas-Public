'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { ArrowUpRight, Check, Download, Link2, LockKeyhole, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { continents, entryDescription, entryProgress, entryTitle, priorities, visitStatuses, type Entry, type Language } from '@/lib/model';
import { destinationContinent, destinationTitle } from '@/lib/geography';
import type { Translate } from '@/lib/i18n';
import type { DestinationMedia } from '@/lib/destination-media';
import { displayDate, isDestination, isShareable, jsonRequest, localizedError, money } from './atlas-data';
import { illustratedKinds, Photo, ReferenceCredit, StatusChip } from './catalog';
import { editableFields, fieldLabel, Modal } from './editor';
import { Button } from './ui';
import { DestinationGallery, catalogDetails, destinationPhotos, mappedDestination } from './destination-photos';
import { planningPhotos } from './planning-catalog';
import { isPlanningKind } from './atlas-data';
import { SavingsCalculator } from './planning-details';

const DestinationMap = dynamic(() => import('./destination-map'), { ssr: false });

export function EntryDetail({ item, entries, t, lang, today, mode, close, open, edit, remove, save, media, mapStyle, celebrate }: {
  item: Entry; entries: Entry[]; t: Translate; lang: Language; today: string; mode: 'local' | 'cloud';
  media: DestinationMedia; mapStyle: string | null;
  close: () => void; open: (item: Entry) => void; edit: () => void; remove: () => Promise<void>;
  save: (entry: Entry) => Promise<void>;
  celebrate?: () => void;
}) {
  const { data, kind } = item;
  const [action, setAction] = useState<'delete' | 'complete' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingFile, setPendingFile] = useState<string | null>(null);
  const [pendingStep, setPendingStep] = useState<{ index: number; done: boolean }>();
  const [showMap, setShowMap] = useState(false);
  const destination = isDestination(kind);
  const planning = isPlanningKind(kind);
  const museum = kind === 'achievements';
  const galleryPhotos = planning ? planningPhotos(item, entries, lang, media) : destination ? destinationPhotos(item, lang, media)
    : museum ? destinationPhotos({ ...item, data: { ...data, catalog: undefined, reference_images: undefined } }, lang, {}) : [];
  const detailTitle = destination ? destinationTitle(item, lang)
    : kind === 'profile' ? data.full_name ?? t('profile') : entryTitle(data, lang);
  const mapped = destination ? mappedDestination(item, media) : item;
  const fieldList = (editableFields[kind] ?? []).filter(([key]) => !['body', 'chapter_id', 'progress', 'description', 'description_en', 'description_zh'].includes(key)
    && (!destination || !['places_text', 'activities', 'coordinate_label', 'coordinate_source'].includes(key) &&
      (data[key] != null || (key === 'continent' && destinationContinent(item)))));
  const description = entryDescription(data, lang);
  const referenceImages = museum ? [] : data.reference_images ?? [];
  const referenceCover = !data.cover_image ? referenceImages[0] : undefined;
  const translation = lang === 'en' ? data.translation_en : lang === 'zh' ? data.translation_zh : null;
  const locked = kind === 'letters' && Boolean(data.target_date && today < data.target_date);
  const progress = destination && data.budget_idr != null && data.budget_idr > 0 && data.saved_idr != null
    ? Math.min(100, Math.round(data.saved_idr * 100 / data.budget_idr)) : entryProgress(data, kind);
  const related = entries.filter(entry => item.related.includes(entry.id));
  const suggestions = catalogDetails(item, media)?.suggested;
  const suggested = (kind === 'experiences' || kind === 'goals') && suggestions ? entries.filter(entry =>
    (kind === 'goals' ? entry.kind === 'goals' : isDestination(entry.kind)) &&
    entry.id !== item.id && !item.related.includes(entry.id) && suggestions.includes(entry.id)) : [];
  const incoming = entries.filter(entry => entry.related.includes(item.id));
  const chapter = entries.find(entry => entry.id === data.chapter_id);
  const canComplete = ['international', 'indonesia', 'goals', 'wishlist', 'experiences', 'skills', 'timeline', 'achievements', 'wishes', 'careers'].includes(kind);

  async function mutate(run: () => Promise<void>) {
    setBusy(true); setError('');
    try { await run(); setAction(null); }
    catch (failure) { setError(localizedError(failure, t)); }
    finally { setBusy(false); }
  }

  async function deleteFile(id: string) {
    try {
      await jsonRequest(`/api/media/${id}`, 'DELETE');
      setPendingFile(null);
    } catch (failure) {
      setPendingFile(failure instanceof Error && failure.message === 'mediaInUse' ? null : id);
      throw failure;
    }
  }

  function removePhoto(id: string) {
    if (!window.confirm(t('confirmMedia'))) return;
    void mutate(async () => {
      await save({ ...item, data: { ...data,
        cover_image: data.cover_image?.id === id ? null : data.cover_image,
        gallery: data.gallery?.filter(image => image.id !== id),
      } });
      await deleteFile(id);
    });
  }
  return <Modal title={detailTitle}
    caption={destination ? data.province ?? (data.country_or_region !== detailTitle ? data.country_or_region : undefined) ?? t(kind) : t(kind)}
    close={busy ? () => {} : close} t={t} className={`detail-dialog${destination || planning ? ' destination-detail' : ''}`}>
    <div className="detail-content">
      {destination || planning || museum ? (kind !== 'vision' || galleryPhotos.length > 0) &&
        <DestinationGallery photos={galleryPhotos} title={detailTitle} t={t} identify={planning} /> :
        (illustratedKinds.includes(kind) || data.cover_image) && <Photo entry={item} lang={lang} t={t} full />}
      {!destination && !planning && referenceCover && <ReferenceCredit image={referenceCover} />}
      {data.cover_image && <div className="media-credits">
        <a className="text-link" href={`/api/media/${data.cover_image.id}`} download={data.cover_image.id + '.webp'}><Download size={14} />{t('downloadPhoto')}</a>
        <button className="text-link" type="button" disabled={busy} onClick={() => removePhoto(data.cover_image!.id)}>
          <Trash2 size={14} />{t('removeMedia')}
        </button>
        {data.cover_image.source && <a href={data.cover_image.source} target="_blank" rel="noreferrer">{t('source')} <ArrowUpRight size={13} /></a>}
        {[data.cover_image.credit, data.cover_image.license].filter(Boolean).join(' · ')}
      </div>}
      {!destination && !planning && !museum && (data.gallery?.length || referenceImages.length > (referenceCover ? 1 : 0)) ? <section><h3>{t('galleryPhotos')}</h3>
        <div className="detail-gallery">{data.gallery?.map(image => <figure key={image.id}>
          <a href={`/api/media/${image.id}`} download={image.id + '.webp'} aria-label={`${t('downloadPhoto')} ${image.alt}`}>
            <Image src={`/api/media/${image.id}?thumb=1`} alt={image.alt} fill unoptimized sizes="(max-width: 480px) 42vw, 270px" />
          </a>
          <figcaption>{image.alt}
            {image.source && <> · <a href={image.source} target="_blank" rel="noreferrer">{t('source')}</a></>}
            {[image.credit, image.license].filter(Boolean).map((value, index) => <span key={index}> · {value}</span>)}
            <button className="text-link" type="button" aria-label={`${t('removeMedia')} ${image.alt}`} disabled={busy}
              onClick={() => removePhoto(image.id)}><Trash2 size={14} />{t('removeMedia')}</button>
          </figcaption>
        </figure>)}
          {referenceImages.filter(image => image !== referenceCover).map(image => <figure key={image.path}>
            <a href={image.source} target="_blank" rel="noreferrer">
              <Image src={image.path} alt={image.alt[lang]} fill sizes="(max-width: 480px) 42vw, 270px" />
            </a>
            <figcaption>{image.alt[lang]} · <ReferenceCredit image={image} /></figcaption>
          </figure>)}
        </div>
      </section> : null}
      {(destination || planning || museum) && data.gallery?.length ? <ul className="destination-private-tools">{data.gallery.map(image => <li key={image.id}>
        <a href={`/api/media/${image.id}`} download={image.id + '.webp'}>{t('downloadPhoto')} {image.alt}</a>
        {image.source && <a href={image.source} target="_blank" rel="noreferrer">{t('source')}</a>}
        {[image.credit, image.license].filter(Boolean).join(' · ')}
        <button className="text-link" type="button" disabled={busy} aria-label={`${t('removeMedia')} ${image.alt}`} onClick={() => removePhoto(image.id)}>
          <Trash2 size={15} />
        </button>
      </li>)}</ul> : null}
      {canComplete && <StatusChip status={data.status} t={t} />}
      {locked ? <p className="notice"><LockKeyhole size={17} />{t('locked')} {displayDate(data.target_date!, lang)}</p> :
        data.body && <p className={`preserved ${kind === 'quotes' ? 'quoted-text' : ''}`}>{data.body}</p>}
      {translation && !locked && <p className="notice preserved">{translation}</p>}
      {description && <p className="preserved">{description}</p>}
      {destination && (['places_text', 'activities'] as const).map(key => data[key] && <section key={key}><h3>{t(key)}</h3><p className="preserved">{data[key]}</p></section>)}
      {destination && mapped.data.coordinate_source && mapped.data.latitude != null && mapped.data.longitude != null &&
        <section className="destination-detail-location">
          <h3>{t('travelPosition')}</h3>
          <a className="text-link" href={mapped.data.coordinate_source} target="_blank" rel="noreferrer">
            {mapped.data.coordinate_label ?? t('source')}<ArrowUpRight size={14} />
          </a>
          <Button type="button" variant="secondary" aria-expanded={showMap} onClick={() => setShowMap(!showMap)}>{t('map')}</Button>
          {showMap && <DestinationMap entries={[mapped]} {...{ t, lang, mapStyle }} />}
        </section>}
      {chapter && <Button type="button" variant="secondary" onClick={() => open(chapter)}>{t('chapter')} · {chapter.data.title}</Button>}
      {fieldList.length > 0 && <dl className="detail-fields">{fieldList.map(([key, type]) => {
        const value = key === 'continent' ? destinationContinent(item) : data[key];
        const localizedValue = key === 'continent' && continents.includes(value as typeof continents[number]) ? t(value as typeof continents[number]) :
          key === 'visit_status' && visitStatuses.includes(value as typeof visitStatuses[number]) ? t(value as typeof visitStatuses[number]) : null;
        return <div key={key}><dt>{fieldLabel(key, kind, t)}</dt><dd>
          {localizedValue ?? (key.endsWith('_idr') ? money(typeof value === 'number' ? value : null, lang, t) :
            value == null ? t('unknown') : type === 'url' ? <a href={String(value)} target="_blank" rel="noreferrer">{String(value)} <ArrowUpRight size={12} /></a> :
              type === 'date' ? displayDate(String(value), lang) : key === 'region_type' && (value === 'region' || value === 'country') ? t(value)
                : (key === 'priority' || key === 'desire') && priorities.includes(value as typeof priorities[number])
                ? t(value as typeof priorities[number]) : String(value))}
        </dd></div>;
      })}</dl>}
      {!locked && data.notes && <section><h3>{t('notes')}</h3><p className="preserved">{data.notes}</p></section>}
      {canComplete && <section><h3>{t('progressLabel')}</h3>{progress == null ? <p>{t('unknown')}</p> : <div className="card-progress">
        <progress max={100} value={progress} aria-label={t('progressLabel')} /><span>{progress}%</span></div>}</section>}
      {kind === 'wishlist' && <SavingsCalculator entry={item} {...{ today, t, lang }} />}
      {data.checklist?.length ? <section><h3>{t(kind === 'goals' ? 'plannerMilestones' : kind === 'experiences' ? 'plannerChecklist' : 'checklist')}</h3><ul className="detail-checklist">{data.checklist.map((step, index) =>
        <li key={index}><label><input type="checkbox" checked={pendingStep?.index === index ? pendingStep.done : step.done} disabled={busy} onChange={event => {
          const done = event.target.checked;
          setPendingStep({ index, done });
          void mutate(async () => {
            try { await save({ ...item, data: { ...data, checklist: data.checklist?.map((current, position) => position === index ? { ...current, done } : current) } }); }
            finally { setPendingStep(undefined); }
          });
        }} />{step.text}</label></li>)}</ul></section> : null}
      {suggested.length > 0 && <section><h3>{t(kind === 'goals' ? 'suggestedGoals' : 'suggestedDestinations')}</h3><ul className="relation-list">{suggested.map(entry => <li key={entry.id}>
        <button type="button" className="text-link" onClick={() => open(entry)}>
          {kind === 'goals' ? entryTitle(entry.data, lang) : destinationTitle(entry, lang)}<ArrowUpRight size={14} />
        </button>
        <Button variant="secondary" type="button" disabled={busy} onClick={() =>
          void mutate(() => save({ ...item, related: [...item.related, entry.id] }))}>{t(kind === 'goals' ? 'linkGoal' : 'linkDestination')}</Button>
      </li>)}</ul></section>}
      {([[related, t('related')], [incoming, t('incoming')]] as const).map(([list, title]) => list.length ? <section key={title}>
        <h3>{title}</h3><ul className="relation-list">{list.map(entry => <li key={entry.id}><button type="button" className="text-link"
          onClick={() => open(entry)}><Link2 size={14} />{entry.data.title}<ArrowUpRight size={13} /></button></li>)}</ul>
      </section> : null)}
      {mode === 'cloud' && isShareable(kind) && <SharePanel item={item} t={t} />}
      {error && <p className="error-text" role="alert">{error}</p>}
      {pendingFile && <Button type="button" variant="secondary" disabled={busy} onClick={() => void mutate(() => deleteFile(pendingFile))}>
        {t('retry')} · {t('removeMedia')}
      </Button>}
    </div>
    <footer className="dialog-actions detail-actions">
      {action ? <>
        <p className="confirm-text">{t(action === 'delete' ? 'confirmDelete' : 'confirmComplete')}</p>
        <Button variant="secondary" type="button" disabled={busy} onClick={() => setAction(null)}>{t('cancel')}</Button>
        <Button variant={action === 'delete' ? 'danger' : 'primary'} type="button" disabled={busy} onClick={() => void mutate(action === 'delete' ? remove : () =>
          save({ ...item, data: { ...data, status: 'completed' } }))}>{t('confirm')}</Button>
      </> : <>
        {kind !== 'profile' && <Button variant="ghost" type="button" onClick={() => setAction('delete')} disabled={busy}><Trash2 size={16} />{t('remove')}</Button>}
        {museum && celebrate && <Button variant="secondary" type="button" onClick={celebrate} disabled={busy}>
          <Sparkles size={16} />{t('celebrateNow')}</Button>}
        {canComplete && data.status !== 'completed' && <Button variant="secondary" type="button" onClick={() => setAction('complete')} disabled={busy}>
          <Check size={16} />{t('complete')}</Button>}
        <Button type="button" onClick={edit} disabled={busy}><Pencil size={15} />{t('edit')}</Button>
      </>}
    </footer>
  </Modal>;
}

type Share = { token: string; public_title: string; public_summary: string | null };
function SharePanel({ item, t }: { item: Entry; t: Translate }) {
  const [share, setShare] = useState<Share | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    jsonRequest<Share | null>(`/api/share?id=${encodeURIComponent(item.id)}`)
      .then(value => { if (active) { setShare(value); setLoaded(true); } })
      .catch(failure => { if (active) setError(localizedError(failure, t)); });
    return () => { active = false; };
  }, [item.id, t]);
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true); setError('');
    try { setShare(await jsonRequest<Share>('/api/share', 'PUT', { id: item.id, title: values.get('title'),
      summary: values.get('summary') ?? '', approved: values.has('approved') })); }
    catch (failure) { setError(localizedError(failure, t)); }
    finally { setBusy(false); }
  }
  async function revoke() {
    setBusy(true); setError('');
    try { await jsonRequest('/api/share', 'DELETE', { id: item.id }); setShare(null); }
    catch (failure) { setError(localizedError(failure, t)); }
    finally { setBusy(false); }
  }
  return <details className="form-details">
    <summary>{t('share')}</summary>
    {error && <p role="alert" className="error-text">{error}</p>}
    {!loaded && !error && <p>{t('loading')}</p>}
    {loaded && <form className="form-stack" onSubmit={publish} key={share?.token ?? 'new'}>
      <label>{t('publicTitle')}<input name="title" required maxLength={180} defaultValue={share?.public_title} /></label>
      <label>{t('publicSummary')}<textarea name="summary" rows={3} maxLength={2000} defaultValue={share?.public_summary ?? ''} /></label>
      <label className="inline-label"><input name="approved" type="checkbox" required />{t('approveShare')}</label>
      <div className="dialog-actions">
        {share && <><a href={`/s/${share.token}`} target="_blank" rel="noreferrer" className="text-link">{t('openLink')} <ArrowUpRight size={15} /></a>
          <Button variant="secondary" type="button" disabled={busy} onClick={() => void revoke()}>{t('revoke')}</Button></>}
        <Button type="submit" disabled={busy}>{t('publish')}</Button>
      </div>
    </form>}
  </details>;
}
