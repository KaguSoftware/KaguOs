import { describe, expect, it } from "vitest";
import {
  mentionedIds,
  mentionPattern,
  tokenize,
} from "@/components/messages/rich-tokens";

const links = (line: string) =>
  tokenize(line, null)
    .filter((t) => t.type === "link")
    .map((t) => t.href);

describe("links", () => {
  it("links app paths only when they stand alone", () => {
    expect(links("see /work/projects/1, then /finance.")).toEqual([
      "/work/projects/1",
      "/finance",
    ]);
    expect(links("(/urgent)")).toEqual(["/urgent"]);
    for (const s of ["/workshop", "/work.html", "kaguos.com/work", "src/app/work"])
      expect(links(s)).toEqual([]);
  });

  it("handles a capitalised www and brackets that belong to the link", () => {
    expect(links("Www.example.com")).toEqual(["https://Www.example.com"]);
    expect(links("(https://x.org/Mercury_(planet)).")).toEqual([
      "https://x.org/Mercury_(planet)",
    ]);
    expect(links("(https://x.org/a)")).toEqual(["https://x.org/a"]);
  });

  it("loses no text", () => {
    const line = "hi @Kemal: https://a.co/@kemal, info@kemal.com /work!";
    const tokens = tokenize(line, mentionPattern(["Kemal"]));
    expect(tokens.map((t) => t.text).join("")).toBe(line);
    expect(tokens.filter((t) => t.type === "mention")).toHaveLength(1);
  });
});

describe("mentionedIds", () => {
  const people = [
    { id: "k", name: "Kemal Kaya" },
    { id: "i", name: "Işı Demir" },
    { id: "a1", name: "علی رضایی" },
    { id: "s1", name: "Sara A" },
    { id: "s2", name: "Sara B" },
  ];

  it("reads names from the text, whatever the alphabet", () => {
    expect(mentionedIds("@kemal @Işı, @علی ok?", people, [])).toEqual([
      "k",
      "i",
      "a1",
    ]);
    expect(mentionedIds("@Kemalcan info@kemal.com", people, [])).toEqual([]);
  });

  it("uses the pick to tell two people apart, and ignores a deleted pick", () => {
    expect(mentionedIds("@Sara hi", people, ["s2"])).toEqual(["s2"]);
    expect(mentionedIds("@Sara hi", people, [])).toEqual(["s1", "s2"]);
    expect(mentionedIds("hi", people, ["k"])).toEqual([]);
  });
});
