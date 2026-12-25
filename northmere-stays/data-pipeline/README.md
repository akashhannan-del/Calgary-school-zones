# Estimator data and methodology

This folder builds `../market-data.js`, which holds every number the website's earnings estimator uses. Re-run `./refresh.sh` monthly.

## Sources

| What | Source | Period | Used for |
|---|---|---|---|
| Airbnb performance | AirROI public market pages for Calgary, Airdrie, Banff, Bragg Creek, Canmore, Chestermere, Cochrane, Dead Man's Flats, Harvie Heights, Okotoks | 12 months to Oct 2026 | Nightly rate and occupancy by bedrooms; monthly seasonality; percentile spread; year-over-year revenue and supply trend |
| Managed vs owner-run homes | AirROI management-company pages for Calgary and Canmore/Bow Valley (AirROI labels the latter "Bragg Creek") | Dec 2025–Nov 2026 | Self-managed, Northmere and Guest Favourite tiers |
| Licensed short-term rentals | City of Calgary Open Data `gzkz-5k9a` (3,915 licences, with property type and location) | Nov 2026 | Competition by community and zone; property-type mix per zone; weighting of zone indices |
| Community boundaries | City of Calgary Open Data `surr-xmvs` and `g2n2-qnvh` (quadrants) | current | Mapping each community to a zone (quadrant, plus the City's growth status: centre city / inner city / established / developing) |
| Neighbourhood nightly rates | Airbtics public Calgary page: Beltline, Eau Claire, East Village, Inglewood, Bridgeland | Sep 2025–Aug 2026 | Downtown and inner-city premiums |
| Rents by home type | AM PM Properties analysis of RentFaster listings, Edition 5 (`inputs/rents_2026-12.json`) | Dec 2026 | Long-term rent |
| Asking-rent trend | liv.rent Calgary report, unfurnished 1/2/3-bed by quadrant | Dec 2026 | Year-over-year trend; Centre City premium; suburban nightly-rate levels |
| Rental market | CMHC Rental Market Survey: vacancy and rents for Calgary, Airdrie, Chestermere, Cochrane, Okotoks and Canmore; history from 2019 | Oct 2026 (history to Oct 2025) | Vacancy allowance; town rent levels; market-conditions panel |
| Value of an owner's time | PriceLabs Global Host Report 2025 (8.3 hours a week for hosts with 1-4 listings, used as a check); Alberta Labour Market Notes ($38.58 an hour) | 2025; Nov 2026 | Opportunity cost of self-managing |
| Owner costs | Northmere P&L sheet (utilities, supplies, fee structure) | — | Net-to-owner comparison (`../config.js`) |

## Short-term (Airbnb) model

For each month of the year:

```
nightly rate = market rate for bedrooms × zone index × property type × condition × bathrooms × month factor × scenario
occupancy    = (market occupancy for bedrooms + zone points + type points) × month factor × scenario      (capped at 92%)
revenue      = nightly rate × occupancy × days in month
```

1. **Market and bedrooms.** These are AirROI's average nightly rate and occupancy for each bedroom count in each market. Where a market has fewer than 15 listings of a size, that size is scaled from the closest comparable market (Calgary for prairie towns, Canmore for the Bow Valley). The site tells the visitor when this happens.
2. **Calgary zones.** There are 9 zones: Centre City, Inner City, and established/newer communities in the NW, SW and SE, plus the NE.
   - **Downtown and inner city:** premiums come from observed neighbourhood nightly rates, with the bedroom-mix effect removed, since the core is mostly 1–2-bed condos. The results are Centre ×1.27 and Inner ×1.04.
   - **Suburban zones:** set by local price level (liv.rent quadrant rents, with an elasticity of 0.6), then scaled so the licence-weighted citywide average equals exactly 1.0.
   - **Effect:** zones redistribute Calgary's real average; they never inflate it.
   - **Occupancy:** Centre gets +3 points and Inner +2. Suburbs get −0.9 points, solved the same way.
3. **Property type.** The base is an apartment = 1.00:
   - Detached house 1.08
   - Duplex 1.03
   - Townhouse 1.00
   - Laneway 0.97
   - Legal suite 0.83
   - Cabin 1.12

   Each factor is divided by the market's own type mix (from the licence data in Calgary, from AirROI elsewhere), so the market average is preserved.
4. **Condition.** This uses the newer of year built and last renovated:
   - 3 years or less: ×1.08
   - Up to 10 years: ×1.04
   - Up to 20 years: ×1.00
   - Up to 35 years: ×0.95
   - Older: ×0.90
5. **Seasonality.** Each market's actual month-by-month nightly rate and occupancy for the last 12 months, relative to its average.
6. **Performance tiers.** Set from how owner-run and professionally managed homes actually compare (`inputs/management_lead.json`, AirROI, Dec 2025–Nov 2026). Relative to the typical (median) listing:

   | Tier | Calgary & commuter towns | Bow Valley, Bragg Creek |
   |---|---|---|
   | Self-managed (owner-run median) | 0.95 | 0.84 |
   | With Northmere (managed median) | 1.24 | 1.03 |
   | Guest Favourite level (top quarter of managed homes) | 1.44 | 1.20 |

   - **Lead used:** 30% in the city, 23% in the Bow Valley. Measured against similar owner-run homes *nearby*, the lead is +35% revenue / +34% nights (261 homes) and +23% / +25% (407 homes). AirROI's citywide +96% for Calgary is not used, because managers cluster downtown and the zones already account for location. The city figure is trimmed from 35% to 30% because AirROI's revenue includes cleaning fees, which managers there set higher.
   - **Why the Bow Valley tiers sit lower:** most homes there are already managed, so the typical listing already contains most of the lead. The self-managed position is solved from the published distributions of both groups.
   - **Check:** the Bow Valley top tier (1.20) matches AirROI's published 2-bed top quarter over median ($140K / $118K = 1.19).
   - **These are market results, not Northmere's own,** and managers choose which homes they take on, so part of the lead reflects the homes. Replace with Northmere's payout history when available.
7. **What revenue covers.** Booking revenue excludes guest-paid cleaning fees, which pass through to cleaners. No market growth is projected, even though Calgary revenue per listing rose 13% last year, because supply grew 20%.

## Long-term model

```
rent = median asking rent (home type x bedrooms x quadrant) x 0.975 x condition x bathrooms
```

- **Rents by home type and quadrant:** `inputs/rents_2026-12.json`, December 2026 medians for professionally managed listings on RentFaster, analysed by AM PM Properties. Private Facebook Marketplace medians matched for 3-bed houses, 3-bed townhouses and 2-bed suites.
- **x 0.975:** more than half of the managed listings that sat through November cut their asking rent, usually by about 5%, so signed rents land a little under asking.
- **Centre City:** citywide medians x 1.04 (studio, 1-bed) and x 1.06 (larger), the average of the premiums liv.rent and CMHC show. **Inner-city communities use their own quadrant,** not downtown.
- **Towns:** the citywide type table scaled by each town's CMHC 2-bed rent (October 2026). Bragg Creek and Springbank have no usable rental data and borrow the SW quadrant.
- **Bow Valley:** asking rents and CMHC by bedrooms, with type factors. Few homes are listed, so treat these as approximate.
- **Filled, not measured:** 1- and 2-bed houses, 3+ bed suites and condos, 5+ beds, laneway homes and most duplexes. The code marks them with `~`.
- **Vacancy:** Calgary uses CMHC's 4.3% for homes rented out by individual owners (October 2026), not the 6.6% for purpose-built towers. Towns use CMHC's own rate.
- **Real-rent check:** a 3-bed inner-city SW townhouse renting at $2,450 is estimated at $2,500 (it was $3,010 before this table, when inner-city homes used downtown rents and townhouses were priced like houses). The table was not fitted to it.

## Net to owner

Both sides are compared before mortgage, property tax, condo fees and home insurance, which the owner pays either way. Assumptions live in `../config.js`.

- **Airbnb:**
  - Airbnb host service fee 15% (host-only fee model)
  - Northmere management fee 15% (self-managed: none, and the owner does the work; every other cost is the same)
  - Maintenance reserve 3%
  - Utilities and internet ($190–420/month by size; ×0.75 for condos)
  - Supplies ($70–180)
  - Licence ($52/month in Calgary) and short-term-rental insurance ($40)
- **Long-term:**
  - CMHC local vacancy plus 2% for re-leasing gaps
  - 8% management
  - 2% maintenance
  - Tenant pays utilities

The page also shows **break-even occupancy**: the average occupancy at which Airbnb's net equals the long-term net.

**Owner's time when self-managing.** Calculated for each home and charged in the management row, the way Northmere's fee is:

```
hours = stays per month x 2.75 h + 8.5 h        stays = self-managed nights booked / average stay (6 nights city, 3.5 Bow Valley)
cost  = hours x $38.58                           Alberta average hourly wage, November 2026
```

- **Per stay:** messages 1 h, check-ins/outs and booking the cleaner 0.75 h, inspecting and restocking 1 h.
- **Per month:** pricing and calendar 4 h, repairs 2.5 h, bookkeeping, reviews, licence and taxes 2 h.
- **Task times are Northmere's estimates, not survey data.** They give about 13-20 hours a month. As a check, hosts with 1-4 listings report 8.3 hours a week in total (PriceLabs 2025), about 18 hours a month if half is for one home. Adjust them in `../config.js`.
- "Net to you" for self-managed includes this cost. The page labels it as the owner's hours and notes that it isn't a bill.

## Accuracy and limits

- **What the figures represent:** realistic market levels for a property type in a zone, built from real 12-month data. They are not an appraisal of one specific home.
- **Variation between homes:** comparable homes in the same zone typically range from about 0.7× to 1.4× the median.
- **Variation between data providers:** AirDNA, Airbtics and AirROI differ by 20% or more on occupancy, because they count listings differently. This model uses AirROI consistently.
- **Weakest parts:**
  - Suburban zone differences, which are inferred from rent levels, not measured.
  - Property-type factors for Airbnb.
  - 4+ bedroom long-term rents.
  - Towns with few listings (Chestermere, Okotoks, Bragg Creek, Banff).

### Upgrade path to address-level accuracy

AirROI's paid API (`api.airroi.com`, about $0.05–$0.50 per call) offers three upgrades:

1. **One-time calibration** (about $15–25): `POST /listings/search/polygon` for each Calgary community returns every listing's revenue, nightly rate, occupancy, bedrooms and property type. That replaces the inferred suburban indices and the type factors with measured ones.
2. **Live comparables:** `GET /calculator/estimate` returns the 50 closest comparable listings for an exact address, with 25th/50th/75th/90th percentiles. This needs a small server-side function to keep the API key private.
3. **Your own payouts:** Northmere's actual results by property are the best calibration of the mid-market and best-case scenarios.

## Files

- `refresh.sh`: downloads everything and rebuilds.
- `parse_airroi.py`, `extract_text.py`: turn AirROI pages into `inputs/airroi_markets.json`.
- `parse_management.py`: turns AirROI's management-company pages into `inputs/management_lead.json`.
- `join_licences.py`: joins the City's licences to communities (needs `pip install shapely`).
- `build_market_data.py`: the model calibration; writes `../market-data.js`.
- `inputs/`: processed source data, committed so the build is reproducible.
- `inputs/rents_2026-12.json`: updated by hand each month from the AM PM report, and each December from CMHC.
- **AirROI town pages:** since December 2026 AirROI redirects Airdrie, Okotoks and Chestermere to Calgary, and Canmore, Banff and Bragg Creek to one Bow Valley page. `refresh.sh` and `parse_airroi.py` detect this and keep the October 2026 town data instead of overwriting it with regional numbers.
- `raw/`: downloads, git-ignored.
- CMHC (`inputs/cmhc.json`): pulled from the CMHC Housing Market Information Portal (Calgary CMA, geography 0140), with tables by zone, bedroom type and structure type. Update it each January when the October survey is released.
