import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
} from "@react-native-firebase/auth";
import type { AuthInput, AuthState, CloudSyncStatus, CloudUser } from "../../../shared/types";
import { countQueued } from "./cloudRecordingQueue";
import type { VocabDatabase } from "./types";

export const mapMobileUser = (
  user: { uid: string; email: string | null; emailVerified: boolean } | null,
): CloudUser | null =>
  user ? { uid: user.uid, email: user.email, emailVerified: user.emailVerified } : null;

export function requireMobileUid(user: { uid: string } | null): string {
  if (!user) throw new Error("请先登录后再使用云同步");
  return user.uid;
}

export class FirebaseMobileSession {
  private readonly auth = getAuth();
  constructor(private readonly queueDb: VocabDatabase) {}

  getCurrentUser = (): CloudUser | null => mapMobileUser(this.auth.currentUser);

  async signIn(input: AuthInput): Promise<AuthState> {
    return {
      user: mapMobileUser(
        (await signInWithEmailAndPassword(this.auth, input.email.trim(), input.password)).user,
      ),
    };
  }

  async signUp(input: AuthInput): Promise<AuthState> {
    const { user } = await createUserWithEmailAndPassword(
      this.auth,
      input.email.trim(),
      input.password,
    );
    await sendEmailVerification(user).catch(() => undefined);
    return { user: mapMobileUser(user) };
  }

  async sendVerificationEmail(): Promise<AuthState> {
    const user = this.auth.currentUser;
    if (!user) throw new Error("请先登录后再发送验证邮件");
    await sendEmailVerification(user);
    return { user: mapMobileUser(user) };
  }

  async signOut(): Promise<AuthState> {
    await signOut(this.auth);
    return { user: null };
  }

  async getStatus(isEnabled: boolean): Promise<CloudSyncStatus> {
    const user = this.getCurrentUser();
    return {
      mode: isEnabled ? "cloud" : "local",
      user,
      isEntitled: Boolean(user),
      isEnabled,
      isOnline: true,
      isSyncing: false,
      pendingRecordingUploads: user ? await countQueued(this.queueDb, user.uid) : 0,
      lastSyncError: null,
    };
  }
}
