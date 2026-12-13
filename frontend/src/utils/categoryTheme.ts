import {
  Briefcase,
  Calendar,
  Cpu,
  Music,
  Sparkles,
  Trophy,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface CategoryVisualTheme {
  bannerBg: string;
  accentText: string;
  badgeBg: string;
  Icon: LucideIcon;
}

const THEMES: Array<{ keywords: string[]; theme: CategoryVisualTheme }> = [
  {
    keywords: ['music', 'concert', 'jazz', 'festival'],
    theme: {
      bannerBg: 'bg-indigo-50 border-indigo-100',
      accentText: 'text-indigo-600',
      badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      Icon: Music,
    },
  },
  {
    keywords: ['tech', 'software', 'ai', 'code', 'cloud', 'summit'],
    theme: {
      bannerBg: 'bg-sky-50 border-sky-100',
      accentText: 'text-sky-600',
      badgeBg: 'bg-sky-50 text-sky-700 border-sky-200',
      Icon: Cpu,
    },
  },
  {
    keywords: ['sport', 'run', 'marathon', 'cricket', 'football', 'fitness'],
    theme: {
      bannerBg: 'bg-emerald-50 border-emerald-100',
      accentText: 'text-emerald-600',
      badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      Icon: Trophy,
    },
  },
  {
    keywords: ['theatre', 'theater', 'drama', 'art', 'comedy', 'film'],
    theme: {
      bannerBg: 'bg-rose-50 border-rose-100',
      accentText: 'text-rose-600',
      badgeBg: 'bg-rose-50 text-rose-700 border-rose-200',
      Icon: Sparkles,
    },
  },
  {
    keywords: ['workshop', 'class', 'design', 'craft'],
    theme: {
      bannerBg: 'bg-amber-50 border-amber-100',
      accentText: 'text-amber-600',
      badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
      Icon: Wrench,
    },
  },
  {
    keywords: ['business', 'finance', 'startup', 'leadership'],
    theme: {
      bannerBg: 'bg-slate-100 border-slate-200',
      accentText: 'text-slate-700',
      badgeBg: 'bg-slate-100 text-slate-700 border-slate-200',
      Icon: Briefcase,
    },
  },
];

const DEFAULT_THEME: CategoryVisualTheme = {
  bannerBg: 'bg-indigo-50/70 border-indigo-100',
  accentText: 'text-indigo-600',
  badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Icon: Calendar,
};

export function getCategoryTheme(category: string): CategoryVisualTheme {
  const normalized = category.trim().toLowerCase();
  const match = THEMES.find((entry) =>
    entry.keywords.some((keyword) => normalized.includes(keyword))
  );
  return match ? match.theme : DEFAULT_THEME;
}
