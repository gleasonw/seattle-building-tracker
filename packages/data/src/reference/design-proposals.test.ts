import { expect, test } from "vitest";
import { indexDesigns, readDesignRecord } from "./design-proposals";

const image = '<img class="project-image" id="imgMain" src="/SDCI/ShapingSeattle/File/Get/7804321" />';
const packet = '<a href="/SDCI/ShapingSeattle/File/Get/7790277" target="_blank">View Design Proposal</a> (44 MB)';
const link = (id: string) => `<a href="https://services.seattle.gov/Portal/Customize/LinkToRecord.aspx?altId=${id}">${id}</a>`;
const page = (cover: string, pdf: string) => `
  ${cover}
  <p class="project-proposal">${pdf}</p>
  ${link("3037792-LU")} ${link("6906292-PH")} ${link("6826950-CN")} ${link("6826950-CN")}
  <a href="/SDCI/ShapingSeattle/File/Get/111">Earlier proposal</a>
  Other permit mentioned in the description: 6949207-CN`;

test("only the featured proposal and explicitly linked building records are associated", () => {
  expect(readDesignRecord(page(image, packet))).toEqual({
    permits: ["6826950-CN", "6906292-PH"], image: 7804321, packet: 7790277, megabytes: 44,
  });
});

test("a missing image or packet never borrows an unrelated attachment", () => {
  expect(readDesignRecord(page("", packet))).toMatchObject({ image: null, packet: 7790277 });
  expect(readDesignRecord(page(image, ""))).toMatchObject({ image: 7804321, packet: null, megabytes: null });
  expect(readDesignRecord(page("", ""))).toBeNull();
  expect(() => readDesignRecord("<h1>Service unavailable</h1>")).toThrow();
});

test("conflicting design matches stay excluded even if the same record appears again", () => {
  const original = readDesignRecord(page(image, packet))!;
  const different = { ...original, permits: ["6906292-PH"], image: 123 };
  const index = indexDesigns([original, different, original]);
  expect(index.get("6906292-PH")).toBeNull();
  expect(index.get("6826950-CN")?.image).toBe(7804321);
  expect(index.has("6949207-CN")).toBe(false);
});
