'use client';

import { useEffect, useState, type FormEvent, type KeyboardEventHandler, type ReactNode } from 'react';
import { Dialog } from 'radix-ui';
import { ImagePlus, Link2, Plus, X } from 'lucide-react';
import { continents, entrySchema, priorities, statuses, visitStatuses, type Cover, type Entry, type ItemData, type Kind } from '@/lib/model';
import type { Translate, Word } from '@/lib/i18n';
import { jsonRequest, localizedError } from './atlas-data';
import { Button } from './ui';
import { PhotoInput, type PhotoChoice } from './photo-input';

type FieldKey = keyof ItemData & Word;
type Field = [FieldKey, ('number' | 'textarea' | 'date' | 'url')?];
const targeting: Field[] = [['target_age', 'number'], ['target_year', 'number'], ['target_date', 'date'], ['priority']];
const travelFields: Field[] = [
  ['visit_status'], ['latitude', 'number'], ['longitude', 'number'], ['coordinate_label'], ['coordinate_source', 'url'],
];
export const editableFields: Partial<Record<Kind, Field[]>> = {
  international: [['country_or_region'], ['country_code'], ['region_type'], ['flag'], ['continent'], ['capital'], ['name_en'], ['name_zh'],
    ['places_text', 'textarea'], ['activities', 'textarea'], ['description', 'textarea'], ['description_en', 'textarea'], ['description_zh', 'textarea'],
    ['budget_idr', 'number'], ['saved_idr', 'number'], ...targeting, ...travelFields],
  indonesia: [['province'], ['activities', 'textarea'], ['budget_idr', 'number'], ['saved_idr', 'number'], ...targeting,
    ...travelFields],
  goals: [['category'], ...targeting, ['progress', 'number']],
  wishlist: [['category'], ['desire'], ['brand'], ['model'], ['price_idr', 'number'], ['saved_idr', 'number'], ['link', 'url'], ...targeting],
  experiences: [['category'], ...targeting, ['progress', 'number']],
  skills: [['group'], ['current_proficiency'], ['target_proficiency'], ...targeting, ['progress', 'number'], ['roadmap', 'textarea'], ['learning_log', 'textarea']],
  timeline: [['chapter_id'], ...targeting, ['progress', 'number']],
  chapter: [['age', 'number'], ['start_date', 'date'], ['end_date_exclusive', 'date']],
  achievements: [['category'], ['achieved_date', 'date']],
  wishes: [['group'], ...targeting],
  careers: [['category'], ...targeting],
  quotes: [['body', 'textarea']],
  vision: [['category'], ['target_year', 'number'], ['target_age', 'number'], ['body', 'textarea']],
  journal: [['target_date', 'date'], ['body', 'textarea']],
  letters: [['target_date', 'date'], ['body', 'textarea']],
  profile: [['full_name'], ['nickname'], ['birth_date', 'date'], ['origin'], ['education'], ['university'], ['motto', 'textarea']],
};
const withChecklist: Kind[] = ['goals', 'experiences', 'skills', 'timeline', 'international', 'indonesia'];
const withStatus = (kind: Kind) => !['chapter', 'profile', 'vision', 'journal', 'letters', 'quotes', 'settings'].includes(kind);
const withCover = (kind: Kind) => !['chapter', 'quotes', 'settings', 'letters'].includes(kind);
const withGallery = (kind: Kind) => ['international', 'indonesia', 'wishlist', 'goals', 'experiences', 'achievements', 'vision'].includes(kind);
export const fieldLabel = (key: FieldKey, kind: Kind, t: Translate) => t(key === 'target_date' && kind === 'letters' ? 'unlock' : key);

