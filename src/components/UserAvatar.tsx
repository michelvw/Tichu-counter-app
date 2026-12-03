import { useEffect, useState } from "react";
import { AvatarPresetId, normalizeProfileAvatar } from "../domain/models";

export interface AvatarPresetOption {
  key: `preset:${AvatarPresetId}`;
  id: AvatarPresetId;
  label: string;
  bgClass: string;
  textClass: string;
}

export const AVATAR_PRESET_OPTIONS: AvatarPresetOption[] = [
  {
    key: "preset:dragon",
    id: "dragon",
    label: "Dragon",
    bgClass: "bg-[#B9382C]",
    textClass: "text-[#FFFDF8]",
  },
  {
    key: "preset:phoenix",
    id: "phoenix",
    label: "Phoenix",
    bgClass: "bg-[#C2781A]",
    textClass: "text-[#FFFDF8]",
  },
  {
    key: "preset:mahjong",
    id: "mahjong",
    label: "Mahjong",
    bgClass: "bg-[#18583F]",
    textClass: "text-[#FFFDF8]",
  },
  {
    key: "preset:dog",
    id: "dog",
    label: "Dog",
    bgClass: "bg-[#6E4F3A]",
    textClass: "text-[#FFFDF8]",
  },
  {
    key: "preset:seal",
    id: "seal",
    label: "Imperial Seal",
    bgClass: "bg-[#1F5A8A]",
    textClass: "text-[#FFFDF8]",
  },
  {
    key: "preset:bamboo",
    id: "bamboo",
    label: "Bamboo",
    bgClass: "bg-[#3C6E52]",
    textClass: "text-[#FFFDF8]",
  },
];

export type UserAvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: "w-7 h-7 text-[11px]",
  sm: "w-9 h-9 text-xs",
  md: "w-10 h-10 text-sm",
  lg: "w-14 h-14 text-lg",
  xl: "w-22 h-22 text-2xl",
};

const ICON_SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: "w-4 h-4",
  sm: "w-5 h-5",
  md: "w-5 h-5",
  lg: "w-8 h-8",
  xl: "w-12 h-12",
};

export function extractInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function PresetEmblemSvg({
  presetId,
  className = "w-6 h-6",
}: {
  presetId: AvatarPresetId;
  className?: string;
}) {
  switch (presetId) {
    case "dragon":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M5 17c1.5 1.8 4 2.5 7 2.5 4.2 0 7-2.2 7-5.5 0-2.6-1.8-4.5-4.2-5l1.7-2.5L13 7l-1.5-2.5L9.5 7 6 6.5 7.7 9C5.5 9.8 4 11.7 4 14c0 1.1.3 2.1 1 3Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="9.5" cy="12.5" r="1" fill="currentColor" />
          <circle cx="14.5" cy="12.5" r="1" fill="currentColor" />
        </svg>
      );
    case "phoenix":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 4c1.6 1.8 2.2 3.8 1.5 5.6 2-.8 4.4-.5 6.5.8-1.5 1.6-3.2 2.4-5.2 2.6 1.6 1.2 2.4 2.8 2.2 4.8-1.8-.4-3.3-1.2-4.3-2.6L12 20l-.7-4.8c-1 1.4-2.5 2.2-4.3 2.6-.2-2 .6-3.6 2.2-4.8-2-.2-3.7-1-5.2-2.6 2.1-1.3 4.5-1.6 6.5-.8C9.8 7.8 10.4 5.8 12 4Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "mahjong":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect
            x="5.5"
            y="3.5"
            width="13"
            height="17"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 6.5v1.8M12 15.7v1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "dog":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M7 6.5 4.5 10l2.2 1.2V15c0 2.5 2.2 4.5 5.3 4.5s5.3-2 5.3-4.5v-3.8L19.5 10 17 6.5l-2.5 1.7a6.6 6.6 0 0 0-5 0L7 6.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="9.7" cy="12.2" r="1" fill="currentColor" />
          <circle cx="14.3" cy="12.2" r="1" fill="currentColor" />
          <path d="M11 15.2h2l-1 1.2-1-1.2Z" fill="currentColor" />
        </svg>
      );
    case "seal":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <rect
            x="4.5"
            y="4.5"
            width="15"
            height="15"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M8.5 9h7M12 9v6.5M9 15.5h6M9 12.2h6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case "bamboo":
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M9 4.5v15M15 4.5v15M7.5 9.5h3M13.5 9.5h3M7.5 14.5h3M13.5 14.5h3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M9 8c-2.2-.8-3.4-2.2-3.5-3.5 1.8.2 3 1.2 3.5 3.5Zm6 5c2.2-.8 3.4-2.2 3.5-3.5-1.8.2-3 1.2-3.5 3.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}

export function UserAvatar({
  name,
  avatarUrl,
  size = "md",
  className = "",
}: {
  name: string;
  avatarUrl?: string | null;
  size?: UserAvatarSize;
  className?: string;
}) {
  const safeAvatar = normalizeProfileAvatar(avatarUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeAvatar]);

  const sizeClass = SIZE_CLASSES[size];
  const iconClass = ICON_SIZE_CLASSES[size];

  if (safeAvatar && safeAvatar.startsWith("data:image/") && !imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden border border-line bg-surface2 shrink-0 ${className}`}
      >
        <img
          src={safeAvatar}
          alt={name || "Profile picture"}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  if (safeAvatar && safeAvatar.startsWith("preset:")) {
    const preset = AVATAR_PRESET_OPTIONS.find((opt) => opt.key === safeAvatar);
    if (preset) {
      return (
        <div
          aria-label={`${name || "Player"} (${preset.label})`}
          className={`${sizeClass} rounded-full flex items-center justify-center shrink-0 ${preset.bgClass} ${preset.textClass} ${className}`}
        >
          <PresetEmblemSvg presetId={preset.id} className={iconClass} />
        </div>
      );
    }
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-brand/14 text-brand font-bold flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {extractInitials(name)}
    </div>
  );
}
