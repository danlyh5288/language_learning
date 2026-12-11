import type { ReactNode } from "react";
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
import type { CloudSyncStatus } from "../../../shared/types";
import { Check, Cloud, LogIn, LogOut, Plus, RefreshCw, UserRound } from "../components/icons";
import { colors, styles } from "../theme";

export type AuthMode = "signIn" | "signUp";

export type AccountScreenProps = {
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
};

export function AccountScreen(props: AccountScreenProps) {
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
