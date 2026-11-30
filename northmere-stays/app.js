/* Northmere Stays — estimator + lead capture */
(function () {
  "use strict";
  var D = window.NM_DATA, C = window.NM_CONFIG || {};
  var $ = function (s) { return document.querySelector(s); };
  var money = function (n) { return "$" + Math.round(n).toLocaleString("en-CA"); };
  var round50 = function (n) { return Math.round(n / 50) * 50; };
  var clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
  var lastEstimate = null;

  /* ---------- storage (best effort) ---------- */
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------- offer deadline ---------- */
  var days = C.offerDays || 30;
  var first = parseInt(store("nm_first_visit"), 10);
  if (!first || isNaN(first)) { first = Date.now(); store("nm_first_visit", String(first)); }
  var deadline = new Date(first + days * 864e5);
  var deadlineStr = deadline.toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" });
  var daysLeft = Math.max(0, Math.ceil((deadline - Date.now()) / 864e5));
  $("#deadline").textContent = daysLeft > 0
    ? "⏳ Your staging-fee waiver expires " + deadlineStr + " (" + daysLeft + " day" + (daysLeft === 1 ? "" : "s") + " left)"
    : "Ask us about current owner offers";

  /* ---------- populate selects ---------- */
  var mSel = $("#f-market");
  Object.keys(D.markets).forEach(function (k) {
    var o = document.createElement("option"); o.value = k; o.textContent = D.markets[k].name; mSel.appendChild(o);
  });
  var oOut = document.createElement("option"); oOut.value = "outside"; oOut.textContent = "Somewhere else"; mSel.appendChild(oOut);
  var tSel = $("#f-type");
  Object.keys(D.types).forEach(function (k) {
    var o = document.createElement("option"); o.value = k; o.textContent = D.types[k].label; tSel.appendChild(o);
  });

  /* ---------- postal code → service zone ---------- */
  var hint = $("#zone-hint"), defaultHint = hint.textContent;
  function normPostal(v) { return (v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function checkPostal() {
    var p = normPostal($("#f-postal").value);
    hint.className = "hint"; hint.textContent = defaultHint;
    if (p.length < 3) return true;
    var fsa = p.slice(0, 3);
    if (!/^[A-Z]\d[A-Z]$/.test(fsa)) { hint.className = "hint warn"; hint.textContent = "Please enter a valid Canadian postal code."; return false; }
    if (!(fsa in D.fsa)) {
      hint.className = "hint warn";
      hint.textContent = "That postal code looks outside our service area. We currently manage properties in Calgary and the surrounding area out to Banff.";
      return false;
    }
    var m = D.fsa[fsa];
    if (m && (!mSel.value || mSel.dataset.auto === "1")) { mSel.value = m; mSel.dataset.auto = "1"; mSel.classList.remove("invalid"); }
    hint.className = "hint ok";
    hint.textContent = "✓ You're in our service area." + (m ? "" : " Please choose the closest area.");
    return true;
  }
  $("#f-postal").addEventListener("input", function (e) {
    var p = normPostal(e.target.value);
    if (p.length > 3) e.target.value = p.slice(0, 3) + " " + p.slice(3, 6);
    checkPostal();
  });
  mSel.addEventListener("change", function () {
    mSel.dataset.auto = "0";
    if (mSel.value === "outside") { hint.className = "hint warn"; hint.textContent = "We currently manage properties in Calgary and the surrounding area out to Banff, but leave your details below and we'll let you know if we expand to your area."; }
  });

  /* ---------- the model ---------- */
  function conditionFactor(built, reno) {
    var eff = Math.max(built || 0, reno || 0);
    var age = new Date().getFullYear() - eff;
    for (var i = 0; i < D.condition.length; i++) if (age <= D.condition[i][0]) return { str: D.condition[i][1], ltr: D.condition[i][2] };
    return { str: 1, ltr: 1 };
  }
  function bathFactor(beds, baths) {
    var expected = Math.max(1, beds * 0.6);
    var diff = baths - expected;
    return { str: clamp(1 + 0.04 * diff, 0.92, 1.08), ltr: clamp(1 + 0.02 * diff, 0.96, 1.04) };
  }

  function estimate(inp) {
    var m = D.markets[inp.market], t = D.types[inp.type], b = inp.beds;
    var cond = conditionFactor(inp.built, inp.reno), bath = bathFactor(b, inp.baths);
    var baseAdr = m.adr[b] * t.adr[b] * cond.str * bath.str;
    var baseOcc = m.occ[b] + t.occ;
    var prof = D.profiles[m.profile];

    function run(sc) {
      var total = 0, rows = [];
      D.seasons.forEach(function (s) {
        var adr = baseAdr * sc.adr * prof[s.key].adr;
        var occ = clamp((baseOcc + sc.occ) * prof[s.key].occ, 0.15, D.maxOcc);
        var monthly = adr * occ * D.daysPerMonth;
        total += monthly * s.n;
        rows.push({ season: s, adr: adr, occ: occ, monthly: monthly });
      });
      return { monthly: total / 12, rows: rows };
    }
    return {
      cons: run(D.scenarios.conservative),
      mid: run(D.scenarios.likely),
      best: run(D.scenarios.best),
      ltr: m.ltr[b] * t.ltr[b] * cond.ltr * bath.ltr,
      market: m
    };
  }

  /* ---------- estimator form ---------- */
  var form = $("#est-form"), err = $("#est-error");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    err.hidden = true;
    var fields = ["#f-address", "#f-postal", "#f-market", "#f-type", "#f-beds", "#f-baths", "#f-built"];
    var bad = [];
    fields.forEach(function (s) { var el = $(s); el.classList.remove("invalid"); if (!el.value.trim()) { el.classList.add("invalid"); bad.push(el); } });
    var yr = new Date().getFullYear() + 1;
    var built = parseInt($("#f-built").value, 10), reno = parseInt($("#f-reno").value, 10) || 0;
    if (built && (built < 1880 || built > yr)) { $("#f-built").classList.add("invalid"); bad.push($("#f-built")); }
    if (reno && (reno < 1880 || reno > yr || (built && reno < built))) { $("#f-reno").classList.add("invalid"); bad.push($("#f-reno")); }

    if ($("#f-postal").value.trim() && !checkPostal()) { $("#f-postal").classList.add("invalid"); showErr(hint.textContent); $("#f-postal").focus(); return; }
    if (bad.length) { showErr("Please complete the highlighted fields."); bad[0].focus(); return; }
    if (mSel.value === "outside") { showErr("Sorry, we only serve Calgary and the surrounding area out to Banff for now. Leave your details below and we'll be in touch if we expand to your area."); return; }

    var inp = {
      address: $("#f-address").value.trim(), postal: $("#f-postal").value.trim(),
      market: mSel.value, type: tSel.value, beds: parseInt($("#f-beds").value, 10),
      baths: parseFloat($("#f-baths").value), built: built, reno: reno
    };
    var r = estimate(inp);
    lastEstimate = { input: inp, result: r };
    render(inp, r);
  });
  function showErr(msg) { err.textContent = msg; err.hidden = false; }

  function render(inp, r) {
    var cons = round50(r.cons.monthly), mid = round50(r.mid.monthly), best = round50(r.best.monthly), ltr = round50(r.ltr);
    var bedTxt = inp.beds === 0 ? "studio" : (inp.beds === 6 ? "6+" : inp.beds) + "-bedroom";
    $("#res-sub").textContent = "For a " + bedTxt + " " + D.types[inp.type].label.toLowerCase() + " in " + r.market.name.replace(/ \(.*\)/, "") + ", based on market data as of " + D.updated + ".";
    $("#r-cons").textContent = money(cons);
    $("#r-mid").textContent = money(mid);
    $("#r-best").textContent = money(best);
    $("#r-ltr").textContent = money(ltr);

    var max = Math.max(best, ltr);
    var rows = [["Conservative", cons, "cons"], ["Mid-market", mid, "mid"], ["Best case", best, "best"], ["Long-term rent", ltr, "ltr"]];
    $("#bars").innerHTML = rows.map(function (x) {
      return '<div class="bar-row ' + x[2] + '"><span>' + x[0] + '</span><div class="bar-track"><div class="bar-fill" data-w="' + (x[1] / max * 100).toFixed(1) + '"></div></div><span class="bar-val">' + money(x[1]) + "</span></div>";
    }).join("");
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      document.querySelectorAll(".bar-fill").forEach(function (b) { b.style.width = b.dataset.w + "%"; });
    }); });

    var diff = mid - ltr, pct = Math.round(diff / ltr * 100);
    $("#uplift").innerHTML = diff > 0
      ? "At mid-market, Airbnb could earn about <strong>" + money(diff) + " more per month</strong> (" + pct + "% more, or " + money(diff * 12) + " a year) in gross revenue than a long-term tenant, before operating costs."
      : "In this scenario, long-term renting is close to Airbnb on gross revenue. Book a free consultation and we'll show you the full picture, including our upgrade and pricing strategy.";

    $("#season-body").innerHTML = r.mid.rows.map(function (x) {
      return "<tr><td>" + x.season.label + "</td><td>" + x.season.months + "</td><td>" + money(x.adr) + "</td><td>" + Math.round(x.occ * 100) + "%</td><td>" + money(round50(x.monthly)) + "</td></tr>";
    }).join("") + "<tr><td><strong>Year average</strong></td><td></td><td></td><td></td><td><strong>" + money(mid) + "</strong></td></tr>";

    var by = $("#bylaw");
    if (r.market.bylaw) { by.textContent = r.market.bylaw; by.hidden = false; }
    else if (/^yyc/.test(inp.market)) { by.textContent = "Calgary requires a short-term rental business licence and home-sharing insurance. We take care of the paperwork as part of onboarding."; by.hidden = false; }
    else by.hidden = true;

    var res = $("#results");
    res.hidden = false;
    res.style.animation = "none"; void res.offsetWidth; res.style.animation = "";
    res.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- lead form ---------- */
  var lead = $("#lead-form"), lerr = $("#lead-error");
  lead.addEventListener("submit", function (e) {
    e.preventDefault();
    lerr.hidden = true;
    var f = lead.elements, bad = [];
    ["name", "email", "phone"].forEach(function (n) { f[n].classList.remove("invalid"); });
    lead.querySelector(".consent").classList.remove("invalid");
    if (!f.name.value.trim()) bad.push(f.name);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) bad.push(f.email);
    if (f.phone.value.replace(/\D/g, "").length < 10) bad.push(f.phone);
    bad.forEach(function (el) { el.classList.add("invalid"); });
    if (!f.consent.checked) { lead.querySelector(".consent").classList.add("invalid"); if (!bad.length) bad.push(f.consent); }
    if (bad.length) { lerr.textContent = "Please enter your name, a valid email and phone number, and tick the consent box."; lerr.hidden = false; bad[0].focus(); return; }

    var payload = {
      name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(),
      offer: "Staging fee waived if signed online by " + deadlineStr,
      submitted: new Date().toISOString(), page: location.href
    };
    if (lastEstimate) {
      var i = lastEstimate.input, r = lastEstimate.result;
      payload.property_address = i.address + ", " + i.postal;
      payload.area = D.markets[i.market].name;
      payload.property_type = D.types[i.type].label;
      payload.bedrooms = i.beds === 0 ? "Studio" : i.beds;
      payload.bathrooms = i.baths;
      payload.year_built = i.built;
      payload.last_renovated = i.reno || "";
      payload.estimate_conservative = round50(r.cons.monthly);
      payload.estimate_mid = round50(r.mid.monthly);
      payload.estimate_best = round50(r.best.monthly);
      payload.long_term_rent = round50(r.ltr);
    }

    var btn = lead.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Sending…";

    if (C.formEndpoint) {
      fetch(C.formEndpoint, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(payload) })
        .then(function (res) { if (!res.ok) throw new Error(res.status); done(); })
        .catch(function () {
          btn.disabled = false; btn.textContent = "Claim my free projection";
          lerr.textContent = "Sorry, something went wrong sending your details. Please try again" + (C.email ? ", or email us at " + C.email : "") + ".";
          lerr.hidden = false;
        });
    } else {
      var body = Object.keys(payload).map(function (k) { return k.replace(/_/g, " ") + ": " + payload[k]; }).join("\n");
      window.location.href = "mailto:" + (C.email || "") + "?subject=" + encodeURIComponent("New owner enquiry: " + payload.name) + "&body=" + encodeURIComponent(body);
      done();
    }
  });
  function done() {
    $("#thanks-date").textContent = deadlineStr;
    lead.hidden = true; $("#thanks").hidden = false;
  }

  /* ---------- footer ---------- */
  $("#year").textContent = new Date().getFullYear();
  var fc = $("#footer-contact"), html = "";
  if (C.email) html += '<a href="mailto:' + C.email + '">' + C.email + "</a>";
  if (C.phone) html += '<a href="tel:' + C.phone.replace(/[^\d+]/g, "") + '">' + C.phone + "</a>";
  fc.innerHTML = html;
})();
