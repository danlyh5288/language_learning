import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { CloudSyncStatus } from "../shared/types";
import { BottomTabBar, type MobileTab } from "./src/components/BottomTabBar";
import { FirebaseMobileSession } from "./src/data/firebaseMobileSession";
import { FirebaseVocabularyRepository } from "./src/data/firebaseVocabularyRepository";
import { expoRecordingFiles } from "./src/data/recordingFiles";
import {
  createExpoDatabaseAdapter,
  migrateVocabularyDb,
  VocabularyRepository,
} from "./src/data/vocabularyRepository";
import { errorMessage } from "./src/format";
import { AccountScreen, type AuthMode } from "./src/screens/AccountScreen";
import { VocabularyScreen } from "./src/screens/VocabularyScreen";
import { styles } from "./src/theme";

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
    void refreshCloudStatus().catch((caught) => setCloudError(errorMessage(caught)));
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
                if (isCloudEnabled && session.getCurrentUser()) {
                  await cloudRepo.processRecordingQueue();
                }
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

export function AppFallback({ message }: { message: string }) {
  return (
    <View style={[styles.screen, styles.centeredState]}>
      <Text style={styles.emptyTitle}>发音词库</Text>
      <Text style={styles.mutedText}>{message}</Text>
    </View>
  );
}
