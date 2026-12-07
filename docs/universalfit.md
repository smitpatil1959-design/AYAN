# AYAN UniversalFit — Phase 02

UniversalFit adds a private EV Garage and a reusable, deterministic charging-capability evaluator to the existing React/Vite/Hono/Supabase application. It does not search for charging stations, predict trip feasibility, take payments, or integrate charging networks.

## Architecture and routes

`src/features/garage/` contains the Garage overview, guided add flow, detail/edit screens, shared active-vehicle selector, manual capability explainer, API/query hooks and scoped light-surface styles. The existing dark workspace shell and original landing design are preserved. The installed project uses custom CSS rather than Tailwind; it was retained rather than replaced.

| Frontend route              | Purpose                                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| `/app/garage`               | Private, paginated Garage and empty state                                                           |
| `/app/garage/new`           | Category → manufacturer → model → variant → reviewed specifications → save; private custom fallback |
| `/app/garage/:id`           | Own vehicle details, personal overrides, edit, default/active selection, confirmed deletion         |
| `/app/garage/compatibility` | Explicitly manual equipment capability check                                                        |

All routes reuse Phase 01 authentication and the central API client. Garage and detail query keys include authenticated identity; the existing auth provider clears private caches at identity changes. Mutations invalidate Garage and vehicle queries. `useActiveVehicle()` is the integration hook for future modules. Active/default selections are stored in PostgreSQL and reconciled with authorized records, not localStorage.

`shared/ev/contracts.ts` defines Zod contracts; `shared/ev/compatibility.ts` contains the pure evaluator; `shared/ev/knowledge.ts` is the interface-recognition vocabulary and reason dictionary. `worker/routes/ev.ts` integrates the existing token-verifying middleware, rate limiter, error responses, and database client. There is one backend.

## Database relationships and deployment

Apply the additive migration **after** Phase 01: `supabase/migrations/20261118141556_phase02_universalfit.sql`. It does not replace any existing profile, preferences, authentication, or role table. Do not rerun a migration that has already committed.

| Table                               | Relationship / purpose                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `ev_categories`                     | Extensible category identifiers, labels, families                                                         |
| `ev_manufacturers`                  | Manufacturer + market, publication state                                                                  |
| `ev_models`                         | Manufacturer → category/model                                                                             |
| `ev_variants`                       | Model → variant/year applicability, reviewed battery/range specs and source                               |
| `ev_data_sources`                   | Publisher, URL/document reference, review timestamp, applicability                                        |
| `ev_charging_capabilities`          | Variant → one explicit charging path → reviewed source                                                    |
| `ev_interface_relationships`        | Future reviewed interface relationships; initially empty and never automatically inferred                 |
| `user_vehicles`                     | Private owner, nullable catalog reference, identity copy, nickname/year/notes and user-supplied overrides |
| `user_custom_charging_capabilities` | Private user vehicle → explicitly user-supplied charging paths                                            |
| `ev_garage_settings`                | One row per owner, default and active vehicle references                                                  |

Composite ownership foreign keys prevent setting default/active to another user's vehicle. A default is a single UUID in a single owner row; changing it is one atomic PostgreSQL update. API responses derive `is_default` and `is_active` flags rather than maintaining potentially conflicting boolean flags on many rows. Deleting a selected EV clears its selections and cascades only its custom capabilities. Global catalog records are not deleted by private Garage operations.

Catalog references use restrictive deletion. Retire published data rather than deleting data that users depend on. Personal specifications never write back into the catalog. Identical models may be saved more than once because a person can own multiple physical vehicles of the same variant; nicknames distinguish them.

## Provenance and catalog review

| State         | Meaning and behavior                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Verified      | An authorized reviewer published a source-bound, market/year-specific catalog record. This is a human review assertion, not an automatic manufacturer endorsement. |
| User supplied | Private entries and overrides; never automatically published or promoted to verified.                                                                              |
| Estimated     | Recognized by the engine, treated as insufficient for a verified safety conclusion. No range or charging estimates are generated in this phase.                    |
| Unknown       | Null or unavailable facts. Nominal capacity is never copied into usable capacity, and category/model names never imply charging capabilities.                      |

The public production vehicle catalog starts empty. No scraped, fabricated or unsourced vehicle specifications are inserted. Category labels are vocabulary, not specifications. All numerical vehicle fixtures are confined to tests and explicitly synthetic.

Before publishing a real record, an authorized administrator must review the manufacturer's official documentation, identify market/year/variant applicability, distinguish nominal/usable battery capacity, preserve published range cycle, transcribe exact interfaces/protocols and operating limits, record approved-equipment restrictions, and leave absent values null. A source's URL existing does not establish that its content has been reviewed. The application does not scrape or automatically verify documents.

Minimal management mechanism:

