"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Bookmark, Check, Copy, MapPinned, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import ZoneMap, { type Neighborhood } from "@/components/map/zone-map";
import { KindChip } from "@/components/project-list-items";
import { StreetViewLink } from "@/components/street-view-link";
import { DesignButton } from "@/components/design-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { projectHref } from "@/lib/filters";
import { formatDate, projectsCount, STAGE_LABELS, unitsNoun } from "@/lib/format";
import {
  boundaryError,
  DEFAULT_ZONE_PERIOD,
  encodeBoundary,
  MAX_NAME,
  MAX_CORNERS,
  moveKey,
  newMilestones,
  parseBoundary,
  ZONE_PERIOD_LABELS,
  zoneHref,
  type Point,
  type ZoneMove,
  type ZonePeriod,
} from "@/lib/zones";

const PERIODS = Object.keys(ZONE_PERIOD_LABELS) as ZonePeriod[];
const STORAGE_KEY = "sbt.zones.v1";
const STORAGE_ERROR = "Couldn’t save on this device. Check browser storage or keep a copy of the link.";
type SavedZone = { area: string; name: string; seen?: string[]; history?: "5y" };

function readZones(): SavedZone[] {
  const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  return data.filter(
    (z: SavedZone) =>
      typeof z?.name === "string" && typeof z.area === "string" && parseBoundary(z.area) && (!z.seen || Array.isArray(z.seen)),
  );
}

function writeZones(zones: SavedZone[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(zones));
}

type Props = {
  boundary: Point[];
  name: string;
  invalid: boolean;
  neighborhoods: Neighborhood[];
  moves: ZoneMove[];
  from: Record<ZonePeriod, string>;
};

