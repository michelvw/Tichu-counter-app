import { useEffect, useRef } from "react";

export interface TichuBadgeDisplay {
  code: string;
  doubleWin: boolean;
  isLost: boolean;
}

export function formatTichuChartText(badge: TichuBadgeDisplay): string {
  return (badge.doubleWin ? "⇉ " : "") + (badge.isLost ? `✗${badge.code}` : badge.code);
}

export interface RoundDisplayRow {
  roundNumber: number;
  totalA: number;
  totalB: number;
  totalC: number | null;
  deltaA: number;
  deltaB: number;
  deltaC: number | null;
  activeTeams: number[];
  badgeA: TichuBadgeDisplay;
  badgeB: TichuBadgeDisplay;
  badgeC: TichuBadgeDisplay | null;
  dealerName: string | null;
}

export interface RoundChartData {
  isThreeTeams: boolean;
  teamAName: string;
  teamBName: string;
  teamCName: string | null;
  roundCounterText: string;
  thresholdOrFinalText: string;
  rows: RoundDisplayRow[];
  chipsVisible: boolean;
  yMin: number;
  yMax: number;
}

interface Palette {
  bg: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  brand: string;
  teamA: string;
  teamAFill: string;
  teamB: string;
  teamBFill: string;
  teamC: string;
}

function readThemePalette(): Palette {
  const styles = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--bg", "#F2F0E8"),
    surface: v("--surface", "#FFFDF8"),
    border: v("--border", "#E1DACB"),
    text: v("--ink", "#202B26"),
    textMuted: v("--ink-muted", "#58675F"),
    brand: v("--brand", "#18583F"),
    teamA: v("--team-a", "#A96313"),
    teamAFill: v("--team-a-fill", "#D6942E"),
    teamB: v("--team-b", "#326C83"),
    teamBFill: v("--team-b-fill", "#4B91A8"),
    teamC: v("--team-c", "#80549A"),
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

interface Point {
  x: number;
  y: number;
}

type ChipPlacement = "ABOVE" | "BELOW" | "RIGHT";

function traceSmoothPath(ctx: CanvasRenderingContext2D, pts: Point[]): void {
  if (pts.length === 0) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const ctrlX = (p0.x + p1.x) / 2;
    ctx.bezierCurveTo(ctrlX, p0.y, ctrlX, p1.y, p1.x, p1.y);
  }
}

function drawPlotArea(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: RoundChartData,
  palette: Palette,
  topOffset: number
): void {
  const rows = data.rows;
  if (rows.length === 0) return;

  const leftPad = 48;
  const rightPad = data.isThreeTeams && data.chipsVisible ? 52 : 26;
  const topPad = topOffset + 34;
  const bottomPad = 36;

  const plotW = Math.max(40, width - leftPad - rightPad);
  const plotH = Math.max(40, height - topPad - bottomPad);

  const yMin = data.yMin;
  const yMax = data.yMax;
  const ySpan = Math.max(1, yMax - yMin);

  const mapY = (val: number) => topPad + plotH * (1 - (val - yMin) / ySpan);
  const mapX = (idx: number) =>
    rows.length === 1
      ? leftPad + plotW * 0.5
      : leftPad + (plotW * idx) / (rows.length - 1);

  ctx.font = '500 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "middle";

  // Horizontal grid lines (5 ticks)
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    const frac = i / tickCount;
    const yVal = Math.round(yMin + ySpan * frac);
    const yPx = topPad + plotH * (1 - frac);

    ctx.beginPath();
    ctx.moveTo(leftPad, yPx);
    ctx.lineTo(leftPad + plotW, yPx);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = "right";
    ctx.fillText(String(yVal), leftPad - 8, yPx);
  }

  // Vertical X grid lines & round numbers
  rows.forEach((row, idx) => {
    const xPx = mapX(idx);
    ctx.beginPath();
    ctx.moveTo(xPx, topPad);
    ctx.lineTo(xPx, topPad + plotH);
    ctx.strokeStyle = hexToRgba(palette.border, 0.55);
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(String(row.roundNumber), xPx, topPad + plotH + 9);
  });

  const pointsA = rows.map((r, i) => ({ x: mapX(i), y: mapY(r.totalA) }));
  const pointsB = rows.map((r, i) => ({ x: mapX(i), y: mapY(r.totalB) }));
  const pointsC = data.isThreeTeams
    ? rows.map((r, i) => ({ x: mapX(i), y: mapY(r.totalC ?? 0) }))
    : [];

  const drawAreaFill = (pts: Point[], tint: string) => {
    if (pts.length < 2) return;
    const baseLineY = topPad + plotH;
    ctx.save();
    ctx.beginPath();
    traceSmoothPath(ctx, pts);
    ctx.lineTo(pts[pts.length - 1].x, baseLineY);
    ctx.lineTo(pts[0].x, baseLineY);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, topPad, 0, baseLineY);
    grad.addColorStop(0, hexToRgba(tint, 0.24));
    grad.addColorStop(1, hexToRgba(tint, 0.02));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  };

  drawAreaFill(pointsA, palette.teamAFill);
  drawAreaFill(pointsB, palette.teamBFill);

  const drawLine = (pts: Point[], color: string) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.beginPath();
    traceSmoothPath(ctx, pts);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.restore();
  };

  drawLine(pointsA, palette.teamA);
  drawLine(pointsB, palette.teamB);
  if (pointsC.length >= 2) drawLine(pointsC, palette.teamC);

  const drawPoints = (pts: Point[], color: string) => {
    for (const pt of pts) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  };

  drawPoints(pointsA, palette.teamA);
  drawPoints(pointsB, palette.teamB);
  drawPoints(pointsC, palette.teamC);

  if (data.chipsVisible) {
    const drawChip = (
      anchor: Point,
      total: number,
      delta: number,
      tichuText: string,
      color: string,
      placement: ChipPlacement
    ) => {
      const deltaStr = delta >= 0 ? `+${delta}` : String(delta);
      const lines = [String(total), deltaStr];
      if (tichuText) lines.push(tichuText);

      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      const lineHeight = 11;
      let maxW = 0;
      for (const l of lines) {
        maxW = Math.max(maxW, ctx.measureText(l).width);
      }

      const padH = 5;
      const padV = 3;
      const boxW = maxW + padH * 2;
      const boxH = lines.length * lineHeight + padV * 2;
      const gap = 8;

      const rawLeft =
        placement === "RIGHT" ? anchor.x + gap : anchor.x - boxW / 2;
      const rawTop =
        placement === "ABOVE"
          ? anchor.y - gap - boxH
          : placement === "BELOW"
            ? anchor.y + gap
            : anchor.y - boxH / 2;

      const clampedLeft = Math.max(2, Math.min(width - boxW - 2, rawLeft));
      const clampedTop = Math.max(
        topOffset + 2,
        Math.min(height - boxH - 2, rawTop)
      );

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(clampedLeft, clampedTop, boxW, boxH, 4);
      ctx.fillStyle = hexToRgba(palette.surface, 0.92);
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      lines.forEach((line, i) => {
        ctx.fillText(
          line,
          clampedLeft + boxW / 2,
          clampedTop + padV + i * lineHeight
        );
      });
      ctx.restore();
    };

    rows.forEach((row, idx) => {
      const aHigher = row.totalA >= row.totalB;
      drawChip(
        pointsA[idx],
        row.totalA,
        row.deltaA,
        formatTichuChartText(row.badgeA),
        palette.teamA,
        aHigher ? "ABOVE" : "BELOW"
      );
      drawChip(
        pointsB[idx],
        row.totalB,
        row.deltaB,
        formatTichuChartText(row.badgeB),
        palette.teamB,
        aHigher ? "BELOW" : "ABOVE"
      );
      if (
        data.isThreeTeams &&
        row.totalC != null &&
        row.deltaC != null &&
        pointsC[idx]
      ) {
        drawChip(
          pointsC[idx],
          row.totalC,
          row.deltaC,
          row.badgeC ? formatTichuChartText(row.badgeC) : "",
          palette.teamC,
          "RIGHT"
        );
      }
    });
  }
}

