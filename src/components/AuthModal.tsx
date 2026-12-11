import * as Dialog from "@radix-ui/react-dialog";
import { LogIn, Plus } from "lucide-react";
import { useState } from "react";
import type { AuthMode } from "../hooks/useCloudSync";
import type { I18nMessages } from "../i18n";
import { CloudFeedback } from "./CloudFeedback";
import { ModalShell } from "./ModalShell";

type AuthModalProps = {
  i18n: I18nMessages;
  mode: AuthMode;
  busy: boolean;
  error: string | null;
  onModeChange: (mode: AuthMode) => void;
  onClose: () => void;
  onSubmit: (email: string, password: string) => void;
};

export function AuthModal({
  i18n,
  mode,
  busy,
  error,
  onModeChange,
  onClose,
  onSubmit,
}: AuthModalProps) {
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
      onClose={onClose}
    >
      <form
        className="auth-modal-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) onSubmit(email, password);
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
            onClick={() => onModeChange(isSignIn ? "signUp" : "signIn")}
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
