import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import type { CloudSyncStatus } from "../shared/types";
import { errorMessage } from "./src/format";
import {
  createExpoDatabaseAdapter,
  migrateVocabularyDb,
  VocabularyRepository,
} from "./src/data/vocabularyRepository";
import {
  FirebaseMobileSession,
  FirebaseVocabularyRepository,
} from "./src/data/firebaseVocabularyRepository";
import { expoRecordingFiles } from "./src/data/recordingFiles";
import {
  Check,
  Cloud,
  ListMusic,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  UserRound,
} from "./src/components/icons";
import { VocabularyScreen } from "./src/screens/VocabularyScreen";
import { colors, styles } from "./src/theme";

type MobileTab = "home" | "account";
type AuthMode = "signIn" | "signUp";

export default function App() {
  return (
    <SafeAreaProvider>
      <SQLiteProvider
        databaseName="vocabulary.sqlite"
        onInit={(db) => migrateVocabularyDb(createExpoDatabaseAdapter(db))}
      >
        <StatusBar style="dark" />
        <RepositoryBackedApp />
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}

function RepositoryBackedApp() {
  const db = useSQLiteContext();
  const adapter = useMemo(() => createExpoDatabaseAdapter(db), [db]);
  const localRepo = useMemo(() => new VocabularyRepository(adapter), [adapter]);
  const cloudRepo = useMemo(() => new FirebaseVocabularyRepository(adapter), [adapter]);
  const session = useMemo(() => new FirebaseMobileSession(adapter), [adapter]);
  const [isCloudEnabled, setIsCloudEnabled] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<AuthMode>("signIn");
  const [activeTab, setActiveTab] = useState<MobileTab>("home");
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isCloudBusy, setIsCloudBusy] = useState(false);

  const refreshCloudStatus = useCallback(
    async (enabledOverride?: boolean) => {
      setCloudStatus(await session.getStatus(enabledOverride ?? isCloudEnabled));
    },
    [session, isCloudEnabled],
  );

  useEffect(() => {
    void refreshCloudStatus().catch((c) => setCloudError(errorMessage(c)));
  }, [refreshCloudStatus]);

  async function runCloudAction(action: () => Promise<boolean | void>, successMessage?: string) {
    setIsCloudBusy(true);
    setCloudError(null);
    setCloudMessage(null);
    try {
      const next = await action();
      await refreshCloudStatus(typeof next === "boolean" ? next : undefined);
      if (successMessage) setCloudMessage(successMessage);
    } catch (caught) {
      setCloudError(errorMessage(caught));
    } finally {
      setIsCloudBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.screen}>
        {activeTab === "home" ? (
          <VocabularyScreen
            repository={isCloudEnabled ? cloudRepo : localRepo}
            recordingFiles={expoRecordingFiles}
          />
        ) : (
          <AccountScreen
            status={cloudStatus}
            authMode={authMode}
            email={email}
            password={password}
            busy={isCloudBusy}
            message={cloudMessage}
            error={cloudError}
            onAuthModeChange={setAuthMode}
            onEmailChange={setEmail}
            onPasswordChange={setPassword}
            onSubmitAuth={() => {
              if (!email.trim() || password.length < 6) return;
              const isSignIn = authMode === "signIn";
              void runCloudAction(
                async () => {
                  await (isSignIn
                    ? session.signIn({ email, password })
                    : session.signUp({ email, password }));
                  await cloudRepo.importLocalLibrary(localRepo);
                  setIsCloudEnabled(true);
                  setPassword("");
                  return true;
                },
                isSignIn ? "已登录并开启云同步" : "已注册并开启云同步",
              );
            }}
            onSendVerificationEmail={() =>
              void runCloudAction(
                () => session.sendVerificationEmail().then(() => undefined),
                "验证邮件已发送",
              )
            }
            onSignOut={() =>
              void runCloudAction(async () => {
                await session.signOut();
                setIsCloudEnabled(false);
                setPassword("");
                return false;
              }, "已退出登录")
            }
            onEnable={() =>
              void runCloudAction(async () => {
                if (!session.getCurrentUser()) throw new Error("请先登录后再开启云同步");
                await cloudRepo.importLocalLibrary(localRepo);
                setIsCloudEnabled(true);
                return true;
              }, "已开启云同步")
            }
            onDisable={() =>
              void runCloudAction(async () => {
                setIsCloudEnabled(false);
                return false;
              }, "已切回本地模式")
            }
            onRefresh={() =>
              void runCloudAction(async () => {
                if (isCloudEnabled && session.getCurrentUser())
                  await cloudRepo.processRecordingQueue();
                return isCloudEnabled;
              }, "云同步已刷新")
            }
          />
        )}
      </View>
      <BottomTabBar activeTab={activeTab} onChange={setActiveTab} />
    </View>
  );
}

