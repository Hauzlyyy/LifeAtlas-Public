import { seedWithNepal, type Seed } from './seed.ts';

// Deliberately fictional workspace content for CI and local demonstrations.
export const demoSeed: Seed = seedWithNepal({
  schema_version: 1,
  project: { name: 'LifeAtlas demo', default_visibility: 'private', timezone: 'Asia/Jakarta', currency: 'IDR' },
  source_note: 'Synthetic examples for local demonstration and tests.',
  profile: {
    full_name: 'Demo Atlas Explorer', nickname: 'Explorer', birth_date: '2000-03-20',
    motto: 'A plan can start with a single walk.', avatar: null, career_aspirations: ['Museum exhibit designer'],
  },
  destinations_international: [
    { id: 'demo-iceland', title: 'Islandia', name_en: 'Iceland', name_zh: '冰岛', country_or_region: 'Islandia', country_code: 'IS', continent: 'europe', flag: '🇮🇸', status: 'planned' },
    { id: 'demo-scotland', title: 'Skotlandia', country_or_region: 'Skotlandia', status: 'unconfirmed' },
  ],
  destinations_indonesia: [
    { id: 'demo-bandung', title: 'Bandung', province: 'Jawa Barat', status: 'unconfirmed' },
  ],
  life_goals: [{ id: 'demo-goal', title: 'Susun album arsitektur', status: 'planned', target_age: null }],
  wishlist: [{ id: 'demo-wishlist', title: 'Buku sketsa demo', category: 'Alat tulis', status: 'planned', price_idr: null, saved_idr: null }],
  experiences: [{ id: 'demo-experience', title: 'Jalan kaki sambil menggambar', status: 'unconfirmed' }],
  skill_groups: [{ title: 'Kreatif', items: [{ id: 'demo-skill', title: 'Ilustrasi tinta', current_proficiency: null }] }],
  age_chapters: [
    { id: 'demo-chapter-25', age: 25, start_date: '2025-03-20', end_date_exclusive: '2026-03-20', title: 'Mulai dari lingkungan sekitar',
      items: [{ id: 'demo-step-1', title: 'Buat indeks referensi' }, { id: 'demo-step-2', title: 'Pilih media gambar' }] },
    { id: 'demo-chapter-26', age: 26, start_date: '2026-03-20', end_date_exclusive: '2027-03-20', title: 'Terbitkan karya',
      items: [{ id: 'demo-step-3', title: 'Susun halaman contoh' }, { id: 'demo-step-4', title: 'Sunting satu esai' }] },
  ],
  achievements: [{ id: 'demo-achievement', title: 'Menyelesaikan zine contoh', status: 'reported' }],
  other_wishes: [{ title: 'Eksperimen', items: [{ id: 'demo-wish', title: 'Belajar mencetak risograf' }] }],
  quotes: ['Coba satu rute baru setiap bulan.'],
});
