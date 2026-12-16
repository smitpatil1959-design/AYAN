# AYAN TrueCost 360° — Phase 04

TrueCost lives at `/app/compare`. The existing landing page, authentication, Garage, UniversalFit compatibility and ChargeReady routes remain in place. No routing, SafeRoute or JourneyProof is implemented.

## Activation

Apply `supabase/migrations/20261119073006_phase04_truecost.sql` once, after the four existing Phase 01–03 migrations. This creates `charging_tariffs` and `charging_comparisons` with indexes, explicit grants and RLS. It does not seed tariffs or change existing user vehicles, favorites or stations. The Supabase CLI could not generate the migration because it attempted to write its telemetry file outside the permitted workspace; the migration was created locally using the current UTC timestamp and tested with PGlite against the actual preceding migrations. Hosted activation is not verified: the management connector denied permission and native Chrome was minimized.

OCM imports have no structured tariff feed in AYAN. Importing locations does not create prices. Until documented tariffs are entered, comparison cards show missing prices and withhold recommendations. A tariff record must be tied to an existing, active connector; it cannot be supplied as part of a calculate or save request.

## Sourced tariff entry

An already-authorized `platform_administrator` can POST a tariff to `/api/truecost/tariffs` with their ordinary AYAN session. Read the operator's actual source and record the applicable connector, complete rates, taxes, applicability period and verification time. No service-role key is required. Decimal rates are strings with up to six fractional digits; `null` means unknown and `"0"` means a documented free component. Currency is one of INR, USD, EUR, GBP, AED, JPY or KWD; unsupported currencies are rejected explicitly.

Payload shape (replace every placeholder using real source evidence; no prices are provided here):

```json
{
  "connector_id": "<existing connector UUID>",
  "currency": "INR",
  "energy_per_kwh": null,
  "session_fee": null,
  "charging_per_minute": null,
  "parking_per_minute": null,
  "billing_step_minutes": 1,
  "tax_percent": null,
  "tax_mode": "unknown",
  "tax_scope": "all_charges",
  "terms_complete": false,
  "restrictions": "<documented conditions, or empty only for an unconditional tariff>",
  "source_url": "https://<operator tariff evidence>",
  "publisher": "<source publisher>",
  "verified_at": "<ISO UTC verification timestamp>",
  "valid_from": "<ISO UTC start timestamp>",
  "valid_until": "<ISO UTC end timestamp>"
}
```

The billing step shown above is a schema illustration, not an assertion about an operator. Enter the documented step. `terms_complete` is an administrator's attestation that these fields represent all charges and the same tax treatment applies to all of them. If a tariff has time-of-day bands, membership conditions, variable taxes, idle penalties, minimum charges or other unsupported rules, describe them in `restrictions` and keep it ineligible for a fair total. The calculator never parses arbitrary tariff prose into guessed prices.

Tariff terms are append-only for authenticated roles. Retire an old tariff using `DELETE /api/truecost/tariffs/:id`, which sets `retired_at`, then publish the replacement. If two non-retired tariffs overlap for a connector, the calculator reports ambiguity rather than choosing one. Existing saved snapshots retain their original source documents even after retirement. Administrator mutations are API-only in this phase; no operator/admin portal is added.

## Calculation contract

`POST /api/truecost/calculate` accepts an optional owned `vehicle_id` (otherwise the active, then default Garage EV), 2–5 distinct `{station_id, connector_id}` pairs and integer battery percentages with target greater than current. Optional modelling inputs are `efficiency_pct` (50–100, default 90), `average_power_pct` (10–100, default 80) and `extra_parking_minutes` (0–1440, default 0). Defaults are exposed as editable assumptions, not manufacturer specifications.

