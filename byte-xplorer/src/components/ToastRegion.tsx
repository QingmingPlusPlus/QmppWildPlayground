interface ToastRegionProps {
  message: string | null;
}

export function ToastRegion({ message }: ToastRegionProps) {
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {message ? (
        <div className="toast">
          <span>{message}</span>
        </div>
      ) : null}
    </div>
  );
}
