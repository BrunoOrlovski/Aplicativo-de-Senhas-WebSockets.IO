import type { SectorColor } from '../shared/types';

export const SECTOR_STYLES: Record<
  SectorColor,
  {
    bg: string;
    border: string;
    text: string;
    badge: string;
    solid: string;
  }
> = {
  blue: {
    bg: 'bg-blue-500/15 hover:bg-blue-500/25',
    border: 'border-blue-500/40',
    text: 'text-blue-300',
    badge: 'bg-blue-500/20 text-blue-300 border-blue-400/30',
    solid: 'bg-blue-600 hover:bg-blue-500 text-white',
  },
  emerald: {
    bg: 'bg-emerald-500/15 hover:bg-emerald-500/25',
    border: 'border-emerald-500/40',
    text: 'text-emerald-300',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
    solid: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  },
  amber: {
    bg: 'bg-amber-500/15 hover:bg-amber-500/25',
    border: 'border-amber-500/40',
    text: 'text-amber-300',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
    solid: 'bg-amber-600 hover:bg-amber-500 text-white',
  },
  purple: {
    bg: 'bg-purple-500/15 hover:bg-purple-500/25',
    border: 'border-purple-500/40',
    text: 'text-purple-300',
    badge: 'bg-purple-500/20 text-purple-300 border-purple-400/30',
    solid: 'bg-purple-600 hover:bg-purple-500 text-white',
  },
  rose: {
    bg: 'bg-rose-500/15 hover:bg-rose-500/25',
    border: 'border-rose-500/40',
    text: 'text-rose-300',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-400/30',
    solid: 'bg-rose-600 hover:bg-rose-500 text-white',
  },
  cyan: {
    bg: 'bg-cyan-500/15 hover:bg-cyan-500/25',
    border: 'border-cyan-500/40',
    text: 'text-cyan-300',
    badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30',
    solid: 'bg-cyan-600 hover:bg-cyan-500 text-white',
  },
};

export function getSectorStyle(color?: string) {
  return SECTOR_STYLES[(color as SectorColor) || 'blue'] || SECTOR_STYLES.blue;
}
