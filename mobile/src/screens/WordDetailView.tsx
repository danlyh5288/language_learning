import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { TagRecord, WordInput } from "../../../shared/types";
import { FilterChip } from "../components/FilterChip";
import { AlertCircle, Check, ChevronLeft, Plus, Trash2 } from "../components/icons";
import type { MobileWordRecord, PendingRecording } from "../data/types";
import { colors, styles } from "../theme";
import { AudioRecorderPanel } from "./AudioRecorderPanel";

type WordDetailViewProps = {
  isCreating: boolean;
  selectedWord: MobileWordRecord | null;
  draft: WordInput;
  tags: TagRecord[];
  newTagName: string;
  duplicateWord: MobileWordRecord | null;
  pendingRecording: PendingRecording | null;
  canSave: boolean;
  isSaving: boolean;
  message: string | null;
  error: string | null;
  onClose: () => void;
  onDelete: () => void;
  onDraftChange: (partial: Partial<WordInput>) => void;
  onNewTagNameChange: (name: string) => void;
  onCreateTag: () => void;
  onDiscardRecording: () => void;
  onPreviewRecording: (recording: PendingRecording) => void;
  onSave: () => void;
};

export function WordDetailView({
  isCreating,
  selectedWord,
  draft,
  tags,
  newTagName,
  duplicateWord,
  pendingRecording,
  canSave,
  isSaving,
  message,
  error,
  onClose,
  onDelete,
  onDraftChange,
  onNewTagNameChange,
  onCreateTag,
  onDiscardRecording,
  onPreviewRecording,
  onSave,
}: WordDetailViewProps) {
  const detailTitle = isCreating ? "新词条" : (selectedWord?.text ?? "词条详情");

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.screen}
    >
      <SafeAreaView style={styles.flex1} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <View style={styles.brandCluster}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="返回词条列表"
              style={styles.iconButton}
              onPress={onClose}
            >
              <ChevronLeft size={22} color={colors.muted} />
            </Pressable>
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.appSubtitle}>词条详情</Text>
              <Text style={[styles.appTitle, { fontSize: 20 }]} numberOfLines={1}>
                {detailTitle}
              </Text>
            </View>
          </View>
          {selectedWord ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="删除词条"
              style={[styles.iconButton, styles.dangerIconButton]}
              onPress={onDelete}
            >
              <Trash2 size={18} color={colors.danger} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          style={styles.flex1}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.detailCard}>
            <Text style={styles.detailTitle}>{detailTitle}</Text>

            <View style={[styles.field, { marginTop: 18 }]}>
              <Text style={styles.label}>词条</Text>
              <TextInput
                accessibilityLabel="词条"
                style={styles.input}
                value={draft.text}
                placeholder="例如：侬好"
                placeholderTextColor={colors.faint}
                onChangeText={(text) => onDraftChange({ text })}
              />
            </View>

            {duplicateWord ? (
              <View style={styles.inlineWarning}>
                <AlertCircle size={16} color={colors.warning} />
                <Text style={styles.inlineWarningText}>已有同名词条：{duplicateWord.text}</Text>
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>标签</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.tagChoiceScroll}
                contentContainerStyle={styles.tagChoiceRail}
              >
                <FilterChip
                  label="未分类"
                  color={colors.faint}
                  active={draft.tagId === null}
                  onPress={() => onDraftChange({ tagId: null })}
                />
                {tags.map((tag) => (
                  <FilterChip
                    key={tag.id}
                    label={tag.name}
                    color={tag.color}
                    active={draft.tagId === tag.id}
                    onPress={() => onDraftChange({ tagId: tag.id })}
                  />
                ))}
              </ScrollView>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>新建标签</Text>
              <View style={styles.inlineCreate}>
                <TextInput
                  accessibilityLabel="新建标签名称"
                  style={[styles.input, styles.flex1]}
                  value={newTagName}
                  placeholder="如：第一课"
                  placeholderTextColor={colors.faint}
                  onChangeText={onNewTagNameChange}
                  onSubmitEditing={onCreateTag}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="新建标签"
                  style={styles.iconButton}
                  onPress={onCreateTag}
                >
                  <Plus size={18} color={colors.muted} />
                </Pressable>
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>音调备注</Text>
              <TextInput
                accessibilityLabel="音调备注"
                multiline
                style={[styles.input, styles.textArea]}
                value={draft.toneNote}
                placeholder="记录老师提示、调值、近似音或易错点"
                placeholderTextColor={colors.faint}
                onChangeText={(toneNote) => onDraftChange({ toneNote })}
              />
            </View>

            <AudioRecorderPanel
              word={selectedWord}
              pendingRecording={pendingRecording}
              onDiscard={onDiscardRecording}
              onPreview={onPreviewRecording}
            />

            <View style={styles.detailActions}>
              <View style={styles.flex1}>
                {error ? <Text style={styles.statusError}>{error}</Text> : null}
                {message && !error ? <Text style={styles.statusOk}>{message}</Text> : null}
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={!canSave}
                style={[styles.primaryButton, !canSave ? styles.primaryButtonDisabled : null]}
                onPress={onSave}
              >
                <Check size={17} color="#ffffff" />
                <Text style={styles.primaryButtonText}>{isSaving ? "保存中" : "保存"}</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}
