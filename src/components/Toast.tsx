import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

export type ToastKind = "success" | "error" | "warning" | "info";

const ICONS = { success: CircleCheck, error: CircleAlert, warning: TriangleAlert, info: Info };

// One look for every message the app pops up: a coloured icon and edge say what kind it is, the text stays readable
export function Toast({ kind, children, action, onDismiss }: { kind: ToastKind; children: ReactNode; action?: ReactNode; onDismiss?: () => void }) {
  const Icon = ICONS[kind];
  return (
    <div className={`toast ${kind}`} role={kind === "error" || kind === "warning" ? "alert" : "status"}>
      <Icon className="toast-icon" size={18} aria-hidden="true" />
      <div className="toast-body">{children}</div>
      {(action || onDismiss) && (
        <div className="toast-actions">
          {action}
          {onDismiss && <button type="button" onClick={onDismiss}>Dismiss</button>}
        </div>
      )}
    </div>
  );
}
