import React from "react";

interface EmptyStateCardProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export function EmptyStateCard({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
  className = "",
}: EmptyStateCardProps) {
  return (
    <div
      className={`w-full rounded-2xl bg-surface border border-line-strong px-6 py-7 flex flex-col items-center text-center gap-2.5 ${className}`}
    >
      <div className="text-brand/80">{icon}</div>
      <h3 className="text-base font-bold text-ink">{title}</h3>
      <p className="text-sm text-ink-muted max-w-md">{subtitle}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 min-h-12 px-5 rounded-xl bg-brand text-on-brand font-bold text-sm hover:bg-brand-strong cursor-pointer transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
