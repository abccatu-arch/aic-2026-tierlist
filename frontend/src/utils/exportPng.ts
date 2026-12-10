import { buildIconUrl } from "../api";
import {
  DISPLAY_TIERS,
  HeroStats,
  ScoredHeroEntry,
  ScoringWeights,
  TierKey,
  TournamentMeta,
} from "../types";

export const TIER_COLORS: Record<
  TierKey,
  { bg: string; badge: string; border: string; text: string }
> = {
  "S+": {
    bg: "rgba(239, 68, 68, 0.14)",
    badge: "#ef4444",
    border: "rgba(239, 68, 68, 0.55)",
    text: "#ffffff",
  },
  S: {
    bg: "rgba(249, 115, 22, 0.14)",
    badge: "#f97316",
    border: "rgba(249, 115, 22, 0.55)",
    text: "#ffffff",
  },
  A: {
    bg: "rgba(234, 179, 8, 0.13)",
    badge: "#eab308",
    border: "rgba(234, 179, 8, 0.5)",
    text: "#111827",
  },
  B: {
    bg: "rgba(34, 197, 94, 0.13)",
    badge: "#22c55e",
    border: "rgba(34, 197, 94, 0.5)",
    text: "#052e16",
  },
  C: {
    bg: "rgba(56, 189, 248, 0.13)",
    badge: "#38bdf8",
    border: "rgba(56, 189, 248, 0.5)",
    text: "#082f49",
  },
  D: {
    bg: "rgba(148, 163, 184, 0.12)",
    badge: "#64748b",
    border: "rgba(148, 163, 184, 0.45)",
    text: "#ffffff",
  },
  Unranked: {
    bg: "rgba(71, 85, 105, 0.12)",
    badge: "#475569",
    border: "rgba(71, 85, 105, 0.4)",
    text: "#e2e8f0",
  },
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportTierListPng(params: {
  meta: TournamentMeta;
  tiers: Record<TierKey, string[]>;
  heroBySlug: Map<string, HeroStats>;
  scoreBySlug: Map<string, ScoredHeroEntry>;
  weights: ScoringWeights;
}): Promise<void> {
  const { meta, tiers, heroBySlug, scoreBySlug, weights } = params;

  const iconPromises = new Map<string, Promise<HTMLImageElement>>();
  for (const tierKey of DISPLAY_TIERS) {
    for (const slug of tiers[tierKey] || []) {
      const hero = heroBySlug.get(slug);
      const url = buildIconUrl(hero?.icon_path ?? null);
      if (url && !iconPromises.has(slug)) {
        iconPromises.set(slug, loadImage(url));
      }
    }
  }

  const loadedIcons = new Map<string, HTMLImageElement>();
  const keys = Array.from(iconPromises.keys());
  const settled = await Promise.allSettled(
    keys.map((k) => iconPromises.get(k)!)
  );
  settled.forEach((result, idx) => {
    if (result.status === "fulfilled") {
      loadedIcons.set(keys[idx], result.value);
    }
  });

  const width = 1280;
  const labelWidth = 104;
  const paddingX = 28;
  const cardW = 104;
  const cardH = 112;
  const gap = 10;
  const contentW = width - paddingX * 2 - labelWidth - 28;
  const cols = Math.max(1, Math.floor((contentW + gap) / (cardW + gap)));

  const rowHeights = DISPLAY_TIERS.map((tierKey) => {
    const count = (tiers[tierKey] || []).length;
    const rows = Math.max(1, Math.ceil(count / cols));
    return Math.max(128, rows * cardH + Math.max(0, rows - 1) * gap + 24);
  });

  const headerH = 116;
  const footerH = 44;
  const rowGap = 12;
  const totalHeight =
    headerH +
    rowHeights.reduce((acc, h) => acc + h, 0) +
    (DISPLAY_TIERS.length - 1) * rowGap +
    footerH +
    28;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  ctx.scale(scale, scale);
  ctx.fillStyle = "#090d16";
  ctx.fillRect(0, 0, width, totalHeight);

  const sideLabel =
    weights.side === "blue"
      ? "BLUE SIDE (FIRST PICK)"
      : weights.side === "red"
      ? "RED SIDE (COUNTER PICK)"
      : "ALL SIDES";

  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 26px Inter, Segoe UI, sans-serif";
  ctx.fillText(
    `${meta.title || "AIC 2026 Tier List"} — ${sideLabel}`,
    paddingX,
    46
  );

  ctx.fillStyle = "#94a3b8";
  ctx.font = "14px Inter, Segoe UI, sans-serif";
  const subtitle = `${meta.total_games} games · ${meta.hero_count} heroes · Mode: ${weights.mode.toUpperCase()} · Low-sample < ${weights.low_sample_threshold} (-${weights.down_tier_steps} tier) · Weights PR ${Math.round(weights.presence_weight * 100)}% / WR ${Math.round(weights.winrate_weight * 100)}% / Ban ${Math.round(weights.ban_weight * 100)}%`;
  ctx.fillText(subtitle, paddingX, 76);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
  ctx.beginPath();
  ctx.moveTo(paddingX, 96);
  ctx.lineTo(width - paddingX, 96);
  ctx.stroke();

  let cursorY = headerH;

  DISPLAY_TIERS.forEach((tierKey, idx) => {
    const rowH = rowHeights[idx];
    const palette = TIER_COLORS[tierKey];
    const slugs = tiers[tierKey] || [];

    ctx.fillStyle = "#111827";
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(paddingX, cursorY, width - paddingX * 2, rowH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.badge;
    ctx.beginPath();
    ctx.roundRect(paddingX, cursorY, labelWidth, rowH, [12, 0, 0, 12]);
    ctx.fill();

    ctx.fillStyle = palette.text;
    ctx.font = "bold 30px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tierKey, paddingX + labelWidth / 2, cursorY + rowH / 2);

    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    slugs.forEach((slug, i) => {
      const hero = heroBySlug.get(slug);
      const scored = scoreBySlug.get(slug);
      if (!hero) return;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = paddingX + labelWidth + 14 + col * (cardW + gap);
      const y = cursorY + 12 + row * (cardH + gap);

      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = scored?.down_tiered
        ? "rgba(168, 85, 247, 0.5)"
        : "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 8);
      ctx.fill();
      ctx.stroke();

      const img = loadedIcons.get(slug);
      const iconSize = 54;
      const ix = x + (cardW - iconSize) / 2;
      const iy = y + 8;
      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(ix, iy, iconSize, iconSize, 8);
        ctx.clip();
        ctx.drawImage(img, ix, iy, iconSize, iconSize);
        ctx.restore();
      } else {
        ctx.fillStyle = "#334155";
        ctx.beginPath();
        ctx.roundRect(ix, iy, iconSize, iconSize, 8);
        ctx.fill();
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "bold 18px Inter, Segoe UI, sans-serif";
        ctx.fillText(hero.name.slice(0, 2).toUpperCase(), x + cardW / 2, iy + 34);
      }

      if (scored?.down_tiered) {
        ctx.fillStyle = "#7e22ce";
        ctx.beginPath();
        ctx.roundRect(ix, iy + iconSize - 14, 16, 14, 4);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px Inter, Segoe UI, sans-serif";
        ctx.fillText("↓", ix + 8, iy + iconSize - 3);
      }

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 12px Inter, Segoe UI, sans-serif";
      const clippedName =
        hero.name.length > 12 ? `${hero.name.slice(0, 11)}…` : hero.name;
      ctx.fillText(clippedName, x + cardW / 2, y + 79);

      ctx.fillStyle = "#fbbf24";
      ctx.font = "11px Inter, Segoe UI, sans-serif";
      const sideWr =
        weights.side === "blue"
          ? hero.blue_win_rate
          : weights.side === "red"
          ? hero.red_win_rate
          : hero.win_rate;
      const wrTxt = sideWr === null ? "-" : `${sideWr.toFixed(0)}%`;
      ctx.fillText(
        `${scored ? scored.score.toFixed(1) : "-"} · ${wrTxt}`,
        x + cardW / 2,
        y + 98
      );
    });

    cursorY += rowH + rowGap;
  });

  ctx.textAlign = "left";
  ctx.fillStyle = "#64748b";
  ctx.font = "12px Inter, Segoe UI, sans-serif";
  ctx.fillText(
    `Source: Liquipedia Honor of Kings Wiki (${meta.page}) · Exported ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    paddingX,
    totalHeight - 16
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Failed to encode PNG"));
    }, "image/png");
  });

  const slugName = (meta.stage_key || "custom").replace(/[^a-z0-9_-]/gi, "_");
  triggerDownload(blob, `aic-2026-tierlist-${slugName}-${weights.side}.png`);
}

export function exportCsv(params: {
  meta: TournamentMeta;
  heroes: HeroStats[];
  scoreBySlug: Map<string, ScoredHeroEntry>;
  effectiveTierBySlug: Map<string, TierKey>;
  blueScoreBySlug: Map<string, ScoredHeroEntry>;
  redScoreBySlug: Map<string, ScoredHeroEntry>;
  side: string;
}): void {
  const {
    meta,
    heroes,
    scoreBySlug,
    effectiveTierBySlug,
    blueScoreBySlug,
    redScoreBySlug,
    side,
  } = params;
  const headers = [
    "Rank",
    "Hero",
    "Side_Mode",
    "Tier",
    "Base_Tier",
    "Down_Tiered",
    "Score",
    "Bayesian_WR_Pct",
    "Blue_Tier",
    "Blue_Score",
    "Red_Tier",
    "Red_Score",
    "Picks",
    "Wins",
    "Losses",
    "WR_Pct",
    "Pick_Pct",
    "Blue_Picks",
    "Blue_WR_Pct",
    "Red_Picks",
    "Red_WR_Pct",
    "Bans",
    "Ban_Pct",
    "Presence",
    "Presence_Pct",
  ];

  const escapeCsv = (val: string | number | boolean | null | undefined): string => {
    const s = val === null || val === undefined ? "" : String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [headers.join(",")];
  const sorted = [...heroes].sort((a, b) => {
    const sa = scoreBySlug.get(a.slug)?.score ?? 0;
    const sb = scoreBySlug.get(b.slug)?.score ?? 0;
    return sb - sa;
  });

  for (const h of sorted) {
    const sc = scoreBySlug.get(h.slug);
    const tier = effectiveTierBySlug.get(h.slug) ?? sc?.tier ?? "D";
    const bs = blueScoreBySlug.get(h.slug);
    const rs = redScoreBySlug.get(h.slug);
    lines.push(
      [
        h.rank,
        h.name,
        side,
        tier,
        sc?.base_tier ?? tier,
        sc?.down_tiered ?? false,
        sc?.score ?? 0,
        sc?.bayesian_win_rate ?? 50,
        bs?.tier ?? "",
        bs?.score ?? "",
        rs?.tier ?? "",
        rs?.score ?? "",
        h.picks,
        h.wins,
        h.losses,
        h.win_rate ?? "",
        h.pick_rate,
        h.blue_picks,
        h.blue_win_rate ?? "",
        h.red_picks,
        h.red_win_rate ?? "",
        h.bans,
        h.ban_rate,
        h.presence,
        h.presence_rate,
      ]
        .map(escapeCsv)
        .join(",")
    );
  }

  const bom = "\uFEFF";
  const blob = new Blob([bom + lines.join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const slugName = (meta.stage_key || "custom").replace(/[^a-z0-9_-]/gi, "_");
  triggerDownload(blob, `aic-2026-stats-${slugName}-${side}.csv`);
}

export function exportJson(data: unknown, stageKey: string | null, side: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const slugName = (stageKey || "custom").replace(/[^a-z0-9_-]/gi, "_");
  triggerDownload(blob, `aic-2026-tierlist-${slugName}-${side}.json`);
}