function AccountScreen(props: {
  status: CloudSyncStatus | null;
  authMode: AuthMode;
  email: string;
  password: string;
  busy: boolean;
  message: string | null;
  error: string | null;
  onAuthModeChange: (mode: AuthMode) => void;
  onEmailChange: (email: string) => void;
  onPasswordChange: (password: string) => void;
  onSubmitAuth: () => void;
  onSendVerificationEmail: () => void;
  onSignOut: () => void;
  onEnable: () => void;
  onDisable: () => void;
  onRefresh: () => void;
}) {
  const { status, authMode, email, password, busy, message, error } = props;
  const signedIn = Boolean(status?.user);
  const emailVerified = status?.user?.emailVerified ?? false;
  const isSignIn = authMode === "signIn";
  const canSubmit = email.trim().length > 0 && password.length >= 6 && !busy;
  const statusText = status?.isEnabled
    ? status.pendingRecordingUploads > 0
      ? `云端模式 · ${status.pendingRecordingUploads} 个录音待上传`
      : "云端模式 · 已同步"
    : signedIn
      ? "已登录 · 云同步已停用"
      : "本地移动模式";

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex1}
      >
        <ScrollView
          style={styles.flex1}
          contentContainerStyle={styles.accountContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.accountHeader}>
            <Text style={styles.accountEyebrow}>账户</Text>
            <Text style={styles.accountTitle}>云同步账号</Text>
            <Text style={styles.accountSubtitle}>{statusText}</Text>
          </View>

          {signedIn ? (
            <>
              <View style={styles.accountCard}>
                <View style={styles.accountProfileRow}>
                  <View style={styles.accountAvatar}>
                    <UserRound size={20} color={colors.primaryStrong} />
                  </View>
                  <View style={styles.flexCopy}>
                    <Text style={styles.accountCardTitle}>已登录</Text>
                    <Text style={styles.accountEmail} numberOfLines={1}>
                      {status?.user?.email ?? "云同步账号"}
                    </Text>
                  </View>
                </View>
                <Text style={emailVerified ? styles.accountBadgeOk : styles.accountBadge}>
                  {emailVerified ? "邮箱已验证" : "邮箱未验证"}
                </Text>
                <Text style={styles.accountStatusLine}>{statusText}</Text>
              </View>

              <View style={styles.accountCard}>
                <Text style={styles.accountSectionTitle}>云同步</Text>
                <AccountAction
                  icon={
                    <Cloud
                      size={18}
                      color={status?.isEnabled ? colors.warning : colors.primaryStrong}
                    />
                  }
                  label={status?.isEnabled ? "停用云同步" : "开启云同步"}
                  detail={
                    status?.isEnabled
                      ? "保留账号登录，词库回到本地模式。"
                      : "导入本机词库，并从云端读取词条。"
                  }
                  disabled={busy}
                  danger={Boolean(status?.isEnabled)}
                  onPress={status?.isEnabled ? props.onDisable : props.onEnable}
                />
                {!emailVerified ? (
                  <AccountAction
                    icon={<RefreshCw size={18} color={colors.primaryStrong} />}
                    label="重发验证邮件"
                    detail="向当前邮箱重新发送验证链接。"
                    disabled={busy}
                    onPress={props.onSendVerificationEmail}
                  />
                ) : null}
                <AccountAction
                  icon={<RefreshCw size={18} color={colors.primaryStrong} />}
                  label="刷新云同步"
                  detail="处理待上传录音，并刷新账户状态。"
                  disabled={busy}
                  onPress={props.onRefresh}
                />
                <AccountAction
                  icon={<LogOut size={18} color={colors.danger} />}
                  label="退出登录"
                  detail="退出云同步账号，手机回到本地模式。"
                  disabled={busy}
                  danger
                  onPress={props.onSignOut}
                />
              </View>
            </>
          ) : (
            <View style={styles.accountCard}>
              <Text style={styles.accountSectionTitle}>{isSignIn ? "登录" : "注册"}</Text>
              <View style={styles.field}>
                <Text style={styles.label}>邮箱</Text>
                <TextInput
                  accessibilityLabel="云同步邮箱"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                  value={email}
                  placeholder="learner@example.com"
                  placeholderTextColor={colors.faint}
                  onChangeText={props.onEmailChange}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>密码</Text>
                <TextInput
                  accessibilityLabel="云同步密码"
                  secureTextEntry
                  style={styles.input}
                  value={password}
                  placeholder="至少 6 位"
                  placeholderTextColor={colors.faint}
                  onChangeText={props.onPasswordChange}
                  onSubmitEditing={canSubmit ? props.onSubmitAuth : undefined}
                />
              </View>
              <Text style={styles.accountHelper}>
                {password.length > 0 && password.length < 6
                  ? "密码至少 6 位。"
                  : "登录后会把本机词库导入云端，并在手机上切换到云同步模式。"}
              </Text>
              <View style={styles.accountAuthActions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  style={[
                    styles.secondaryButton,
                    styles.flex1,
                    { minHeight: 44 },
                    busy ? styles.disabled : null,
                  ]}
                  onPress={() => props.onAuthModeChange(isSignIn ? "signUp" : "signIn")}
                >
                  <Text style={styles.secondaryButtonText}>
                    {isSignIn ? "创建账号" : "已有账号登录"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={!canSubmit}
                  style={[styles.primaryButton, styles.flex1, !canSubmit ? styles.disabled : null]}
                  onPress={props.onSubmitAuth}
                >
                  {isSignIn ? (
                    <LogIn size={17} color="#ffffff" />
                  ) : (
                    <Plus size={17} color="#ffffff" />
                  )}
                  <Text style={styles.primaryButtonText}>
                    {busy ? "处理中" : isSignIn ? "登录" : "注册"}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {error ? (
            <View style={[styles.accountFeedback, styles.accountFeedbackError]}>
              <Text style={[styles.accountFeedbackText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}
          {message && !error ? (
            <View style={[styles.accountFeedback, styles.accountFeedbackOk]}>
              <Check size={16} color={colors.primaryStrong} />
              <Text style={[styles.accountFeedbackText, { color: colors.primaryStrong }]}>
                {message}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AccountAction({
  icon,
  label,
  detail,
  disabled,
  danger = false,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  detail: string;
  disabled: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={[styles.accountAction, disabled ? styles.disabled : null]}
      onPress={onPress}
    >
      <View style={styles.accountActionIcon}>{icon}</View>
      <View style={styles.flexCopy}>
        <Text style={[styles.accountActionLabel, danger ? styles.accountActionLabelDanger : null]}>
          {label}
        </Text>
        <Text style={styles.accountActionDetail}>{detail}</Text>
      </View>
    </Pressable>
  );
}

function BottomTabBar({
  activeTab,
  onChange,
}: {
  activeTab: MobileTab;
  onChange: (tab: MobileTab) => void;
}) {
  const tabs: Array<{ id: MobileTab; label: string; Icon: typeof ListMusic }> = [
    { id: "home", label: "词库", Icon: ListMusic },
    { id: "account", label: "账户", Icon: UserRound },
  ];
  return (
    <SafeAreaView style={styles.bottomTabSafeArea} edges={["bottom", "left", "right"]}>
      <View style={styles.bottomTabBar}>
        {tabs.map(({ id, label, Icon }) => {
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

export function AppFallback({ message }: { message: string }) {
  return (
    <View style={[styles.screen, styles.centeredState]}>
      <Text style={styles.emptyTitle}>发音词库</Text>
      <Text style={styles.mutedText}>{message}</Text>
    </View>
  );
}
