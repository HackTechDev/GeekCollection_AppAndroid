import { router } from 'expo-router';
import { useMemo, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { LibraryItem } from '../api/client';
import { type Bar, BarList } from '../components/BarList';
import { useLibrary } from '../context/LibraryContext';
import { colors, radius } from '../theme';
import { formatRank, formatRelative, itemFormats } from '../utils/format';

// Statistiques calculées sur la copie locale : aucun appel réseau, disponibles hors ligne.

const TOP_DIRECTORS = 10;

type Stats = {
  copies: number;
  films: number;
  seenFilms: number;
  loaned: number;
  formats: Bar[];
  decades: Bar[];
  workTypes: Bar[];
  packagings: Bar[];
  directors: Bar[];
  addedByYear: Bar[];
};

/** Compte les valeurs, puis les trie (par défaut : de la plus fréquente à la moins fréquente). */
function tally(
  entries: Iterable<{ key: string; label: string }>,
  order: (a: Bar, b: Bar) => number = (a, b) => b.value - a.value || a.label.localeCompare(b.label, 'fr'),
): Bar[] {
  const map = new Map<string, Bar>();
  for (const { key, label } of entries) {
    const bar = map.get(key) ?? { key, label, value: 0 };
    bar.value++;
    map.set(key, bar);
  }
  return [...map.values()].sort(order);
}

function computeStats(items: LibraryItem[]): Stats {
  // Un film possédé en plusieurs exemplaires ne compte qu'une fois pour les films, les vus et les
  // réalisateurs (« seen » vaut pour le film, quel que soit l'exemplaire).
  const films = new Map<number, LibraryItem>();
  for (const item of items) {
    if (item.movie && !films.has(item.movie.id)) films.set(item.movie.id, item);
  }
  const filmList = [...films.values()];

  return {
    copies: items.length,
    films: films.size,
    seenFilms: filmList.filter((i) => i.seen).length,
    loaned: items.filter((i) => i.loaned).length,
    // Un combo DVD + Blu-ray compte dans chaque support, comme sur le site.
    formats: tally(
      items.flatMap((i) => itemFormats(i).map((f) => ({ key: f.code, label: f.label }))),
      (a, b) => formatRank(a.key) - formatRank(b.key),
    ),
    decades: tally(
      filmList.flatMap((i) => {
        const year = i.movie?.year;
        if (!year) return [];
        const decade = Math.floor(year / 10) * 10;
        return [{ key: String(decade), label: `Années ${decade}` }];
      }),
      (a, b) => Number(a.key) - Number(b.key),
    ),
    workTypes: tally(
      filmList.flatMap((i) => (i.movie ? [{ key: i.movie.work_type, label: i.movie.work_type_label }] : [])),
    ),
    packagings: tally(
      items.flatMap((i) => (i.packaging ? [{ key: i.packaging, label: i.packaging_label ?? i.packaging }] : [])),
    ),
    directors: tally(filmList.flatMap((i) => (i.movie?.directors ?? []).map((d) => ({ key: d, label: d })))).slice(
      0,
      TOP_DIRECTORS,
    ),
    addedByYear: tally(
      items.flatMap((i) => {
        const year = i.added_at?.slice(0, 4);
        return year && /^\d{4}$/.test(year) ? [{ key: year, label: year }] : [];
      }),
      (a, b) => Number(a.key) - Number(b.key),
    ),
  };
}

export default function StatsScreen() {
  const { items, syncedAt } = useLibrary();
  const stats = useMemo(() => computeStats(items), [items]);

  if (items.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyIcon}>📊</Text>
        <Text style={styles.muted}>Aucune statistique : la bibliothèque est vide ou pas encore chargée.</Text>
      </View>
    );
  }

  const seenPercent = stats.films ? Math.round((stats.seenFilms / stats.films) * 100) : 0;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.tiles}>
        <Tile value={stats.copies} label="exemplaires" />
        <Tile value={stats.films} label="œuvres" />
        <Tile value={stats.loaned} label="prêtés" />
      </View>

      <Card title="Œuvres vues">
        <View style={styles.seenRow}>
          <Text style={styles.seenPercent}>{seenPercent} %</Text>
          <Text style={styles.muted}>
            {stats.seenFilms.toLocaleString('fr-FR')} sur {stats.films.toLocaleString('fr-FR')}
          </Text>
        </View>
        <View
          style={styles.meter}
          accessible
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: seenPercent }}
        >
          <View style={[styles.meterFill, { width: `${seenPercent}%` }]} />
        </View>
      </Card>

      {stats.formats.length > 0 && (
        <Card title="Formats" note="Un combo (DVD + Blu-ray…) compte dans chacun de ses supports. Touche un format pour voir ses exemplaires.">
          <BarList
            bars={stats.formats}
            unit="exemplaires"
            onPress={(bar) => router.navigate({ pathname: '/', params: { format: bar.key, t: String(Date.now()) } })}
          />
        </Card>
      )}

      {stats.decades.length > 0 && (
        <Card title="Décennies de sortie" note="Nombre d'œuvres par décennie.">
          <BarList bars={stats.decades} unit="œuvres" />
        </Card>
      )}

      {stats.workTypes.length > 1 && (
        <Card title="Types d'œuvre">
          <BarList bars={stats.workTypes} unit="œuvres" />
        </Card>
      )}

      {stats.packagings.length > 0 && (
        <Card title="Boîtiers">
          <BarList bars={stats.packagings} unit="exemplaires" />
        </Card>
      )}

      {stats.directors.length > 0 && (
        <Card title="Réalisateurs les plus présents" note={`Les ${TOP_DIRECTORS} premiers, en nombre d'œuvres.`}>
          <BarList bars={stats.directors} unit="œuvres" />
        </Card>
      )}

      {stats.addedByYear.length > 0 && (
        <Card title="Ajouts par année" note="Exemplaires ajoutés à la bibliothèque chaque année.">
          <BarList bars={stats.addedByYear} unit="exemplaires" />
        </Card>
      )}

      {syncedAt && <Text style={styles.footer}>{`D'après la copie synchronisée ${formatRelative(syncedAt)}.`}</Text>}
    </ScrollView>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={styles.tileValue}>{value.toLocaleString('fr-FR')}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle} accessibilityRole="header">
        {title}
      </Text>
      {note && <Text style={styles.note}>{note}</Text>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
  emptyIcon: { fontSize: 40 },
  muted: { color: colors.textMuted, fontSize: 14 },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center' },
  tileValue: { fontSize: 24, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  tileLabel: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 16, gap: 8 },
  cardTitle: { fontSize: 13, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.5 },
  note: { fontSize: 12, color: colors.textMuted, marginBottom: 4 },
  seenRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  seenPercent: { fontSize: 28, fontWeight: '800', color: colors.text },
  meter: { height: 12, borderRadius: 6, backgroundColor: colors.border, overflow: 'hidden' },
  meterFill: { height: 12, backgroundColor: colors.seen, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  footer: { textAlign: 'center', color: colors.textMuted, fontSize: 12 },
});
