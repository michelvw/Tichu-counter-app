import React from "react";
import { ArrowLeft, Calculator, CalendarRange, Users } from "lucide-react";
import { MainTab, useAppContext } from "../context/AppContext";
import { PWAInstallBanner } from "./PWAComponents";
import { UserAvatar } from "./UserAvatar";

interface TopBarActionProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}

export function TopBarLabeledAction({
  icon,
  label,
  onClick,
  disabled = false,
  title,
}: TopBarActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-label={label}
      className={`min-h-12 min-w-12 px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-white transition-opacity ${
        disabled
          ? "opacity-40 cursor-not-allowed"
          : "hover:bg-white/10 active:bg-white/15 cursor-pointer"
      }`}
    >
      <span className="w-5 h-5 flex items-center justify-center">{icon}</span>
      <span className="text-[9.5px] font-bold tracking-[0.5px] uppercase leading-none">
        {label}
      </span>
    </button>
  );
}

interface TichuTopBarProps {
  title?: string;
  onBack?: () => void;
  leadingActions?: React.ReactNode;
  trailingActions?: React.ReactNode;
}

export function TichuTopBar({
  title,
  onBack,
  leadingActions,
  trailingActions,
}: TichuTopBarProps) {
  return (
    <header className="sticky top-0 z-30 w-full bg-nav-bg text-white shadow-sm pt-[env(safe-area-inset-top)]">
      <div className="h-[60px] px-2 sm:px-3 flex items-center gap-1">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="w-12 h-12 rounded-xl flex items-center justify-center text-white hover:bg-white/10 active:bg-white/15 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        {leadingActions && (
          <div className="flex items-center gap-0.5">{leadingActions}</div>
        )}
        {title ? (
          <h1 className="flex-1 text-lg sm:text-xl font-bold tracking-tight truncate px-2">
            {title}
          </h1>
        ) : (
          <div className="flex-1" />
        )}
        {trailingActions && (
          <div className="flex items-center gap-0.5">{trailingActions}</div>
        )}
      </div>
    </header>
  );
}

const TAB_ITEMS: { id: MainTab; label: string; icon: React.ReactNode }[] = [
  { id: "scoreboard", label: "Scoreboard", icon: <Calculator className="w-5 h-5" /> },
  { id: "sessions", label: "Sessions", icon: <CalendarRange className="w-5 h-5" /> },
  { id: "players", label: "Players", icon: <Users className="w-5 h-5" /> },
];

export function AppShell({
  showBottomNav = true,
  children,
}: {
  showBottomNav?: boolean;
  children: React.ReactNode;
}) {
  const { tab, setTab, route, navigate, snapshot, toast, clearToast, showToast } =
    useAppContext();

  return (
    <div className="min-h-dvh bg-bg text-ink flex flex-col md:flex-row">
      {showBottomNav && (
        <aside
          aria-label="Primary navigation"
          className="hidden md:flex md:flex-col md:w-22 lg:w-24 shrink-0 bg-nav-bg text-white border-r border-black/15 sticky top-0 h-screen"
        >
          <div className="h-[60px] flex items-center justify-center border-b border-white/10">
            <img
              src={`${import.meta.env.BASE_URL}dragon-icon.svg`}
              alt="Tichu Counter"
              className="w-8 h-8 opacity-95"
            />
          </div>
          <nav className="flex-1 py-4 px-2 flex flex-col gap-2">
            {TAB_ITEMS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full py-3 px-1.5 rounded-xl flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? "bg-white/18 text-white font-bold"
                      : "text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {item.icon}
                  <span className="text-[11px] leading-tight tracking-wide">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
          <div className="p-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => navigate({ name: "profile" })}
              title={snapshot.profile.displayName}
              className={`w-full py-2.5 px-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                route.name === "profile"
                  ? "bg-white/18 text-white font-bold"
                  : "text-white/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <UserAvatar
                name={snapshot.profile.displayName}
                avatarUrl={snapshot.profile.avatarUrl}
                size="sm"
                className="ring-1 ring-white/30"
              />
              <span className="text-[10.5px] leading-tight truncate max-w-full">
                Profile
              </span>
            </button>
          </div>
        </aside>
      )}

      <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
        <div className="flex-1 flex flex-col">{children}</div>
        {showBottomNav && (
          <PWAInstallBanner
            onSnoozedFirstTime={() =>
              showToast("You can install anytime from Settings.")
            }
          />
        )}

        {showBottomNav && (
          <nav
            aria-label="Bottom navigation"
            className="md:hidden sticky bottom-0 z-30 bg-nav-bg text-white border-t border-black/15 pb-[env(safe-area-inset-bottom)]"
          >
            <div className="grid grid-cols-3 h-16">
              {TAB_ITEMS.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? "text-white bg-white/12 font-bold"
                        : "text-white/72 hover:text-white"
                    }`}
                  >
                    {item.icon}
                    <span className="text-[11px] leading-none">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md pointer-events-none">
          <div
            role="status"
            onClick={clearToast}
            className={`pointer-events-auto rounded-xl px-4 py-3 shadow-lg border text-sm font-semibold flex items-center justify-between gap-3 cursor-pointer ${
              toast.isError
                ? "bg-danger text-on-danger border-danger"
                : "bg-ink text-surface border-line-strong"
            }`}
          >
            <span>{toast.message}</span>
            <span className="text-xs opacity-75">Dismiss</span>
          </div>
        </div>
      )}
    </div>
  );
}
