import {
  InfographicGameRow,
  InfographicHighlight,
  InfographicHighlightTone,
  InfographicPartnership,
  InfographicPlayerRow,
  InfographicPointSources,
  SessionInfographicData,
} from "../domain/sessionInfographicStats";
import {
  AvatarPresetId,
  InfographicLayoutId,
  normalizeProfileAvatar,
} from "../domain/models";
import { extractInitials } from "./UserAvatar";

export type { InfographicLayoutId };

export const INFOGRAPHIC_LAYOUT_OPTIONS: {
  id: InfographicLayoutId;
  label: string;
  description: string;
}[] = [
  {
    id: "podium",
    label: "Podium",
    description: "Trophy podium & bar comparison",
  },
  {
    id: "momentum",
    label: "Momentum",
    description: "Game-by-game points chart",
  },
  {
    id: "bold",
    label: "Mobile Bold",
    description: "Large text, single-column mobile layout",
  },
];

export interface InfographicRenderOptions {
  layout: InfographicLayoutId;
  includeAllDetails: boolean;
}

interface Palette {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  brand: string;
  navBg: string;
  onBrand: string;
  teamA: string;
  teamB: string;
  teamC: string;
  danger: string;
  gold: string;
  goldBg: string;
  seriesColors: string[];
}

function readThemePalette(): Palette {
  const styles = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  const isDark = document.documentElement.classList.contains("dark");
  return {
    bg: v("--bg", "#F2F0E8"),
    surface: v("--surface", "#FFFDF8"),
    surface2: v("--surface2", "#F5F1E7"),
    border: v("--border", "#E1DACB"),
    text: v("--ink", "#202B26"),
    textMuted: v("--ink-muted", "#58675F"),
    textFaint: v("--ink-faint", "#7D8981"),
    brand: v("--brand", "#18583F"),
    navBg: v("--nav-bg", "#104832"),
    onBrand: v("--on-brand", "#F8FBF8"),
    teamA: v("--team-a", "#A96313"),
    teamB: v("--team-b", "#326C83"),
    teamC: v("--team-c", "#80549A"),
    danger: v("--danger", "#BD4540"),
    gold: isDark ? "#F3C76B" : "#9E6A0E",
    goldBg: isDark ? "rgba(243, 199, 107, 0.16)" : "rgba(181, 122, 16, 0.14)",
    seriesColors: isDark
      ? ["#73C59C", "#EFBD6B", "#8BC4D1", "#D3B2E2", "#F39B8F", "#9AA8FF"]
      : ["#18583F", "#B56A14", "#2E6F88", "#80549A", "#BD4540", "#3F51B5"],
  };
}

function hexToRgba(color: string, alpha: number): string {
  const clean = color.trim();
  if (clean.startsWith("#")) {
    const hex = clean.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split("")
            .map((c) => c + c)
            .join("")
        : hex;
    if (full.length === 6) {
      const r = Number.parseInt(full.slice(0, 2), 16);
      const g = Number.parseInt(full.slice(2, 4), 16);
      const b = Number.parseInt(full.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return clean;
}

function toneColor(tone: InfographicHighlightTone, p: Palette): string {
  switch (tone) {
    case "brand":
      return p.brand;
    case "teamA":
      return p.teamA;
    case "teamB":
      return p.teamB;
    case "teamC":
      return p.teamC;
    case "danger":
      return p.danger;
  }
}

const PRESET_COLORS: Record<AvatarPresetId, string> = {
  dragon: "#B9382C",
  phoenix: "#C2781A",
  mahjong: "#18583F",
  dog: "#6E4F3A",
  seal: "#1F5A8A",
  bamboo: "#3C6E52",
};

const DRAGON_LOGO_PATH =
  "M52.4,20.33C60.04,15.89,63.76,8.53,68.19,0c2.26,2.44,3.48,8.44,2.98,16.83 c21.29-1.39,34.78,10.58,51.71-7.42C115.6,37.52,89.32,21.55,78.34,24c16.95,1.92,21.76,11.28,41.28,7.96 c-6.72,8.09-21.59,6.45-34.11,0.75c2.21,6.08,24.83,10.01,20.22,28.16c-4.36-7.49-8.45-12.09-12.29-14.08 c7.91,13.68,7.29,26.15-0.09,39.78c-1.63,3-3.62,5.73-6.05,8.09c3.38-7.47,5.02-14.43,3.58-20.48 c-1.37,5.2-26.98,55.76-13.31,14.34C50.27,115.34,23.7,88.04,0,106.68c7.91-37.07,50.98-22.56,66.84-39.74 c3.26-3.54,4.44-8.33,3.04-11.78c-4.08-10.04-18.37-7.09-23.55-0.96c-3.19,4.91-9.37,10.37-14.44,4.29 c-0.83-0.99-1.3-2.26-1.43-3.78c2.56,1.09,5.12,1.51,7.68,0.26l-2.05-2.3c2.73-0.77,5.78,0.09,8.19-2.42l8.96-5.89 c1.71-1.26-2.13-2.07-11.26-2.7c-0.77,1.99-0.42,3.81,1.79,5.38c-2.62,0.35-4.89-0.35-6.66-2.56c-1.04,0.81-0.89,1.38,1.9,5.81 c-2.51,0.11-5.02-0.89-7.53-2.48c-0.58,2.02,0.27,4.04,0.41,6.06c-1.83-0.53-3.51-1.4-5.02-2.62c-1.52-1.23-2.89-2.8-4.09-4.72 c-0.83-1.88-0.82-3.29-0.18-4.34c0.39-0.65,1.02-1.16,1.85-1.57c3.1-1.53,4.66-1.35,8.29-3.77c3.43-2.28,6.93-5.01,9.91-8.69 C47.47,22.2,47.34,23.27,52.4,20.33L52.4,20.33z M51.69,29.57c-1.19,0.49-1.28,1.07-2.92,1.52c-0.49,0.13-1.35,0.87-1.62,1.3 c-0.84,1.37,2.22,2.1,3.14,0.46c0.23-0.4,1.26-2.3,1.34-2.53c0.08-0.24,0.29-0.43,0.13-0.7C51.74,29.62,51.73,29.56,51.69,29.57 L51.69,29.57z";

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo <= 0 ? "…" : `${text.slice(0, lo)}…`;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(" ");
        lines.push(truncateText(ctx, rest, maxWidth));
        return lines;
      }
    }
  }
  lines.push(truncateText(ctx, current, maxWidth));
  return lines;
}

async function loadAvatarImages(
  data: SessionInfographicData
): Promise<Record<string, HTMLImageElement>> {
  const loaded: Record<string, HTMLImageElement> = {};
  await Promise.all(
    data.players.map(
      (p) =>
        new Promise<void>((resolve) => {
          const safe = normalizeProfileAvatar(p.avatarUrl);
          if (!safe || !safe.startsWith("data:image/")) {
            resolve();
            return;
          }
          const img = new Image();
          const timer = window.setTimeout(() => resolve(), 1500);
          img.onload = () => {
            window.clearTimeout(timer);
            loaded[p.playerId] = img;
            resolve();
          };
          img.onerror = () => {
            window.clearTimeout(timer);
            resolve();
          };
          img.src = safe;
        })
    )
  );
  return loaded;
}

