/* =====================================================================
   Northmere Stays — guest reviews shown on the website.
   ---------------------------------------------------------------------
   The "What guests say" section stays hidden until this list has at
   least one review. Only add real reviews from your own listings.

   How to collect them: Airbnb (hosting mode) → Menu → Reviews, or open
   each listing → Reviews. Copy the text exactly; you can shorten long
   reviews with "…" but don't change the meaning. Use the guest's first
   name only (that's what Airbnb shows publicly).

   Format (one object per review):
     { stars: 5, text: "Spotless, cozy and the hosts were so responsive…",
       name: "Sarah", date: "October 2026", place: "Beltline, Calgary" },
   ===================================================================== */
window.NM_REVIEWS = [
  { stars: 5, name: "Bismah", date: "May 2026", place: "Group trip",
    text: "Really enjoyed our stay here! The house was spacious, clean, and very comfortable. Communication with the host was great throughout the trip, and the outdoor patio was a great plus for relaxing. We also visited Banff during our stay, and the location made the drive very convenient. Overall, a great place to stay and we'd definitely come back again!" },
  { stars: 5, name: "Sonam", date: "September 2026", place: "Group trip",
    text: "We had such a great time staying here! The place is even more beautiful in person than the pictures show, and everything was just perfect." },
  { stars: 5, name: "Al", date: "September 2026", place: "Knoxville, Tennessee · stayed about a week",
    text: "We had an excellent experience. We would stay there again. It is just the spot for time in Banff & time in Calgary." },
  { stars: 5, name: "Sheerin", date: "November 2026", place: "Group trip",
    text: "Place was very clean and you feels like you are home" }
];
