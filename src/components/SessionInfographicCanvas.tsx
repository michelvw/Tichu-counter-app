import {
  InfographicHighlight,
  InfographicHighlightTone,
  SessionInfographicData,
} from "../domain/sessionInfographicStats";
import { AvatarPresetId, normalizeProfileAvatar } from "../domain/models";
import { extractInitials } from "./UserAvatar";

export interface InfographicRenderOptions {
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
      ctx.stroke(new Path2D("M8 3.5h8a2.5 2.5 0 0 1 2.5 2.5v12a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 18V6A2.5 2.5 0 0 1 8 3.5Z"));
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
      ctx.stroke(new Path2D("M7.5 4.5h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3Z"));
      ctx.stroke(new Path2D("M8.5 9h7M12 9v6.5M9 15.5h6M9 12.2h6"));
      break;
    }
    case "bamboo": {
      ctx.stroke(new Path2D("M9 4.5v15M15 4.5v15M7.5 9.5h3M13.5 9.5h3M7.5 14.5h3M13.5 14.5h3"));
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
  palette: Palette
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
    if (imgRatio > 1) {
      drawW = boxSize * imgRatio;
    } else if (imgRatio < 1) {
      drawH = boxSize / imgRatio;
    }
    ctx.drawImage(loadedImage, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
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
      return;
    }
  }

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = hexToRgba(palette.brand, 0.14);
  ctx.fill();

  ctx.fillStyle = palette.brand;
  ctx.font = `800 ${Math.round(radius * 0.78)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(extractInitials(name), cx, cy + 1);
}

function drawHighlightGlyph(
  ctx: CanvasRenderingContext2D,
  id: string,
  x: number,
  y: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (id === "bestGame" || id === "mostWins") {
    // Trophy
    ctx.stroke(new Path2D("M6 4h12v5a6 6 0 0 1-12 0V4Z"));
    ctx.stroke(new Path2D("M6 6H4a2 2 0 0 0 0 4h2M18 6h2a2 2 0 0 1 0 4h-2M12 15v4M8 19h8"));
  } else if (id === "biggestRound" || id === "comeback") {
    // Trend bolt / surge
    ctx.stroke(new Path2D("M3 17l6-6 4 4 8-8"));
    ctx.stroke(new Path2D("M17 7h4v4"));
  } else if (id === "tichuSniper") {
    // Target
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
    // Double chevron arrow ⇉
    ctx.stroke(new Path2D("M5 7l5 5-5 5M12 7l5 5-5 5"));
  } else {
    // Scale / close finish
    ctx.stroke(new Path2D("M12 4v16M7 8h10M5 14l2-6 2 6a2.2 2.2 0 0 1-4 0ZM15 14l2-6 2 6a2.2 2.2 0 0 1-4 0Z"));
  }
  ctx.restore();
}

export async function renderSessionInfographicToCanvas(
  canvas: HTMLCanvasElement,
  data: SessionInfographicData,
  options: InfographicRenderOptions
): Promise<void> {
  const palette = readThemePalette();
  const avatarImages = await loadAvatarImages(data);

  const width = 1080;
  const padX = 48;
  const contentW = width - padX * 2;

  const headerH = 216;
  const leaderboardRowH = 86;
  const highlights = options.includeAllDetails
    ? data.allHighlights
    : data.compactHighlights;
  const highlightRows = Math.ceil(highlights.length / 2);
  const highlightCardH = 148;
  const highlightGap = 18;

  const breakdownRowH = 56;
  const breakdownHeaderH = 44;
  const gameRowH = 56;

  // Measure total height carefully
  let y = headerH + 34;

  // Leaderboard section
  y += 38; // section title
  const leaderboardCardH = Math.max(1, data.players.length) * leaderboardRowH;
  y += leaderboardCardH + 34;

  // Highlights section
  if (highlights.length > 0) {
    y += 38; // section title
    y +=
      highlightRows * highlightCardH +
      Math.max(0, highlightRows - 1) * highlightGap +
      34;
  }

  // Optional full details sections
  if (options.includeAllDetails) {
    if (data.players.length > 0) {
      y += 38; // Player breakdown title
      y += breakdownHeaderH + data.players.length * breakdownRowH + 34;
    }
    if (data.games.length > 0) {
      y += 38; // Games played title
      y += data.games.length * gameRowH + 34;
    }
  }

  const footerH = 68;
  const totalHeight = y + footerH;

  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  // Wait for bundled web fonts if available
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  // Background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, totalHeight);

  // --- 1. HERO HEADER ---
  ctx.save();
  ctx.fillStyle = palette.navBg;
  ctx.fillRect(0, 0, width, headerH);

  // Subtle decorative card motif in top-right corner
  ctx.save();
  ctx.translate(width - 170, 22);
  ctx.rotate(0.14);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(0, 0, 118, 162, 16);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(width - 135, 34);
  ctx.rotate(0.24);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(0, 0, 118, 162, 16);
  ctx.stroke();
  ctx.restore();

  // Brand dragon mark + name
  ctx.save();
  ctx.translate(padX, 34);
  ctx.scale(0.32, 0.32);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill(new Path2D(DRAGON_LOGO_PATH), "evenodd");
  ctx.restore();

  ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("Tichu Counter", padX + 52, 51);

  // Main Headline
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "top";
  ctx.fillText(
    options.includeAllDetails ? "Session Report" : "Session Recap",
    padX,
    84
  );

  // Clean unboxed metadata row with middot separators
  const metaText = `${data.dateText}  ·  ${data.durationText}  ·  ${
    data.gamesPlayedCount
  } game${data.gamesPlayedCount === 1 ? "" : "s"}  ·  ${
    data.totalRoundsCount
  } round${data.totalRoundsCount === 1 ? "" : "s"}`;
  ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
  ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncateText(ctx, metaText, contentW - 40), padX, 148);
  ctx.restore();

  let cursorY = headerH + 34;

  // Helper for section headers
  const drawSectionHeader = (title: string, rightNote?: string) => {
    ctx.fillStyle = palette.text;
    ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(title, padX, cursorY);

    if (rightNote) {
      ctx.fillStyle = palette.textMuted;
      ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = "right";
      ctx.fillText(rightNote, width - padX, cursorY + 4);
    }
    cursorY += 38;
  };

  // --- 2. STANDINGS / LEADERBOARD ---
  drawSectionHeader("Standings", `Ranked by ${data.rankingMetricLabel}`);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(padX, cursorY, contentW, leaderboardCardH, 22);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  data.players.forEach((player, idx) => {
    const rowTop = cursorY + idx * leaderboardRowH;
    const rowMidY = rowTop + leaderboardRowH / 2;

    if (idx === 0 && player.stats.gamesPlayed > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX + 1, rowTop + 1, contentW - 2, leaderboardRowH - 1, [
        21,
        21,
        data.players.length === 1 ? 21 : 0,
        data.players.length === 1 ? 21 : 0,
      ]);
      ctx.fillStyle = hexToRgba(palette.brand, 0.055);
      ctx.fill();
      ctx.restore();
    }

    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(padX + 22, rowTop);
      ctx.lineTo(width - padX - 22, rowTop);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Rank badge
    const rankCx = padX + 42;
    ctx.beginPath();
    ctx.arc(rankCx, rowMidY, 19, 0, Math.PI * 2);
    ctx.fillStyle =
      idx === 0 && player.stats.gamesPlayed > 0
        ? palette.goldBg
        : palette.surface2;
    ctx.fill();

    ctx.fillStyle =
      idx === 0 && player.stats.gamesPlayed > 0
        ? palette.gold
        : palette.textMuted;
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(player.rank), rankCx, rowMidY + 1);

    // Avatar
    const avatarCx = padX + 102;
    drawPlayerAvatar(
      ctx,
      player.name,
      player.avatarUrl,
      avatarImages[player.playerId],
      avatarCx,
      rowMidY,
      24,
      palette
    );

    // Right-aligned primary metric
    ctx.font = '800 26px "JetBrains Mono", monospace';
    const primaryW = ctx.measureText(player.primaryValue).width;
    ctx.fillStyle =
      idx === 0 && player.stats.gamesPlayed > 0 ? palette.brand : palette.text;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(player.primaryValue, width - padX - 24, rowMidY);

    // Name + secondary record
    const nameLeft = padX + 144;
    const nameMaxW = Math.max(140, width - padX - 36 - primaryW - nameLeft);

    ctx.fillStyle = palette.text;
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(truncateText(ctx, player.name, nameMaxW), nameLeft, rowMidY - 2);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textBaseline = "top";
    ctx.fillText(
      truncateText(ctx, player.secondaryText, nameMaxW),
      nameLeft,
      rowMidY + 4
    );
  });
  ctx.restore();

  cursorY += leaderboardCardH + 34;

  // --- 3. SESSION HIGHLIGHTS GRID ---
  if (highlights.length > 0) {
    drawSectionHeader("Session Highlights");
    const colW = (contentW - highlightGap) / 2;

    highlights.forEach((hl: InfographicHighlight, idx: number) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const isLastOdd =
        highlights.length % 2 === 1 && idx === highlights.length - 1;
      const cardX = padX + col * (colW + highlightGap);
      const cardY = cursorY + row * (highlightCardH + highlightGap);
      const cardW = isLastOdd ? contentW : colW;

      const accent = toneColor(hl.tone, palette);

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, highlightCardH, 20);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Small icon badge in top-right
      ctx.beginPath();
      ctx.arc(cardX + cardW - 34, cardY + 34, 18, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba(accent, 0.12);
      ctx.fill();
      drawHighlightGlyph(ctx, hl.id, cardX + cardW - 46, cardY + 22, accent);

      // Label
      ctx.fillStyle = palette.textMuted;
      ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(hl.label, cardX + 22, cardY + 20);

      // Value
      ctx.fillStyle = accent;
      ctx.font = '800 32px "JetBrains Mono", monospace';
      ctx.fillText(
        truncateText(ctx, hl.value, cardW - 92),
        cardX + 22,
        cardY + 50
      );

      // Detail (up to 2 lines)
      ctx.fillStyle = palette.textMuted;
      ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
      const detailLines = wrapLines(ctx, hl.detail, cardW - 44, 2);
      detailLines.forEach((line, lIdx) => {
        ctx.fillText(line, cardX + 22, cardY + 96 + lIdx * 20);
      });
      ctx.restore();
    });

    cursorY +=
      highlightRows * highlightCardH +
      Math.max(0, highlightRows - 1) * highlightGap +
      34;
  }

  // --- 4. FULL DETAILS SECTIONS (Option B) ---
  if (options.includeAllDetails) {
    // 4a. Player Tichu & Efficiency Breakdown Table
    if (data.players.length > 0) {
      drawSectionHeader("Player Breakdown", "Won / Lost calls");
      const tableH =
        breakdownHeaderH + data.players.length * breakdownRowH;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX, cursorY, contentW, tableH, 22);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Table column centers (right-to-left from right edge)
      const colDwX = width - padX - 42;
      const colTX = width - padX - 150;
      const colGtX = width - padX - 270;
      const colAvgX = width - padX - 388;
      const colWlX = width - padX - 498;
      const nameX = padX + 24;
      const nameColMaxW = colWlX - 50 - nameX;

      // Header tint
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX + 1, cursorY + 1, contentW - 2, breakdownHeaderH, [
        21,
        21,
        0,
        0,
      ]);
      ctx.fillStyle = palette.surface2;
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = palette.textMuted;
      ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textBaseline = "middle";
      const headerMidY = cursorY + breakdownHeaderH / 2;

      ctx.textAlign = "left";
      ctx.fillText("Player", nameX, headerMidY);
      ctx.textAlign = "center";
      ctx.fillText("W–L", colWlX, headerMidY);
      ctx.fillText("Avg", colAvgX, headerMidY);
      ctx.fillText("GT", colGtX, headerMidY);
      ctx.fillText("Tichu", colTX, headerMidY);
      ctx.fillText("⇉ DW", colDwX, headerMidY);

      data.players.forEach((p, idx) => {
        const rowTop = cursorY + breakdownHeaderH + idx * breakdownRowH;
        const rowMidY = rowTop + breakdownRowH / 2;

        ctx.beginPath();
        ctx.moveTo(padX + 18, rowTop);
        ctx.lineTo(width - padX - 18, rowTop);
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = palette.text;
        ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = "left";
        ctx.fillText(truncateText(ctx, p.name, nameColMaxW), nameX, rowMidY);

        ctx.font = '600 17px "JetBrains Mono", monospace';
        ctx.textAlign = "center";

        ctx.fillStyle = palette.text;
        ctx.fillText(
          `${p.stats.gamesWon}–${p.stats.gamesLost}`,
          colWlX,
          rowMidY
        );

        ctx.fillStyle = palette.textMuted;
        ctx.fillText(
          p.stats.gamesPlayed > 0 ? String(p.stats.avgPointsPerGame) : "—",
          colAvgX,
          rowMidY
        );

        const gtTotal = p.stats.grandTichuWon + p.stats.grandTichuLost;
        ctx.fillStyle =
          p.stats.grandTichuWon > p.stats.grandTichuLost
            ? palette.brand
            : p.stats.grandTichuLost > p.stats.grandTichuWon
              ? palette.danger
              : palette.textMuted;
        ctx.fillText(
          gtTotal > 0
            ? `${p.stats.grandTichuWon}/${p.stats.grandTichuLost}`
            : "—",
          colGtX,
          rowMidY
        );

        const tTotal = p.stats.tichuWon + p.stats.tichuLost;
        ctx.fillStyle =
          p.stats.tichuWon > p.stats.tichuLost
            ? palette.brand
            : p.stats.tichuLost > p.stats.tichuWon
              ? palette.danger
              : palette.textMuted;
        ctx.fillText(
          tTotal > 0 ? `${p.stats.tichuWon}/${p.stats.tichuLost}` : "—",
          colTX,
          rowMidY
        );

        ctx.fillStyle =
          p.stats.doubleWins > 0 ? palette.teamC : palette.textMuted;
        ctx.fillText(
          p.stats.doubleWins > 0 ? `${p.stats.doubleWins}×` : "—",
          colDwX,
          rowMidY
        );
      });
      ctx.restore();

      cursorY += tableH + 34;
    }

    // 4b. Game-by-Game Results
    if (data.games.length > 0) {
      drawSectionHeader("Games Played", `${data.games.length} completed`);
      const gamesH = data.games.length * gameRowH;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX, cursorY, contentW, gamesH, 22);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      data.games.forEach((g, idx) => {
        const rowTop = cursorY + idx * gameRowH;
        const rowMidY = rowTop + gameRowH / 2;

        if (idx > 0) {
          ctx.beginPath();
          ctx.moveTo(padX + 20, rowTop);
          ctx.lineTo(width - padX - 20, rowTop);
          ctx.strokeStyle = palette.border;
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Game index label
        ctx.fillStyle = palette.brand;
        ctx.font = '800 17px "JetBrains Mono", monospace';
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(`G${g.gameNumber}`, padX + 24, rowMidY);

        // Score on right
        ctx.font = '800 20px "JetBrains Mono", monospace';
        const scoreW = ctx.measureText(g.scoreText).width;
        ctx.fillStyle = palette.text;
        ctx.textAlign = "right";
        ctx.fillText(g.scoreText, width - padX - 24, rowMidY);

        // Rounds count before score
        const roundsStr = `${g.roundsCount} rds`;
        ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
        const rdsW = ctx.measureText(roundsStr).width;
        ctx.fillStyle = palette.textFaint;
        ctx.fillText(roundsStr, width - padX - 42 - scoreW, rowMidY);

        // Winner names
        const winnerLeft = padX + 76;
        const winnerMaxW = Math.max(
          120,
          width - padX - 60 - scoreW - rdsW - winnerLeft
        );
        ctx.fillStyle = palette.text;
        ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = "left";
        ctx.fillText(
          truncateText(ctx, `Won by ${g.winnerLabel}`, winnerMaxW),
          winnerLeft,
          rowMidY
        );
      });
      ctx.restore();

      cursorY += gamesH + 34;
    }
  }

  // --- 5. FOOTER ---
  ctx.fillStyle = palette.textFaint;
  ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "middle";
  const footerMidY = cursorY + footerH / 2 - 8;

  ctx.textAlign = "left";
  ctx.fillText(
    `Tichu Counter  ·  ${data.playerCount} players`,
    padX,
    footerMidY
  );
  ctx.textAlign = "right";
  ctx.fillText(data.dateText, width - padX, footerMidY);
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
