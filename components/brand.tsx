import Link from 'next/link';

export function Brand({ destination = '/' }: { destination?: string }) {
  return <Link href={destination} className="brand" aria-label="LifeAtlas">
    <svg className="brand-mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <circle cx="20" cy="20" r="15" stroke="currentColor" strokeWidth="1.3" />
      <path d="M20 0 23 17 40 20 23 23 20 40 17 23 0 20 17 17Z" fill="currentColor" />
      <path d="m10 10 10 6 10-6-6 10 6 10-10-6-10 6 6-10Z" fill="currentColor" />
      <circle cx="20" cy="20" r="2" fill="var(--mark-center, var(--surface))" />
    </svg>
    <span>Life<span className="brand-accent">Atlas</span></span>
  </Link>;
}

export function PhotoCredit() {
  return <span className="photo-credit">
    <a href="https://commons.wikimedia.org/wiki/File:Gunung_Bromo_sunrise_-_Indonesia.jpg" target="_blank" rel="noreferrer">Thomas Fuhrmann</a>
    {' · '}<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
  </span>;
}
