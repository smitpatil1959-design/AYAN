# Future migration boundaries

Phase 01 creates only profiles, preferences, and protected role assignments.
Use `npm run db:new -- <name>` for later additive migrations. No future feature tables are created here.

| Later module | Ownership and schema boundary to design later |
| --- | --- |
| EV Garage | Vehicle ownership references profiles.id; vehicle specifications separate from user vehicles |
| Charging stations | Public station catalogue; source provenance and connector data separate from private accounts |
| Compatibility | Versioned connector and vehicle standards; never infer compatibility from vehicle category alone |
| Favorites | Owner user_id and station_id; composite uniqueness and owner RLS |
| Comparisons | Private saved comparisons reference catalogue records and retain source timestamps |
| Saved journeys | Private owner, route and stop records; no public access to precise personal locations |