export async function renderChartPngBlob(
  data: RoundChartData
): Promise<Blob> {
  const width = 1200;
  const height = 740;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  const palette = readThemePalette();
  ctx.fillStyle = palette.surface;
  ctx.fillRect(0, 0, width, height);

  // Header strip
  ctx.fillStyle = palette.text;
  ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText("Tichu Counter — Round Scores", 36, 26);

  ctx.fillStyle = palette.textMuted;
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${data.roundCounterText} · ${data.thresholdOrFinalText}`,
    36,
    58
  );

  // Legend
  const legendItems = [
    { name: data.teamAName, color: palette.teamA },
    { name: data.teamBName, color: palette.teamB },
  ];
  if (data.isThreeTeams && data.teamCName) {
    legendItems.push({ name: data.teamCName, color: palette.teamC });
  }
  let lx = width - 36;
  ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = "right";
  for (let i = legendItems.length - 1; i >= 0; i--) {
    const item = legendItems[i];
    ctx.fillStyle = palette.textMuted;
    ctx.fillText(item.name, lx, 34);
    const tw = ctx.measureText(item.name).width;
    ctx.beginPath();
    ctx.arc(lx - tw - 14, 41, 6, 0, Math.PI * 2);
    ctx.fillStyle = item.color;
    ctx.fill();
    lx -= tw + 40;
  }

  drawPlotArea(ctx, width, height, data, palette, 86);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode PNG image."));
    }, "image/png");
  });
}

export function RoundChartCard({ data }: { data: RoundChartData }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const render = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(280, Math.floor(rect.width));
      const h = Math.max(280, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const palette = readThemePalette();
      drawPlotArea(ctx, w, h, data, palette, 0);
    };

    render();
    const ro = new ResizeObserver(render);
    ro.observe(container);
    return () => ro.disconnect();
  }, [data]);

  return (
    <div className="w-full h-full min-h-[340px] rounded-2xl bg-surface border border-line p-3.5 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
          <span className="w-2.5 h-2.5 rounded-full bg-team-a" />
          <span className="truncate max-w-[160px]">{data.teamAName}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
          <span className="w-2.5 h-2.5 rounded-full bg-team-b" />
          <span className="truncate max-w-[160px]">{data.teamBName}</span>
        </span>
        {data.isThreeTeams && data.teamCName && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
            <span className="w-2.5 h-2.5 rounded-full bg-team-c" />
            <span className="truncate max-w-[160px]">{data.teamCName}</span>
          </span>
        )}
      </div>

      <div ref={containerRef} className="flex-1 w-full min-h-[280px] relative">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
}
