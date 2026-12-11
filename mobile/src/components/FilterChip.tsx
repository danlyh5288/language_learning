import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { colors, styles } from "../theme";

export function FilterChip({
  active,
  label,
  count,
  icon,
  color,
  onPress,
}: {
  active: boolean;
  label: string;
  count?: number;
  icon?: ReactNode;
  color?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count !== undefined ? `${label}${count}` : undefined}
      style={[
        styles.chip,
        count === undefined ? styles.tagChoiceChip : null,
        active ? styles.chipActive : null,
      ]}
      onPress={onPress}
    >
      {icon ?? (
        <View
          style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color ?? colors.muted }}
        />
      )}
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]} numberOfLines={1}>
        {label}
      </Text>
      {count !== undefined ? <Text style={styles.countPill}>{count}</Text> : null}
    </Pressable>
  );
}
