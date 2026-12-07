# Request nationwide station data for AYAN

The government reported **52,718 installed stations as of 29 July 2026** in Rajya Sabha Question 2333, answered 7 August 2026. Its annexure contains state/UT totals, not individual locations or availability. This number must not be converted into invented station rows or labelled as today's working/available count.

Official reference: https://www.heavyindustries.gov.in/sites/default/files/2026-08/rsauq_2333.pdf

AYAN currently imports licensed India records from Open Charge Map and integrates VDYUT's own public operator feed. Completing a scan of Open Charge Map means completing that accessible source, not completing India's national registry. Source location records may overlap physically across providers.

## 1. Ask BEE for the national directory API

The Ministry of Power's 2024 charging infrastructure guidelines, section 13, describe third-party developer APIs limited to non-confidential national database information. This describes a route to request access; it does not prove that an unauthenticated production API or free live feed is currently available to AYAN.

Guidelines: https://www.beeindia.gov.in/WriteReadData/L45218/2841453721548450.pdf

The official BEE E-Mobility page lists these contacts, checked 3 December 2026:

- Sameer Pandita, Director, E-Mobility: spandita@beeindia.gov.in
- Rahul Juyal, Sector Expert, E-Mobility: rahul.juyal@beeindia.gov.in

Contact source: https://www.beeindia.gov.in/show_content.php?lang=1&level=2&lid=67&ls_id=345

Copy this request into your own email. It has not been sent.

**Subject: AYAN — request for national EV charging directory API / EV Yatra developer access**

Dear BEE E-Mobility Team,

I am Smit Patil, building AYAN, an India-first EV charging discovery and trip-planning platform. I would like to request developer access to the non-confidential national charging station database described in section 13 of the Ministry of Power's charging infrastructure guidelines.

Could you please share the onboarding process and any available free, academic or startup access? Please provide the documented API or a permitted CSV/JSON export, its coverage date, and permission/attribution terms for displaying the data in AYAN.

For each location, we need a stable station ID, operator identity, station name, coordinates, address, city, district, state, public/restricted access, operating hours, contact details, source URL and last-updated timestamp. Where available, please include EVSE/connector IDs, connector standards, AC/DC type, rated power and current tariffs including taxes/fees and validity dates.

Please distinguish installed stations from operational stations and currently available connectors. If live status is available, please share its authorized API/OCPI endpoint, update timestamps, polling/webhook limits, status definitions, coverage and freshness guarantees. Otherwise, please clarify which operators we should approach directly.

We also need pagination/incremental update documentation, removal/closure notices, rate limits, caching permissions and required attribution. We will keep credentials server-side and show unknown availability when no fresh operator observation exists.

Thank you,
Smit Patil
AYAN — Every Journey, Simplified.

## 2. Request live feeds from each charging operator

National directory access alone does not establish that all networks share live status or prices. Ask each CPO for authorized, read-only OCPI Locations and Tariffs access, stable location/EVSE/connector identifiers, pagination, incremental updates, status timestamps, refresh limits and redistribution terms. Charging session commands and payments are outside this data request.

Keep credentials out of chat, source files and frontend VITE variables. Configure operator credentials only in Worker secrets once a real endpoint and access terms are confirmed. Do not use another app's private API credentials or infer availability from a map listing.

## 3. Acceptance before AYAN calls a network live

Validate real source responses and identities, stable IDs, India coordinates, complete paging, connector-level status, timestamps, tariff tax/fee semantics, retirement/closure handling and source attribution. Confirm coverage and update limits with the provider. Exercise an outage and verify that the UI automatically expires status/prices rather than renewing old observations.

VDYUT's current integration uses a two-minute status window and five-minute tariff window. These apply only to its own connected records; they are not evidence for other operators. Field GPS and production HTTPS still require hosted-device acceptance.
