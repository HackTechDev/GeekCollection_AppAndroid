import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

export type Bar = { key: string; label: string; value: number };

type Props = {
  bars: Bar[];
  /** Appui sur une barre (sinon les barres ne sont pas cliquables). */
  onPress?: (bar: Bar) => void;
  /** Texte lu par TalkBack pour chaque barre, par exemple « exemplaires ». */
  unit: string;
};

/**
 * Barres horizontales d'une seule série : libellé à gauche, barre, valeur au bout.
 * Une seule couleur (pas de légende : le titre de la carte nomme la série) ; la valeur est écrite
 * en clair, ce qui rend la liste lisible sans se fier à la longueur ni à la couleur.
 */
export function BarList({ bars, onPress, unit }: Props) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <View style={styles.list}>
      {bars.map((bar) => {
        const content = (
          <>
            <Text style={styles.label} numberOfLines={1}>
              {bar.label}
            </Text>
            <View style={styles.track}>
              {/* Au moins 2 % pour qu'une petite valeur reste visible. */}
              <View style={[styles.bar, { width: `${Math.max(2, (bar.value / max) * 100)}%` }]} />
            </View>
            <Text style={styles.value}>{bar.value.toLocaleString('fr-FR')}</Text>
            {onPress && <Text style={styles.chevron}>›</Text>}
          </>
        );
        const a11y = `${bar.label} : ${bar.value} ${unit}`;
        return onPress ? (
          <Pressable
            key={bar.key}
            onPress={() => onPress(bar)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`${a11y}. Afficher ces exemplaires`}
          >
            {content}
          </Pressable>
        ) : (
          <View key={bar.key} style={styles.row} accessible accessibilityLabel={a11y}>
            {content}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  // Ligne haute de 36 : cible tactile confortable, barre fine (12) au milieu.
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 36, gap: 10, borderRadius: 6, paddingHorizontal: 4 },
  pressed: { backgroundColor: colors.primarySoft },
  label: { width: 104, fontSize: 13, color: colors.text },
  track: { flex: 1, height: 12, justifyContent: 'center' },
  // Bout arrondi à 4, côté ligne de base carré.
  bar: {
    height: 12,
    backgroundColor: colors.primary,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  value: { minWidth: 40, fontSize: 13, fontWeight: '600', color: colors.text, textAlign: 'right', fontVariant: ['tabular-nums'] },
  chevron: { fontSize: 18, color: colors.textMuted, marginLeft: -4 },
});
