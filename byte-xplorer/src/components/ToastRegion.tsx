interface ToastRegionProps {
  message: string | null;
  actionLabel?: string;
  action?: () => void;
}

export function ToastRegion({
  message,
  actionLabel,
  action,
}: ToastRegionProps) {
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {message ? (
        <div className="toast">
          <span>{message}</span>
          {actionLabel && action ? (
            <button type="button" className="btn btn-outline toast-action" onClick={action}>
              {actionLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
