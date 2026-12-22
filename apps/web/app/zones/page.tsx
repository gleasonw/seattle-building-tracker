import type { Metadata } from "next";
import { createSearchParamsCache, parseAsString, type SearchParams } from "nuqs/server";
import { sql } from "drizzle-orm";
import { Zones } from "@/components/zones";
import { reportParsers } from "@/lib/filters";
import { MOVEMENT_PERIODS } from "@/lib/rules";
import { query } from "@/lib/server/db";
import { getMovement, shiftDays } from "@/lib/server/movement";
import { getToday } from "@/lib/server/today";
import { encodeBoundary, MAX_NAME, parseBoundary, type ZoneMove } from "@/lib/zones";

export const metadata: Metadata = { title: "Zones" };

const cache = createSearchParamsCache({
  area: parseAsString,
  name: parseAsString,
  asof: reportParsers.asof,
});

export default async function ZonesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { area, name, asof } = await cache.parse(searchParams);
  const today = await getToday(asof);
  const boundary = area ? parseBoundary(area) : null;
  // Establish one baseline for every time filter, including late reports of older milestones.
  const [activity, neighborhoods] = await Promise.all([
    boundary ? getMovement({}, today, { boundary, days: MOVEMENT_PERIODS["1y"] }) : [],
    query<{ name: string; lat: number; lng: number }>(sql`
      SELECT name, ST_Y(ST_PointOnSurface(geom)) AS lat, ST_X(ST_PointOnSurface(geom)) AS lng
        FROM places WHERE kind = 'neighborhood' ORDER BY name
    `),
  ]);
  const moves: ZoneMove[] = [];
  for (const { projectKey, mainPermit, address, lat, lng, units, projectUnits, housingType, date, dating, kind } of activity) {
    if (lat != null && lng != null) {
      moves.push({ projectKey, mainPermit, address, lat, lng, units, projectUnits, housingType, date, dating, kind });
    }
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-bold tracking-tight">Zones</h1>
        {!boundary && (
          <p className="text-muted-foreground">
            Follow housing permits in your own area. Tap the map to draw a boundary with at least three corners.
          </p>
        )}
      </div>
      <Zones
        key={boundary ? encodeBoundary(boundary) : "draw"}
        boundary={boundary ?? []}
        invalid={area !== null && !boundary}
        name={name?.trim().slice(0, MAX_NAME) ?? ""}
        neighborhoods={neighborhoods}
        moves={moves}
        from30d={shiftDays(today, -MOVEMENT_PERIODS["30d"])}
        from6m={shiftDays(today, -MOVEMENT_PERIODS["6m"])}
      />
    </div>
  );
}