function drawPresetGlyph(
  ctx: CanvasRenderingContext2D,
  presetId: AvatarPresetId,
  cx: number,
  cy: number,
  size: number
) {
  const scale = size / 24;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#FFFDF8";
  ctx.fillStyle = "#FFFDF8";
  ctx.lineWidth = 1.9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (presetId) {
    case "dragon": {
      const path = new Path2D(
        "M5 17c1.5 1.8 4 2.5 7 2.5 4.2 0 7-2.2 7-5.5 0-2.6-1.8-4.5-4.2-5l1.7-2.5L13 7l-1.5-2.5L9.5 7 6 6.5 7.7 9C5.5 9.8 4 11.7 4 14c0 1.1.3 2.1 1 3Z"
      );
      ctx.stroke(path);
      ctx.beginPath();
      ctx.arc(9.5, 12.5, 1, 0, Math.PI * 2);
      ctx.arc(14.5, 12.5, 1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "phoenix": {
      const path = new Path2D(
        "M12 4c1.6 1.8 2.2 3.8 1.5 5.6 2-.8 4.4-.5 6.5.8-1.5 1.6-3.2 2.4-5.2 2.6 1.6 1.2 2.4 2.8 2.2 4.8-1.8-.4-3.3-1.2-4.3-2.6L12 20l-.7-4.8c-1 1.4-2.5 2.2-4.3 2.6-.2-2 .6-3.6 2.2-4.8-2-.2-3.7-1-5.2-2.6 2.1-1.3 4.5-1.6 6.5-.8C9.8 7.8 10.4 5.8 12 4Z"
      );
      ctx.stroke(path);
      break;
    }
    case "mahjong": {
      ctx.stroke(
        new Path2D(
          "M8 3.5h8a2.5 2.5 0 0 1 2.5 2.5v12a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 18V6A2.5 2.5 0 0 1 8 3.5Z"
        )
      );
      ctx.beginPath();
      ctx.arc(12, 12, 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.stroke(new Path2D("M12 6.5v1.8M12 15.7v1.8"));
      break;
    }
    case "dog": {
      ctx.stroke(
        new Path2D(
          "M7 6.5 4.5 10l2.2 1.2V15c0 2.5 2.2 4.5 5.3 4.5s5.3-2 5.3-4.5v-3.8L19.5 10 17 6.5l-2.5 1.7a6.6 6.6 0 0 0-5 0L7 6.5Z"
        )
      );
      ctx.beginPath();
      ctx.arc(9.7, 12.2, 1, 0, Math.PI * 2);
      ctx.arc(14.3, 12.2, 1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "seal": {
      ctx.stroke(
        new Path2D(
          "M7.5 4.5h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3Z"
        )
      );
      ctx.stroke(new Path2D("M8.5 9h7M12 9v6.5M9 15.5h6M9 12.2h6"));
      break;
    }
    case "bamboo": {
      ctx.stroke(
        new Path2D(
          "M9 4.5v15M15 4.5v15M7.5 9.5h3M13.5 9.5h3M7.5 14.5h3M13.5 14.5h3"
        )
      );
      ctx.stroke(
        new Path2D(
          "M9 8c-2.2-.8-3.4-2.2-3.5-3.5 1.8.2 3 1.2 3.5 3.5Zm6 5c2.2-.8 3.4-2.2 3.5-3.5-1.8.2-3 1.2-3.5 3.5Z"
        )
      );
      break;
    }
  }
  ctx.restore();
}

function drawPlayerAvatar(
  ctx: CanvasRenderingContext2D,
  name: string,
  avatarUrl: string | null,
  loadedImage: HTMLImageElement | undefined,
  cx: number,
  cy: number,
  radius: number,
  palette: Palette,
  ringColor?: string
) {
  if (loadedImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    const imgRatio = loadedImage.width / Math.max(1, loadedImage.height);
    const boxSize = radius * 2;
    let drawW = boxSize;
    let drawH = boxSize;
    if (imgRatio > 1) drawW = boxSize * imgRatio;
    else if (imgRatio < 1) drawH = boxSize / imgRatio;
    ctx.drawImage(loadedImage, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor ?? palette.border;
    ctx.lineWidth = ringColor ? 3 : 1.5;
    ctx.stroke();
    return;
  }

  const safe = normalizeProfileAvatar(avatarUrl);
  if (safe && safe.startsWith("preset:")) {
    const presetId = safe.slice("preset:".length) as AvatarPresetId;
    const bgColor = PRESET_COLORS[presetId];
    if (bgColor) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = bgColor;
      ctx.fill();
      drawPresetGlyph(ctx, presetId, cx, cy, radius * 1.15);
      if (ringColor) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      return;
    }
  }

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(palette.brand, 0.14);
  ctx.fill();
  if (ringColor) {
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.fillStyle = palette.brand;
  ctx.font = `800 ${Math.round(radius * 0.78)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(extractInitials(name), cx, cy + 1);
}

function drawHighlightGlyph(
  ctx: CanvasRenderingContext2D,
  id: string,
  cx: number,
  cy: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx - 11, cy - 11);
  ctx.scale(22 / 24, 22 / 24);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (id === "bestGame" || id === "mostWins") {
    ctx.stroke(new Path2D("M6 4h12v5a6 6 0 0 1-12 0V4Z"));
    ctx.stroke(
      new Path2D("M6 6H4a2 2 0 0 0 0 4h2M18 6h2a2 2 0 0 1 0 4h-2M12 15v4M8 19h8")
    );
  } else if (id === "biggestRound" || id === "comeback") {
    ctx.stroke(new Path2D("M3 17l6-6 4 4 8-8"));
    ctx.stroke(new Path2D("M17 7h4v4"));
  } else if (id === "tichuSniper") {
    ctx.beginPath();
    ctx.arc(12, 12, 8.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 12, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 12, 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "doubleWinAce") {
    ctx.stroke(new Path2D("M5 7l5 5-5 5M12 7l5 5-5 5"));
  } else {
    ctx.stroke(
      new Path2D(
        "M12 4v16M7 8h10M5 14l2-6 2 6a2.2 2.2 0 0 1-4 0ZM15 14l2-6 2 6a2.2 2.2 0 0 1-4 0Z"
      )
    );
  }
  ctx.restore();
}

function drawCrown(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx - 12, cy - 10);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(2, 16);
  ctx.lineTo(0, 5);
  ctx.lineTo(7, 10);
  ctx.lineTo(12, 1);
  ctx.lineTo(17, 10);
  ctx.lineTo(24, 5);
  ctx.lineTo(22, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(2, 18, 20, 2.5);
  ctx.restore();
}

function drawWinRateRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  winPct: number,
  color: string,
  palette: Palette
) {
  const lineW = Math.max(4, Math.round(radius * 0.22));
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = palette.surface2;
  ctx.lineWidth = lineW;
  ctx.stroke();

  const frac = Math.max(0, Math.min(1, winPct / 100));
  if (frac > 0) {
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      radius,
      -Math.PI / 2,
      -Math.PI / 2 + frac * Math.PI * 2
    );
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  ctx.fillStyle = palette.text;
  ctx.font = `800 ${Math.round(radius * 0.56)}px "JetBrains Mono", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${Math.round(winPct)}%`, cx, cy + 1);
}

function computeBarFraction(
  player: InfographicPlayerRow,
  allPlayers: InfographicPlayerRow[]
): number {
  const vals = allPlayers
    .map((p) => p.sortValue)
    .filter((v): v is number => v != null);
  if (vals.length === 0 || player.sortValue == null) return 0;
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(...vals);
  const span = maxVal - minVal;
  if (span <= 0) return player.sortValue > 0 ? 1 : 0.2;
  return Math.max(0.08, Math.min(1, (player.sortValue - minVal) / span));
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  W: number,
  padX: number,
  contentW: number,
  headerH: number,
  title: string,
  data: SessionInfographicData,
  palette: Palette
) {
  ctx.save();
  ctx.fillStyle = palette.navBg;
  ctx.fillRect(0, 0, W, headerH);

  ctx.save();
  ctx.translate(W - 122, 16);
  ctx.rotate(0.14);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(0, 0, 88, 122, 12);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(W - 95, 26);
  ctx.rotate(0.24);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(0, 0, 88, 122, 12);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(padX, 24);
  ctx.scale(0.24, 0.24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill(new Path2D(DRAGON_LOGO_PATH), "evenodd");
  ctx.restore();

  ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
  ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("Tichu Counter", padX + 38, 37);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = '800 32px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "top";
  ctx.fillText(title, padX, 60);

  const metaText = `${data.dateText}  ·  ${data.durationText}  ·  ${
    data.gamesPlayedCount
  } game${data.gamesPlayedCount === 1 ? "" : "s"}  ·  ${
    data.totalRoundsCount
  } round${data.totalRoundsCount === 1 ? "" : "s"}`;
  ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  const metaLines = wrapLines(ctx, metaText, contentW - 36, 2);
  metaLines.forEach((line, i) => {
    ctx.fillText(line, padX, 106 + i * 20);
  });
  ctx.restore();
}

function drawSectionHeader(
  ctx: CanvasRenderingContext2D,
  padX: number,
  W: number,
  y: number,
  title: string,
  palette: Palette,
  rightNote?: string
): number {
  ctx.fillStyle = palette.text;
  ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(title, padX, y);

  if (rightNote) {
    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "right";
    ctx.fillText(rightNote, W - padX, y + 3);
  }
  return y + 32;
}

function drawPointSourcesCard(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  y: number,
  sources: InfographicPointSources,
  palette: Palette
): number {
  if (sources.totalPositivePoints <= 0) return y;
  const rightNote =
    sources.tichuPenaltyPoints > 0
      ? `-${sources.tichuPenaltyPoints.toLocaleString()} lost on calls`
      : "All teams combined";
  y = drawSectionHeader(
    ctx,
    padX,
    W,
    y,
    "Where Points Came From",
    palette,
    rightNote
  );

  const cardH = 156;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, cardH, 20);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const segments = [
    {
      label: "Card points",
      value: sources.cardPoints,
      color: palette.teamB,
    },
    {
      label: "Tichu / GT bonuses",
      value: sources.tichuBonusPoints,
      color: palette.brand,
    },
    {
      label: "Double wins (⇉)",
      value: sources.doubleWinPoints,
      color: palette.teamC,
    },
  ];

  // Donut on left
  const cx = padX + 92;
  const cy = y + cardH / 2;
  const ringR = 48;
  const ringW = 19;

  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = palette.surface2;
  ctx.lineWidth = ringW;
  ctx.stroke();

  let angle = -Math.PI / 2;
  const total = Math.max(1, sources.totalPositivePoints);
  const nonZero = segments.filter((s) => s.value > 0);
  const gapAngle = nonZero.length > 1 ? 0.04 : 0;

  for (const seg of nonZero) {
    const span = (seg.value / total) * Math.PI * 2;
    const drawSpan = Math.max(0.03, span - gapAngle);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, angle, angle + drawSpan);
    ctx.strokeStyle = seg.color;
    ctx.lineWidth = ringW;
    ctx.lineCap = "butt";
    ctx.stroke();
    angle += span;
  }

  ctx.fillStyle = palette.text;
  ctx.font = '800 16px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(sources.totalPositivePoints.toLocaleString(), cx, cy + 2);

  ctx.fillStyle = palette.textFaint;
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "top";
  ctx.fillText("pts scored", cx, cy + 4);

  // Legend rows on right
  const legLeft = padX + 178;
  const legRight = padX + contentW - 22;
  segments.forEach((seg, idx) => {
    const rowY = y + 30 + idx * 38;
    const pct = Math.round((seg.value / total) * 100);

    ctx.beginPath();
    ctx.arc(legLeft + 6, rowY + 10, 6, 0, Math.PI * 2);
    ctx.fillStyle = seg.color;
    ctx.fill();

    ctx.fillStyle = palette.text;
    ctx.font = '700 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(seg.label, legLeft + 22, rowY + 10);

    const valStr = `${seg.value.toLocaleString()} (${pct}%)`;
    ctx.fillStyle = palette.textMuted;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.fillText(valStr, legRight, rowY + 10);
  });

  ctx.restore();
  return y + cardH + 26;
}

function drawBestPartnershipCard(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  y: number,
  duo: InfographicPartnership | null,
  avatarImages: Record<string, HTMLImageElement>,
  palette: Palette
): number {
  if (!duo) return y;
  y = drawSectionHeader(ctx, padX, W, y, "Top Partnership", palette, "Best duo");

  const cardH = 84;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, cardH, 20);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const midY = y + cardH / 2;
  drawPlayerAvatar(
    ctx,
    duo.names[0],
    duo.avatarUrls[0],
    avatarImages[duo.playerIds[0]],
    padX + 40,
    midY,
    21,
    palette,
    palette.surface
  );
  drawPlayerAvatar(
    ctx,
    duo.names[1],
    duo.avatarUrls[1],
    avatarImages[duo.playerIds[1]],
    padX + 70,
    midY,
    21,
    palette,
    palette.surface
  );

  const rightStr = `${duo.wins}W–${duo.gamesPlayed - duo.wins}L (${duo.winPct}%)`;
  ctx.font = '800 19px "JetBrains Mono", monospace';
  const rightW = ctx.measureText(rightStr).width;
  ctx.fillStyle = palette.brand;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(rightStr, padX + contentW - 22, midY);

  const leftEdge = padX + 108;
  const maxW = Math.max(140, padX + contentW - 38 - rightW - leftEdge);

  ctx.fillStyle = palette.text;
  ctx.font = '800 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    truncateText(ctx, `${duo.names[0]} & ${duo.names[1]}`, maxW),
    leftEdge,
    midY - 2
  );

  ctx.fillStyle = palette.textMuted;
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "top";
  ctx.fillText(
    `${duo.totalPoints.toLocaleString()} combined pts`,
    leftEdge,
    midY + 3
  );

  ctx.restore();
  return y + cardH + 26;
}

function drawHighlightsSection(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  y: number,
  highlights: InfographicHighlight[],
  singleColumn: boolean,
  palette: Palette
): number {
  if (highlights.length === 0) return y;
  y = drawSectionHeader(ctx, padX, W, y, "Session Highlights", palette);

  const gap = 14;
  if (singleColumn) {
    const cardH = 104;
    highlights.forEach((hl, idx) => {
      const cardY = y + idx * (cardH + gap);
      const accent = toneColor(hl.tone, palette);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX, cardY, contentW, cardH, 18);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(padX + 38, cardY + cardH / 2, 22, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(accent, 0.13);
      ctx.fill();
      drawHighlightGlyph(ctx, hl.id, padX + 38, cardY + cardH / 2, accent);

      ctx.font = '800 28px "JetBrains Mono", monospace';
      const valW = ctx.measureText(hl.value).width;
      ctx.fillStyle = accent;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(hl.value, padX + contentW - 22, cardY + cardH / 2);

      const textLeft = padX + 76;
      const textMaxW = Math.max(160, contentW - 76 - valW - 42);
      ctx.fillStyle = palette.text;
      ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(
        truncateText(ctx, hl.label, textMaxW),
        textLeft,
        cardY + cardH / 2 - 4
      );

      ctx.fillStyle = palette.textMuted;
      ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textBaseline = "top";
      const dLines = wrapLines(ctx, hl.detail, textMaxW, 2);
      dLines.forEach((line, lIdx) => {
        ctx.fillText(line, textLeft, cardY + cardH / 2 + 2 + lIdx * 18);
      });
      ctx.restore();
    });
    return y + highlights.length * cardH + (highlights.length - 1) * gap + 26;
  }

  const colW = (contentW - gap) / 2;
  const cardH = 138;
  const rows = Math.ceil(highlights.length / 2);

  highlights.forEach((hl, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const isLastOdd =
      highlights.length % 2 === 1 && idx === highlights.length - 1;
    const cardX = padX + col * (colW + gap);
    const cardY = y + row * (cardH + gap);
    const cardW = isLastOdd ? contentW : colW;
    const accent = toneColor(hl.tone, palette);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 18);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cardX + cardW - 28, cardY + 28, 16, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(accent, 0.13);
    ctx.fill();
    drawHighlightGlyph(ctx, hl.id, cardX + cardW - 28, cardY + 28, accent);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(
      truncateText(ctx, hl.label, cardW - 72),
      cardX + 18,
      cardY + 18
    );

    ctx.fillStyle = accent;
    ctx.font = '800 26px "JetBrains Mono", monospace';
    ctx.fillText(
      truncateText(ctx, hl.value, cardW - 72),
      cardX + 18,
      cardY + 44
    );

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    const dLines = wrapLines(ctx, hl.detail, cardW - 36, 2);
    dLines.forEach((line, lIdx) => {
      ctx.fillText(line, cardX + 18, cardY + 86 + lIdx * 18);
    });
    ctx.restore();
  });

  return y + rows * cardH + Math.max(0, rows - 1) * gap + 26;
}

// --- DIVERGING TICHU RISK VS REWARD CHART (Include all details) ---
function drawTichuRiskRewardCard(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  y: number,
  players: InfographicPlayerRow[],
  avatarImages: Record<string, HTMLImageElement>,
  palette: Palette
): number {
  if (players.length === 0) return y;
  y = drawSectionHeader(
    ctx,
    padX,
    W,
    y,
    "Tichu Risk & Reward",
    palette,
    "Lost ← 0 → Won"
  );

  const rowH = 78;
  const cardH = players.length * rowH;

  let maxMag = 200;
  for (const p of players) {
    const wonPts = p.stats.grandTichuWon * 200 + p.stats.tichuWon * 100;
    const lostPts = p.stats.grandTichuLost * 200 + p.stats.tichuLost * 100;
    maxMag = Math.max(maxMag, wonPts, lostPts);
  }

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, cardH, 20);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const barAreaLeft = padX + 58;
  const barAreaRight = padX + contentW - 22;
  const barAreaW = barAreaRight - barAreaLeft;
  const halfBarW = (barAreaW - 140) / 2;
  const zeroX = barAreaLeft + halfBarW;

  // Vertical zero axis across all rows
  ctx.beginPath();
  ctx.moveTo(zeroX, y + 40);
  ctx.lineTo(zeroX, y + cardH - 10);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  players.forEach((p, idx) => {
    const top = y + idx * rowH;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(padX + 18, top);
      ctx.lineTo(padX + contentW - 18, top);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    drawPlayerAvatar(
      ctx,
      p.name,
      p.avatarUrl,
      avatarImages[p.playerId],
      padX + 34,
      top + 27,
      15,
      palette
    );

    const wonPts = p.stats.grandTichuWon * 200 + p.stats.tichuWon * 100;
    const lostPts = p.stats.grandTichuLost * 200 + p.stats.tichuLost * 100;
    const netPts = wonPts - lostPts;
    const totalCalls =
      p.stats.grandTichuWon +
      p.stats.grandTichuLost +
      p.stats.tichuWon +
      p.stats.tichuLost;

    // Right side summary on top row
    const netLabel =
      totalCalls === 0
        ? "No calls"
        : `${netPts >= 0 ? "+" : ""}${netPts} net`;
    const metaParts: string[] = [];
    if (p.stats.grandTichuWon + p.stats.grandTichuLost > 0) {
      metaParts.push(`GT ${p.stats.grandTichuWon}/${p.stats.grandTichuLost}`);
    }
    if (p.stats.tichuWon + p.stats.tichuLost > 0) {
      metaParts.push(`T ${p.stats.tichuWon}/${p.stats.tichuLost}`);
    }
    if (p.stats.doubleWins > 0) {
      metaParts.push(`⇉ ${p.stats.doubleWins}×`);
    }
    const rightSummary =
      metaParts.length > 0 ? `${metaParts.join(" · ")}  ·  ${netLabel}` : netLabel;

    ctx.font = '700 14px "JetBrains Mono", monospace';
    const rightW = ctx.measureText(rightSummary).width;
    ctx.fillStyle =
      totalCalls === 0
        ? palette.textFaint
        : netPts > 0
          ? palette.brand
          : netPts < 0
            ? palette.danger
            : palette.textMuted;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(rightSummary, barAreaRight, top + 27);

    ctx.fillStyle = palette.text;
    ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(
      truncateText(ctx, p.name, contentW - 86 - rightW),
      barAreaLeft,
      top + 27
    );

    // Diverging bars row
    const barY = top + 48;
    const barH = 14;

    // Track left + right
    ctx.beginPath();
    ctx.roundRect(zeroX - halfBarW, barY, halfBarW * 2, barH, 7);
    ctx.fillStyle = palette.surface2;
    ctx.fill();

    if (lostPts > 0) {
      const lw = Math.max(10, (lostPts / maxMag) * halfBarW);
      ctx.beginPath();
      ctx.roundRect(zeroX - lw, barY, lw, barH, [7, 0, 0, 7]);
      ctx.fillStyle = palette.danger;
      ctx.fill();

      ctx.fillStyle = palette.danger;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      if (zeroX - lw - 6 > barAreaLeft) {
        ctx.fillText(`-${lostPts}`, zeroX - lw - 6, barY + barH / 2);
      }
    }

    if (wonPts > 0) {
      const rw = Math.max(10, (wonPts / maxMag) * halfBarW);
      ctx.beginPath();
      ctx.roundRect(zeroX, barY, rw, barH, [0, 7, 7, 0]);
      ctx.fillStyle = palette.brand;
      ctx.fill();

      ctx.fillStyle = palette.brand;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(`+${wonPts}`, zeroX + rw + 6, barY + barH / 2);
    }

    // Avg points pill-free tag on far right
    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(
      p.stats.gamesPlayed > 0 ? `${p.stats.avgPointsPerGame} avg` : "—",
      barAreaRight,
      barY + barH / 2
    );

    // Zero tick notch
    ctx.beginPath();
    ctx.moveTo(zeroX, barY - 2);
    ctx.lineTo(zeroX, barY + barH + 2);
    ctx.strokeStyle = palette.textFaint;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  ctx.restore();
  return y + cardH + 26;
}

// --- HEAD-TO-HEAD GAME VERSUS BARS + PROGRESS GRAPH (Include all details) ---
const MINI_GAME_CHART_H = 148;

function hasGameRoundGraph(g: InfographicGameRow): boolean {
  return Array.isArray(g.roundProgression) && g.roundProgression.length > 0;
}

function gameRowHeight(g: InfographicGameRow): number {
  const baseH = g.teams.length >= 3 ? 118 : 94;
  return hasGameRoundGraph(g) ? baseH + MINI_GAME_CHART_H + 14 : baseH;
}

function drawMiniSmoothPath(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>
): void {
  if (pts.length === 0) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const ctrlX = (p0.x + p1.x) / 2;
    ctx.bezierCurveTo(ctrlX, p0.y, ctrlX, p1.y, p1.x, p1.y);
  }
}

function drawGameRoundMiniChart(
  ctx: CanvasRenderingContext2D,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  g: InfographicGameRow,
  palette: Palette
): void {
  const rounds = g.roundProgression;
  if (!rounds || rounds.length === 0) return;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 12);
  ctx.fillStyle = hexToRgba(palette.surface2, 0.52);
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const teamCount = Math.min(3, Math.max(2, g.teams.length || rounds[0].scores.length));
  const plotLeft = boxX + 44;
  const plotRight = boxX + boxW - 18;
  const plotTop = boxY + 18;
  const plotBottom = boxY + boxH - 22;
  const plotW = Math.max(40, plotRight - plotLeft);
  const plotH = Math.max(40, plotBottom - plotTop);

  const allScores: number[] = [];
  for (const r of rounds) {
    for (let t = 0; t < teamCount; t++) {
      if (typeof r.scores[t] === "number") allScores.push(r.scores[t]);
    }
  }
  let yMin = 0;
  let yMax = 100;
  if (allScores.length > 0) {
    const rawMin = Math.min(...allScores);
    const rawMax = Math.max(...allScores);
    const range = rawMax - rawMin;
    const padding = Math.max(30, Math.round(range * 0.15));
    yMin = Math.floor((rawMin - padding) / 10) * 10;
    yMax = Math.ceil((rawMax + padding) / 10) * 10;
    if (yMax <= yMin) yMax = yMin + 100;
  }
  const ySpan = Math.max(1, yMax - yMin);

  const mapX = (idx: number) =>
    rounds.length === 1
      ? plotLeft + plotW * 0.5
      : plotLeft + (plotW * idx) / (rounds.length - 1);
  const mapY = (val: number) => plotTop + plotH * (1 - (val - yMin) / ySpan);

  // Horizontal gridlines + Y labels
  const tickCount = 4;
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textBaseline = "middle";
  for (let i = 0; i <= tickCount; i++) {
    const frac = i / tickCount;
    const val = Math.round(yMin + ySpan * frac);
    const py = plotTop + plotH * (1 - frac);

    ctx.beginPath();
    ctx.moveTo(plotLeft, py);
    ctx.lineTo(plotRight, py);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = val === 0 ? 1.1 : 0.8;
    ctx.stroke();

    ctx.fillStyle = palette.textFaint;
    ctx.textAlign = "right";
    ctx.fillText(String(val), plotLeft - 6, py);
  }

  // Vertical round hairlines + X labels
  const labelStep = rounds.length > 14 ? 3 : rounds.length > 8 ? 2 : 1;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  rounds.forEach((r, idx) => {
    const px = mapX(idx);
    ctx.beginPath();
    ctx.moveTo(px, plotTop);
    ctx.lineTo(px, plotBottom);
    ctx.strokeStyle = hexToRgba(palette.border, 0.55);
    ctx.lineWidth = 0.7;
    ctx.stroke();

    if (idx === 0 || idx === rounds.length - 1 || idx % labelStep === 0) {
      ctx.fillStyle = palette.textFaint;
      ctx.fillText(`R${r.roundNumber}`, px, plotBottom + 5);
    }
  });

  const teamColors = [palette.teamA, palette.teamB, palette.teamC];
  const seriesPoints = Array.from({ length: teamCount }, (_, tIdx) =>
    rounds.map((r, rIdx) => ({
      x: mapX(rIdx),
      y: mapY(r.scores[tIdx] ?? 0),
      val: r.scores[tIdx] ?? 0,
      badge: r.tichuBadges?.[tIdx]?.trim() ?? "",
    }))
  );

  // Area fills for Team A & Team B
  seriesPoints.slice(0, 2).forEach((pts, idx) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.beginPath();
    drawMiniSmoothPath(ctx, pts);
    ctx.lineTo(pts[pts.length - 1].x, plotBottom);
    ctx.lineTo(pts[0].x, plotBottom);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
    grad.addColorStop(0, hexToRgba(teamColors[idx], 0.22));
    grad.addColorStop(1, hexToRgba(teamColors[idx], 0.02));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  });

  // Smooth lines
  seriesPoints.forEach((pts, idx) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.beginPath();
    drawMiniSmoothPath(ctx, pts);
    ctx.strokeStyle = teamColors[idx];
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();
  });

  // Round dots & Tichu/double-win callouts
  ctx.font = '700 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  seriesPoints.forEach((pts, tIdx) => {
    const color = teamColors[tIdx];
    pts.forEach((pt, rIdx) => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.9, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      if (pt.badge) {
        const aVal = seriesPoints[0]?.[rIdx]?.val ?? 0;
        const bVal = seriesPoints[1]?.[rIdx]?.val ?? 0;
        const placeAbove =
          tIdx === 0 ? aVal >= bVal : tIdx === 1 ? aVal < bVal : true;
        const labelY = Math.max(
          boxY + 10,
          Math.min(plotBottom - 6, placeAbove ? pt.y - 10 : pt.y + 11)
        );
        ctx.fillStyle = color;
        ctx.fillText(pt.badge, pt.x, labelY);
      }
    });
  });

  ctx.restore();
}

function drawGamesVersusCard(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  y: number,
  data: SessionInfographicData,
  palette: Palette
): number {
  if (data.games.length === 0) return y;
  y = drawSectionHeader(
    ctx,
    padX,
    W,
    y,
    "Games Played",
    palette,
    `${data.games.length} completed`
  );

  const cardH = data.games.reduce((sum, g) => sum + gameRowHeight(g), 0);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, cardH, 20);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let rowTop = y;
  data.games.forEach((g, idx) => {
    const rH = gameRowHeight(g);
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(padX + 18, rowTop);
      ctx.lineTo(padX + contentW - 18, rowTop);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Header row: Game # · rounds on left, Winner on right
    ctx.fillStyle = palette.brand;
    ctx.font = '800 14px "JetBrains Mono", monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const leftTitle = `GAME ${g.gameNumber} · ${g.roundsCount} rds`;
    ctx.fillText(leftTitle, padX + 20, rowTop + 20);
    const leftW = ctx.measureText(leftTitle).width;

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "right";
    ctx.fillText(
      truncateText(ctx, `Won by ${g.winnerLabel}`, contentW - leftW - 56),
      padX + contentW - 20,
      rowTop + 20
    );

    // Team score bars
    const maxScore = Math.max(
      100,
      ...g.teams.map((t) => Math.max(0, t.score))
    );
    const labelColW = 196;
    const scoreColW = 72;
    const barX = padX + 20 + labelColW;
    const barMaxW = Math.max(80, contentW - 40 - labelColW - scoreColW);

    g.teams.forEach((team, tIdx) => {
      const ty = rowTop + 44 + tIdx * 24;
      const color =
        team.tone === "teamA"
          ? palette.teamA
          : team.tone === "teamB"
            ? palette.teamB
            : palette.teamC;

      ctx.fillStyle = team.isWinner ? palette.text : palette.textMuted;
      ctx.font = `${team.isWinner ? "700" : "600"} 14px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(truncateText(ctx, team.label, labelColW - 12), padX + 20, ty);

      // Bar track
      ctx.beginPath();
      ctx.roundRect(barX, ty - 5, barMaxW, 10, 5);
      ctx.fillStyle = palette.surface2;
      ctx.fill();

      const frac = Math.max(0.04, Math.min(1, Math.max(0, team.score) / maxScore));
      ctx.beginPath();
      ctx.roundRect(barX, ty - 5, Math.max(10, barMaxW * frac), 10, 5);
      ctx.fillStyle = team.isWinner ? color : hexToRgba(color, 0.5);
      ctx.fill();

      // Score right
      ctx.fillStyle = team.isWinner ? palette.text : palette.textMuted;
      ctx.font = `${team.isWinner ? "800" : "600"} 15px "JetBrains Mono", monospace`;
      ctx.textAlign = "right";
      ctx.fillText(String(team.score), padX + contentW - 20, ty);
    });

    if (hasGameRoundGraph(g)) {
      const chartTop = rowTop + (g.teams.length >= 3 ? 114 : 90);
      drawGameRoundMiniChart(
        ctx,
        padX + 20,
        chartTop,
        contentW - 40,
        MINI_GAME_CHART_H,
        g,
        palette
      );
    }

    rowTop += rH;
  });

  ctx.restore();
  return y + cardH + 26;
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  padX: number,
  W: number,
  y: number,
  data: SessionInfographicData,
  palette: Palette
) {
  ctx.fillStyle = palette.textFaint;
  ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(`Tichu Counter  ·  ${data.playerCount} players`, padX, y + 18);
  ctx.textAlign = "right";
  ctx.fillText(data.dateText, W - padX, y + 18);
}

// --- LAYOUT 1: PODIUM & BARS ---
function drawPodiumBody(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  startY: number,
  data: SessionInfographicData,
  avatarImages: Record<string, HTMLImageElement>,
  palette: Palette
): number {
  let y = startY;
  const activePlayers = data.players.filter((p) => p.stats.gamesPlayed > 0);

  if (activePlayers.length >= 3) {
    y = drawSectionHeader(
      ctx,
      padX,
      W,
      y,
      "Top Podium",
      palette,
      `Ranked by ${data.rankingMetricLabel}`
    );

    const cardH = 266;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, y, contentW, cardH, 22);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const p1 = data.players[0];
    const p2 = data.players[1];
    const p3 = data.players[2];

    const colW = (contentW - 48) / 3;
    const baseBottom = y + cardH - 18;

    const slots = [
      {
        player: p2,
        x: padX + 20,
        pedestalH: 88,
        avatarR: 25,
        fill: hexToRgba(palette.teamB, 0.14),
        stroke: hexToRgba(palette.teamB, 0.35),
        rankColor: palette.teamB,
        isFirst: false,
      },
      {
        player: p1,
        x: padX + 24 + colW,
        pedestalH: 118,
        avatarR: 31,
        fill: hexToRgba(palette.brand, 0.15),
        stroke: hexToRgba(palette.brand, 0.42),
        rankColor: palette.gold,
        isFirst: true,
      },
      {
        player: p3,
        x: padX + 28 + colW * 2,
        pedestalH: 72,
        avatarR: 23,
        fill: hexToRgba(palette.teamA, 0.13),
        stroke: hexToRgba(palette.teamA, 0.32),
        rankColor: palette.teamA,
        isFirst: false,
      },
    ];

    for (const slot of slots) {
      const cx = slot.x + colW / 2;
      const pedTop = baseBottom - slot.pedestalH;

      ctx.beginPath();
      ctx.roundRect(slot.x, pedTop, colW, slot.pedestalH, [14, 14, 10, 10]);
      ctx.fillStyle = slot.fill;
      ctx.fill();
      ctx.strokeStyle = slot.stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const avatarCy = pedTop - slot.avatarR - 30;
      if (slot.isFirst) {
        drawCrown(ctx, cx, avatarCy - slot.avatarR - 14, palette.gold);
      }
      drawPlayerAvatar(
        ctx,
        slot.player.name,
        slot.player.avatarUrl,
        avatarImages[slot.player.playerId],
        cx,
        avatarCy,
        slot.avatarR,
        palette,
        slot.isFirst ? palette.gold : undefined
      );

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${slot.isFirst ? 17 : 15}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        truncateText(ctx, slot.player.name, colW - 10),
        cx,
        pedTop - 14
      );

      ctx.fillStyle = slot.rankColor;
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.fillText(`#${slot.player.rank}`, cx, pedTop + 18);

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${slot.isFirst ? 20 : 17}px "JetBrains Mono", monospace`;
      ctx.fillText(
        truncateText(ctx, slot.player.primaryValue, colW - 14),
        cx,
        pedTop + (slot.isFirst ? 50 : 42)
      );

      ctx.fillStyle = palette.textMuted;
      ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        `${slot.player.stats.gamesWon}W–${slot.player.stats.gamesLost}L`,
        cx,
        baseBottom - 14
      );
    }

    ctx.restore();
    y += cardH + 26;
  }

  y = drawSectionHeader(
    ctx,
    padX,
    W,
    y,
    "Standings & Win Rate",
    palette,
    data.rankingMetricLabel
  );

  const barRowH = 74;
  const barCardH = Math.max(1, data.players.length) * barRowH;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, barCardH, 20);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  data.players.forEach((p, idx) => {
    const top = y + idx * barRowH;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(padX + 18, top);
      ctx.lineTo(padX + contentW - 18, top);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const rowMidY = top + barRowH / 2;
    const barColor = palette.seriesColors[idx % palette.seriesColors.length];

    drawPlayerAvatar(
      ctx,
      p.name,
      p.avatarUrl,
      avatarImages[p.playerId],
      padX + 38,
      rowMidY,
      19,
      palette
    );

    drawWinRateRing(
      ctx,
      padX + contentW - 42,
      rowMidY,
      22,
      p.stats.winPct,
      barColor,
      palette
    );

    const trackLeft = padX + 70;
    const trackW = contentW - 70 - 82;

    ctx.font = '800 17px "JetBrains Mono", monospace';
    const valW = ctx.measureText(p.primaryValue).width;
    ctx.fillStyle = idx === 0 ? palette.brand : palette.text;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(p.primaryValue, trackLeft + trackW, top + 24);

    ctx.fillStyle = palette.text;
    ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(
      truncateText(ctx, `${p.rank}. ${p.name}`, trackW - valW - 14),
      trackLeft,
      top + 24
    );

    const barY = top + 46;
    const barH = 11;
    const frac = computeBarFraction(p, data.players);
    ctx.beginPath();
    ctx.roundRect(trackLeft, barY, trackW, barH, 5.5);
    ctx.fillStyle = palette.surface2;
    ctx.fill();

    if (frac > 0) {
      ctx.beginPath();
      ctx.roundRect(trackLeft, barY, Math.max(12, trackW * frac), barH, 5.5);
      ctx.fillStyle = barColor;
      ctx.fill();
    }
  });

  ctx.restore();
  return y + barCardH + 26;
}

// --- LAYOUT 2: MOMENTUM GRAPH ---
function drawMomentumBody(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  startY: number,
  data: SessionInfographicData,
  avatarImages: Record<string, HTMLImageElement>,
  palette: Palette
): number {
  let y = startY;

  if (data.players.length > 0) {
    const champ = data.players[0];
    const cardH = 98;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, y, contentW, cardH, 20);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(palette.brand, 0.35);
    ctx.lineWidth = 1.8;
    ctx.stroke();

    drawPlayerAvatar(
      ctx,
      champ.name,
      champ.avatarUrl,
      avatarImages[champ.playerId],
      padX + 44,
      y + cardH / 2,
      26,
      palette,
      palette.gold
    );

    drawWinRateRing(
      ctx,
      padX + contentW - 44,
      y + cardH / 2,
      24,
      champ.stats.winPct,
      palette.brand,
      palette
    );

    ctx.fillStyle = palette.gold;
    ctx.font = '800 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("SESSION LEADER", padX + 86, y + 16);

    ctx.fillStyle = palette.text;
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, champ.name, contentW - 220),
      padX + 86,
      y + 36
    );

    ctx.fillStyle = palette.brand;
    ctx.font = '800 17px "JetBrains Mono", monospace';
    ctx.fillText(
      `${champ.primaryValue}  ·  ${champ.stats.gamesWon}W–${champ.stats.gamesLost}L`,
      padX + 86,
      y + 66
    );
    ctx.restore();
    y += cardH + 24;
  }

  y = drawSectionHeader(
    ctx,
    padX,
    W,
    y,
    "Cumulative Points",
    palette,
    "Game by game"
  );

  const legendRows = Math.ceil(data.progression.length / 2);
  const chartPlotH = 230;
  const legendAreaH = legendRows * 30 + 18;
  const chartCardH = chartPlotH + legendAreaH + 22;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, chartCardH, 20);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const plotLeft = padX + 62;
  const plotRight = padX + contentW - 26;
  const plotTop = y + 24;
  const plotBottom = y + chartPlotH - 32;
  const plotW = Math.max(80, plotRight - plotLeft);
  const plotH = Math.max(80, plotBottom - plotTop);

  const allVals = data.progression.flatMap((s) => s.values);
  const rawMin = allVals.length > 0 ? Math.min(0, ...allVals) : 0;
  const rawMax = allVals.length > 0 ? Math.max(100, ...allVals) : 500;
  const span = Math.max(100, rawMax - rawMin);
  const yMin = Math.floor((rawMin - span * 0.06) / 100) * 100;
  const yMax = Math.ceil((rawMax + span * 0.1) / 100) * 100;
  const ySpan = Math.max(100, yMax - yMin);

  const steps = Math.max(1, data.gamesPlayedCount);
  const mapX = (stepIdx: number) => plotLeft + (plotW * stepIdx) / steps;
  const mapY = (val: number) => plotTop + plotH * (1 - (val - yMin) / ySpan);

  const yTicks = 4;
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.textBaseline = "middle";
  for (let i = 0; i <= yTicks; i++) {
    const frac = i / yTicks;
    const val = Math.round(yMin + ySpan * frac);
    const py = plotTop + plotH * (1 - frac);

    ctx.beginPath();
    ctx.moveTo(plotLeft, py);
    ctx.lineTo(plotRight, py);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = palette.textFaint;
    ctx.textAlign = "right";
    ctx.fillText(String(val), plotLeft - 10, py);
  }

  ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let s = 0; s <= steps; s++) {
    const px = mapX(s);
    ctx.beginPath();
    ctx.moveTo(px, plotTop);
    ctx.lineTo(px, plotBottom);
    ctx.strokeStyle = hexToRgba(palette.border, 0.45);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = palette.textFaint;
    ctx.fillText(s === 0 ? "Start" : `G${s}`, px, plotBottom + 8);
  }

  data.progression.forEach((series, idx) => {
    const color = palette.seriesColors[idx % palette.seriesColors.length];
    const pts = series.values.map((val, stepIdx) => ({
      x: mapX(stepIdx),
      y: mapY(val),
    }));

    if (pts.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const ctrlX = (p0.x + p1.x) / 2;
        ctx.bezierCurveTo(ctrlX, p0.y, ctrlX, p1.y, p1.x, p1.y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = idx === 0 ? 3.6 : 2.8;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    }

    for (const pt of pts) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  });

  const legendTop = y + chartPlotH + 8;
  const legColW = (contentW - 44) / 2;
  data.progression.forEach((series, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const lx = padX + 22 + col * legColW;
    const ly = legendTop + row * 30 + 12;
    const color = palette.seriesColors[idx % palette.seriesColors.length];
    const finalPts = series.values[series.values.length - 1] ?? 0;

    ctx.beginPath();
    ctx.arc(lx + 6, ly, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    const ptsStr = `${finalPts.toLocaleString()} pts`;
    ctx.font = '700 14px "JetBrains Mono", monospace';
    const ptsW = ctx.measureText(ptsStr).width;
    ctx.fillStyle = palette.text;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(ptsStr, lx + legColW - 14, ly);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(
      truncateText(ctx, series.name, legColW - ptsW - 36),
      lx + 18,
      ly
    );
  });

  ctx.restore();
  y += chartCardH + 26;

  y = drawSectionHeader(
    ctx,
    padX,
    W,
    y,
    "Standings",
    palette,
    data.rankingMetricLabel
  );
  const rowH = 66;
  const cardH = Math.max(1, data.players.length) * rowH;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, cardH, 20);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  data.players.forEach((p, idx) => {
    const top = y + idx * rowH;
    const midY = top + rowH / 2;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(padX + 18, top);
      ctx.lineTo(padX + contentW - 18, top);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const color = palette.seriesColors[idx % palette.seriesColors.length];
    ctx.beginPath();
    ctx.arc(padX + 26, midY, 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    drawPlayerAvatar(
      ctx,
      p.name,
      p.avatarUrl,
      avatarImages[p.playerId],
      padX + 56,
      midY,
      19,
      palette
    );

    ctx.font = '800 19px "JetBrains Mono", monospace';
    const valW = ctx.measureText(p.primaryValue).width;
    ctx.fillStyle = idx === 0 ? palette.brand : palette.text;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(p.primaryValue, padX + contentW - 18, midY);

    const nameLeft = padX + 86;
    const maxW = Math.max(120, padX + contentW - 30 - valW - nameLeft);

    ctx.fillStyle = palette.text;
    ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(truncateText(ctx, p.name, maxW), nameLeft, midY - 1);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textBaseline = "top";
    ctx.fillText(truncateText(ctx, p.secondaryText, maxW), nameLeft, midY + 3);
  });

  ctx.restore();
  return y + cardH + 26;
}

// --- LAYOUT 3: MOBILE BOLD ---
function drawMobileBoldBody(
  ctx: CanvasRenderingContext2D,
  padX: number,
  contentW: number,
  W: number,
  startY: number,
  data: SessionInfographicData,
  avatarImages: Record<string, HTMLImageElement>,
  palette: Palette
): number {
  let y = startY;

  if (data.players.length > 0) {
    const champ = data.players[0];
    const heroH = 132;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, y, contentW, heroH, 22);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(palette.brand, 0.4);
    ctx.lineWidth = 2;
    ctx.stroke();

    drawPlayerAvatar(
      ctx,
      champ.name,
      champ.avatarUrl,
      avatarImages[champ.playerId],
      padX + 52,
      y + heroH / 2,
      32,
      palette,
      palette.gold
    );

    drawWinRateRing(
      ctx,
      padX + contentW - 52,
      y + heroH / 2,
      28,
      champ.stats.winPct,
      palette.brand,
      palette
    );

    const textLeft = padX + 102;
    const maxW = contentW - 102 - 96;

    ctx.fillStyle = palette.gold;
    ctx.font = '800 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("CHAMPION", textLeft, y + 18);

    ctx.fillStyle = palette.text;
    ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, champ.name, maxW), textLeft, y + 40);

    ctx.fillStyle = palette.brand;
    ctx.font = '800 26px "JetBrains Mono", monospace';
    ctx.fillText(
      truncateText(ctx, champ.primaryValue, maxW),
      textLeft,
      y + 74
    );

    ctx.restore();
    y += heroH + 26;
  }

  y = drawSectionHeader(
    ctx,
    padX,
    W,
    y,
    "Standings",
    palette,
    data.rankingMetricLabel
  );

  const rowH = 92;
  const cardH = Math.max(1, data.players.length) * rowH;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, cardH, 22);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  data.players.forEach((p, idx) => {
    const top = y + idx * rowH;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(padX + 20, top);
      ctx.lineTo(padX + contentW - 20, top);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const barColor = palette.seriesColors[idx % palette.seriesColors.length];
    drawPlayerAvatar(
      ctx,
      p.name,
      p.avatarUrl,
      avatarImages[p.playerId],
      padX + 42,
      top + 36,
      20,
      palette
    );

    const contentLeft = padX + 76;
    const rightEdge = padX + contentW - 20;
    const innerW = rightEdge - contentLeft;

    ctx.font = '800 22px "JetBrains Mono", monospace';
    const valW = ctx.measureText(p.primaryValue).width;
    ctx.fillStyle = idx === 0 ? palette.brand : palette.text;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(p.primaryValue, rightEdge, top + 28);

    ctx.fillStyle = palette.text;
    ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.fillText(
      truncateText(ctx, `${p.rank}. ${p.name}`, innerW - valW - 14),
      contentLeft,
      top + 28
    );

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      truncateText(ctx, p.secondaryText, innerW),
      contentLeft,
      top + 52
    );

    const barY = top + 69;
    const barH = 10;
    const frac = computeBarFraction(p, data.players);
    ctx.beginPath();
    ctx.roundRect(contentLeft, barY, innerW, barH, 5);
    ctx.fillStyle = palette.surface2;
    ctx.fill();

    if (frac > 0) {
      ctx.beginPath();
      ctx.roundRect(contentLeft, barY, Math.max(14, innerW * frac), barH, 5);
      ctx.fillStyle = barColor;
      ctx.fill();
    }
  });

  ctx.restore();
  return y + cardH + 26;
}

function measureCanvasHeight(
  data: SessionInfographicData,
  options: InfographicRenderOptions
): number {
  const headerH = 158;
  let y = headerH + 24;

  const highlights = options.includeAllDetails
    ? data.allHighlights
    : data.compactHighlights;

  if (options.layout === "podium") {
    const activeCount = data.players.filter((p) => p.stats.gamesPlayed > 0).length;
    if (activeCount >= 3) {
      y += 32 + 266 + 26;
    }
    y += 32 + Math.max(1, data.players.length) * 74 + 26;
  } else if (options.layout === "momentum") {
    if (data.players.length > 0) y += 98 + 24;
    const legendRows = Math.ceil(data.progression.length / 2);
    const chartCardH = 230 + (legendRows * 30 + 18) + 22;
    y += 32 + chartCardH + 26;
    y += 32 + Math.max(1, data.players.length) * 66 + 26;
  } else {
    if (data.players.length > 0) y += 132 + 26;
    y += 32 + Math.max(1, data.players.length) * 92 + 26;
  }

  if (data.pointSources.totalPositivePoints > 0) {
    y += 32 + 156 + 26;
  }

  if (data.bestPartnership) {
    y += 32 + 84 + 26;
  }

  if (highlights.length > 0) {
    if (options.layout === "bold") {
      y += 32 + highlights.length * 104 + (highlights.length - 1) * 14 + 26;
    } else {
      const rows = Math.ceil(highlights.length / 2);
      y += 32 + rows * 138 + Math.max(0, rows - 1) * 14 + 26;
    }
  }

  if (options.includeAllDetails) {
    if (data.players.length > 0) {
      y += 32 + data.players.length * 78 + 26;
    }
    if (data.games.length > 0) {
      const gamesH = data.games.reduce((sum, g) => sum + gameRowHeight(g), 0);
      y += 32 + gamesH + 26;
    }
  }

  const footerH = 44;
  return y + footerH;
}

export async function renderSessionInfographicToCanvas(
  canvas: HTMLCanvasElement,
  data: SessionInfographicData,
  options: InfographicRenderOptions
): Promise<void> {
  const palette = readThemePalette();
  const avatarImages = await loadAvatarImages(data);

  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const W = 720;
  const dpr = 2;
  const padX = 28;
  const contentW = W - padX * 2;
  const headerH = 158;
  const totalHeight = measureCanvasHeight(data, options);

  canvas.width = W * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, totalHeight);

  const title = options.includeAllDetails
    ? "Session Report"
    : options.layout === "momentum"
      ? "Session Momentum"
      : "Session Recap";

  drawHeader(ctx, W, padX, contentW, headerH, title, data, palette);

  let y = headerH + 24;

  if (options.layout === "podium") {
    y = drawPodiumBody(ctx, padX, contentW, W, y, data, avatarImages, palette);
  } else if (options.layout === "momentum") {
    y = drawMomentumBody(ctx, padX, contentW, W, y, data, avatarImages, palette);
  } else {
    y = drawMobileBoldBody(
      ctx,
      padX,
      contentW,
      W,
      y,
      data,
      avatarImages,
      palette
    );
  }

  y = drawPointSourcesCard(
    ctx,
    padX,
    contentW,
    W,
    y,
    data.pointSources,
    palette
  );

  y = drawBestPartnershipCard(
    ctx,
    padX,
    contentW,
    W,
    y,
    data.bestPartnership,
    avatarImages,
    palette
  );

  const highlights = options.includeAllDetails
    ? data.allHighlights
    : data.compactHighlights;
  y = drawHighlightsSection(
    ctx,
    padX,
    contentW,
    W,
    y,
    highlights,
    options.layout === "bold",
    palette
  );

  if (options.includeAllDetails) {
    y = drawTichuRiskRewardCard(
      ctx,
      padX,
      contentW,
      W,
      y,
      data.players,
      avatarImages,
      palette
    );
    y = drawGamesVersusCard(ctx, padX, contentW, W, y, data, palette);
  }

  drawFooter(ctx, padX, W, y, data, palette);
}

export async function renderSessionInfographicPngBlob(
  data: SessionInfographicData,
  options: InfographicRenderOptions
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  await renderSessionInfographicToCanvas(canvas, data, options);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode infographic PNG."));
    }, "image/png");
  });
}
