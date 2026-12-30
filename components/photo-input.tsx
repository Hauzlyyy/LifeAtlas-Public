'use client';

import Image from 'next/image';
import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Translate } from '@/lib/i18n';
import { photoTypes } from '@/lib/photo-limits';
import { preparePhoto } from '@/lib/photo-upload';

export type PhotoChoice = null | 'preparing' | 'invalid' | { source: File; file: File; preview: string };

function size(bytes: number) {
  return bytes < 1024 * 1024 ? Math.ceil(bytes / 1024) + ' KiB' : (bytes / 1024 / 1024).toFixed(2) + ' MiB';
}

export function PhotoInput({ value, onChange, t, cloud, disabled, currentId }: {
  value: PhotoChoice; onChange: (choice: PhotoChoice) => void; t: Translate;
  cloud: boolean; disabled?: boolean; currentId?: string;
}) {
  const generation = useRef(0);
  const selected = value && typeof value === 'object' ? value : null;
  const preview = selected?.preview;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => { generation.current++; }, []);

  async function select(source: File | null) {
    const request = ++generation.current;
    if (!source) { onChange(null); return; }
    onChange('preparing');
    try {
      const file = await preparePhoto(source, cloud);
      if (request === generation.current) onChange({ source, file, preview: URL.createObjectURL(file) });
    } catch {
      if (request === generation.current) onChange('invalid');
    }
  }

  const src = preview ?? (currentId ? `/api/media/${currentId}?thumb=1` : null);
  return <div className="photo-input">
    <div className="photo-picker">
      <label>
        <input type="file" accept={photoTypes.join(',')} disabled={disabled}
          onChange={event => {
            const source = event.target.files?.[0];
            event.target.value = '';
            if (source) void select(source);
          }} />
        {src ? <Image src={src} width={72} height={58} unoptimized alt="" /> :
          <span className="photo-symbol"><ImagePlus size={21} strokeWidth={1.6} /></span>}
        <span>
          <strong>{selected ? selected.source.name : src ? t('replacePhoto') : t('selectPhoto')}</strong>
          <small role="status">{value === 'preparing' ? <><LoaderCircle size={14} />{t('preparingPhoto')}</> :
            selected ? <>{size(selected.source.size)}{selected.file !== selected.source &&
              <> → {size(selected.file.size)} · {t('optimizedPhoto')}</>}</> : t('photoHint')}</small>
        </span>
      </label>
      {value && <button type="button" className="button button-icon" aria-label={t('clearPhoto')} onClick={() => void select(null)}>
        <X size={17} />
      </button>}
    </div>
    {value === 'invalid' && <p role="alert" className="error-text">{t('image')}</p>}
  </div>;
}