1. A trusted database administrator assigns `platform_administrator` through the existing protected role system. No browser user can self-promote.
2. An authenticated administrator calls `POST /api/ev/admin/catalog` with the validated `catalogPublish` contract. One invoker-rights RPC publishes the source, manufacturer/model relationships, variant, and charging paths transactionally. No service-role key is required.
3. Publish a new reviewed variant record for a specification revision. Retire an old variant with `PATCH /api/ev/admin/catalog/variants/:id` and `{ "published": false }`. Public reads exclude unpublished records and unpublished parent chains.

Do not publish test fixtures or placeholder manufacturer names. There is no public catalog-submission/moderation workflow in this phase.

## Connector and interface knowledge model

Recognition includes Type 1, Type 2, CCS1, CCS2, CHAdeMO, GB/T AC/DC, Bharat AC-001/DC-001, LEV AC/DC, LECCS, OEM equipment, portable equipment, and swapping. These are not all vehicle inlets. `interface_kind` distinguishes `vehicle_inlet`, `outlet`, `portable_equipment`, and `swap_ecosystem`.

Broad equipment/standard labels such as `bharat_ac001`, `lev_ac`, `leccs`, `portable`, `oem`, and `swap` do not establish a physical connection. Provide a documented exact interface identifier where appropriate. Recognizing a name does not establish connector, protocol, electrical, or adapter compatibility. The engine currently permits no inferred adapter or cross-interface relationship, including inference from a combined connector to its AC subinterface. Separate documented charging paths must be represented separately.

Each capability has one mode (`AC`, `DC`, `PORTABLE`, `REMOVABLE`, `SWAP`), interface identity/type, protocol alternatives, voltage/current operating bounds, maximum power, AC phase/frequency, power/current control, equipment/access prerequisites, manufacturer restriction state, ecosystem, provenance, and references. An empty protocol/equipment list means explicitly documented as none; null means unknown. For portable charging, describe the actual input-side supply interface and the approved portable charging equipment; do not equate a domestic outlet with an EV inlet.

The compatibility relationship table is an extension boundary, not an executable catalog of adapter advice. Adding a new international standard requires a reviewed identifier/meaning, sources, explicit capability fields, unit tests, and (if inference is proposed) a separately reviewed engine rule. No relationships are seeded in production.

## Compatibility rules and reason codes

`evaluatePair(vehicle, equipment)` checks in this order:

1. Charging method.
2. Exact physical interface and interface kind, with no assumed adapter.
3. Documented protocol requirements/support.
4. Operating voltage/current intersection, AC phase/frequency, maximum input/output power and documented power/current control. A higher equipment rating alone is not an incompatibility. Partially overlapping non-DC voltage ranges require further confirmation.
5. Manufacturer-approved equipment, equipment-side prerequisites/access and authorized swapping ecosystem.
6. Source reliability and missing safety-critical facts.

Exactly three statuses are returned: `COMPATIBLE`, `INCOMPATIBLE`, `INSUFFICIENT_INFORMATION`. A confirmed conflict in reviewed records takes precedence over other missing information. Manual, estimated, unknown or unsourced values never yield a verified compatible result; conflicts from unverified inputs remain visible but do not masquerade as verified incompatibilities. Removability alone never establishes a public charging connection.

`evaluateCompatibility(vehiclePaths, equipment)` evaluates all explicit vehicle paths. One compatible path suffices; it returns incompatible only when every path is reliably incompatible. Any unresolved possible path keeps the aggregate at insufficient information.

| Codes                                                                                | Meaning                                                                             |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `METHOD_MATCH`, `METHOD_MISMATCH`                                                    | Mode comparison                                                                     |
| `INTERFACE_MATCH`, `INTERFACE_MISMATCH`                                              | Explicit physical identifiers and connection types                                  |
| `PROTOCOL_MATCH`, `PROTOCOL_MISMATCH`                                                | Documented protocol alternatives                                                    |
| `VOLTAGE_MATCH`, `VOLTAGE_MISMATCH`, `CURRENT_MISMATCH`                              | Electrical operating constraints                                                    |
| `PHASE_MISMATCH`, `FREQUENCY_MISMATCH`                                               | AC requirements                                                                     |
| `APPROVED_EQUIPMENT_MISSING`, `EQUIPMENT_ACCESS_MISSING`, `MANUFACTURER_RESTRICTION` | Equipment/access/manufacturer restrictions                                          |
| `REQUIREMENTS_MATCH`                                                                 | Explicit required-equipment list satisfied                                          |
| `SWAP_MATCH`, `ECOSYSTEM_MISMATCH`                                                   | Authorized swapping ecosystem                                                       |
| `UNVERIFIED_INPUT`, `SAFETY_DATA_MISSING`, `NO_CAPABILITIES`                         | Source/missing-data limitations                                                     |
| `POWER_LIMITED`                                                                      | Upper bound from both maximum power ratings; not delivered power or a time estimate |

Results include explanation, codes, matched and conflicting requirements, missing information, references, effective upper bounds and cautions. The engine is intentionally conservative. It does not evaluate physical condition, cable quality, thermal limits, live network availability, battery health, fault states, or permission to charge. It is not an electrical-safety certification.

