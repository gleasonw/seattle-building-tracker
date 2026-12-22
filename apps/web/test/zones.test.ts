import { afterAll, expect, test } from "vitest";
import { sql } from "@sbt/data/db/client";
import { getMovement } from "@/lib/server/movement";
import {
  encodeBoundary,
  MAX_CORNERS,
  moveKey,
  newMilestones,
  parseBoundary,
  point,
  zoneHref,
  type Point,
  type ZoneMove,
} from "@/lib/zones";

afterAll(() => sql.end());

const box: Point[] = [
  [47.67, -122.33],
  [47.68, -122.33],
  [47.68, -122.31],
  [47.67, -122.31],
];

test("share links preserve a concave boundary, name and period without device history", () => {
  const boundary = [...box, point(47.6734567, -122.32)];
  const link = new URL(zoneHref(encodeBoundary(boundary), "Home & work #1", "30d"), "https://example.com");
  expect(parseBoundary(link.searchParams.get("area")!)).toEqual(boundary);
  expect(link.searchParams.get("name")).toBe("Home & work #1");
  expect(link.searchParams.get("moves")).toBe("30d");
  expect([...link.searchParams.keys()]).toEqual(["area", "name", "moves"]);
});

test("invalid links cannot open a crossed, collapsed or out-of-range zone", () => {
  const [a, b, c, d] = box as [Point, Point, Point, Point];
  for (const points of [
    [a, b],
    [a, b, d, c],
    [a, b, c, b],
    [a, b, [47.675, -122.33]],
    [a, b, [91, -122]],
    Array(MAX_CORNERS + 1).fill(a),
  ]) {
    expect(parseBoundary(encodeBoundary(points))).toBeNull();
  }
  expect(parseBoundary("47.5,-122.3;garbage;47.6,-122.2")).toBeNull();
});

test("a visit marks late reports and new milestones even on a previously seen project", () => {
  const issued: ZoneMove = {
    projectKey: "p",
    mainPermit: "1",
    address: null,
    lat: 47.67,
    lng: -122.32,
    units: 1,
    projectUnits: 1,
    housingType: null,
    date: "2026-08-02",
    dating: "city",
    kind: "issued",
  };
  const late = { ...issued, kind: "applied" as const, date: "2026-06-21" };
  const completed = { ...issued, kind: "completed" as const, date: "2026-10-05" };
  const moves = [completed, issued, late];
  expect(newMilestones(moves).size).toBe(0);
  expect(newMilestones(moves, [])).toEqual(new Set(moves.map(moveKey)));
  expect(newMilestones(moves, [moveKey(issued)])).toEqual(new Set([moveKey(late), moveKey(completed)]));
  expect(newMilestones(moves, moves.map(moveKey)).size).toBe(0);
});

test("zones match citywide housing movement at main permit locations, including boundary points", async () => {
  const today = "2026-11-22";
  const all = await getMovement({}, today, { days: 183 });
  const expected = all.filter(
    ({ lat, lng }) => lat != null && lng != null && lat >= 47.67 && lat <= 47.68 && lng >= -122.33 && lng <= -122.31,
  );
  const results = await getMovement({}, today, { days: 183, boundary: box });
  expect(expected.length).toBeGreaterThan(0);
  expect(results.map(moveKey)).toEqual(expected.map(moveKey));
  const first = results[0]!;
  const edge: Point[] = [
    [first.lat!, first.lng!],
    [47.69, -122.34],
    [47.69, -122.3],
  ];
  const triangle = await getMovement({}, today, { days: 183, boundary: edge });
  expect(triangle.map(moveKey)).toContain(moveKey(first));
});
