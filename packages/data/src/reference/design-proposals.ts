/** The project cover and packet published on SDCI's Shaping Seattle map. */
export type DesignProposal = {
  image: number | null;
  packet: number | null;
  megabytes: number | null;
};

export type DesignRecord = DesignProposal & { permits: string[] };

export function readDesignRecord(html: string): DesignRecord | null {
  // Only take the featured files. The rest of the page lists older proposals and unrelated documents.
  const proposal = html.match(/<p class="project-proposal">([\s\S]*?)<\/p>/i)?.[1];
  if (proposal == null) throw new Error("Unrecognized Shaping Seattle project page");
  const image = html.match(/<img [^>]*id="imgMain"[^>]*src="\/SDCI\/ShapingSeattle\/File\/Get\/(\d+)"/i)?.[1];
  const packet = proposal.match(/href="\/SDCI\/ShapingSeattle\/File\/Get\/(\d+)"/i)?.[1];
  if (!image && !packet) return null;

  // The city's own record links associate construction, phased and grading permits with the design.
  // Neither a common address nor proximity is enough to establish a match.
  const links = html.matchAll(/href="https:\/\/services\.seattle\.gov\/Portal\/Customize\/LinkToRecord\.aspx\?altId=(\d{7}-(?:CN|PH|GR))"/gi);
  const permits = [...new Set(Array.from(links, (match) => match[1]!))].sort();
  if (!permits.length) return null;
  return {
    permits,
    image: Number(image) || null,
    packet: Number(packet) || null,
    megabytes: Number(proposal.match(/\(([\d.]+) MB\)/i)?.[1]) || null,
  };
}

export function indexDesigns(records: DesignRecord[]) {
  const index = new Map<string, DesignProposal | null>();
  for (const { permits, ...design } of records) {
    for (const permit of permits) {
      const previous = index.get(permit);
      if (previous === undefined) index.set(permit, design);
      else if (previous?.image !== design.image || previous.packet !== design.packet) index.set(permit, null);
    }
  }
  return index;
}
