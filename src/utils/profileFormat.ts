import type { AppLanguage } from '../i18n/locales';
import { tr } from '../i18n/locales';
import type { ChessPlatform, TimeClass } from '../types/profile';

export function platformName(platform: ChessPlatform): string {
  return platform === 'lichess' ? 'Lichess' : 'Chess.com';
}

export function timeClassLabel(timeClass: TimeClass): string {
  switch (timeClass) {
    case 'bullet':
      return tr('Bullet');
    case 'blitz':
      return tr('Blitz');
    case 'rapid':
      return tr('Rapid');
    case 'classical':
      return tr('Classical');
    case 'daily':
      return tr('Daily');
    default:
      return tr('Other');
  }
}

function intlLocale(lang: AppLanguage): string {
  if (lang === 'ru') return 'ru-RU';
  if (lang === 'es') return 'es-ES';
  return 'en-GB';
}

export function openingFromEcoUrl(ecoUrl: string | undefined): string | undefined {
  if (!ecoUrl) return undefined;
  const tail = ecoUrl.split('/').filter(Boolean).pop();
  if (!tail) return undefined;
  let decoded = tail;
  try {
    decoded = decodeURIComponent(tail);
  } catch {
    decoded = tail;
  }
  const clean = decoded
    .replace(/-\d+\.{1,3}.*$/, '')
    .replace(/-/g, ' ')
    .trim();
  return clean || undefined;
}

export function cleanUrlName(value?: string): string {
  if (!value) return '';
  if (!value.startsWith('http')) return value;
  const tail = value.split('/').filter(Boolean).pop() ?? '';
  try {
    return decodeURIComponent(tail)
      .replace(/-\d+\.{1,3}.*$/, '')
      .replace(/-/g, ' ')
      .trim();
  } catch {
    return tail.replace(/-\d+\.{1,3}.*$/, '').replace(/-/g, ' ').trim();
  }
}

export function resolveOpeningMeta(
  eco?: string,
  opening?: string
): { eco: string; opening: string; openingLine: string } {
  const rawEco = eco?.trim();
  const safeEco = rawEco && /^[A-E]\d{2}$/i.test(rawEco) ? rawEco.toUpperCase() : '';
  const safeOpening =
    cleanUrlName(opening) || (rawEco?.startsWith('http') ? cleanUrlName(rawEco) : '');
  const openingLine = safeOpening
    ? safeEco
      ? `${safeEco} · ${safeOpening}`
      : safeOpening
    : safeEco;
  return { eco: safeEco, opening: safeOpening, openingLine };
}

export function formatGameDate(ms: number, lang: AppLanguage): string {
  if (!ms) return '';
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatSyncTime(ms: number, lang: AppLanguage): string {
  if (!ms) return '—';
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}
