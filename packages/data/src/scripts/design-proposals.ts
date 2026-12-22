/**
 * Refresh the citywide index with pnpm --filter @sbt/data refresh:designs.
 * Keep SDCI's HTML and PDFs out of the app. Only images requested by the user load at runtime.
 */
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { readDesignRecord, type DesignRecord } from "../reference/design-proposals";

const run = promisify(execFile);
const base = "https://web.seattle.gov/SDCI/ShapingSeattle/buildings/";

// SDCI returns multiline headers that Node fetch rejects.
async function download(path: string, ...args: string[]) {
  const { stdout } = await run("curl", ["-fsS", "--max-time", "20", "--retry", "2", ...args, base + path]);
  return stdout;
}

const response = JSON.parse(await download("MapDots?filter=DR", "-H", "Content-Type: application/json", "-d", ""));
if (!response.Success || !response.Results?.length) throw new Error("No design review projects returned");
const keys = response.Results.map((pin: { UniqueKey: string }) => pin.UniqueKey);
const records: DesignRecord[] = [];
for (const key of [...new Set<string>(keys)].sort()) {
  const html = await download("Details?modal=true&id=" + encodeURIComponent(key));
  const record = readDesignRecord(html);
  if (record) records.push(record);
  await setTimeout(150);
}

if (!records.some((r) => r.image && r.packet)) throw new Error("No proposal images and packets found");
// Several pins can lead to the same project page.
const lines = [...new Set(records.map((r) => "  " + JSON.stringify(r)))];
await writeFile(new URL("../../data/design-proposals.json", import.meta.url), "[\n" + lines.join(",\n") + "\n]\n");
console.log(`Saved ${lines.length} records from ${keys.length} Shaping Seattle pins.`);
