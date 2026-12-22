import "server-only";
import { designsByPermit } from "@sbt/data/reference/design-index";
import { sql } from "drizzle-orm";
import type { Stage } from "@/lib/filters";
import { formatAddress } from "@/lib/format";
import { MOVEMENT_PERIODS } from "@/lib/rules";
import type { Point, ZoneMove, ZonePeriod } from "@/lib/zones";
import { query } from "./db";
import { getMovement, shiftDays, zoneCovers } from "./movement";
import { stageSql } from "./scope";

export function zoneStartDates(today: string): Record<ZonePeriod, string> {
  // Use the calendar anniversary, clamping a leap day to February 28.
  const fiveYearsAgo = new Date(`${today}T00:00:00Z`);
  fiveYearsAgo.setUTCFullYear(fiveYearsAgo.getUTCFullYear() - 5);
  if (today.endsWith("-02-29")) fiveYearsAgo.setUTCDate(0);
  return {
    "30d": shiftDays(today, -MOVEMENT_PERIODS["30d"]),
    "6m": shiftDays(today, -MOVEMENT_PERIODS["6m"]),
    "1y": shiftDays(today, -MOVEMENT_PERIODS["1y"]),
    "5y": fiveYearsAgo.toISOString().slice(0, 10),
  };
}

/** Site prep often has no related housing record. Locate each permit at its own address. */
async function getSitePrep(boundary: Point[], today: string, from: string): Promise<ZoneMove[]> {
  const rows = await query<{
    permit: string;
    address: string | null;
    lat: number;
    lng: number;
    description: string | null;
    stage: Stage;
    kind: "applied" | "issued";
    date: string;
  }>(sql`
    SELECT m.permit_num AS permit, m.address, m.latitude AS lat, m.longitude AS lng,
           m.description, ${stageSql("m", today)} AS stage, event.kind, to_char(event.d, 'YYYY-MM-DD') AS date
      FROM permits m
      CROSS JOIN LATERAL (VALUES ('applied', m.applied_date), ('issued', m.issued_date)) AS event(kind, d)
     WHERE m.removed_at IS NULL AND m.site_prep_only AND ${zoneCovers(boundary)}
       AND event.d BETWEEN ${from}::date AND ${today}::date
     ORDER BY event.d DESC, m.permit_num, event.kind DESC
  `);
  return rows.map(({ permit, address, lat, lng, description, stage, kind, date }) => ({
    projectKey: `prep/${permit}`,
    mainPermit: permit,
    address: formatAddress(address),
    lat,
    lng,
    kind,
    date,
    dating: "city",
    housingType: null,
    units: 0,
    projectUnits: 0,
    sitePrep: { description, stage },
  }));
}

export async function getZoneActivity(boundary: Point[], today: string, from: string): Promise<ZoneMove[]> {
  const [housing, moves] = await Promise.all([
    getMovement({}, today, { boundary, from }),
    getSitePrep(boundary, today, from),
  ]);
  for (const { projectKey, mainPermit, address, lat, lng, units, projectUnits, housingType, date, dating, kind } of housing) {
    if (lat != null && lng != null) {
      moves.push({ projectKey, mainPermit, address, lat, lng, units, projectUnits, housingType, date, dating, kind });
    }
  }
  for (const move of moves) {
    const design = designsByPermit.get(move.mainPermit);
    if (design) move.design = design;
  }
  return moves.sort((a, b) => b.date.localeCompare(a.date) || b.units - a.units);
}
