'use client';

import { useState } from 'react';
import { ArrowUpRight, Heart, Images } from 'lucide-react';
import { destinationContinent, destinationCountry, destinationTitle } from '@/lib/geography';
import { locales, type Translate } from '@/lib/i18n';
import { entryDescription, savingsProgress, type Entry, type Language } from '@/lib/model';
import { money } from './atlas-data';
import { DestinationFeatureCredit, DestinationPicture, PhotoLightbox, type Photo } from './destination-photos';
import { Button } from './ui';

export function MapPreview({ entry, photos, t, lang, relatedEntries, favorite, favoriteBusy, toggleFavorite, open }: {
  entry: Entry; photos: Photo[]; t: Translate; lang: Language; relatedEntries: Entry[];
  favorite: boolean; favoriteBusy: boolean; toggleFavorite?: (id: string) => void; open?: (entry: Entry) => void;
}) {
  const [gallery, setGallery] = useState(false);
  const { data } = entry;
  const title = destinationTitle(entry, lang);
  const continent = destinationContinent(entry);
  const location = [data.province ?? (entry.kind === 'indonesia' ? t('indonesia') : destinationCountry(entry)), continent && t(continent)]
    .filter(Boolean).join(' · ');
  const progress = savingsProgress(data.budget_idr, data.saved_idr);
  const regionDetails = relatedEntries.filter(item => item.kind === 'experiences' && (entry.related.includes(item.id) || item.related.includes(entry.id)));
  const description = entryDescription(data, lang) ?? (lang === 'id' ? null : data.description);
  return <article className="map-preview" aria-label={title}>
    {photos[0] && <button type="button" className="map-preview-cover" aria-label={t('viewPhoto')} onClick={() => setGallery(true)}>
      <DestinationPicture photo={photos[0]} t={t} eager />
      <span><Images size={16} aria-hidden="true" /> {new Intl.NumberFormat(locales[lang]).format(photos.length)}</span>
    </button>}
    <div className="map-preview-copy">
      <h3>{title}</h3>
      {location && <small>{location}</small>}
      {data.coordinate_label && <small>{data.coordinate_label}</small>}
      {description && <p className="line-clamp-3">{description}</p>}
      <dl className="map-preview-facts">
        <div><dt>{t('visit_status')}</dt><dd>{t(data.visit_status ?? 'visitUnknown')}</dd></div>
        {data.target_age != null && <div><dt>{t('target_age')}</dt><dd>{new Intl.NumberFormat(locales[lang]).format(data.target_age)}</dd></div>}
        {data.budget_idr != null && <div><dt>{t('budget_idr')}</dt><dd>{money(data.budget_idr, lang, t)}</dd></div>}
        {data.saved_idr != null && <div><dt>{t('saved_idr')}</dt><dd>{money(data.saved_idr, lang, t)}{progress != null && ` · ${new Intl.NumberFormat(locales[lang], { style: 'percent' }).format(progress / 100)}`}</dd></div>}
      </dl>
      {(data.activities || regionDetails.length > 0) && <details><summary>{t('activities')}</summary>
        {data.activities && <p className="preserve-lines">{data.activities}</p>}
        {regionDetails.length > 0 && <ul>{regionDetails.map(item => <li key={item.id}>
          <button className="text-link" type="button" onClick={() => open?.(item)}>{destinationTitle(item, lang)}</button>
        </li>)}</ul>}
      </details>}
      <div className="route-actions">
        <Button variant="secondary" type="button" onClick={() => open?.(entry)}>{t('mapDetails')} <ArrowUpRight size={15} /></Button>
        {toggleFavorite && <Button variant="icon" type="button" aria-label={t('toggleFavorite')} aria-pressed={favorite}
          disabled={favoriteBusy} onClick={() => toggleFavorite(entry.id)}><Heart size={16} fill={favorite ? 'currentColor' : 'none'} /></Button>}
      </div>
    </div>
    <DestinationFeatureCredit photo={photos[0]} t={t} />
    {gallery && <PhotoLightbox {...{ photos, title, t }} close={() => setGallery(false)} />}
  </article>;
}
