'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, ArrowUpRight, MapPin } from 'lucide-react';
import type { Language } from '@/lib/model';
import { translate } from '@/lib/i18n';
import { nepalPhotos } from '@/lib/landscapes';
import { PhotoCredit } from './brand';

const landscapes = [
  { path: '/bromo.webp', name: { id: 'Gunung Bromo', en: 'Mount Bromo', zh: '布罗莫火山' },
    place: { id: 'Jawa Timur, Indonesia', en: 'East Java, Indonesia', zh: '印度尼西亚，东爪哇' },
    alt: { id: 'Matahari terbit di atas pegunungan Bromo', en: 'Sunrise over the Bromo mountains', zh: '布罗莫群山上的日出' } },
  { ...nepalPhotos[0], name: { id: 'Annapurna', en: 'Annapurna', zh: '安纳普尔纳' },
    place: { id: 'Pokhara, Nepal', en: 'Pokhara, Nepal', zh: '尼泊尔，博卡拉' } },
  { ...nepalPhotos[1], name: { id: 'Durbar Square', en: 'Durbar Square', zh: '杜巴广场' },
    place: { id: 'Kathmandu, Nepal', en: 'Kathmandu, Nepal', zh: '尼泊尔，加德满都' } },
];

export function Landscape({ children, lang = 'id', explore }: {
  children?: ReactNode; lang?: Language; explore?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const scene = landscapes[index];
  const t = translate(lang);
  const change = (step: number) => setIndex(i => (i + step + landscapes.length) % landscapes.length);

  return <section className={explore ? 'landscape dashboard-hero' : 'landscape landing-hero'}>
    <Image key={scene.path} src={scene.path} alt={scene.alt[lang]} fill unoptimized
      loading="eager" fetchPriority="high" className="landscape-image" />
    {children}
    {explore && <div className="landscape-title" aria-live="polite" aria-atomic="true">
      <p><MapPin size={15} />{scene.place[lang]}</p>
      <h2>{scene.name[lang]}</h2>
      <button type="button" className="button" onClick={explore}>{t('explore')}<ArrowUpRight size={16} /></button>
    </div>}
    <div className="landscape-controls">
      <button type="button" onClick={() => change(-1)} aria-label={t('previousPhoto')}><ArrowLeft size={18} /></button>
      <button type="button" onClick={() => change(1)} aria-label={t('nextPhoto')}><ArrowRight size={18} /></button>
      <span aria-hidden="true">0{index + 1}<i />0{landscapes.length}</span>
    </div>
    <div className="landscape-credit">
      {!explore && <span aria-live="polite"><MapPin size={15} />{scene.name[lang]} · {scene.place[lang]}</span>}
      {'credit' in scene ? <span className="photo-credit">
        <a href={scene.source} target="_blank" rel="noreferrer">{scene.credit}</a>
        {' · '}<a href={scene.license_url} target="_blank" rel="noreferrer">{scene.license}</a>
      </span> : <PhotoCredit />}
    </div>
  </section>;
}
