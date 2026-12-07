import test from "node:test";
import assert from "node:assert/strict";
import { findReviewedVehicleVersions } from "../src/features/garage/catalogMatches";
import { specsSchema } from "../shared/ev/contracts";
import type { Variant } from "../shared/ev/contracts";

const identity = {
  manufacturer: "TVS",
  model: "iQube",
  category_id: "scooter",
};
const variant: Variant = {
  id: "version-1",
  model_id: "model-1",
  manufacturer: "TVS",
  model: "iQube",
  name: "SYNTHETIC TEST VERSION",
  category_id: "scooter",
  market: "IN",
  year_from: 2025,
  year_to: 2026,
  specs: specsSchema.parse({}),
  verification_status: "verified",
  source_id: "source-1",
  verified_at: "2026-11-18T00:00:00Z",
  sources: {
    id: "source-1",
    publisher: "TEST FIXTURE ONLY",
    reference: "https://example.invalid/fixture",
    verified_at: "2026-11-18T00:00:00Z",
    applicability: "Synthetic test only",
  },
};
function fixture(
  overrides: {
    brands?: { id: string; name: string }[];
    models?: { id: string; name: string }[];
    versions?: Variant[];
  } = {},
) {
  const paths: string[] = [];
  const read = async <T>(path: string): Promise<T> => {
    paths.push(path);
    const resource = new URL(path, "https://example.invalid").pathname;
    return (
      resource.endsWith("manufacturers")
        ? (overrides.brands ?? [{ id: "brand-1", name: "TVS Motor Company" }])
        : resource.endsWith("models")
          ? (overrides.models ?? [{ id: "model-1", name: "TVS iQube" }])
          : (overrides.versions ?? [variant])
    ) as T;
  };
  return { paths, read };
}
test("empty reviewed catalogue returns no options after one request", async () => {
  const f = fixture({ brands: [] });
  assert.deepEqual(await findReviewedVehicleVersions(identity, f.read), []);
  assert.equal(f.paths.length, 1);
});
test("matching brand, model and category supply optional reviewed versions without choosing one", async () => {
  const f = fixture();
  const options = await findReviewedVehicleVersions(identity, f.read);
  assert.deepEqual(options, [variant]);
  assert.equal(f.paths.length, 3);
  assert.match(f.paths[1], /category_id=scooter/);
  assert.match(f.paths[2], /model_id=model-1/);
});
test("similar models, unreviewed data and missing evidence never supply a version", async () => {
  const f = fixture({
    models: [
      { id: "model-1", name: "iQube" },
      { id: "st-model", name: "iQube ST" },
    ],
    versions: [
      { ...variant, id: "st", model: "iQube ST" },
      { ...variant, id: "unreviewed", verification_status: "unreviewed" },
      { ...variant, id: "missing-source", sources: undefined },
      { ...variant, id: "wrong-family", category_id: "truck" },
    ],
  });
  assert.deepEqual(await findReviewedVehicleVersions(identity, f.read), []);
  assert.equal(f.paths.filter((path) => path.includes("/variants?")).length, 1);
  assert.ok(!f.paths.some((path) => path.includes("st-model")));
});
test("charging catalogue matching keeps different manufacturers separate", async () => {
  const f = fixture({
    brands: [{ id: "different-brand", name: "Hero MotoCorp" }],
  });
  assert.deepEqual(
    await findReviewedVehicleVersions(
      {
        manufacturer: "Hero Electric",
        model: "Vida V1",
        category_id: "scooter",
      },
      f.read,
    ),
    [],
  );
  assert.equal(f.paths.length, 1);
});
test("lookup errors propagate so the UI can keep saving a personal vehicle available", async () => {
  await assert.rejects(
    findReviewedVehicleVersions(identity, async () => {
      throw Error("Offline");
    }),
    /Offline/,
  );
});