## HTTP contracts

All endpoints share Phase 01 `{ data: ... }` and `{ error: { code, message, request_id } }` envelopes. Personal endpoints require a Supabase bearer token verified by the existing backend middleware. The database client retains that same token, preserving RLS. Public catalog reads use only the publishable key and enforce publication policies.

| Method / path under `/api/ev`       | Input / response                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `GET /interfaces`                   | Recognition vocabulary; no inferred interchangeability                                                 |
| `GET /catalog/categories`           | Category records                                                                                       |
| `GET /catalog/manufacturers`        | `q`, `offset`, `limit` (maximum 50)                                                                    |
| `GET /catalog/models`               | Above + `manufacturer_id`, `category_id`                                                               |
| `GET /catalog/variants`             | Above + `model_id`, `category_id`                                                                      |
| `GET /catalog/variants/:id`         | Normalized variant, reviewed capabilities, source                                                      |
| `GET /garage`                       | Own records, defaults/active IDs, `next_offset`; `offset`/`limit` bounded, default 30                  |
| `POST /garage`                      | `vehicleCreate`: catalog reference or private custom identity, personal fields/specs/capabilities → ID |
| `GET /garage/:id`                   | One owned vehicle, including reviewed catalog reference and private overrides                          |
| `PATCH /garage/:id`                 | `personalPatch`: nickname, year, notes, user specs, private capabilities                               |
| `DELETE /garage/:id`                | Remove owned vehicle; frontend confirmation required                                                   |
| `PATCH /garage/:id/default`         | Atomically replace default pointer                                                                     |
| `PATCH /garage/:id/active`          | Persist active pointer                                                                                 |
| `POST /compatibility/evaluate`      | Exactly one of `vehicle_id`, `variant_id`, `vehicle_capabilities`, plus `equipment`                    |
| `POST /admin/catalog`               | Administrator-only reviewed publication contract                                                       |
| `PATCH /admin/catalog/variants/:id` | Administrator-only retirement: `{ "published": false }`                                                |

Private capability and equipment payloads cannot claim verification: the backend rewrites manual provenance and clears review dates. Invalid custom capabilities fail closed rather than silently falling back to trusted catalog paths. A vehicle year outside source applicability downgrades its catalog charging paths to unknown and returns a warning. Source references and model IDs supplied by a user are not authorization.

Search strings are length/character constrained, IDs validated, numeric values bounded, and JSON request bodies limited by the existing parser (8 KiB). Specs and custom charging paths save transactionally. Pagination is stable by name/ID for catalogs and created time/ID for Garage records; active vehicle lookup is independent of loaded pages. API errors expose no raw database details.

## Security and extension guidance

Every added table has RLS. Private owner predicates cover reads and writes; custom-capability ownership is inherited from its parent vehicle. Column grants prevent changing the owner, catalog reference, or global identity through personal edits. RPCs run as the caller, derive owner from `auth.uid()`, and have no anonymous execute grants. Catalog write policies independently query protected `account_roles`; the Hono administrator middleware performs the same server-side authorization. No elevated credential was added.

To add a category, an authorized catalog administrator inserts a new `ev_categories` row with a stable identifier, label and family. The frontend fetches categories instead of hardcoding vehicle classes. Removable/swappable capability is a specification, not a category assumption.

Phase 03 should consume `useActiveVehicle()`/the authorized vehicle detail contract and `evaluateCompatibility()` with properly sourced equipment capabilities. It must not treat manual equipment as verified, infer absent protocol/adapter support, or use a vehicle category as proof of compatibility. Current public evaluation always downgrades equipment to user supplied; a future trusted station adapter must be separately implemented and tested before enabling verified equipment evaluations.

## Validation and limitations

Run `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:browser`. Playwright tests use an isolated Vite instance on port 5174, an isolated dependency cache, a synthetic test-only Auth session and mocked HTTP transport. The system Chrome binary is used when present; `PLAYWRIGHT_CHROME_EXECUTABLE` can override it. No browser fixture is inserted into hosted Supabase. Browser tests exercise actual React screens on desktop and mobile; they are not evidence of hosted persistence.

Database tests apply both migrations to embedded PostgreSQL (PGlite) with minimal Supabase Auth emulation, then use restricted database roles to test real policies, constraints, invoker-rights RPCs, ownership, selection foreign keys, cascade behavior and administrator publication. API tests separately verify authentication, ownership filters, CORS, validation, and provenance normalization with mocked Supabase HTTP responses. Hosted migrations/advisors, real accounts and live Garage persistence must still be verified against the configured project when management access and authenticated test sessions are available.

Reference documentation: [Supabase database functions](https://supabase.com/docs/guides/database/functions), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [CharIN technology resources](https://www.charin.global/). These inform the architecture and review process; no manufacturer's vehicle specification is derived from these general references.
