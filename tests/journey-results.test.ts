import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import {
  JourneyResultsHeader,
  JourneyRouteChoices,
} from "../src/features/saferoute/JourneyResultsHeader";
import {
  duration,
  placeName,
  price,
} from "../src/features/saferoute/journeyPresentation";
import { tripResult } from "./fixtures/saferoute";

test("Results show real driving time separately when charging time and arrival cannot be established", () => {
  const result = tripResult();
  const plan = {
    ...result.routes[0],
    arrival_pct: null,
    elapsed_s: null,
    battery_feasible: false,
    charging_costs: [],
    status: "UNCERTAIN" as const,
  };
  assert.equal(duration(plan.elapsed_s), "Unknown");
  assert.equal(price(plan), "Unknown");
  const html = renderToStaticMarkup(
    createElement(JourneyResultsHeader, {
      result,
      plan,
      count: 0,
      loading: true,
      busy: false,
      snapshot: false,
      onEdit() {},
      onSave() {},
      onChargers() {},
    }),
  );
  assert.match(html, /Needs verification/);
  assert.match(html, /CHECKING CHARGERS/);
  assert.match(html, /DRIVING TIME/);
  assert.match(html, /Charging time not included/);
  assert.match(html, /Review trip plan/);
  assert.equal((html.match(/>Unknown</g) ?? []).length, 0);
  assert.doesNotMatch(html, /undefined|NaN|No charging required/);
});

test("Compact result endpoints preserve full place context and safely escape provider labels", () => {
  const result = tripResult();
  result.input.start.label = "Dhule, Dhule Taluka, Maharashtra, India";
  result.input.destination.label = "<script>TEST</script>, Gujarat, India";
  assert.equal(placeName(result.input.start.label), "Dhule");
  const html = renderToStaticMarkup(
    createElement(JourneyResultsHeader, {
      result,
      plan: result.routes[0],
      count: 10,
      loading: false,
      busy: false,
      snapshot: false,
      onEdit() {},
      onSave() {},
      onChargers() {},
    }),
  );
  assert.match(html, /title="Dhule, Dhule Taluka, Maharashtra, India"/);
  assert.match(html, />Dhule</);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test("Saved results clearly identify a snapshot that must be refreshed before travel", () => {
  const result = tripResult();
  const html = renderToStaticMarkup(
    createElement(JourneyResultsHeader, {
      result,
      plan: result.routes[0],
      count: 4,
      loading: false,
      busy: true,
      snapshot: true,
      onEdit() {},
      onSave() {},
      onChargers() {},
    }),
  );
  assert.match(html, /Saved estimate/);
  assert.match(html, /Replan before travel/);
  assert.match(html, /disabled=""/);
});

test("Route choices use only evaluated alternatives and expose the selected route", () => {
  const result = tripResult();
  result.routes = result.routes.slice(0, 1);
  const html = renderToStaticMarkup(
    createElement(JourneyRouteChoices, { result, selected: 0, onSelect() {} }),
  );
  assert.equal((html.match(/<button/g) ?? []).length, 1);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /Estimated time option/);
  assert.doesNotMatch(html, /Distance option/);
});

test("Missing EV inputs link directly to that vehicle instead of inventing an arrival battery", () => {
  const result = tripResult();
  result.model.usable_kwh = null;
  result.model.consumption = null;
  const plan = { ...result.routes[0], arrival_pct: null };
  const html = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      {},
      createElement(JourneyResultsHeader, {
        result,
        plan,
        count: 1,
        loading: false,
        busy: false,
        snapshot: false,
        onEdit() {},
        onSave() {},
        onChargers() {},
      }),
    ),
  );
  assert.match(html, /Complete EV specs/);
  assert.ok(html.includes(`href="/app/garage/${result.model.vehicle_id}"`));
  assert.doesNotMatch(html, />Unknown</);
});
