/* =====================================================================
   Northmere Stays — site settings. Edit these before going live.
   ===================================================================== */
window.NM_CONFIG = {
  /* Where sign-up leads are sent.
     Easiest option: create a free form at https://formspree.io, then paste
     its endpoint here, e.g. "https://formspree.io/f/abcdwxyz".
     Any endpoint that accepts a JSON POST works (Zapier/Make webhook,
     Google Apps Script, your CRM, etc.).
     If left empty, the form falls back to opening the visitor's email app
     with their details pre-filled, addressed to `email` below. */
  formEndpoint: "",

  /* Public contact details shown in the footer. */
  email: "hello@northmerestays.com",   // TODO: replace with your real inbox
  phone: "",                           // e.g. "(403) 555-0123"

  /* Staging-fee waiver window, in days from the visitor's first visit. */
  offerDays: 30
};
