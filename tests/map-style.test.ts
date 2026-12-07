import { test } from "node:test";
import assert from "node:assert/strict";
import { featureFilter } from "@maplibre/maplibre-gl-style-spec";
import type { StyleSpecification } from "maplibre-gl";
import { prepareMapStyle } from "../src/lib/mapStyle";

test("Road shields exclude missing/non-numeric lengths without expression warnings", () => {
  const input: StyleSpecification = {
    version: 8,
    sources: {},
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    layers: [
      {
        id: "highway-shield-non-us",
        type: "symbol",
        source: "roads",
        filter: [
          "all",
          ["<=", ["get", "ref_length"], 6],
          ["==", ["geometry-type"], "LineString"],
        ],
      },
    ],
  };
  const original = JSON.stringify(input),
    style = prepareMapStyle(undefined, input);
  assert.equal(
    JSON.stringify(input),
    original,
    "Style input must not be mutated",
  );
  const layer = style.layers[0];
  assert.ok("filter" in layer);
  const compiled = featureFilter(layer.filter, "filter"),
    warnings: unknown[] = [];
  const warn = console.warn;
  console.warn = (...args) => {
    warnings.push(args);
  };
  try {
    for (const [value, expected] of [
      [null, false],
      [undefined, false],
      ["2", false],
      [2, true],
      [6, true],
      [7, false],
    ] as const) {
      assert.equal(
        compiled.filter(
          { zoom: 10 },
          {
            type: 2,
            properties: value === undefined ? {} : { ref_length: value },
          },
        ),
        expected,
        String(value),
      );
    }
    assert.equal(warnings.length, 0);
  } finally {
    console.warn = warn;
  }
});

test("OpenFreeMap symbol defaults use its available Noto font while custom styles keep their defaults", () => {
  const style: StyleSpecification = {
    version: 8,
    sources: {},
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    layers: [
      {
        id: "labels",
        type: "symbol",
        source: "labels",
        layout: { "text-field": "{name}" },
      },
      {
        id: "bold-labels",
        type: "symbol",
        source: "labels",
        layout: { "text-font": ["Noto Sans Bold"] },
      },
    ],
  };
  const fixed = prepareMapStyle(undefined, style);
  assert.deepEqual(
    fixed.layers[0].type === "symbol" && fixed.layers[0].layout?.["text-font"],
    ["Noto Sans Regular"],
  );
  assert.deepEqual(
    fixed.layers[1].type === "symbol" && fixed.layers[1].layout?.["text-font"],
    ["Noto Sans Bold"],
  );
  const custom = prepareMapStyle(undefined, {
    ...style,
    glyphs: "https://example.invalid/fonts/{fontstack}/{range}.pbf",
  });
  assert.equal(
    custom.layers[0].type === "symbol" &&
      custom.layers[0].layout?.["text-font"],
    undefined,
  );
});
