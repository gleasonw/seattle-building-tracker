"use client";

// @refresh reset
// Leaflet removes its panes on cleanup. Recreate the map on Fast Refresh, too.
import "leaflet/dist/leaflet.css";
import { DomEvent, divIcon, type Marker as LeafletMarker } from "leaflet";
import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { Scan, SquareDashed } from "lucide-react";
import { DesignPreview, Rendering } from "@/components/design-preview";
import { Button } from "@/components/ui/button";
import { projectHref } from "@/lib/filters";
import { formatDate, STAGE_LABELS, unitsNoun } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_CORNERS, moveKey, point, zonePins, type Point, type ZoneMove } from "@/lib/zones";
import { SEATTLE_BOUNDS } from "./place-map";

export type Neighborhood = { name: string; lat: number; lng: number };
type MapProps = {
  boundary: Point[];
  points: Point[];
  drawing: boolean;
  neighborhoods: Neighborhood[];
  onChange: (points: Point[]) => void;
  onFinish?: () => void;
  moves: ZoneMove[];
  fresh: Set<string>;
  highlight: string | null;
};

const corner = divIcon({
  className: "rounded-full border-[3px] border-primary bg-white shadow-sm",
  iconSize: [16, 16],
});

function mapControl(node: HTMLElement | null) {
  if (node) DomEvent.disableClickPropagation(node);
}

function Layers({ boundary, points, drawing, neighborhoods, onChange, onFinish, moves, fresh, highlight }: MapProps) {
  const map = useMapEvents({
    click({ latlng }) {
      if (drawing && points.length < MAX_CORNERS) onChange([...points, point(latlng.lat, latlng.lng)]);
    },
  });
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      if (!drawing) map.fitBounds(boundary, { padding: [32, 32], maxZoom: 18, animate: false });
    });
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [boundary, drawing, map]);

  const stroke = { color: "var(--primary)", weight: 3, fillOpacity: 0.08, dashArray: drawing ? "7 5" : undefined };
  return (
    <>
      <div
        data-zone-controls
        className="absolute top-3 right-3 z-[1000] flex max-w-[calc(100%-4.5rem)] flex-wrap justify-end gap-2"
        ref={mapControl}
      >
        {drawing && !points.length && (
          <select
            aria-label="Zoom to a neighborhood"
            className="bg-card h-9 w-48 max-w-full rounded-lg border px-2 text-sm shadow-sm"
            value=""
            onChange={(e) => {
              const place = neighborhoods[Number(e.target.value)];
              if (place) map.setView([place.lat, place.lng], 15);
            }}
          >
            <option value="" disabled>
              Zoom to neighborhood
            </option>
            {neighborhoods.map((place, i) => (
              <option key={place.name} value={i}>
                {place.name}
              </option>
            ))}
          </select>
        )}
        {points.length >= 2 && (
          <Button variant="outline" size="lg" onClick={() => map.fitBounds(points, { padding: [36, 36], maxZoom: 18 })}>
            <Scan /> Fit zone
          </Button>
        )}
      </div>
      {drawing && !points.length && (
        <Button
          className="absolute bottom-6 left-3 z-[1000] shadow-sm"
          variant="outline"
          size="lg"
          ref={mapControl}
          onClick={() => {
            const box = map.getBounds().pad(-0.18);
            onChange([box.getNorthWest(), box.getNorthEast(), box.getSouthEast(), box.getSouthWest()].map((p) => point(p.lat, p.lng)));
          }}
        >
          <SquareDashed /> Start with a rectangle
        </Button>
      )}
      {points.length === 2 && <Polyline positions={points} pathOptions={stroke} interactive={false} />}
      {points.length >= 3 && <Polygon positions={points} pathOptions={stroke} interactive={false} />}
      {drawing &&
        points.map((p, index) => (
          <Marker
            key={index}
            position={p}
            icon={corner}
            draggable
            title={onFinish && index === 0 && points.length >= 3 ? "Preview zone" : `Corner ${index + 1}`}
            eventHandlers={{
              click: () => {
                if (index === 0 && points.length >= 3) onFinish?.();
              },
              dragend: (e) => {
                const { lat, lng } = (e.target as LeafletMarker).getLatLng();
                onChange(points.map((v, i) => (i === index ? point(lat, lng) : v)));
              },
            }}
          />
        ))}
      {!drawing &&
        Array.from(zonePins(moves, fresh), ([key, entries]) => (
          <ProjectPin key={key} entries={entries} active={entries.find((m) => m.projectKey === highlight)} fresh={fresh} />
        ))}
    </>
  );
}

