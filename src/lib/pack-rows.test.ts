import { expect, it } from "vitest";
import { packRows, unpackRows } from "@/lib/pack-rows";

const rows = Array.from({ length: 12 }, (_, i) => ({
  id: `id-${i}`,
  project_id: i % 3 === 0 ? null : `project-${i % 2}`,
  is_demo: false,
  tags: ["same", "list"],
  position: i,
  title: i === 4 ? "$1 off, “quoted”" : `Row ${i}`,
}));

it("gives back the same rows, in order, after a trip as JSON", () => {
  const wire = JSON.parse(JSON.stringify(packRows(rows)));
  expect(unpackRows(wire)).toEqual(rows);
});

it("sends a repeated value once", () => {
  const { columns } = packRows(rows);
  expect(columns.is_demo).toEqual({ all: false });
  expect(columns.project_id).toMatchObject({ of: [null, "project-1", "project-0"] });
});

it("handles no rows and one row", () => {
  expect(unpackRows(packRows([]))).toEqual([]);
  expect(unpackRows(packRows([rows[0]]))).toEqual([rows[0]]);
});