export function Modal({ children, title, caption, close, t, className = '', overlayClassName = '', onKeyDown }: {
  children: ReactNode; title: string; caption?: string; close: () => void; t: Translate; className?: string;
  overlayClassName?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}) {
  return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className={`modal-overlay ${overlayClassName}`} />
      <Dialog.Content className={`dialog-content ${className}`} {...(!caption && { 'aria-describedby': undefined })} onKeyDown={onKeyDown}>
        <header className="dialog-header">
          <div>{caption && <Dialog.Description className="eyebrow">{caption}</Dialog.Description>}<Dialog.Title>{title}</Dialog.Title></div>
          <Dialog.Close asChild><Button variant="icon" type="button" aria-label={t('close')}><X size={20} /></Button></Dialog.Close>
        </header>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export type Draft = { kind: Kind; item?: Entry; chapter?: string; linkedPhoto?: string };

export function useDraftGuard(dirty: boolean, busy: boolean, close: () => void, t: Translate) {
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  return () => {
    if (!busy && (!dirty || window.confirm(t('discardDraft')))) close();
  };
}

export function Editor({ draft: { kind, item, chapter, linkedPhoto }, entries, t, close, save, cloud }: {
  draft: Draft; cloud: boolean; entries: Entry[]; t: Translate; close: () => void; save: (entry: Entry) => Promise<void>;
}) {
  const [steps, setSteps] = useState(item?.data.checklist ?? []);
  const [related, setRelated] = useState(item?.related ?? (linkedPhoto ? [linkedPhoto] : []));
  const [fieldsChanged, setFieldsChanged] = useState(false);
  const [relationQuery, setRelationQuery] = useState('');
  const [coverChoice, setCoverChoice] = useState<PhotoChoice>(null);
  const [extraChoice, setExtraChoice] = useState<PhotoChoice>(null);
  const file = coverChoice && typeof coverChoice === 'object' ? coverChoice.file : null;
  const galleryFile = extraChoice && typeof extraChoice === 'object' ? extraChoice.file : null;
  const photoBlocked = typeof coverChoice === 'string' || typeof extraChoice === 'string';
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [cover, setCover] = useState(item?.data.cover_image ?? null);
  const [gallery, setGallery] = useState(item?.data.gallery ?? []);
  const [galleryUpload, setGalleryUpload] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draftId] = useState(() => item?.id ?? (kind === 'profile' ? kind : crypto.randomUUID()));
  const data = item?.data;
  const galleryCount = gallery.length + (cover && file ? 1 : 0) + (galleryFile ? 1 : 0);
  const galleryFull = withGallery(kind) && galleryCount > 20;
  const fields = editableFields[kind] ?? [];
  const options = entries.filter(entry => entry.id !== draftId && !['profile', 'settings'].includes(entry.kind));
  const relationMatches = options.filter(entry => !related.includes(entry.id) &&
    (!relationQuery || entry.data.title.toLocaleLowerCase().includes(relationQuery.trim().toLocaleLowerCase())));

  const dirty = fieldsChanged || Boolean(file || galleryFile) || cover !== (data?.cover_image ?? null)
    || gallery.length !== (data?.gallery?.length ?? 0) || related.length !== (item?.related.length ?? (linkedPhoto ? 1 : 0))
    || steps.length !== (data?.checklist?.length ?? 0) || steps.some((step, index) => step !== data?.checklist?.[index]);

  const requestClose = useDraftGuard(dirty, busy, close, t);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || photoBlocked || galleryFull) return;
    const form = new FormData(event.currentTarget);
    const val = (key: string) => String(form.get(key) ?? '').trim() || null;
    const parsed: Record<string, unknown> = { ...data, title: kind === 'profile' ? t('profile') : val('title'), status: val('status') ?? data?.status ?? 'unconfirmed' };
    for (const [key, type] of fields) {
      const value = val(key);
      parsed[key] = type === 'number' && value != null ? Number(value) : key === 'country_code' ? value?.toUpperCase() ?? null : value;
    }
    if (kind !== 'profile') {
      parsed.notes = val('notes');
      parsed.translation_en = val('translation_en');
      parsed.translation_zh = val('translation_zh');
    }
    if (withChecklist.includes(kind)) parsed.checklist = steps.map(step => ({ ...step, text: step.text.trim() })).filter(step => step.text);
    const photo: Cover | null = file || cover ? {
      id: uploaded ?? (file ? '00000000-0000-0000-0000-000000000000' : cover!.id),
      alt: val('alt') ?? '', source: val('source'), license: val('license'), credit: val('credit'),
    } : null;
    if (withCover(kind)) parsed.cover_image = photo;
    const extraPhoto: Cover | null = galleryFile ? {
      id: galleryUpload ?? '00000000-0000-0000-0000-000000000001',
      alt: val('gallery_alt') ?? '', source: val('gallery_source'), license: val('gallery_license'), credit: val('gallery_credit'),
    } : null;
    if (withGallery(kind)) parsed.gallery = [...gallery, ...(cover && file ? [cover] : []), ...(extraPhoto ? [extraPhoto] : [])];
    const result = entrySchema.safeParse({ id: draftId, kind, data: parsed, related, updatedAt: item?.updatedAt });
    if (!result.success) { setError(t('invalid')); return; }
    if (result.data.data.status === 'completed' && data?.status !== 'completed' && !window.confirm(t('confirmComplete'))) return;
    setBusy(true); setError('');
    try {
      async function upload(imageFile: File) {
        const image = new FormData();
        image.set('file', imageFile);
        const { id } = await jsonRequest<{ id: string }>('/api/media', 'POST', image);
        return id;
      }
      if (file && photo && !uploaded) {
        const id = await upload(file);
        setUploaded(id);
        result.data.data.cover_image = { ...photo, id };
      }
      if (galleryFile && extraPhoto && !galleryUpload) {
        const id = await upload(galleryFile);
        setGalleryUpload(id);
        result.data.data.gallery = result.data.data.gallery?.map(image => image.id === extraPhoto.id ? { ...image, id } : image);
      }
      await save(result.data);
    } catch (failure) { setError(localizedError(failure, t)); }
    finally { setBusy(false); }
  }

  function field([key, type]: Field) {
    const value = data?.[key];
    const common = { name: key, defaultValue: typeof value === 'string' || typeof value === 'number' ? value : undefined };
    if (key === 'priority' || key === 'desire') return <select {...common}><option value="">{t('unknown')}</option>{priorities.map(priority => <option key={priority} value={priority}>{t(priority)}</option>)}</select>;
    if (key === 'region_type') return <select {...common}><option value="">{t('unknown')}</option>
      {(['country', 'region'] as const).map(value => <option key={value} value={value}>{t(value)}</option>)}</select>;
    if (key === 'continent' || key === 'visit_status') return <select {...common}><option value="">{t('unknown')}</option>
      {(key === 'continent' ? continents : visitStatuses).map(value => <option key={value} value={value}>{t(value)}</option>)}</select>;
    if (key === 'chapter_id') return <select name={key} defaultValue={data?.chapter_id ?? chapter ?? ''} required>
      <option value="">{t('unknown')}</option>{entries.filter(entry => entry.kind === 'chapter').sort((a, b) => a.data.age! - b.data.age!)
        .map(entry => <option key={entry.id} value={entry.id}>{entry.data.age} · {entry.data.title}</option>)}
    </select>;
    if (type === 'textarea') return <textarea {...common} rows={3} maxLength={20000} required={key === 'body' && (kind === 'quotes' || kind === 'letters')} />;
    const coordinate = key === 'latitude' || key === 'longitude';
    const limit = key === 'latitude' ? 90 : key === 'longitude' ? 180 : key === 'progress' ? 100 :
      key === 'target_age' || key === 'age' ? 150 : key === 'target_year' ? 9999 : Number.MAX_SAFE_INTEGER;
    return <input {...common} type={type ?? 'text'} maxLength={key === 'country_code' ? 2 : 500}
      {...(type === 'number' && { min: coordinate ? -limit : key === 'target_year' ? 1 : 0, max: limit, step: coordinate ? 'any' : 1 })}
      required={['age', 'start_date', 'end_date_exclusive'].includes(key)} />;
  }

  return <Modal title={item ? t('edit') : t(kind === 'chapter' ? 'addChapter' : 'add')} caption={t(kind)} close={requestClose} t={t}>
    <form onSubmit={submit} className={`editor-form editor-${kind}`} onChange={event => {
      const input = event.target;
      if (input instanceof HTMLInputElement && (input.type === 'file' || input.type === 'search')) return;
      setFieldsChanged(true);
    }}>
      {dirty && <p className="editor-draft" role="status">{t('unsavedDraft')}</p>}
      <fieldset disabled={busy} className="form-stack">
        {kind !== 'profile' && <label>{t('title')}<input name="title" defaultValue={data?.title} required maxLength={500} /></label>}
        <div className="form-grid">
          {withStatus(kind) && <label>{t('status')}<select name="status" defaultValue={data?.status ?? 'unconfirmed'}>
            {statuses.filter(status => status !== 'reported' || kind === 'achievements').map(status => <option key={status} value={status}>{t(status)}</option>)}
          </select></label>}
          {fields.map(entry => <label key={entry[0]} className={entry[1] === 'textarea' ? 'form-wide' : ''}>
            {fieldLabel(entry[0], kind, t)}{field(entry)}
          </label>)}
        </div>
        {kind !== 'profile' && <label>{t('notes')}<textarea name="notes" rows={3} defaultValue={data?.notes ?? ''} maxLength={20000} /></label>}
        {withChecklist.includes(kind) && <details open={steps.length > 0} className="form-details"><summary>{t('checklist')}</summary>
          {steps.map((step, index) => <div className="check-row" key={index}>
            <input type="checkbox" aria-label={`${t('completed')} ${index + 1}`} checked={step.done} onChange={event => setSteps(steps.map((value, position) => position === index ? { ...value, done: event.target.checked } : value))} />
            <input aria-label={`${t('checklist')} ${index + 1}`} maxLength={500} value={step.text} onChange={event => setSteps(steps.map((value, position) => position === index ? { ...value, text: event.target.value } : value))} />
            <Button variant="icon" type="button" aria-label={t('remove')} onClick={() => setSteps(steps.filter((_, position) => index !== position))}><X size={16} /></Button>
          </div>)}
          <Button variant="secondary" type="button" disabled={steps.length >= 100} onClick={() => setSteps([...steps, { text: '', done: false }])}><Plus size={16} />{t('addStep')}</Button>
        </details>}
        {kind !== 'profile' && <details open={related.length > 0} className="form-details"><summary><Link2 size={15} />{t('related')}</summary>
          <p className="muted">{t('relationsHint')}</p>
          <div className="chips">{related.map(id => <button className="chip" key={id} type="button" onClick={() => setRelated(related.filter(value => value !== id))}>
            {options.find(entry => entry.id === id)?.data.title ?? id} <X size={13} />
          </button>)}</div>
          <label>{t('searchAll')}<input type="search" value={relationQuery} onChange={event => setRelationQuery(event.target.value)} /></label>
          <label>{t('related')}<select value="" onChange={event => { if (event.target.value && related.length < 100) setRelated([...related, event.target.value]); }}>
            <option value="">{t('unknown')}</option>
            {relationMatches.map(entry => <option key={entry.id} value={entry.id}>{entry.data.title} · {t(entry.kind)}</option>)}
          </select></label>
        </details>}
        {withCover(kind) && <details className="form-details" open={Boolean(coverChoice || cover)}><summary><ImagePlus size={16} />{t('photo')}</summary>
          <PhotoInput value={coverChoice} cloud={cloud} currentId={cover?.id} t={t}
            onChange={choice => { setCoverChoice(choice); setUploaded(null); setError(''); }} />
          {(file || cover) && <div className="form-grid" key={file ? 'new-cover' : cover?.id}>
            <label>{t('alt')}<input name="alt" defaultValue={file ? '' : cover?.alt} maxLength={500} required /></label>
            <label>{t('source')}<input type="url" name="source" defaultValue={file ? '' : cover?.source ?? ''} /></label>
            <label>{t('license')}<input name="license" defaultValue={file ? '' : cover?.license ?? ''} maxLength={500} /></label>
            <label>{t('credit')}<input name="credit" defaultValue={file ? '' : cover?.credit ?? ''} maxLength={500} /></label>
            {cover && !coverChoice && <Button variant="secondary" type="button" onClick={() => { setCover(null); setUploaded(null); }}>{t('removeCover')}</Button>}
          </div>}
        </details>}
        {withGallery(kind) && <details className="form-details" open={Boolean(extraChoice || gallery.length)}><summary><ImagePlus size={16} />{t('galleryPhotos')}</summary>
          {gallery.map(photo => <div className="gallery-editor-row" key={photo.id}>
            <span>{photo.alt}</span>
            <Button type="button" variant="secondary" disabled={Boolean(coverChoice)} onClick={() => {
              setGallery(current => [...current.filter(image => image.id !== photo.id), ...(cover ? [cover] : [])]);
              setCover(photo); setUploaded(null);
            }}>{t('setCover')}</Button>
            <Button type="button" variant="icon" aria-label={`${t('remove')} ${photo.alt}`}
              onClick={() => setGallery(current => current.filter(image => image.id !== photo.id))}><X size={15} /></Button>
          </div>)}
          <PhotoInput value={extraChoice} cloud={cloud} t={t} disabled={!extraChoice && galleryCount >= 20}
            onChange={choice => { setExtraChoice(choice); setGalleryUpload(null); setError(''); }} />
          {galleryFile && <div className="form-grid">
            <label>{t('alt')}<input name="gallery_alt" required maxLength={500} /></label>
            <label>{t('source')}<input name="gallery_source" type="url" /></label>
            <label>{t('license')}<input name="gallery_license" maxLength={500} /></label>
            <label>{t('credit')}<input name="gallery_credit" maxLength={500} /></label>
          </div>}
        </details>}
        {kind !== 'profile' && <details className="form-details"><summary>{t('translations')}</summary>
          {(['translation_en', 'translation_zh'] as const).map(key => <label key={key}>{t(key)}<textarea name={key} rows={2} defaultValue={data?.[key] ?? ''} maxLength={20000} /></label>)}
        </details>}
      </fieldset>
      {galleryFull && <p className="error-text" role="alert">{t('galleryFull')}</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
      <footer className="dialog-actions"><Button variant="secondary" type="button" disabled={busy} onClick={requestClose}>{t('cancel')}</Button>
        <Button type="submit" disabled={busy || photoBlocked || galleryFull}>{busy ? t('savingNow') : t('save')}</Button>
      </footer>
    </form>
  </Modal>;
}
