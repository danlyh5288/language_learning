import { Check } from "lucide-react";

type CloudFeedbackProps = {
  error: string | null;
  message?: string | null;
};

export function CloudFeedback({ error, message }: CloudFeedbackProps) {
  return (
    <>
      {error ? (
        <p className="cloud-feedback error" role="alert">
          {error}
        </p>
      ) : null}
      {message && !error ? (
        <p className="cloud-feedback ok" role="status">
          <Check size={14} />
          {message}
        </p>
      ) : null}
    </>
  );
}
