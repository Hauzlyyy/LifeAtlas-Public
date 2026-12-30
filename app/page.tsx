import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Brand } from '@/components/brand';
import { OfflineNotice, PwaControls } from '@/components/pwa';
import { Landscape } from '@/components/landscape';

export default function Home() {
  return <main className="landing">
    <Landscape>
      <header className="landing-header">
        <Brand />
        <nav aria-label="Jelajahi LifeAtlas">
          <Link href="/atlas?view=destinations">Destinasi</Link>
          <Link href="/atlas?view=planner">Perencana</Link>
          <Link href="/atlas?view=journal">Jurnal</Link>
        </nav>
        <Link href="/atlas" className="button">Buka atlas <ArrowUpRight size={16} /></Link>
      </header>
      <div className="landing-content">
        <OfflineNotice />
        <p className="eyebrow">Atlas kehidupan pribadi</p>
        <h1>Satu atlas untuk<br /><em>semua mimpimu.</em></h1>
        <p className="landing-intro">Tandai tempat impian, susun rencana, dan simpan cerita di setiap langkahmu.</p>
        <Link href="/atlas" className="button">Buka LifeAtlas <ArrowRight size={18} /></Link>
        <PwaControls />
      </div>
    </Landscape>
  </main>;
}
