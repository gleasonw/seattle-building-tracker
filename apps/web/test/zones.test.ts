import { afterAll, expect, test } from "vitest";
import { sql } from "@sbt/data/db/client";
import { getMovement } from "@/lib/server/movement";
import { getZoneActivity, zoneStartDates } from "@/lib/server/zones";
import {
  encodeBoundary,
  MAX_CORNERS,
  moveKey,
  newMilestones,
  parseBoundary,
  point,
  zoneHref,
  zonePins,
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

test("zones default to five calendar years and still share every shorter range", () => {
  const area = encodeBoundary(box);
  expect(zoneHref(area, "")).toBe(zoneHref(area, "", "5y"));
  expect(zoneHref(area, "")).not.toContain("moves=");
  for (const period of ["30d", "6m", "1y"] as const) {
    expect(zoneHref(area, "", period)).toContain(`moves=${period}`);
  }
  expect(zoneStartDates("2026-12-22")).toEqual({
    "30d": "2026-11-22",
    "6m": "2026-06-22",
    "1y": "2025-12-22",
    "5y": "2021-12-22",
  });
  expect(zoneStartDates("2024-02-29")["5y"]).toBe("2019-02-28");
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
  const historical = { ...late, date: "2024-03-20" };
  const prep = { ...issued, projectKey: "prep/2", sitePrep: { description: null, stage: "issued" as const } };
  const expanded = [...moves, historical, prep];
  expect(newMilestones(expanded, [moveKey(issued)], "2025-12-22")).toEqual(new Set([moveKey(late), moveKey(completed)]));
  const fresh = newMilestones(expanded, moves.map(moveKey));
  expect(fresh).toEqual(new Set([moveKey(historical), moveKey(prep)]));
  expect([...zonePins(expanded, fresh).values()]).toEqual([[historical, prep]]);
});

test("U District zones include older applications and standalone site prep without counting extra homes", async () => {
  const boundary: Point[] = [
    [47.654, -122.322],
    [47.666, -122.322],
    [47.666, -122.31],
    [47.654, -122.31],
  ];
  const today = "2026-11-22";
  const from = zoneStartDates(today)["5y"];
  const moves = await getZoneActivity(boundary, today, from);
  const housing = await getMovement({}, today, { boundary, from });
  expect(moves.filter((m) => !m.sitePrep).map(moveKey)).toEqual(housing.map(moveKey));
  expect(moves.every((m, i) => m.date >= from && m.date <= (moves[i - 1]?.date ?? today))).toBe(true);
  expect(moves).toContainEqual(expect.objectContaining({ mainPermit: "6949207-CN", kind: "applied", date: "2024-03-20" }));
  const prep = moves.filter((m) => m.sitePrep);
  expect(prep.some((m) => m.kind === "issued")).toBe(true);
  expect(prep.every((m) => m.units === 0 && m.projectUnits === 0)).toBe(true);
  expect(prep).toContainEqual(expect.objectContaining({ mainPermit: "7133001-CN", kind: "applied", date: "2026-11-13" }));
  const pins = [...zonePins(moves, new Set()).values()];
  const shared = pins.find((entries) => entries.some((m) => m.mainPermit === "6906292-PH"));
  expect(shared?.map((m) => m.mainPermit)).toContain("6826950-CN");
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
