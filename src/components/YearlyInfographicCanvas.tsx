import {
  AvatarPresetId,
  normalizeProfileAvatar,
  YearlyLayoutId,
} from "../domain/models";
import {
  InfographicHighlightTone,
  InfographicPartnership,
  InfographicPlayerRow,
  InfographicPointSources,
} from "../domain/sessionInfographicStats";
import {
  YearlyAward,
  YearlyInfographicData,
  YearlyMoment,
  YearlyMonthlyActivity,
  YearlyRivalry,
} from "../domain/yearlyInfographicStats";
import { extractInitials } from "./UserAvatar";

export type { YearlyLayoutId };

export const YEARLY_LAYOUT_OPTIONS: {
  id: YearlyLayoutId;
  label: string;
  description: string;
}[] = [
  {
    id: "podium",
    label: "Annual Podium",
    description: "Champions podium, standings & top awards",
  },
  {
    id: "race",
    label: "Season Race",
    description: "Cumulative season trajectory & monthly pace",
  },
  {
    id: "awards",
    label: "Awards Poster",
    description: "Full tabletop honors, duos & rivalries",
  },
];

export interface YearlyRenderOptions {
  layout: YearlyLayoutId;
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

const SANS = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, monospace";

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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  p: Palette,
  bgColor = p.surface
) {
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

async function loadAvatarImages(
  data: YearlyInfographicData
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

function drawAvatar(
  ctx: CanvasRenderingContext2D,
  name: string,
  avatarUrl: string | null | undefined,
  img: HTMLImageElement | undefined,
  cx: number,
  cy: number,
  radius: number,
  p: Palette,
  accentColor?: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  const safe = normalizeProfileAvatar(avatarUrl);
  if (img) {
    const scale = Math.max((radius * 2) / img.width, (radius * 2) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else if (safe && safe.startsWith("preset:")) {
    const presetId = safe.slice(7) as AvatarPresetId;
    ctx.fillStyle = PRESET_COLORS[presetId] ?? p.brand;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = "#FFFDF8";
    ctx.font = `800 ${Math.round(radius * 0.85)}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(extractInitials(name), cx, cy + 1);
  } else {
    ctx.fillStyle = accentColor ?? p.brand;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = p.onBrand;
    ctx.font = `800 ${Math.round(radius * 0.82)}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(extractInitials(name), cx, cy + 1);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = hexToRgba(p.border, 0.9);
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawDragonEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 123;
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.fill(new Path2D(DRAGON_LOGO_PATH));
  ctx.restore();
}

function drawSmoothCurve(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>
) {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) return;
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
}

function drawSectionHeading(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  title: string,
  subtitle: string | null,
  w: number,
  p: Palette
): number {
  ctx.fillStyle = p.textFaint;
  ctx.font = `800 18px ${SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(title.toUpperCase(), x, y);
  if (subtitle) {
    ctx.fillStyle = p.textMuted;
    ctx.font = `600 17px ${SANS}`;
    ctx.textAlign = "right";
    ctx.fillText(truncateText(ctx, subtitle, w * 0.55), x + w, y);
  }
  return y + 32;
}

function drawHeaderBanner(
  ctx: CanvasRenderingContext2D,
  data: YearlyInfographicData,
  width: number,
  p: Palette
): number {
  const bannerH = 248;
  ctx.fillStyle = p.navBg;
  ctx.fillRect(0, 0, width, bannerH);

  // Subtle decorative dragon watermark in top-right
  drawDragonEmblem(
    ctx,
    width - 210,
    24,
    185,
    hexToRgba(p.onBrand, 0.08)
  );

  // Gold accent bar along bottom of header
  ctx.fillStyle = p.gold;
  ctx.fillRect(0, bannerH - 6, width, 6);

  const pad = 48;
  // Eyebrow
  drawDragonEmblem(ctx, pad, 34, 30, p.gold);
  ctx.fillStyle = hexToRgba(p.onBrand, 0.85);
  ctx.font = `700 18px ${SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("TICHU COUNTER · YEAR IN REVIEW", pad + 40, 49);

  // Title
  ctx.fillStyle = p.onBrand;
  ctx.font = `800 50px ${SANS}`;
  ctx.textBaseline = "top";
  const headline = `${data.groupName} · ${data.year}`;
  ctx.fillText(truncateText(ctx, headline, width - pad * 2 - 40), pad, 82);

  // Subtitle metadata line
  const metaParts = [
    data.dateRangeText,
    `${data.sessionsCount} session${data.sessionsCount === 1 ? "" : "s"}`,
    `${data.gamesPlayedCount} game${data.gamesPlayedCount === 1 ? "" : "s"}`,
    `${data.totalRoundsCount.toLocaleString()} rounds`,
    data.totalDurationText,
  ];
  ctx.fillStyle = hexToRgba(p.onBrand, 0.82);
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText(
    truncateText(ctx, metaParts.join("  ·  "), width - pad * 2),
    pad,
    152
  );

  // KPI micro strip inside header
  const kpiY = 196;
  const kpis = [
    `${data.playerCount} players`,
    `${data.totalGrossPoints.toLocaleString()} gross pts`,
    ...(data.busiestMonthLabel ? [`Peak: ${data.busiestMonthLabel}`] : []),
  ];
  ctx.fillStyle = p.gold;
  ctx.font = `700 18px ${MONO}`;
  ctx.fillText(
    truncateText(ctx, kpis.join("   ·   "), width - pad * 2),
    pad,
    kpiY
  );

  return bannerH;
}

function drawPodiumSection(
  ctx: CanvasRenderingContext2D,
  data: YearlyInfographicData,
  avatars: Record<string, HTMLImageElement>,
  x: number,
  y: number,
  w: number,
  p: Palette
): number {
  const top = data.players.slice(0, 3);
  if (top.length === 0) return y;

  const curY = drawSectionHeading(
    ctx,
    x,
    y,
    `Season Champions (${data.rankingMetricLabel})`,
    `${data.gamesPlayedCount} games`,
    w,
    p
  );

  const cardH = 264;
  fillCard(ctx, x, curY, w, cardH, 24, p);

  // Arrange as [2nd, 1st, 3rd] if >= 3 players
  const slots: Array<{
    row: InfographicPlayerRow;
    pedestalH: number;
    accent: string;
    medal: string;
  }> = [];

  if (top.length >= 3) {
    slots.push(
      { row: top[1], pedestalH: 82, accent: p.teamB, medal: "#2" },
      { row: top[0], pedestalH: 112, accent: p.gold, medal: "#1" },
      { row: top[2], pedestalH: 64, accent: p.teamA, medal: "#3" }
    );
  } else if (top.length === 2) {
    slots.push(
      { row: top[0], pedestalH: 112, accent: p.gold, medal: "#1" },
      { row: top[1], pedestalH: 82, accent: p.teamB, medal: "#2" }
    );
  } else {
    slots.push({ row: top[0], pedestalH: 112, accent: p.gold, medal: "#1" });
  }

  const innerPad = 28;
  const colGap = 20;
  const colW = (w - innerPad * 2 - colGap * (slots.length - 1)) / slots.length;
  const baseY = curY + cardH - 18;

  slots.forEach((slot, i) => {
    const cx = x + innerPad + i * (colW + colGap) + colW / 2;
    const pedX = x + innerPad + i * (colW + colGap);
    const pedY = baseY - slot.pedestalH;

    // Pedestal
    drawRoundedRect(ctx, pedX, pedY, colW, slot.pedestalH, 16);
    ctx.fillStyle = hexToRgba(slot.accent, slot.medal === "#1" ? 0.18 : 0.12);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(slot.accent, 0.45);
    ctx.lineWidth = 2;
    ctx.stroke();

    // Avatar above pedestal
    const avR = slot.medal === "#1" ? 36 : 30;
    const avCy = pedY - avR - 14;
    drawAvatar(
      ctx,
      slot.row.name,
      slot.row.avatarUrl,
      avatars[slot.row.playerId],
      cx,
      avCy,
      avR,
      p,
      slot.accent
    );

    // Rank badge inside pedestal top
    ctx.fillStyle = slot.accent;
    ctx.font = `800 18px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(slot.medal, cx, pedY + 10);

    // Name
    ctx.fillStyle = p.text;
    ctx.font = `800 21px ${SANS}`;
    ctx.fillText(truncateText(ctx, slot.row.name, colW - 16), cx, pedY + 34);

    // Metric value
    ctx.fillStyle = p.textMuted;
    ctx.font = `700 17px ${MONO}`;
    ctx.fillText(
      truncateText(
        ctx,
        `${slot.row.primaryValue} · ${slot.row.stats.gamesWon}W-${slot.row.stats.gamesLost}L`,
        colW - 14
      ),
      cx,
      pedY + 62
    );
  });

  return curY + cardH + 28;
}

function drawStandingsSection(
  ctx: CanvasRenderingContext2D,
  data: YearlyInfographicData,
  avatars: Record<string, HTMLImageElement>,
  x: number,
  y: number,
  w: number,
  p: Palette,
  maxRows: number
): number {
  const rows = data.players.slice(0, maxRows);
  if (rows.length === 0) return y;

  const curY = drawSectionHeading(
    ctx,
    x,
    y,
    "Full Season Standings",
    `Sorted by ${data.rankingMetricLabel}`,
    w,
    p
  );

  const rowH = 68;
  const cardH = rows.length * rowH + 16;
  fillCard(ctx, x, curY, w, cardH, 24, p);

  const maxAbs = Math.max(
    1,
    ...rows.map((r) => Math.abs(r.sortValue ?? 0))
  );

  rows.forEach((row, idx) => {
    const ry = curY + 8 + idx * rowH;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(x + 20, ry);
      ctx.lineTo(x + w - 20, ry);
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Rank
    ctx.fillStyle = row.rank === 1 ? p.gold : p.textFaint;
    ctx.font = `800 20px ${MONO}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`#${row.rank}`, x + 22, ry + rowH / 2);

    // Avatar
    drawAvatar(
      ctx,
      row.name,
      row.avatarUrl,
      avatars[row.playerId],
      x + 88,
      ry + rowH / 2,
      20,
      p,
      p.seriesColors[idx % p.seriesColors.length]
    );

    // Name + record
    const nameX = x + 124;
    ctx.fillStyle = p.text;
    ctx.font = `700 21px ${SANS}`;
    ctx.textBaseline = "top";
    ctx.fillText(truncateText(ctx, row.name, 260), nameX, ry + 11);

    ctx.fillStyle = p.textMuted;
    ctx.font = `600 15px ${MONO}`;
    const winStr =
      row.stats.winPct % 1 === 0
        ? `${Math.trunc(row.stats.winPct)}%`
        : `${row.stats.winPct.toFixed(1)}%`;
    ctx.fillText(
      `${row.stats.gamesWon}W-${row.stats.gamesLost}L (${winStr}) · ${row.stats.sessionsAttended} sess`,
      nameX,
      ry + 39
    );

    // Inline progress bar
    const barX = x + w - 340;
    const barW = 160;
    const barY = ry + rowH / 2 - 5;
    drawRoundedRect(ctx, barX, barY, barW, 10, 5);
    ctx.fillStyle = p.surface2;
    ctx.fill();

    const sortNum = row.sortValue ?? 0;
    const frac = Math.max(
      0.06,
      Math.min(1, Math.abs(sortNum) / maxAbs)
    );
    drawRoundedRect(ctx, barX, barY, barW * frac, 10, 5);
    ctx.fillStyle =
      sortNum < 0
        ? p.danger
        : row.rank === 1
          ? p.brand
          : p.teamB;
    ctx.fill();

    // Primary metric value
    ctx.fillStyle = row.rank === 1 ? p.brand : p.text;
    ctx.font = `800 22px ${MONO}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(row.primaryValue, x + w - 24, ry + rowH / 2);
  });

  return curY + cardH + 28;
}

function drawSeasonRaceChart(
  ctx: CanvasRenderingContext2D,
  data: YearlyInfographicData,
  x: number,
  y: number,
  w: number,
  p: Palette
): number {
  if (data.progression.length === 0) return y;
  const maxLen = Math.max(...data.progression.map((s) => s.values.length));
  if (maxLen < 2) return y;

  const curY = drawSectionHeading(
    ctx,
    x,
    y,
    "Season Points Race",
    "Cumulative points across sessions",
    w,
    p
  );

  const cardH = 350;
  fillCard(ctx, x, curY, w, cardH, 24, p);

  // Legend row
  let legX = x + 24;
  const legY = curY + 24;
  data.progression.forEach((s, idx) => {
    const color = p.seriesColors[idx % p.seriesColors.length];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(legX + 7, legY + 8, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.text;
    ctx.font = `700 16px ${SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const lbl = truncateText(ctx, s.name, 130);
    ctx.fillText(lbl, legX + 20, legY);
    legX += ctx.measureText(lbl).width + 38;
  });

  // Plot area
  const plotX = x + 82;
  const plotY = curY + 62;
  const plotW = w - 110;
  const plotH = cardH - 118;

  const allVals = data.progression.flatMap((s) => s.values);
  const rawMin = Math.min(0, ...allVals);
  const rawMax = Math.max(100, ...allVals);
  const span = Math.max(100, rawMax - rawMin);
  const yMin = rawMin - span * 0.08;
  const yMax = rawMax + span * 0.1;

  const toX = (i: number) =>
    plotX + (maxLen <= 1 ? 0 : (i / (maxLen - 1)) * plotW);
  const toY = (v: number) =>
    plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

  // Gridlines
  const ticks = 4;
  ctx.font = `600 14px ${MONO}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let t = 0; t <= ticks; t++) {
    const val = yMin + ((yMax - yMin) * t) / ticks;
    const gy = toY(val);
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.strokeStyle = hexToRgba(p.border, 0.8);
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = p.textFaint;
    const rounded = Math.round(val / 50) * 50;
    ctx.fillText(
      Math.abs(rounded) >= 1000
        ? `${(rounded / 1000).toFixed(1)}k`
        : String(rounded),
      plotX - 10,
      gy
    );
  }

  // Smooth curves
  data.progression.forEach((s, idx) => {
    const color = p.seriesColors[idx % p.seriesColors.length];
    const pts = s.values.map((v, i) => ({ x: toX(i), y: toY(v) }));
    ctx.save();
    drawSmoothCurve(ctx, pts);
    ctx.strokeStyle = color;
    ctx.lineWidth = idx === 0 ? 4 : 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    // Endpoint dot
    const last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(last.x, last.y, idx === 0 ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  });

  // X-axis labels (first, middle, last)
  const labelIndices = Array.from(
    new Set([0, Math.floor((maxLen - 1) / 2), maxLen - 1])
  );
  ctx.fillStyle = p.textFaint;
  ctx.font = `600 14px ${MONO}`;
  ctx.textBaseline = "top";
  labelIndices.forEach((idx, pos) => {
    const text = data.progressionLabels[idx] ?? `S${idx}`;
    ctx.textAlign =
      pos === 0 ? "left" : pos === labelIndices.length - 1 ? "right" : "center";
    ctx.fillText(text, toX(idx), plotY + plotH + 12);
  });

  return curY + cardH + 28;
}

function drawMonthlyActivitySection(
  ctx: CanvasRenderingContext2D,
  monthly: YearlyMonthlyActivity[],
  x: number,
  y: number,
  w: number,
  p: Palette
): number {
  const maxGames = Math.max(0, ...monthly.map((m) => m.gamesCount));
  if (maxGames === 0) return y;

  const curY = drawSectionHeading(
    ctx,
    x,
    y,
    "Monthly Rhythm",
    "Finished games per month",
    w,
    p
  );

  const cardH = 220;
  fillCard(ctx, x, curY, w, cardH, 24, p);

  const padX = 28;
  const barAreaW = w - padX * 2;
  const slotW = barAreaW / 12;
  const barW = Math.max(16, slotW - 14);
  const maxBarH = 112;
  const baseY = curY + cardH - 44;

  monthly.forEach((m, idx) => {
    const bx = x + padX + idx * slotW + (slotW - barW) / 2;
    const h = m.gamesCount > 0 ? Math.max(10, (m.gamesCount / maxGames) * maxBarH) : 4;
    const isPeak = m.gamesCount === maxGames;

    drawRoundedRect(ctx, bx, baseY - h, barW, h, 8);
    ctx.fillStyle =
      m.gamesCount === 0
        ? p.surface2
        : isPeak
          ? p.brand
          : hexToRgba(p.brand, 0.55);
    ctx.fill();

    if (m.gamesCount > 0) {
      ctx.fillStyle = isPeak ? p.brand : p.textMuted;
      ctx.font = `700 14px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(String(m.gamesCount), bx + barW / 2, baseY - h - 6);
    }

    ctx.fillStyle = isPeak ? p.text : p.textFaint;
    ctx.font = `${isPeak ? "800" : "600"} 14px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(m.label, bx + barW / 2, baseY + 10);
  });

  return curY + cardH + 28;
}

function drawAwardsGrid(
  ctx: CanvasRenderingContext2D,
  awards: YearlyAward[],
  x: number,
  y: number,
  w: number,
  p: Palette,
  maxItems: number
): number {
  const list = awards.slice(0, maxItems);
  if (list.length === 0) return y;

  const curY = drawSectionHeading(
    ctx,
    x,
    y,
    "Annual Tichu Awards",
    `${list.length} honors`,
    w,
    p
  );

  const cols = 2;
  const gap = 18;
  const cardW = (w - gap) / cols;
  const cardH = 128;

  list.forEach((award, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = x + col * (cardW + gap);
    const cy = curY + row * (cardH + gap);
    const accent = toneColor(award.tone, p);

    fillCard(ctx, cx, cy, cardW, cardH, 20, p);

    // Top accent rule
    drawRoundedRect(ctx, cx + 18, cy, cardW - 36, 4, 2);
    ctx.fillStyle = accent;
    ctx.fill();

    // Award title
    ctx.fillStyle = accent;
    ctx.font = `800 14px ${SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(truncateText(ctx, award.title.toUpperCase(), cardW - 36), cx + 20, cy + 16);

    // Winner + Value
    ctx.fillStyle = p.text;
    ctx.font = `800 22px ${SANS}`;
    ctx.fillText(truncateText(ctx, award.winnerName, cardW - 150), cx + 20, cy + 44);

    ctx.fillStyle = accent;
    ctx.font = `800 22px ${MONO}`;
    ctx.textAlign = "right";
    ctx.fillText(truncateText(ctx, award.value, 130), cx + cardW - 20, cy + 44);

    // Detail line
    ctx.fillStyle = p.textMuted;
    ctx.font = `600 15px ${SANS}`;
    ctx.textAlign = "left";
    ctx.fillText(truncateText(ctx, award.detail, cardW - 40), cx + 20, cy + 84);
  });

  const rowsCount = Math.ceil(list.length / cols);
  return curY + rowsCount * cardH + (rowsCount - 1) * gap + 28;
}

function drawPartnershipsAndRivalry(
  ctx: CanvasRenderingContext2D,
  best: InfographicPartnership | null,
  toughest: InfographicPartnership | null,
  rivalry: YearlyRivalry | null,
  x: number,
  y: number,
  w: number,
  p: Palette
): number {
  const cards: Array<{
    eyebrow: string;
    headline: string;
    stat: string;
    detail: string;
    accent: string;
  }> = [];

  if (best) {
    cards.push({
      eyebrow: "DREAM TEAM DUO",
      headline: `${best.names[0]} & ${best.names[1]}`,
      stat: `${best.winPct}% WR`,
      detail: `${best.wins}W in ${best.gamesPlayed} games · ${best.totalPoints.toLocaleString()} pts`,
      accent: p.brand,
    });
  }
  if (rivalry) {
    cards.push({
      eyebrow: "HEAD-TO-HEAD NEMESIS",
      headline: `${rivalry.winnerName} vs ${rivalry.loserName}`,
      stat: `${rivalry.wins}–${rivalry.losses}`,
      detail: `${rivalry.winnerName} won ${rivalry.winPct}% of ${rivalry.gamesPlayed} matchups`,
      accent: p.teamA,
    });
  } else if (toughest) {
    cards.push({
      eyebrow: "TOUGH-LUCK DUO",
      headline: `${toughest.names[0]} & ${toughest.names[1]}`,
      stat: `${toughest.winPct}% WR`,
      detail: `${toughest.wins}W in ${toughest.gamesPlayed} games together`,
      accent: p.danger,
    });
  }

  if (cards.length === 0) return y;

  const curY = drawSectionHeading(
    ctx,
    x,
    y,
    "Chemistry & Rivalries",
    null,
    w,
    p
  );

  const gap = 18;
  const cardW = cards.length === 2 ? (w - gap) / 2 : w;
  const cardH = 122;

  cards.forEach((c, idx) => {
    const cx = x + idx * (cardW + gap);
    fillCard(ctx, cx, curY, cardW, cardH, 20, p);

    ctx.fillStyle = c.accent;
    ctx.font = `800 14px ${SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(c.eyebrow, cx + 20, curY + 18);

    ctx.fillStyle = p.text;
    ctx.font = `800 22px ${SANS}`;
    ctx.fillText(truncateText(ctx, c.headline, cardW - 135), cx + 20, curY + 46);

    ctx.fillStyle = c.accent;
    ctx.font = `800 22px ${MONO}`;
    ctx.textAlign = "right";
    ctx.fillText(c.stat, cx + cardW - 20, curY + 46);

    ctx.fillStyle = p.textMuted;
    ctx.font = `600 15px ${SANS}`;
    ctx.textAlign = "left";
    ctx.fillText(truncateText(ctx, c.detail, cardW - 40), cx + 20, curY + 84);
  });

  return curY + cardH + 28;
}

function drawPointSourcesCard(
  ctx: CanvasRenderingContext2D,
  sources: InfographicPointSources,
  x: number,
  y: number,
  w: number,
  p: Palette
): number {
  const total = sources.totalPositivePoints;
  if (total <= 0) return y;

  const curY = drawSectionHeading(
    ctx,
    x,
    y,
    "Where the Year's Points Came From",
    sources.tichuPenaltyPoints > 0
      ? `-${sources.tichuPenaltyPoints.toLocaleString()} lost calls`
      : null,
    w,
    p
  );

  const cardH = 176;
  fillCard(ctx, x, curY, w, cardH, 24, p);

  const segments = [
    { label: "Card points", value: sources.cardPoints, color: p.brand },
    { label: "Tichu / GT bonuses", value: sources.tichuBonusPoints, color: p.teamA },
    { label: "Double wins (⇉)", value: sources.doubleWinPoints, color: p.teamB },
  ].filter((s) => s.value > 0);

  // Donut on left
  const cx = x + 98;
  const cy = curY + cardH / 2;
  const r = 56;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = p.surface2;
  ctx.stroke();

  let startAngle = -Math.PI / 2;
  for (const seg of segments) {
    const sweep = (seg.value / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, startAngle + Math.max(0.02, sweep - 0.03));
    ctx.strokeStyle = seg.color;
    ctx.stroke();
    startAngle += sweep;
  }

  ctx.fillStyle = p.text;
  ctx.font = `800 19px ${MONO}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    total >= 10000 ? `${(total / 1000).toFixed(1)}k` : total.toLocaleString(),
    cx,
    cy - 7
  );
  ctx.fillStyle = p.textFaint;
  ctx.font = `700 12px ${SANS}`;
  ctx.fillText("GROSS PTS", cx, cy + 14);

  // Bars on right
  const listX = x + 196;
  const listW = w - 224;
  segments.forEach((seg, idx) => {
    const sy = curY + 26 + idx * 46;
    const pct = Math.round((seg.value / total) * 100);

    ctx.fillStyle = p.text;
    ctx.font = `700 17px ${SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(seg.label, listX, sy);

    ctx.fillStyle = p.textMuted;
    ctx.font = `700 17px ${MONO}`;
    ctx.textAlign = "right";
    ctx.fillText(`${seg.value.toLocaleString()} (${pct}%)`, listX + listW, sy);

    drawRoundedRect(ctx, listX, sy + 26, listW, 8, 4);
    ctx.fillStyle = p.surface2;
    ctx.fill();

    drawRoundedRect(
      ctx,
      listX,
      sy + 26,
      Math.max(12, (seg.value / total) * listW),
      8,
      4
    );
    ctx.fillStyle = seg.color;
    ctx.fill();
  });

  return curY + cardH + 28;
}

function drawMomentsSection(
  ctx: CanvasRenderingContext2D,
  moments: YearlyMoment[],
  x: number,
  y: number,
  w: number,
  p: Palette
): number {
  const list = moments.slice(0, 4);
  if (list.length === 0) return y;

  const curY = drawSectionHeading(ctx, x, y, "Notable Moments", null, w, p);

  const rowH = 66;
  const cardH = list.length * rowH + 16;
  fillCard(ctx, x, curY, w, cardH, 24, p);

  list.forEach((m, idx) => {
    const ry = curY + 8 + idx * rowH;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(x + 20, ry);
      ctx.lineTo(x + w - 20, ry);
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const accent = toneColor(m.tone, p);

    ctx.fillStyle = accent;
    ctx.font = `800 15px ${SANS}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(
      `${m.label}${m.dateText ? ` · ${m.dateText}` : ""}`,
      x + 22,
      ry + 11
    );

    ctx.fillStyle = p.textMuted;
    ctx.font = `600 15px ${SANS}`;
    ctx.fillText(truncateText(ctx, m.detail, w - 210), x + 22, ry + 36);

    ctx.fillStyle = accent;
    ctx.font = `800 21px ${MONO}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(m.value, x + w - 22, ry + rowH / 2);
  });

  return curY + cardH + 28;
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  data: YearlyInfographicData,
  width: number,
  y: number,
  p: Palette
): number {
  const pad = 48;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(width - pad, y);
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = p.textFaint;
  ctx.font = `700 16px ${SANS}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`Tichu Counter · ${data.groupName} ${data.year} Season`, pad, y + 18);

  ctx.textAlign = "right";
  ctx.font = `600 15px ${MONO}`;
  ctx.fillText(data.dateRangeText, width - pad, y + 18);

  return y + 60;
}

function renderPass(
  ctx: CanvasRenderingContext2D,
  data: YearlyInfographicData,
  options: YearlyRenderOptions,
  avatars: Record<string, HTMLImageElement>,
  width: number,
  p: Palette
): number {
  const pad = 48;
  const contentW = width - pad * 2;
  let y = drawHeaderBanner(ctx, data, width, p) + 32;

  const { layout, includeAllDetails } = options;

  if (layout === "podium") {
    y = drawPodiumSection(ctx, data, avatars, pad, y, contentW, p);
    y = drawStandingsSection(
      ctx,
      data,
      avatars,
      pad,
      y,
      contentW,
      p,
      includeAllDetails ? 12 : 6
    );
    y = drawAwardsGrid(
      ctx,
      data.awards,
      pad,
      y,
      contentW,
      p,
      includeAllDetails ? 8 : 4
    );
    if (includeAllDetails) {
      y = drawSeasonRaceChart(ctx, data, pad, y, contentW, p);
      y = drawMonthlyActivitySection(
        ctx,
        data.monthlyActivity,
        pad,
        y,
        contentW,
        p
      );
      y = drawPartnershipsAndRivalry(
        ctx,
        data.bestPartnership,
        data.toughestPartnership,
        data.topRivalry,
        pad,
        y,
        contentW,
        p
      );
      y = drawPointSourcesCard(ctx, data.pointSources, pad, y, contentW, p);
    }
  } else if (layout === "race") {
    y = drawSeasonRaceChart(ctx, data, pad, y, contentW, p);
    y = drawMonthlyActivitySection(
      ctx,
      data.monthlyActivity,
      pad,
      y,
      contentW,
      p
    );
    y = drawStandingsSection(
      ctx,
      data,
      avatars,
      pad,
      y,
      contentW,
      p,
      includeAllDetails ? 12 : 6
    );
    y = drawPointSourcesCard(ctx, data.pointSources, pad, y, contentW, p);
    if (includeAllDetails) {
      y = drawAwardsGrid(ctx, data.awards, pad, y, contentW, p, 6);
      y = drawMomentsSection(ctx, data.notableMoments, pad, y, contentW, p);
    }
  } else {
    // "awards" layout
    y = drawAwardsGrid(
      ctx,
      data.awards,
      pad,
      y,
      contentW,
      p,
      includeAllDetails ? 10 : 6
    );
    y = drawPartnershipsAndRivalry(
      ctx,
      data.bestPartnership,
      data.toughestPartnership,
      data.topRivalry,
      pad,
      y,
      contentW,
      p
    );
    y = drawMomentsSection(ctx, data.notableMoments, pad, y, contentW, p);
    if (includeAllDetails) {
      y = drawPodiumSection(ctx, data, avatars, pad, y, contentW, p);
      y = drawStandingsSection(ctx, data, avatars, pad, y, contentW, p, 10);
      y = drawPointSourcesCard(ctx, data.pointSources, pad, y, contentW, p);
    }
  }

  return drawFooter(ctx, data, width, y, p);
}

export async function renderYearlyInfographicToCanvas(
  canvas: HTMLCanvasElement,
  data: YearlyInfographicData,
  options: YearlyRenderOptions
): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const p = readThemePalette();
  const avatars = await loadAvatarImages(data);
  const logicalW = 1080;

  // Measure height via scratch pass
  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = logicalW;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext("2d");
  const measuredH = mctx
    ? Math.max(760, Math.ceil(renderPass(mctx, data, options, avatars, logicalW, p)))
    : 1350;

  const dpr = Math.min(2, window.devicePixelRatio || 1.5);
  canvas.width = Math.round(logicalW * dpr);
  canvas.height = Math.round(measuredH * dpr);

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, logicalW, measuredH);
  renderPass(ctx, data, options, avatars, logicalW, p);
  ctx.restore();
}

export async function renderYearlyInfographicPngBlob(
  data: YearlyInfographicData,
  options: YearlyRenderOptions
): Promise<Blob> {
  const offscreen = document.createElement("canvas");
  await renderYearlyInfographicToCanvas(offscreen, data, options);
  return new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode PNG image."));
      },
      "image/png",
      0.96
    );
  });
}