export default function ZoneWorkspace({ boundary, name, invalid, neighborhoods, moves, from }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [period, setPeriod] = useQueryState("moves", parseAsStringLiteral(PERIODS).withDefault(DEFAULT_ZONE_PERIOD));
  const area = encodeBoundary(boundary);
  const [zones, setZones] = useState(() => {
    try {
      return readZones();
    } catch {
      return [];
    }
  });
  const current = zones.find((z) => z.area === area);
  const title = current?.name ?? name;
  const [draftName, setDraftName] = useState(title);
  const [points, setPoints] = useState(boundary);
  const [drawing, setDrawing] = useState(!area);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const shapeError = boundaryError(points);

  // Retain the previous visit in memory while committing this visit for the next opening.
  const fresh = newMilestones(moves, current?.seen, current?.history ? undefined : from["1y"]);
  useEffect(() => {
    if (!current) return;
    // Wait until the feed is visible before recording a visit.
    const frame = requestAnimationFrame(() => {
      try {
        const latest = readZones();
        const zone = latest.find((z) => z.area === area);
        if (zone) {
          zone.seen = moves.map(moveKey);
          zone.history = "5y";
          writeZones(latest);
        }
      } catch {
        setError(STORAGE_ERROR);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [area, current, moves]);

  function openZone(nextArea: string, nextName: string, replace = false) {
    const href = zoneHref(nextArea, nextName, period);
    startTransition(() => {
      if (replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    });
  }

  function save() {
    const nextArea = encodeBoundary(points);
    const nextName = draftName.trim();
    if (shapeError || !nextName) return;
    try {
      const others = readZones().filter((z) => z.area !== area);
      if (others.some((z) => z.area === nextArea || z.name.toLowerCase() === nextName.toLowerCase())) {
        setError("A saved zone already uses this name or boundary.");
        return;
      }
      const next = [{ ...(area === nextArea ? current : undefined), area: nextArea, name: nextName }, ...others];
      writeZones(next);
      if (area === nextArea) {
        setZones(next);
        setDrawing(false);
      }
      setError("");
      openZone(nextArea, nextName, !!area);
    } catch {
      setError(STORAGE_ERROR);
    }
  }

  function remove() {
    if (!window.confirm(`Remove “${title}” and its visit history from this device?`)) return;
    try {
      const next = readZones().filter((z) => z.area !== area);
      writeZones(next);
      setZones(next);
      setOnlyNew(false);
      setError("");
    } catch {
      setError(STORAGE_ERROR);
    }
  }

  async function copy() {
    const url = new URL(zoneHref(area, title, period), window.location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this zone link", url.href);
    }
  }

  function preview() {
    if (shapeError) return;
    if (encodeBoundary(points) === area) setDrawing(false);
    else openZone(encodeBoundary(points), draftName.trim());
  }

  const filtered = moves.filter((m) => (onlyNew ? fresh.has(moveKey(m)) : m.date >= from[period]));
  const housing = new Set(filtered.filter((m) => !m.sitePrep).map((m) => m.projectKey)).size;
  const prep = new Set(filtered.filter((m) => m.sitePrep).map((m) => m.projectKey)).size;

  return (
    <>
      {(zones.length > 0 || area) && (
        <nav aria-label="Saved zones" className="flex flex-wrap items-center gap-2">
          {zones.map((z) => (
            <Button key={z.area} variant={z === current ? "default" : "outline"} asChild className="h-9 max-w-full">
              <Link href={zoneHref(z.area, z.name, period)} aria-current={z === current ? "page" : undefined} prefetch={false}>
                <Bookmark /> <span className="truncate">{z.name}</span>
              </Link>
            </Button>
          ))}
          {area && (
            <Button asChild variant="outline" size="lg">
              <Link href="/zones">
                <Plus /> New zone
              </Link>
            </Button>
          )}
        </nav>
      )}
      {invalid && <p role="alert">This zone link has an invalid boundary. Draw a new one or open a saved zone.</p>}
      <div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr]">
        <Card className="gap-0 py-0 lg:sticky lg:top-5">
          <ZoneMap
            boundary={boundary}
            points={points}
            drawing={drawing}
            neighborhoods={neighborhoods}
            onChange={setPoints}
            onFinish={current ? undefined : preview}
            moves={filtered}
            fresh={fresh}
            highlight={highlight}
          />
          {drawing ? (
            <div className="flex flex-wrap items-center justify-between gap-1 p-3 text-sm">
              <span aria-live="polite">
                {points.length} {points.length === 1 ? "corner" : "corners"}
                {points.length === MAX_CORNERS && " (maximum)"}
              </span>
              <div className="flex gap-1">
                <Button variant="outline" disabled={!points.length} onClick={() => setPoints(points.slice(0, -1))}>
                  <Undo2 /> Undo
                </Button>
                <Button variant="ghost" disabled={!points.length} onClick={() => setPoints([])}>
                  Clear
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="bg-primary size-2.5 rounded-full" />
                Housing project
              </span>
              {filtered.some((m) => m.design?.image) && (
                <span className="flex items-center gap-1.5">
                  <span className="border-primary size-3 rounded-full border-2" />
                  Design preview
                </span>
              )}
              {prep > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="bg-stage-stalled size-2.5 rounded-full" />
                  Excavation or shoring
                </span>
              )}
              {fresh.size > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="bg-stage-review size-2.5 rounded-full" />
                  New activity
                </span>
              )}
            </div>
          )}
        </Card>
        <Card className="gap-3 p-4 sm:p-5">
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          {drawing ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <MapPinned className="text-primary size-5" />
                {area ? "Edit zone" : "Draw a zone"}
              </h2>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Click to add corners and drag to adjust them. Save a zone to see what’s new each time you return.
              </p>
              {points.length >= 3 && shapeError && (
                <p role="alert" className="text-destructive text-sm">
                  {shapeError}
                </p>
              )}
              <label className="flex flex-col gap-2 text-sm font-medium">
                Zone name
                <Input
                  className="h-10"
                  placeholder="e.g. Around Roosevelt Station"
                  maxLength={MAX_NAME}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="lg" disabled={!!shapeError || !draftName.trim() || pending}>
                  <Bookmark /> {current ? "Save changes" : "Save & view activity"}
                </Button>
                {!current && (
                  <Button type="button" variant="outline" size="lg" disabled={!!shapeError || pending} onClick={preview}>
                    View without saving
                  </Button>
                )}
                {area && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    onClick={() => {
                      setPoints(boundary);
                      setDraftName(title);
                      setDrawing(false);
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </div>
              <p className="text-muted-foreground text-xs" role="status">
                {pending ? "Loading activity…" : "Zones are saved in this browser. Shared links include the zone name and boundary."}
              </p>
            </form>
          ) : (
            <>
              <h2 className="text-2xl font-semibold tracking-tight break-words">{title || "Your zone"}</h2>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setDraftName(title);
                    setDrawing(true);
                  }}
                >
                  {current ? <Pencil /> : <Bookmark />} {current ? "Edit zone" : "Save zone"}
                </Button>
                <Button variant="outline" onClick={copy}>
                  {copied ? <Check /> : <Copy />}
                  {copied ? "Copied" : "Copy link"}
                </Button>
                {current && (
                  <Button variant="ghost" size="icon" className="ml-auto" aria-label="Remove saved zone" onClick={remove}>
                    <Trash2 />
                  </Button>
                )}
              </div>
              <div className="flex flex-col gap-2 border-t pt-3">
                <h3 className="font-semibold">Permit activity</h3>
                <p className="text-muted-foreground text-sm">
                  Housing projects and site prep permits. Permit dates don’t tell us when work started on site.
                </p>
                {current?.seen && (
                  <p className="text-muted-foreground text-sm" role="status">
                    {fresh.size ? `${fresh.size} new since your last visit` : "No new milestones since your last visit."}
                  </p>
                )}
                <div className="flex flex-wrap gap-1">
                  {PERIODS.map((p) => (
                    <Button
                      key={p}
                      size="sm"
                      variant={!onlyNew && p === period ? "default" : "outline"}
                      aria-pressed={!onlyNew && p === period}
                      onClick={() => {
                        setOnlyNew(false);
                        void setPeriod(p);
                      }}
                    >
                      {ZONE_PERIOD_LABELS[p]}
                    </Button>
                  ))}
                  {!!fresh.size && (
                    <Button
                      size="sm"
                      variant={onlyNew ? "default" : "outline"}
                      aria-pressed={onlyNew}
                      onClick={() => setOnlyNew(true)}
                    >
                      New ({fresh.size})
                    </Button>
                  )}
                </div>
                <p className="text-muted-foreground text-sm" aria-live="polite">
                  {filtered.length
                    ? [
                        housing && projectsCount(housing),
                        prep && `${prep} site prep permit${prep === 1 ? "" : "s"}`,
                        `${filtered.length} milestone${filtered.length === 1 ? "" : "s"}`,
                      ].filter(Boolean).join(" · ")
                    : period !== "5y"
                      ? "No permit activity in this period. Try a longer time range."
                      : "No permit activity here in the last five years. Try a larger zone."}
                </p>
              </div>
              <ZoneFeed key={onlyNew ? "new" : period} moves={filtered} fresh={fresh} setHighlight={setHighlight} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}

function ZoneFeed({
  moves,
  fresh,
  setHighlight,
}: {
  moves: ZoneMove[];
  fresh: Set<string>;
  setHighlight: (key: string | null) => void;
}) {
  const [limit, setLimit] = useState(30);
  return (
    <>
      <ul>
        {moves.slice(0, limit).map((m) => (
          <li
            key={moveKey(m)}
            className="flex flex-col gap-1.5 border-t py-3"
            onMouseEnter={() => setHighlight(m.projectKey)}
            onMouseLeave={() => setHighlight(null)}
            onFocus={() => setHighlight(m.projectKey)}
            onBlur={() => setHighlight(null)}
          >
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
              <KindChip kind={m.kind} className="w-auto" />
              {m.sitePrep && <Badge variant="outline">Site prep</Badge>}
              <time dateTime={m.date}>{formatDate(m.date)}</time>
              {m.dating !== "city" && (m.dating === "noticed" ? "Date first noticed" : "Approximate")}
              {fresh.has(moveKey(m)) && <Badge className="bg-stage-review/20 text-stage-stalled">New</Badge>}
            </div>
            <Link href={projectHref(m.mainPermit)} prefetch={false} className="w-fit font-semibold hover:underline">
              {m.address ?? m.mainPermit}
            </Link>
            {m.sitePrep && <p className="text-sm">{m.sitePrep.description ?? "Excavation or shoring"}</p>}
            <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span>
                {m.sitePrep
                  ? `Now · ${STAGE_LABELS[m.sitePrep.stage]}`
                  : m.projectUnits > m.units ? `${m.units} of ${m.projectUnits} homes` : unitsNoun(m.units, m.housingType)}
              </span>
              <div className="flex items-center gap-3">
                {m.design && <DesignButton design={m.design} address={m.address ?? m.mainPermit} />}
                <StreetViewLink lat={m.lat} lng={m.lng} className="text-primary" />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {moves.length > limit && (
        <Button variant="outline" onClick={() => setLimit(limit + 30)}>
          Show more activity
        </Button>
      )}
    </>
  );
}
