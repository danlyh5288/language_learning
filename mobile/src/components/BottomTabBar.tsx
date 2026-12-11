import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ListMusic, UserRound } from "./icons";
import { colors, styles } from "../theme";

export type MobileTab = "home" | "account";

const TABS: Array<{ id: MobileTab; label: string; Icon: typeof ListMusic }> = [
  { id: "home", label: "词库", Icon: ListMusic },
  { id: "account", label: "账户", Icon: UserRound },
];

export function BottomTabBar({
  activeTab,
  onChange,
}: {
  activeTab: MobileTab;
  onChange: (tab: MobileTab) => void;
}) {
  return (
    <SafeAreaView style={styles.bottomTabSafeArea} edges={["bottom", "left", "right"]}>
      <View style={styles.bottomTabBar}>
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.bottomTabButton, active ? styles.bottomTabButtonActive : null]}
              onPress={() => onChange(id)}
            >
              <Icon size={20} color={active ? colors.primaryStrong : colors.muted} />
              <Text style={[styles.bottomTabText, active ? styles.bottomTabTextActive : null]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
