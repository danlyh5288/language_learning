import * as Dialog from "@radix-ui/react-dialog";
import { LogIn, Plus } from "lucide-react";
import { useState } from "react";
import { type AuthMode, useAppStore } from "../store";
import { CloudFeedback } from "./CloudFeedback";
import { ModalShell } from "./ModalShell";

export function AuthModal() {
  const mode = useAppStore((s) => s.authMode);
  return mode ? <AuthModalContent mode={mode} /> : null;
}

function AuthModalContent({ mode }: { mode: AuthMode }) {
  const i18n = useAppStore((s) => s.i18n);
  const busy = useAppStore((s) => s.isCloudBusy);
  const error = useAppStore((s) => s.cloudError);
  const openAuthModal = useAppStore((s) => s.openAuthModal);
  const closeAuthModal = useAppStore((s) => s.closeAuthModal);
  const submitAuth = useAppStore((s) => s.submitAuth);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const isSignIn = mode === "signIn";
  const canSubmit = email.trim().length > 0 && password.length >= 6 && !busy;
  const title = isSignIn ? i18n.auth.signInTitle : i18n.auth.signUpTitle;

  return (
    <ModalShell
      className="auth-modal"
      eyebrow={i18n.auth.cloudSyncAccount}
      title={title}
      closeLabel={i18n.auth.close}
      busy={busy}
      onClose={closeAuthModal}
    >
      <form
        className="auth-modal-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) void submitAuth(email, password);
        }}
      >
        <label className="field compact-field">
          <span>{i18n.auth.email}</span>
          <input
            aria-label={i18n.auth.emailAria}
            type="email"
            value={email}
            placeholder="learner@example.com"
            autoComplete="email"
            aria-describedby="auth-modal-help"
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="field compact-field">
          <span>{i18n.auth.password}</span>
          <input
            aria-label={i18n.auth.passwordAria}
            type="password"
            value={password}
            placeholder={i18n.auth.passwordPlaceholder}
            autoComplete={isSignIn ? "current-password" : "new-password"}
            aria-describedby="auth-modal-help"
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <Dialog.Description className="cloud-helper" id="auth-modal-help">
          {password.length > 0 && password.length < 6 ? i18n.auth.passwordTooShort : i18n.auth.help}
        </Dialog.Description>
        <CloudFeedback error={error} />
        <div className="auth-modal-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => openAuthModal(isSignIn ? "signUp" : "signIn")}
          >
            {isSignIn ? i18n.auth.switchToSignUp : i18n.auth.switchToSignIn}
          </button>
          <button className="primary-button" type="submit" disabled={!canSubmit}>
            {isSignIn ? <LogIn size={16} /> : <Plus size={16} />}
            {busy ? i18n.auth.submitting : title}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
