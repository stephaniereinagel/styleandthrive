/**
 * The 3-week rotating outfit menu (data/menus.json) is the default plan.
 *
 * Each morning the planned outfit for the day is kept as-is unless the day is
 * UNSEASONABLY warm or cool. Only then is it adjusted (drop a layer, swap
 * shoes, add a jacket) or, if the core outfit can't handle the weather,
 * swapped for a weather-driven pick.
 *
 * "Unseasonable" = the forecast high is at least UNSEASONABLE_DELTA_F away
 * from the normal high for that calendar date in Gravette, AR.
 * Even on an unseasonable day, pieces that still suit the weather band stay.
 */

import { DAY_THEMES, dayNameFromDate, daysBetween, parseISODate, seasonForDate } from "./season.mjs";
import {
  BOOTS,
  CONSTRAINED,
  SANDALS,
  capsulePool,
  fitsBand,
  formulaText,
  layeringOk,
  sortHeroes,
  textOf,
  warmthScore,
} from "./pick-outfit.mjs";

/** °F the forecast high must differ from the date's normal high to count as unseasonable. */
export const UNSEASONABLE_DELTA_F = 15;

/**
 * Approximate 1991–2020 NOAA normal daily highs (°F) for NW Arkansas
 * (Bentonville / Gravette area), by month. Values are mid-month; days in
 * between are interpolated.
 */
export const NORMAL_HIGH_F = [45, 50, 59, 68, 76, 84, 89, 89, 81, 70, 57, 47];

/** Normal high for a YYYY-MM-DD date, linearly interpolated between mid-months. */
export function normalHighF(dateISO) {
  const d = parseISODate(dateISO);
  const m = d.getMonth();
  const daysInMonth = new Date(d.getFullYear(), m + 1, 0).getDate();
  // Position relative to the 15th: -0.5 … +0.5 of a month
  const frac = (d.getDate() - 15) / daysInMonth;
  const other = frac >= 0 ? (m + 1) % 12 : (m + 11) % 12;
  const t = Math.abs(frac);
  return Math.round(NORMAL_HIGH_F[m] * (1 - t) + NORMAL_HIGH_F[other] * t);
}

/** Compare the forecast high with the normal high for the date. */
export function seasonalCheck(weather, dateISO) {
  const normal = normalHighF(dateISO);
  const high = Number(weather?.high);
  if (!Number.isFinite(high)) {
    return { normal, delta: 0, status: "seasonable", unknown: true };
  }
  const delta = high - normal;
  let status = "seasonable";
  if (delta >= UNSEASONABLE_DELTA_F) status = "warm";
  else if (delta <= -UNSEASONABLE_DELTA_F) status = "cool";
  return { normal, delta, status };
}

/** Which menu week (0–2) and day entry the rotation calls for on a date. Mirrors app.js. */
export function plannedDay(menus, dateISO) {
  const date = parseISODate(dateISO);
  const season = seasonForDate(date);
  const startISO = `${season.start.getFullYear()}-${String(season.start.getMonth() + 1).padStart(2, "0")}-${String(season.start.getDate()).padStart(2, "0")}`;
  const weekIndex = Math.max(0, Math.floor(daysBetween(startISO, dateISO) / 7));
  const rotation = weekIndex % 3;
  const seasonData = menus?.seasons?.[season.key];
  const menu =
    seasonData?.menus?.find((m) => m.rotation_index === rotation) || seasonData?.menus?.[rotation];
  const dayName = dayNameFromDate(date);
  const entry = menu?.days?.[dayName] || null;
  return { season, weekIndex, rotation, menu, dayName, entry };
}

function wantsOuter(weather) {
  return (
    weather.band === "cool" ||
    weather.band === "cold" ||
    (weather.wet && weather.band !== "hot") ||
    (weather.wind >= 18 && weather.band !== "hot" && weather.band !== "warm")
  );
}

const isLayer = (p) => p.slot === "outerwear" || p.slot === "topper";

/**
 * Light-touch weather fix for a planned outfit. Returns
 *  { pieces, changes: string[] } when the core (dress, or top + bottom) still
 *  suits the weather, or null when the core itself must be swapped.
 */