- Battery energy = usable battery capacity × (target − current) / 100. Nominal capacity is never silently substituted. Out-of-year catalog capacity is not inherited.
- Billed energy = battery energy / charging efficiency.
- Duration = billed energy / (lower vehicle/charger power limit × average-power factor) × 60 minutes. The existing UniversalFit engine supplies compatibility and effective constraints. Unknown vehicle/equipment limits prevent a duration. Incompatible and swap equipment get no total.
- Time fees round the exact rational duration up to each tariff's billing step. Parking includes charging plus the explicitly entered extra parking. Intermediate quantities are not rounded before billing; this avoids a tiny energy-rounding error triggering a whole extra billing block.
- Energy, session, charging-time and parking charges are summed with BigInt rational arithmetic. Exclusive tax is added; inclusive tax is broken out without adding it twice. Currency output rounds half-up at the final minor unit (JPY 0, KWD 3, others 2). Displayed components round independently, so their sum may differ from the rounded total by a minor unit.
- Physical source numbers are normalized to six fractional digits. The actual cost arithmetic uses no floating-point prices. Display-only chart widths and formatted approximate minutes use JavaScript numbers.

The lowest estimated total is recommended only when **all selected stations** have a complete, unambiguous, unconditional, currently valid tariff verified within 30 days, a duration estimate, confirmed compatibility and the same currency. Ties are shown. An unknown selected alternative prevents a cheapest claim; it is not silently removed. Mixed currencies are shown separately without exchange rates. Source timestamps, assumptions, compatibility evidence links, unknown fees and tax treatment remain visible.

Duration is a scenario estimate without a manufacturer charging curve. It cannot account for changing taper, temperature, state of health, queues or live equipment condition. Comparisons are not invoices, reservations or availability guarantees. Saved private snapshots are informational documents, not trusted financial records.

## APIs and security

All `/api/truecost/*` endpoints sit after the existing verified Supabase authentication middleware, CORS, body limits, security headers and API rate limiter. Caller JWTs remain attached to database queries; no RLS bypass is introduced.

| Method | Path | Behavior |
|---|---|---|
| POST | `/calculate` | Calculate from owned vehicle and server-read station/tariff records |
| GET | `/tariffs/:connectorId` | Read tariff documents for a connector |
| POST | `/tariffs` | Administrator-only sourced tariff creation |
| DELETE | `/tariffs/:id` | Administrator-only retirement, preserving history |
| GET | `/comparisons?offset=0` | Private saved list, 20 rows per page |
| POST | `/comparisons` | `{name,input}`; server recalculates and saves a snapshot |
| GET | `/comparisons/:id` | Private saved input and snapshot |
| POST | `/comparisons/:id/recalculate` | Recompute using current sources and original owned vehicle |
| DELETE | `/comparisons/:id` | Delete the caller's own saved comparison |

Owner filters and database RLS prevent foreign reads/updates/deletes and foreign-vehicle inserts. Request schemas reject forged totals, owners, snapshots and arbitrary tariff overrides. Each connector must belong to the selected station. Removed vehicles or retired/removed connectors cause recalculation to fail safely without replacing the historical snapshot. Up to 250 tariff records are scanned for selected equipment; overflow fails closed instead of making a recommendation from a truncated set. Malformed stored tariff documents cause an incomplete-price state.

The UI includes station search/pagination, connector choices, automatic active EV, two battery sliders, assumption controls, component breakdowns, per-currency cost charts, explicit unknown states, named saves, history pagination, snapshot viewing, recalculation and confirmed deletion. Each result also exposes the station record available at calculation time: location, operator, access and hours, listed equipment, connector power/status, payment requirements, source notes and source links. Fields the source does not publish remain explicitly unknown; AYAN does not infer tariffs or live status from unrelated listings. Older saved snapshots created before this station detail was captured need recalculation to include it. Editing current inputs immediately hides a stale calculation. Responsive cards, keyboard focus indicators and reduced-motion support use the existing AYAN light palette and typography.

## Validation

Engineering and browser fixtures live only under `tests/` and are explicitly synthetic. They are never seeded into a hosted database or served as production fallback data. See `PHASE04-REPORT.md` for final executed results and hosted limitations.
