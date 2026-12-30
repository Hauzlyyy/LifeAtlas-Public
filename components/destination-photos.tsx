'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, Compass, Expand } from 'lucide-react';
import type { DestinationMedia } from '@/lib/destination-media';
import type { Entry, Language, ReferenceImage } from '@/lib/model';
import type { Translate } from '@/lib/i18n';
import { art } from './atlas-data';
import { Modal } from './editor';
import { Button } from './ui';

export type Photo = {
  src: string; thumb: string; alt: string; description?: string;
  attribution?: Pick<ReferenceImage, 'credit' | 'source' | 'license' | 'license_url'>;
  privateUpload?: boolean;
};

export function matchingMedia(entry: Entry, media: DestinationMedia) {
  const result = media[entry.id];
  return result && result.title === entry.data.title ? result : undefined;
}

export function catalogDetails(entry: Entry, media: DestinationMedia) {
  return matchingMedia(entry, media) ?? entry.data.catalog;
}

export function mappedDestination(entry: Entry, media: DestinationMedia): Entry {
  const { data } = entry;
  const coordinates = catalogDetails(entry, media)?.coordinates;
  return coordinates && data.latitude == null && data.longitude == null
    ? { ...entry, data: { ...data, ...coordinates } } : entry;
}

export function destinationPhotos(entry: Entry, lang: Language, media: DestinationMedia): Photo[] {
  const selected = [entry.data.cover_image, ...entry.data.gallery ?? []].filter(image => image != null);
  const privatePhotos = [...new Map(selected.map(image => [image.id, image])).values()].map(image => ({
    src: `/api/media/${image.id}`, thumb: `/api/media/${image.id}?thumb=1`, alt: image.alt, privateUpload: true,
  }));
  const shared = (entry.data.reference_images ?? []).map(image => ({
    src: image.path, thumb: image.path, alt: image.alt[lang], attribution: image,
  }));
  const isBromo = entry.kind === 'indonesia' && /\bbromo\b/i.test(entry.data.title);
  if (isBromo) shared.push({
    src: art.src, thumb: art.thumb, alt: art.alt[lang], attribution: {
      source: 'https://commons.wikimedia.org/wiki/File:Gunung_Bromo_sunrise_-_Indonesia.jpg',
      license_url: 'https://creativecommons.org/licenses/by-sa/4.0/', license: 'CC BY-SA 4.0',
      credit: 'Thomas Fuhrmann', path: art.src, alt: art.alt,
    },
  });
  const catalog = (catalogDetails(entry, media)?.images ?? []).map(image => ({
    src: 'file' in image ? `/api/destination-media/${image.file}` : `/api/media/${image.id}`,
    thumb: 'file' in image ? `/api/destination-media/${image.file.replace(/\.webp$/, '-thumb.webp')}` : `/api/media/${image.id}?thumb=1`,
    alt: image.alt[lang], description: image.description[lang], attribution: image,
  }));
  const ownGallery = entry.data.cover_image ? privatePhotos.slice(1) : privatePhotos;
  const list = [...(entry.data.cover_image ? privatePhotos.slice(0, 1) : []), ...shared, ...catalog, ...ownGallery];
  return [...new Map(list.map(photo => [photo.src, photo])).values()];
}

export function DestinationPicture({ photo, t, large = false, eager = false }: {
  photo?: Photo; t: Translate; large?: boolean; eager?: boolean;
}) {
  const src = photo && (large ? photo.src : photo.thumb);
  const [failed, setFailed] = useState<string>();
  const sizes = large ? '(max-width: 760px) 96vw, 860px' : '(max-width: 570px) 95vw, (max-width: 1000px) 48vw, 27vw';
  return <div className="destination-picture">
    {photo && src && failed !== src
      ? <Image src={src} alt={photo.alt} fill sizes={sizes} loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined} unoptimized={src.startsWith('/api/')} onError={() => setFailed(src)} />
      : <div className="destination-placeholder"><Compass size={32} strokeWidth={1} /><span>{t('noPhoto')}</span></div>}
  </div>;
}

function Credit({ photo, t, showDescription = false }: { photo: Photo; t: Translate; showDescription?: boolean }) {
  const credit = photo.attribution;
  return <figcaption className="destination-credit">
    {showDescription && <span>{photo.description ?? photo.alt}</span>}
    {credit && <span><a href={credit.source} target="_blank" rel="noreferrer">{credit.credit}</a>
      {' · '}<a href={credit.license_url} target="_blank" rel="noreferrer">{credit.license}</a>
      {showDescription && <small>{t('imageFormatChanges')}</small>}</span>}
  </figcaption>;
}

export function DestinationGallery({ photos, title, t, identify = false }: { photos: Photo[]; title: string; t: Translate; identify?: boolean }) {
  const [index, setIndex] = useState<number | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setIndex(null); window.requestAnimationFrame(() => trigger.current?.focus()); };
  const preview = (photo: Photo, position: number) => <figure className={position === 0 ? 'destination-detail-cover' : ''} key={photo.src}>
    <button className="destination-photo-button" type="button" aria-label={`${t('viewPhoto')} · ${photo.alt}`} onClick={event => {
      trigger.current = event.currentTarget; setIndex(position);
    }}>
      <DestinationPicture photo={photo} t={t} large={position === 0} />
      <span className="photo-expand" aria-hidden="true"><Expand size={16} /></span>
    </button>
    {identify && <p className="planning-photo-type">{t(photo.privateUpload ? 'documentedPhotos' : 'referencePhoto')}</p>}
    <Credit photo={photo} t={t} showDescription />
  </figure>;
  if (!photos.length) return <div className="destination-detail-cover"><DestinationPicture t={t} /></div>;
  return <>
    {preview(photos[0], 0)}
    {photos.length > 1 && <section><h3>{t('galleryPhotos')}</h3>
      <div className="destination-detail-gallery">{photos.slice(1).map((photo, i) => preview(photo, i + 1))}</div>
    </section>}
    {index !== null && photos[index] && <PhotoLightbox {...{ title, t, photos, close }} initial={index} />}
  </>;
}

export function PhotoLightbox({ photos, title, t, close, initial = 0 }: {
  photos: Photo[]; title: string; t: Translate; close: () => void; initial?: number;
}) {
  const [index, setIndex] = useState(initial);
  const selected = photos[index];
  if (!selected) return null;
  const shift = (step: number) => setIndex(current => (current + photos.length + step) % photos.length);
  return <Modal title={title} close={close} t={t} className="destination-lightbox"
      overlayClassName="destination-lightbox-overlay" onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault(); shift(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
      <div className="lightbox-body">
        <figure key={selected.src}><DestinationPicture photo={selected} t={t} large /><Credit photo={selected} t={t} showDescription /></figure>
        <div className="lightbox-controls">
          <Button type="button" variant="icon" disabled={photos.length < 2} onClick={() => shift(-1)} aria-label={t('previousPhoto')}><ArrowLeft size={21} /></Button>
          <span aria-live="polite">{index + 1} / {photos.length}</span>
          <Button type="button" variant="icon" disabled={photos.length < 2} onClick={() => shift(1)} aria-label={t('nextPhoto')}><ArrowRight size={21} /></Button>
        </div>
      </div>
    </Modal>;
}

export function DestinationFeatureCredit({ photo, t }: { photo?: Photo; t: Translate }) {
  return photo?.attribution ? <figure className="destination-hero-credit"><Credit photo={photo} t={t} /></figure> : null;
}
