import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Activity,
  Check,
  ChevronDown,
  Cloud,
  Languages,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  UserRound,
} from "lucide-react";
import type { CloudSyncStatus } from "../../shared/types";
import type { AuthMode, CloudAction } from "../hooks/useCloudSync";
import type { I18nMessages, Locale } from "../i18n";
import { CloudFeedback } from "./CloudFeedback";

type AccountMenuProps = {
  i18n: I18nMessages;
  locale: Locale;
  status: CloudSyncStatus | null;
  busy: boolean;
  message: string | null;
  error: string | null;
  onLocaleChange: (locale: Locale) => void;
  onOpenAuth: (mode: AuthMode) => void;
  onOpenMonitor: () => void;
  onAction: (action: CloudAction) => void;
};

export function AccountMenu({
  i18n,
  locale,
  status,
  busy,
  message,
  error,
  onLocaleChange,
  onOpenAuth,
  onOpenMonitor,
  onAction,
}: AccountMenuProps) {
  const signedIn = Boolean(status?.user);
  const emailVerified = status?.user?.emailVerified ?? false;
  const accountLabel = signedIn
    ? status?.user?.email?.split("@")[0] || status?.user?.email || i18n.account.signedIn
    : i18n.account.signedOutTrigger;
  const statusLabel = status?.isEnabled
    ? status.pendingRecordingUploads > 0
      ? i18n.account.cloudModePendingUploads(status.pendingRecordingUploads)
      : i18n.account.cloudModeSynced
    : signedIn
      ? i18n.account.signedInCloudDisabled
      : i18n.account.localMode;

  return (
    <section className="account-menu-dock" aria-label={i18n.account.ariaLabel}>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button className="account-menu-trigger" type="button">
            <span className="account-avatar" aria-hidden="true">
              <UserRound size={16} />
            </span>
            <span className="account-trigger-copy">
              <strong>{accountLabel}</strong>
              <span>{statusLabel}</span>
            </span>
            <ChevronDown className="account-trigger-chevron" size={16} aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="account-menu-content"
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={16}
          >
            <div className="account-menu-header">
              <span className="account-menu-avatar" aria-hidden="true">
                <UserRound size={17} />
              </span>
              <div>
                <strong>{accountLabel}</strong>
                <span title={status?.user?.email ?? undefined}>
                  {signedIn ? (status?.user?.email ?? i18n.account.signedIn) : statusLabel}
                </span>
              </div>
            </div>
            {signedIn && !emailVerified ? (
              <div className="account-menu-badge">{i18n.account.emailNotVerified}</div>
            ) : null}

            {!signedIn ? (
              <>
                <DropdownMenu.Separator className="account-menu-separator" />
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onOpenAuth("signIn")}
                >
                  <LogIn size={15} />
                  <span>{i18n.account.signIn}</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onOpenAuth("signUp")}
                >
                  <Plus size={15} />
                  <span>{i18n.account.signUp}</span>
                </DropdownMenu.Item>
              </>
            ) : null}

            <DropdownMenu.Separator className="account-menu-separator" />
            <DropdownMenu.Label className="account-menu-label">
              <Languages size={14} />
              <span>{i18n.account.language}</span>
            </DropdownMenu.Label>
            <DropdownMenu.RadioGroup
              value={locale}
              onValueChange={(value) => onLocaleChange(value as Locale)}
            >
              {(
                [
                  ["en", i18n.locale.english],
                  ["zh", i18n.locale.chinese],
                ] as const
              ).map(([value, label]) => (
                <DropdownMenu.RadioItem className="account-menu-radio" key={value} value={value}>
                  <span className="account-menu-indicator-slot" aria-hidden="true">
                    <DropdownMenu.ItemIndicator className="account-menu-indicator">
                      <Check size={14} />
                    </DropdownMenu.ItemIndicator>
                  </span>
                  <span>{label}</span>
                </DropdownMenu.RadioItem>
              ))}
            </DropdownMenu.RadioGroup>

            {signedIn ? (
              <>
                <DropdownMenu.Separator className="account-menu-separator" />
                <DropdownMenu.Label className="account-menu-label">
                  <Cloud size={14} />
                  <span>{i18n.account.cloudSync}</span>
                </DropdownMenu.Label>
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onAction(status?.isEnabled ? "disable" : "enable")}
                >
                  <Cloud size={15} />
                  <span>{status?.isEnabled ? i18n.account.disable : i18n.account.enable}</span>
                </DropdownMenu.Item>
                {!emailVerified ? (
                  <DropdownMenu.Item
                    className="account-menu-item"
                    disabled={busy}
                    onSelect={() => onAction("verify")}
                  >
                    <RefreshCw size={15} />
                    <span>{i18n.account.resendVerification}</span>
                  </DropdownMenu.Item>
                ) : null}
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={() => onAction("refresh")}
                >
                  <RefreshCw size={15} />
                  <span>{i18n.account.refreshCloudSync}</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="account-menu-item"
                  disabled={busy}
                  onSelect={onOpenMonitor}
                >
                  <Activity size={15} />
                  <span>{i18n.account.diagnostics}</span>
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="account-menu-separator" />
                <DropdownMenu.Item
                  className="account-menu-item danger"
                  disabled={busy}
                  onSelect={() => onAction("signOut")}
                >
                  <LogOut size={15} />
                  <span>{i18n.account.signOutShort}</span>
                </DropdownMenu.Item>
              </>
            ) : null}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <CloudFeedback error={error} message={message} />
    </section>
  );
}
