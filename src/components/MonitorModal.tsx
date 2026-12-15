import * as Dialog from "@radix-ui/react-dialog";
import { Cloud, RefreshCw } from "lucide-react";
import { summarizeHealthStatus } from "../../shared/vocabulary";
import { useMonitorSnapshot } from "../hooks/useMonitorSnapshot";
import { useAppStore } from "../store";
import { CloudFeedback } from "./CloudFeedback";
import { ModalShell } from "./ModalShell";

const SERVICE_LABELS: Record<string, string> = {
  auth: "Auth",
  firestore: "Firestore",
  storage: "Storage",
  functions: "Functions",
  recordingQueue: "Recording queue",
};

export function MonitorModal() {
  const isOpen = useAppStore((s) => s.isMonitorOpen);
  return isOpen ? <MonitorModalContent /> : null;
}

function MonitorModalContent() {
  const i18n = useAppStore((s) => s.i18n);
  const locale = useAppStore((s) => s.locale);
  const closeMonitorModal = useAppStore((s) => s.closeMonitorModal);

  const { snapshot, busy, message, error, refresh, submit } = useMonitorSnapshot();

  const overall = snapshot
    ? summarizeHealthStatus(snapshot.checks.map((check) => check.status))
    : "unknown";

  return (
    <ModalShell
      className="monitor-modal"
      eyebrow={i18n.monitor.eyebrow}
      title={i18n.monitor.title}
      closeLabel={i18n.monitor.close}
      busy={busy}
      onClose={closeMonitorModal}
    >
      <Dialog.Description className="sr-only">{i18n.monitor.empty}</Dialog.Description>
      <div className="monitor-summary">
        <span className={`health-dot ${overall}`} />
        <strong>{i18n.monitor.healthStatus[overall]}</strong>
        <span>
          {snapshot
            ? new Date(snapshot.checkedAt).toLocaleString(locale === "zh" ? "zh-CN" : "en-US")
            : i18n.monitor.notChecked}
        </span>
      </div>
      {snapshot ? (
        <div className="monitor-grid">
          <span>mode</span>
          <strong>{snapshot.mode}</strong>
          <span>platform</span>
          <strong>{snapshot.platform}</strong>
          <span>uid hash</span>
          <strong>{snapshot.uidHash ?? "none"}</strong>
          <span>recordings</span>
          <strong>
            {i18n.monitor.recordingsSummary(
              snapshot.pendingRecordingUploads,
              snapshot.failedRecordingUploads,
            )}
          </strong>
        </div>
      ) : null}
      <div className="monitor-checks">
        {snapshot?.checks.map((check) => (
          <div className="monitor-check-row" key={check.service}>
            <span className={`health-dot ${check.status}`} />
            <div>
              <strong>{SERVICE_LABELS[check.service] ?? check.service}</strong>
              <p>{check.message}</p>
              {check.errorCode ? <code>{check.errorCode}</code> : null}
            </div>
            <span>{check.latencyMs === null ? "n/a" : `${check.latencyMs} ms`}</span>
          </div>
        )) ?? <div className="monitor-empty">{i18n.monitor.empty}</div>}
      </div>
      <CloudFeedback error={error} message={message} />
      <div className="auth-modal-actions">
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => void refresh()}
        >
          <RefreshCw size={15} />
          {busy ? i18n.monitor.refreshing : i18n.monitor.refresh}
        </button>
        <button
          className="primary-button"
          type="button"
          disabled={busy || !snapshot}
          onClick={() => void submit()}
        >
          <Cloud size={15} />
          {busy ? i18n.monitor.submitting : i18n.monitor.submit}
        </button>
      </div>
    </ModalShell>
  );
}
