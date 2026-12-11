import { FlatList, Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type TagRecord, UNTAGGED_FILTER_ID } from "../../../shared/types";
import { FilterChip } from "../components/FilterChip";
import { AlertCircle, ListMusic, Plus, Search, Tag, X } from "../components/icons";
import { WordListItem } from "../components/WordListItem";
import type { MobileWordRecord } from "../data/types";
import { colors, styles } from "../theme";

const appLogo = require("../../../assets/app-logo-1024.png");

type WordListViewProps = {
  words: MobileWordRecord[];
  totalWordCount: number;
  untaggedCount: number;
  tags: TagRecord[];
  query: string;
  activeTagId: string | null;
  isLoading: boolean;
  error: string | null;
  onQueryChange: (query: string) => void;
  onSelectTag: (tagId: string | null) => void;
  onStartNewWord: () => void;
  onSelectWord: (word: MobileWordRecord) => void;
};

export function WordListView({
  words,
  totalWordCount,
  untaggedCount,
  tags,
  query,
  activeTagId,
  isLoading,
  error,
  onQueryChange,
  onSelectTag,
  onStartNewWord,
  onSelectWord,
}: WordListViewProps) {
  return (
    <SafeAreaView style={styles.flex1} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <View style={styles.brandCluster}>
          <Image source={appLogo} style={styles.logo} accessibilityIgnoresInvertColors />
          <View>
            <Text style={styles.appTitle}>发音词库</Text>
            <Text style={styles.appSubtitle}>本地移动模式</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="添加词条"
          style={styles.primaryButton}
          onPress={onStartNewWord}
        >
          <Plus size={18} color="#ffffff" />
          <Text style={styles.primaryButtonText}>添加</Text>
        </Pressable>
      </View>

      <View style={styles.searchBox}>
        <Search size={17} color={colors.faint} />
        <TextInput
          accessibilityLabel="搜索词条"
          style={styles.searchInput}
          value={query}
          placeholder="搜索词、备注或 #标签"
          placeholderTextColor={colors.faint}
          onChangeText={onQueryChange}
        />
        {query ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清空搜索"
            onPress={() => onQueryChange("")}
          >
            <X size={17} color={colors.faint} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRailScroll}
        contentContainerStyle={styles.filterRail}
      >
        <FilterChip
          active={activeTagId === null}
          icon={
            <ListMusic
              size={15}
              color={activeTagId === null ? colors.primaryStrong : colors.muted}
            />
          }
          label="全部"
          count={totalWordCount}
          onPress={() => onSelectTag(null)}
        />
        <FilterChip
          active={activeTagId === UNTAGGED_FILTER_ID}
          icon={
            <Tag
              size={15}
              color={activeTagId === UNTAGGED_FILTER_ID ? colors.primaryStrong : colors.muted}
            />
          }
          label="未分类"
          count={untaggedCount}
          onPress={() => onSelectTag(UNTAGGED_FILTER_ID)}
        />
        {tags.map((tag) => (
          <FilterChip
            key={tag.id}
            active={activeTagId === tag.id}
            color={tag.color}
            label={tag.name}
            count={tag.wordCount}
            onPress={() => onSelectTag(tag.id)}
          />
        ))}
      </ScrollView>

      <Text style={styles.listMeta}>{isLoading ? "加载中" : `${words.length} 个词条`}</Text>
      {error ? (
        <View style={[styles.inlineWarning, { marginHorizontal: 16 }]}>
          <AlertCircle size={16} color={colors.warning} />
          <Text style={styles.inlineWarningText}>{error}</Text>
        </View>
      ) : null}

      <FlatList
        data={words}
        keyExtractor={(word) => word.id}
        renderItem={({ item }) => <WordListItem word={item} onPress={() => onSelectWord(item)} />}
        contentContainerStyle={words.length === 0 ? { flexGrow: 1 } : { paddingBottom: 16 }}
        ListEmptyComponent={
          <View style={styles.centeredState}>
            <Text style={styles.emptyTitle}>暂无匹配词条</Text>
            <Text style={[styles.mutedText, { marginTop: 6 }]}>
              添加课堂词汇、标签和自己的发音录音。
            </Text>
            <Pressable
              accessibilityRole="button"
              style={[styles.secondaryButton, { marginTop: 16 }]}
              onPress={onStartNewWord}
            >
              <Plus size={16} color={colors.primaryStrong} />
              <Text style={styles.secondaryButtonText}>添加第一个词</Text>
            </Pressable>
          </View>
        }
      />
    </SafeAreaView>
  );
}