function DesignTooltip({ move }: { move: ZoneMove }) {
  const map = useMap();
  const { x, y } = map.latLngToContainerPoint([move.lat, move.lng]);
  const { x: width, y: height } = map.getSize();
  if (x < 0 || y < 0 || x > width || y > height || !move.design?.image) return null;
  const address = move.address ?? move.mainPermit;
  // Leaflet picks the side. Keep the preview within the top and bottom edges, too.
  const offsetY = Math.max(84 - y, Math.min(0, height - 84 - y));
  return (
    <Tooltip permanent opacity={1} offset={[10, offsetY]} className="pointer-events-none rounded-lg! shadow-md!">
      <div className="w-44 max-w-[calc(50cqw-2rem)]">
        <Rendering id={move.design.image} address={address} compact />
        <div className="mt-1 truncate font-semibold">{address}</div>
        <div className="text-muted-foreground truncate text-xs">Proposed design · SDCI</div>
      </div>
    </Tooltip>
  );
}

function ProjectPin({ entries, active, fresh }: { entries: ZoneMove[]; active?: ZoneMove; fresh: Set<string> }) {
  const { lat, lng } = entries[0]!;
  const [hover, setHover] = useState(false);
  const [open, setOpen] = useState(false);
  const illustrated = entries.find((m) => m.design?.image);
  const preview = hover ? illustrated : active;
  const isNew = entries.some((m) => fresh.has(moveKey(m)));
  const hasPrep = entries.some((m) => m.sitePrep);
  const color = isNew ? "var(--stage-review)" : hasPrep ? "var(--stage-stalled)" : "var(--primary)";
  return (
    <CircleMarker
      center={[lat, lng]}
      radius={active ? 11 : illustrated || isNew ? 8 : 6}
      eventHandlers={illustrated ? {
        mouseover: () => setHover(true),
        mouseout: () => setHover(false),
        popupopen: () => {
          setOpen(true);
          setHover(false);
        },
        popupclose: () => setOpen(false),
      } : undefined}
      pathOptions={{
        color: active ? "var(--foreground)" : illustrated ? color : "#fff",
        weight: illustrated ? 3 : 2,
        fillOpacity: 1,
        fillColor: illustrated ? "#fff" : color,
      }}
    >
      {!open && preview?.design?.image && <DesignTooltip key={preview.projectKey} move={preview} />}
      <Popup
        minWidth={illustrated ? 200 : 50}
        autoPanPadding={[8, 8]}
        className={cn(
          "[&_.leaflet-popup-content]:max-h-[calc(100cqh-80px)]",
          "[&_.leaflet-popup-content]:max-w-[calc(100cqw-68px)] [&_.leaflet-popup-content]:overflow-y-auto",
        )}
      >
        {entries.map((m, index) => (
          <div key={m.projectKey} className="not-first:mt-2 not-first:border-t not-first:pt-2">
            <a className="font-semibold" href={projectHref(m.mainPermit)}>
              {m.address ?? m.mainPermit}
            </a>
            {m.sitePrep ? (
              <>
                <div>Site prep · {STAGE_LABELS[m.sitePrep.stage]}</div>
                <div>{m.sitePrep.description}</div>
              </>
            ) : (
              <div>{unitsNoun(m.projectUnits, m.housingType)}</div>
            )}
            <div className="first-letter:uppercase">
              {fresh.has(moveKey(m)) && "New · "}
              {m.kind === "expired" ? "Permit expired" : m.kind} · {formatDate(m.date)}
              {m.dating === "noticed" && " (first noticed)"}
            </div>
            {/* Put a shared design after both permit links so they stay visible on small maps. */}
            {m.design && entries.findLastIndex((entry) =>
              entry.design?.image === m.design?.image && entry.design?.packet === m.design?.packet
            ) === index && (
              <DesignPreview design={m.design} address={m.address ?? m.mainPermit} compact />
            )}
          </div>
        ))}
      </Popup>
    </CircleMarker>
  );
}

export default function ZoneMap(props: MapProps) {
  return (
    <MapContainer
      key={props.drawing ? "draw" : "view"}
      scrollWheelZoom={props.drawing}
      bounds={props.boundary.length ? props.boundary : SEATTLE_BOUNDS}
      boundsOptions={{ padding: [32, 32], maxZoom: 18 }}
      zoomSnap={0.25}
      doubleClickZoom={false}
      maxZoom={19}
      minZoom={10}
      className={cn(
        "isolate w-full [container-type:size] lg:h-[min(64vh,680px)]",
        // Leaflet puts controls above popups, where they can cover links and the close button.
        "[&:has(.leaflet-popup)_.leaflet-control-zoom]:invisible [&:has(.leaflet-popup)_[data-zone-controls]]:invisible",
        props.drawing ? "h-[44svh] min-h-72 cursor-crosshair!" : "h-[33svh] min-h-60",
      )}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        className="grayscale"
      />
      <Layers {...props} />
    </MapContainer>
  );
}
