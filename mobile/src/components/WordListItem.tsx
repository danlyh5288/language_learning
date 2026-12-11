import { Pressable, Text, View } from "react-native";
import type { MobileWordRecord } from "../data/types";
import { formatDuration } from "../format";
import { colors, styles } from "../theme";

export function WordListItem({ word, onPress }: { word: MobileWordRecord; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`打开词条 ${word.text}`}
      style={styles.wordRow}
      onPress={onPress}
    >
      <View style={[styles.playButton, !word.hasRecording ? styles.playButtonDisabled : null]}>
        <Text
          style={{
            color: word.hasRecording ? colors.primary : colors.faint,
            fontSize: 16,
            fontWeight: "800",
          }}
        >
          ▶
        </Text>
      </View>
      <View style={styles.flexCopy}>
        <View style={styles.wordTitleRow}>
          <Text style={styles.wordTitle} numberOfLines={1}>
            {word.text}
          </Text>
          <Text style={styles.duration}>
            {word.hasRecording ? formatDuration(word.audioDurationMs) : "未录音"}
          </Text>
        </View>
        <Text style={styles.notePreview} numberOfLines={1}>
          {word.toneNote || "无备注"}
        </Text>
      </View>
      <Text style={[styles.miniTag, { color: word.tagColor ?? colors.muted }]} numberOfLines={1}>
        {word.tagName ?? "未分类"}
      </Text>
    </Pressable>
  );
}
