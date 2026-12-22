"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// The workspace uses Leaflet and reads this browser's saved zones on mount.
export const Zones = dynamic(() => import("./zone-workspace"), {
  ssr: false,
  loading: () => <Skeleton className="h-[55vh] min-h-80 w-full rounded-xl" />,
});
