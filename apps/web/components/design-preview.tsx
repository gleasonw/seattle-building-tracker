"use client";

import Image from "next/image";
import { useState } from "react";
import { ExternalLink, ImageIcon } from "lucide-react";
import type { DesignProposal } from "@sbt/data/reference/design-proposals";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const file = (id: number) => `https://web.seattle.gov/SDCI/ShapingSeattle/File/Get/${id}`;

type Props = { design: DesignProposal; address: string };

export function Rendering({ id, address, compact }: { id: number; address: string; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={`bg-muted text-muted-foreground flex items-center justify-center overflow-hidden rounded-md text-xs ${
      compact ? "h-28 max-h-[calc(100cqh-162px)]" : "h-48"
    }`}>
      {failed ? "Rendering unavailable" : (
        <Image
          unoptimized
          loading="eager"
          width={400}
          height={300}
          src={file(id)}
          alt={`Proposed building at ${address}`}
          referrerPolicy="no-referrer"
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

export function DesignPreview({ design, address, compact }: Props & { compact?: boolean }) {
  const { image, packet, megabytes } = design;
  const target = packet ?? image;
  if (!target) return null;
  return (
    <div className="mt-1.5 flex flex-col gap-1.5">
      {image && <Rendering key={image} id={image} address={address} compact={compact} />}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">SDCI</span>
        <a
          className="text-primary inline-flex items-center gap-1 font-medium hover:underline"
          href={file(target)}
          target="_blank"
          rel="noreferrer"
        >
          {packet ? `Proposal PDF${megabytes ? ` (${megabytes} MB)` : ""}` : "Full rendering"}
          <ExternalLink className="size-3" />
        </a>
      </div>
    </div>
  );
}

export function DesignButton({ design, address }: Props) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="link" size="sm" className="h-8 gap-1 px-0" aria-label={`View design proposal for ${address}`}>
          <ImageIcon /> {design.image ? "Design" : "Proposal"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] gap-0" aria-label={`Design proposal for ${address}`}>
        <div className="font-semibold">{address}</div>
        <div className="text-muted-foreground text-xs">Proposed design · May differ from the final building</div>
        <DesignPreview design={design} address={address} />
      </PopoverContent>
    </Popover>
  );
}
