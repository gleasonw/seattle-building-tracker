"use client";

import "leaflet/dist/leaflet.css";
import { DomEvent, divIcon, type Marker as LeafletMarker } from "leaflet";
import { useEffect } from "react";
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, useMapEvents } from "react-leaflet";
import { Scan, SquareDashed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { projectHref } from "@/lib/filters";
import { formatDate, unitsNoun } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_CORNERS, moveKey, point, type Point, type ZoneMove } from "@/lib/zones";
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

  // One pin per project. Prefer a new milestone when a project has multiple entries.
  const pins = new Map<string, ZoneMove>();
  for (const move of moves) {
    const old = pins.get(move.projectKey);
    if (!old || (fresh.has(moveKey(move)) && !fresh.has(moveKey(old)))) pins.set(move.projectKey, move);
  }

  const stroke = { color: "var(--primary)", weight: 3, fillOpacity: 0.08, dashArray: drawing ? "7 5" : undefined };
  return (
    <>
      <div className="absolute top-3 right-3 z-[1000] flex max-w-[calc(100%-4.5rem)] flex-wrap justify-end gap-2" ref={mapControl}>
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
        Array.from(pins.values(), (m) => (
          <ProjectPin key={m.projectKey} m={m} active={m.projectKey === highlight} isNew={fresh.has(moveKey(m))} />
        ))}
    </>
  );
}

function ProjectPin({ m, active, isNew }: { m: ZoneMove; active: boolean; isNew: boolean }) {
  return (
    <CircleMarker
      center={[m.lat, m.lng]}
      radius={active ? 11 : isNew ? 8 : 6}
      pathOptions={{
        color: active ? "var(--foreground)" : "#fff",
        weight: 2,
        fillOpacity: 1,
        fillColor: isNew ? "var(--stage-review)" : "var(--primary)",
      }}
    >
      <Popup>
        <a className="font-semibold" href={projectHref(m.mainPermit)}>
          {m.address ?? m.mainPermit}
        </a>
        <div>{unitsNoun(m.projectUnits, m.housingType)}</div>
        <div className="first-letter:uppercase">
          {isNew && "New · "}
          {m.kind === "expired" ? "Permit expired" : m.kind} · {formatDate(m.date)}
          {m.dating === "noticed" && " (first noticed)"}
        </div>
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
        "isolate w-full lg:h-[min(64vh,680px)]",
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
