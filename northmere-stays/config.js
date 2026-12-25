/* =====================================================================
   Northmere Stays — site settings. Edit these before going live.
   ===================================================================== */
window.NM_CONFIG = {
  /* Where sign-up leads are sent.
     "netlify"  → Netlify Forms (free with Netlify hosting, 100 leads/month;
                  see them under Netlify → Forms and get email alerts).
     "https://formsubmit.co/ajax/you@example.com"
                → FormSubmit: free, no account. Each lead is emailed to that
                  address. The first sign-up sends an "Activate form" email;
                  click it once. (Works on GitHub Pages or any host.)
     A URL      → any endpoint that accepts a JSON POST (Formspree, Web3Forms,
                  a Zapier/Make webhook, Google Apps Script, your CRM…).
     ""         → falls back to opening the visitor's email app, addressed
                  to `email` below. */
  formEndpoint: "netlify",

  /* Public contact details shown in the footer. */
  email: "northmerestays@gmail.com",   // public contact email (footer + sign-up section)
  phones: ["(437) 557-0625", "(548) 388-8238"],   // shown as tap-to-call numbers

  /* Staging-fee waiver window, in days from the visitor's first visit. */
  offerDays: 30,

  /* ---------------------------------------------------------------
     Owner cost assumptions used in the "what you actually keep"
     comparison. Defaults follow the Northmere P&L sheet.
     --------------------------------------------------------------- */
  costs: {
    managementFeePct: 0.15,      // Northmere management fee (% of booking revenue)
    platformFeePct: 0.15,        // Airbnb host service fee (host-only fee model)
    strMaintenancePct: 0.03,     // wear-and-tear / repairs reserve, short-term
    // Monthly utilities (hydro, gas, internet) by bedrooms [studio,1,2,3,4,5,6+].
    // P&L sheet, 3-bed house: hydro 90 + gas 110 + internet 100 = 300.
    utilities: [190, 210, 250, 300, 340, 380, 420],
    condoUtilityFactor: 0.75,    // heat & water usually in condo fees
    mountainUtilityFactor: 1.10,
    // Consumables & restocking (P&L sheet, 3-bed: kitchen 70 + bath 50 = 120)
    supplies: [70, 80, 100, 120, 140, 160, 180],
    strInsuranceMonthly: 40,     // extra cost of short-term-rental insurance cover
    // Self-managed side: the owner's own hours. Calculated for each home as
    //   (stays a month x hours per stay) + fixed monthly hours, then x hourValue.
    // Stays come from the home's booked nights / average stay (AirROI, 12 months to
    // Oct 2026). Task times are our estimates; the totals (about 13-20 hours) sit
    // a little under half of the 8.3 hours a week hosts with 1-4 listings report (PriceLabs 2025).
    avgStayNights: { city: 6, mountain: 3.5 },
    hoursPerStay: [
      ["Guest messages and questions", 1],
      ["Check-ins, check-outs, booking the cleaner", 0.75],
      ["Inspecting and restocking", 1]
    ],
    hoursPerMonth: [
      ["Pricing and calendar", 4],
      ["Repairs and maintenance visits", 2.5],
      ["Bookkeeping, reviews, licence and taxes", 2]
    ],
    hourValue: 38.58,            // Alberta average hourly wage, November 2026 (Alberta Labour Market Notes)
    // Long-term side
    turnoverAllowance: 0.02,     // re-leasing gaps on top of local vacancy
    ltrManagementPct: 0.08,      // typical Calgary long-term management/leasing
    ltrMaintenancePct: 0.02
  }
};
