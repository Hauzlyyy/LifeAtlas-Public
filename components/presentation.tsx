'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { GlobeQuality } from '@/lib/model';

const Presentation = createContext({ globeQuality: 'auto' as GlobeQuality, reduced: false });

export function PresentationProvider({ children, globeQuality, reduced }: { children: ReactNode; globeQuality: GlobeQuality; reduced: boolean }) {
  return <Presentation value={{ globeQuality, reduced }}>{children}</Presentation>;
}

export function usePresentation() {
  return useContext(Presentation);
}
