import type { LibraryItem } from '../api/client';

/** Minuscules sans accents, comme la recherche de l'API (« Été 85 » = « ete 85 »). */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // accents détachés par NFD (diacritiques combinants)
    .toLowerCase()
    .trim();
}

/** Texte cherché pour un exemplaire : titre, titre original, réalisateurs, édition. */
export function searchableText(item: LibraryItem): string {
  const parts = [
    item.movie?.title,
    item.movie?.original_title,
    ...(item.movie?.directors ?? []),
    item.edition?.name,
    item.edition?.edition,
  ];
  return normalize(parts.filter(Boolean).join(' '));
}

/** Code pays ISO 3166 (« FR ») → drapeau emoji. */
export function countryFlag(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return code;
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

const dateFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

export function formatDateTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateTimeFormatter.format(date);
}

/**
 * Temps écoulé depuis un instant, en français courant : « à l'instant », « il y a 5 min »,
 * « il y a 2 h », « hier à 18:30 », puis la date (« 12 nov., 18:30 »).
 */
export function formatRelative(value: string | null, now: number = Date.now()): string | null {
  if (!value) return null;
  const date = new Date(value);
  const time = date.getTime();
  if (Number.isNaN(time)) return value;
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24 && new Date(now).getDate() === date.getDate()) return `il y a ${hours} h`;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (yesterday.toDateString() === date.toDateString()) {
    return `hier à ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return dateTimeFormatter.format(date);
}

export function itemTitle(item: LibraryItem): string {
  return item.movie?.title ?? item.edition?.name ?? 'Titre inconnu';
}

/** Libellés des formats, dans l'ordre chronologique des supports (celui de l'API). */
const FORMAT_LABELS: Record<string, string> = {
  vhs: 'VHS',
  laserdisc: 'LaserDisc',
  dvd: 'DVD',
  bluray: 'Blu-ray',
  bluray_3d: 'Blu-ray 3D',
  uhd_4k: '4K Ultra HD',
};
const FORMAT_ORDER = Object.keys(FORMAT_LABELS);

export type FormatInfo = { code: string; label: string };

/** Libellé d'un code de format ; un code inconnu (ajouté plus tard par l'API) s'affiche tel quel. */
export function formatLabel(code: string, fallback?: string | null): string {
  return FORMAT_LABELS[code] ?? fallback ?? code;
}

/** Rang chronologique d'un format, pour trier les filtres ; les codes inconnus vont à la fin. */
export function formatRank(code: string): number {
  const rank = FORMAT_ORDER.indexOf(code);
  return rank === -1 ? FORMAT_ORDER.length : rank;
}

/**
 * Tous les supports d'un exemplaire. Repli sur `format` seul quand `formats` manque (copie locale
 * enregistrée avant l'ajout du champ, serveur plus ancien).
 */
export function itemFormats(item: LibraryItem): FormatInfo[] {
  if (Array.isArray(item.formats) && item.formats.length > 0) {
    return item.formats.map((code) => ({
      code,
      label: formatLabel(code, code === item.format ? item.format_label : null),
    }));
  }
  return item.format ? [{ code: item.format, label: formatLabel(item.format, item.format_label) }] : [];
}

/** Image à afficher : la jaquette de l'édition, sinon l'affiche du film. */
export function itemImage(item: LibraryItem): string | null {
  return item.edition?.cover_url ?? item.movie?.poster_url ?? null;
}