export function adjustPlanned(pieces, { catalogue, seasonKey, weather, status }) {
  const band = weather.band;
  const core = pieces.filter((p) => !isLayer(p) && p.slot !== "shoes" && p.slot !== "accessory");
  if (core.some((p) => !fitsBand(p, band))) return null;

  const changes = [];
  let out = [...pieces];

  // Too warm for a layer → take it off
  for (const layer of out.filter(isLayer)) {
    if (!fitsBand(layer, band)) {
      out = out.filter((p) => p !== layer);
      changes.push(`skip the ${layer.name.toLowerCase()}`);
    }
  }

  const pool = capsulePool(catalogue, seasonKey, weather);

  // Shoes that don't suit the day → best capsule shoe that does
  const shoe = out.find((p) => p.slot === "shoes");
  if (shoe && !fitsBand(shoe, band)) {
    // In-season shoes first; borrowed warm-weather shoes only after those
    let options = sortHeroes(pool.filter((i) => i.slot === "shoes" && fitsBand(i, band))).sort(
      (a, b) => (b.seasons || []).includes(seasonKey) - (a.seasons || []).includes(seasonKey)
    );
    if (weather.wet) {
      const dry = options.filter((s) => !SANDALS.test(textOf(s)));
      if (dry.length) options = dry;
    }
    if (status === "cool") {
      const sturdy = options.filter((s) => BOOTS.test(textOf(s)));
      if (sturdy.length) options = sturdy;
    }
    if (options[0]) {
      out = out.map((p) => (p === shoe ? options[0] : p));
      changes.push(`${options[0].name.toLowerCase()} instead of ${shoe.name.toLowerCase()}`);
    }
  }

  // Cool day with no layer → add a jacket or cardigan that layers cleanly
  if (status === "cool" && wantsOuter(weather) && !out.some(isLayer)) {
    // Real outerwear first, warmest first, then rating
    const layers = sortHeroes(pool.filter((i) => isLayer(i) && fitsBand(i, band))).sort(
      (a, b) =>
        (b.slot === "outerwear") - (a.slot === "outerwear") || warmthScore(b) - warmthScore(a)
    );
    const add = layers.find((l) => layeringOk([...out, l]));
    if (add) {
      out = [...out, add];
      changes.push(`add the ${add.name.toLowerCase()}`);
    }
  }

  return { pieces: out, changes };
}

function pickRecord({ pieces, dateISO, season, dayName, theme, weather, activity, why, source, plan, seasonal, outfit }) {
  const pieceMeta = {};
  const slots = {};
  for (const p of pieces) {
    pieceMeta[p.id] = { slot: p.slot, name: p.name, character: p.character };
    slots[p.id] = p.slot;
  }
  return {
    date: dateISO,
    season: season.key,
    day: dayName,
    theme,
    outfit: outfit || formulaText(pieces, theme),
    pieces: pieces.map((p) => p.id),
    constrained: pieces.filter((p) => CONSTRAINED.has(p.slot)).map((p) => p.id),
    pieceMeta,
    slots,
    why,
    weather,
    activity: {
      summary: activity?.summary || "no events",
      events: (activity?.events || []).map((e) => ({ summary: e.summary, time: e.time })),
      nudgeTheme: activity?.nudgeTheme || null,
    },
    relaxed: [],
    source,
    plan,
    seasonal,
    pickedAt: new Date().toISOString(),
  };
}

/**
 * The day's outfit from the rotation, adjusted only on unseasonable days.
 * Returns { pick } or { swap: true, plan, seasonal, reason } when the planned
 * outfit can't handle the weather and the free picker should choose instead.
 * Returns null when there's no menu entry for the date.
 */
export function planPick({ catalogue, menus, dateISO, weather, activity }) {
  const planned = plannedDay(menus, dateISO);
  if (!planned.entry) return null;

  const byId = new Map((catalogue.items || []).map((i) => [i.id, i]));
  const pieces = planned.entry.pieces.map((id) => byId.get(id)).filter(Boolean);
  if (!pieces.length) return null;

  const theme = planned.entry.theme || DAY_THEMES[planned.dayName] || "Practical";
  const seasonal = seasonalCheck(weather, dateISO);
  const plan = {
    week: planned.rotation + 1,
    menuId: planned.menu.id,
    menuName: planned.menu.name,
    pieces: planned.entry.pieces,
    outfit: planned.entry.outfit,
  };
  const weekLabel = `Week ${plan.week} menu (${plan.menuName})`;
  const base = { dateISO, season: planned.season, dayName: planned.dayName, theme, weather, activity, plan, seasonal };

  if (seasonal.status === "seasonable") {
    return {
      pick: pickRecord({
        ...base,
        pieces,
        outfit: planned.entry.outfit,
        source: "plan",
        why: [weekLabel, weather.label].filter(Boolean).join(" · "),
      }),
    };
  }

  const word = seasonal.status === "warm" ? "warm" : "cool";
  const note = `unseasonably ${word} (${weather.high}° vs normal ${seasonal.normal}°)`;
  const adjusted = adjustPlanned(pieces, { catalogue, seasonKey: planned.season.key, weather, status: seasonal.status });

  if (!adjusted) {
    return { swap: true, plan, seasonal, note };
  }

  if (!adjusted.changes.length) {
    return {
      pick: pickRecord({
        ...base,
        pieces,
        outfit: planned.entry.outfit,
        source: "plan",
        why: [weekLabel, weather.label, `${note}, planned outfit still works`].join(" · "),
      }),
    };
  }

  return {
    pick: pickRecord({
      ...base,
      pieces: adjusted.pieces,
      outfit: `${planned.entry.outfit} Weather tweak: ${adjusted.changes.join(", ")}.`,
      source: "plan-adjusted",
      why: [weekLabel, weather.label, `${note}: ${adjusted.changes.join(", ")}`].join(" · "),
    }),
  };
}
