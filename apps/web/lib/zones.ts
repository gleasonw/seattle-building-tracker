import type { DesignProposal } from "@sbt/data/reference/design-proposals";
import type { Movement } from "@/lib/server/movement";
import type { Stage } from "@/lib/filters";
import { MOVEMENT_PERIOD_LABELS } from "@/lib/rules";

export const ZONE_PERIOD_LABELS = { ...MOVEMENT_PERIOD_LABELS, "5y": "5 years" };
export type ZonePeriod = keyof typeof ZONE_PERIOD_LABELS;
export const DEFAULT_ZONE_PERIOD = "5y";

export type Point = [lat: number, lng: number];
export const MAX_CORNERS = 64;
export const MAX_NAME = 60;

export type ZoneMove = Pick<
  Movement,
  "projectKey" | "mainPermit" | "address" | "housingType" | "kind" | "date" | "dating" | "units" | "projectUnits"
> & {
  lat: number;
  lng: number;
  design?: DesignProposal;
  /** A separate permit for shoring or excavation. Its units never count as housing. */
  sitePrep?: { description: string | null; stage: Stage };
};

export function moveKey(m: Pick<ZoneMove, "projectKey" | "kind" | "date" | "dating">) {
  return [m.projectKey, m.kind, m.date, m.dating].join(":");
}

/** Older saved zones only tracked one year of housing. Don't flag the expanded history as new. */
export function newMilestones(moves: ZoneMove[], previous?: string[], legacyFrom?: string): Set<string> {
  if (!previous) return new Set();
  const seen = new Set(previous);
  const comparable = legacyFrom ? moves.filter((m) => !m.sitePrep && m.date >= legacyFrom) : moves;
  return new Set(comparable.map(moveKey).filter((key) => !seen.has(key)));
}

/** Choose one milestone per project, then share a popup when permits occupy the same point. */
export function zonePins(moves: ZoneMove[], fresh: Set<string>) {
  const projects = new Map<string, ZoneMove>();
  for (const move of moves) {
    const old = projects.get(move.projectKey);
    if (!old || (fresh.has(moveKey(move)) && !fresh.has(moveKey(old)))) projects.set(move.projectKey, move);
  }
  const pins = new Map<string, ZoneMove[]>();
  for (const move of projects.values()) {
    const key = `${move.lat},${move.lng}`;
    const pin = pins.get(key);
    if (pin) pin.push(move);
    else pins.set(key, [move]);
  }
  return pins;
}

// An open ring in Leaflet order. Use the same ~1 m precision for drawing, storage and queries.
export function point(lat: number, lng: number): Point {
  return [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
}

export function encodeBoundary(points: Point[]) {
  return points.map(([lat, lng]) => `${lat},${lng}`).join(";");
}

export function parseBoundary(value: string): Point[] | null {
  if (!value || value.length > MAX_CORNERS * 24) return null;
  const points: Point[] = [];
  for (const pair of value.split(";")) {
    if (!/^\d{2}(?:\.\d{1,5})?,-\d{3}(?:\.\d{1,5})?$/.test(pair)) return null;
    const [lat, lng] = pair.split(",").map(Number);
    points.push([lat!, lng!]);
  }
  return boundaryError(points) ? null : points;
}

const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function onSegment(a: Point, b: Point, p: Point) {
  return turn(a, b, p) === 0 && (p[0] - a[0]) * (p[0] - b[0]) <= 0 && (p[1] - a[1]) * (p[1] - b[1]) <= 0;
}

/** Reject crossings, repeated vertices and overlapping edges before sending a polygon to PostGIS. */
export function boundaryError(points: Point[]): string | null {
  if (points.length < 3) return "Add at least three corners.";
  if (points.length > MAX_CORNERS) return `Use up to ${MAX_CORNERS} corners.`;
  if (points.some(([lat, lng]) => !(lat >= 47 && lat <= 48.5 && lng >= -123 && lng <= -121))) {
    return "Keep the zone around Seattle.";
  }
  // Integer coordinates make collinearity exact at the precision of the shared link.
  const ring = points.map(([lat, lng]): Point => [Math.round(lat * 1e5), Math.round(lng * 1e5)]);
  const n = ring.length;
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % n]!;
    for (const [j, c] of ring.entries()) {
      if (j === i || j === (i + 1) % n) continue;
      const d = ring[(j + 1) % n]!;
      if (onSegment(a, b, c) || (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0)) {
        return "Move or undo a corner so the boundary doesn’t cross or overlap itself.";
      }
    }
  }
  return null;
}

export function zoneHref(area: string, name: string, period: ZonePeriod = DEFAULT_ZONE_PERIOD) {
  const params = new URLSearchParams({ area });
  if (name) params.set("name", name);
  if (period !== DEFAULT_ZONE_PERIOD) params.set("moves", period);
  return `/zones?${params}`;
}
