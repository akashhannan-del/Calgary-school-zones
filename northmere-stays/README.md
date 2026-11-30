# Northmere Stays — lead-generation website

A static site, with no build step. Open `index.html` or host the folder anywhere (GitHub Pages, Netlify, Vercel, any web host).

| File | What it is |
|---|---|
| `index.html` | Page content and copy |
| `styles.css` | Brand styling (forest green / gold / cream from the logo) |
| `config.js` | **Edit before launch:** lead form endpoint, contact email/phone, offer length |
| `market-data.js` | Every number the earnings estimator uses (nightly rates, occupancy, rents, multipliers) |
| `app.js` | Estimator model and lead-form logic |

## Before going live
1. **Leads:** create a free form at formspree.io (or a Zapier/Make webhook) and paste its URL into `formEndpoint` in `config.js`. Until then, the form opens the visitor's email app addressed to `email`.
2. Set your real `email` and `phone` in `config.js`.

## How the estimate works
The estimator mirrors the Northmere P&L sheet. It splits the year into Peak (May–Sep), Mid (Mar/Apr/Oct) and Off (Nov–Feb), and computes nightly rate × occupancy × days for each season:
- **Conservative:** a typical listing in the area (market median).
- **Mid-market:** a professionally managed listing (+8% rate, +8 pts occupancy).
- **Best case:** top-quartile / Guest Favourite performance (+18% rate, +16 pts occupancy).

Each figure is adjusted for property type, bedrooms, bathrooms, and condition (most recent of year built or renovated). The long-term rent uses the same adjustments.

Data was calibrated in Nov 2026 from AirDNA, Airbtics and AirROI market summaries, and from Rentals.ca, liv.rent, CMHC, Zumper and RentFaster-based reports. To recalibrate, edit `market-data.js` only.
