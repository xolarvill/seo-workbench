# Vertical Detection, On-Page Signals & Local Action Priorities

Use this reference alongside [local-seo-signals](../../seo/references/local-seo-signals.md) and [local-schema-types](../../seo/references/local-schema-types.md) for vertical-specific local website audits.

## 1. Business Type & Vertical Matrix

- **Brick-and-Mortar**: Visible street address, Maps embed/directions, `LocalBusiness` postal address. Full NAP + map checks apply.
- **Service Area Business (SAB)**: No public street address; `areaServed` schema + service-area wording. Skip embedded map checks.
- **Hybrid**: Showroom/office + surrounding service areas.

| Vertical | Website Signals | Priority Schema & Content Notes |
|---|---|---|
| Restaurant | `/menu`, reservations, cuisine | `Restaurant`, `Menu`, `ReserveAction` |
| Healthcare | NPI, doctors, insurance, HIPAA | `MedicalClinic`/`Dentist`/`Hospital`, `Person`, never confirm patient status in review replies |
| Legal | Practice areas, bar credentials | `LegalService` (not deprecated `Attorney`), privilege-safe replies |
| Home Services | Emergency service, `24/7`, estimates | Subtype + `areaServed` + service-specific pages |
| Real Estate | MLS listings, agent bios | `RealEstateAgent` + `RealEstateListing` |
| Automotive | Inventory, VIN, service dept | `AutoDealer` (not `VehicleListing`) + `Car`/`Offer` |

## 2. Multi-Location & Reputation Checks

- **Location pages**: Put store finders under crawlable subdirectories (`/locations/city/`) rather than subdomains; apply the **swap test** (if changing only the city name leaves identical copy, enrich with local staff/projects/reviews/directions). Roll out larger location batches in a small verified pilot before indexing dozens at once.
- **Reviews & AI search citations**: Bing Places feeds ChatGPT/Copilot/Alexa, Apple Business Connect handles iOS discovery, and "best of" listicles strongly shape AI visibility—keep `aggregateRating` reflecting only verified visible third-party/compliant data (never review-gate).

## 3. Prioritized Local Roadmap

- **Quick Wins**: Fix NAP mismatches (`HTML` vs `JSON-LD` vs listing), add specific `LocalBusiness` subtype + `geo` coordinates, use `tel:` click-to-call links, put city + service in `<title>` and `H1`, claim Apple Business Connect & Bing Places.
- **Medium Effort**: Dedicated page per core service, consistent review request cadence (watch 3-week dry spells), hub-and-spoke service↔location links.
- **High Impact**: Differentiated city pages, local PR & "best of" list placements, Chamber/BBB & industry directory citations.
