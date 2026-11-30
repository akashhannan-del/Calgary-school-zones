/* Northmere Stays — earnings estimator + lead capture
   The model and every number it uses are documented in data-pipeline/README.md */
(function () {
  "use strict";
  var D = window.NM_DATA, C = window.NM_CONFIG || {}, K = C.costs || {};
  var $ = function (s) { return document.querySelector(s); };
  var money = function (n) { return (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-CA"); };
  var round10 = function (n) { return Math.round(n / 10) * 10; };
  var round50 = function (n) { return Math.round(n / 50) * 50; };
  var pct = function (x) { return Math.round(x * 100) + "%"; };
  var clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  var TYPE_LABEL = { "Apartment/condo unit": "condos", "Single/detached house": "detached houses", "Legally registered suite": "legal suites",
    "Suite in a house": "suites", "Duplex/triplex": "duplexes", "Townhouse": "townhouses", "Coach/lane house": "laneway homes", "A bedroom in the home": "rooms" };
  var lastEstimate = null;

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

  /* ---------- populate form ---------- */
  var mSel = $("#f-market"), tSel = $("#f-type"), comIn = $("#f-community"), comField = $("#community-field");
  Object.keys(D.markets).forEach(function (k) {
    var o = document.createElement("option"); o.value = k; o.textContent = D.markets[k].name; mSel.appendChild(o);
  });
  var oOut = document.createElement("option"); oOut.value = "outside"; oOut.textContent = "Somewhere else"; mSel.appendChild(oOut);
  Object.keys(D.types).forEach(function (k) {
    var o = document.createElement("option"); o.value = k; o.textContent = D.types[k].label; tSel.appendChild(o);
  });
  var comNames = Object.keys(D.communities), comLookup = {};
  $("#community-list").innerHTML = comNames.map(function (n) { comLookup[n.toLowerCase()] = n; return '<option value="' + esc(n) + '"></option>'; }).join("");
  function syncCommunity() { comField.hidden = mSel.value !== "calgary"; }
  syncCommunity();

  /* ---------- postal code → service zone ---------- */
  var hint = $("#zone-hint"), defaultHint = hint.textContent;
  var FSA = { T4A: "airdrie", T4B: "airdrie", T1X: "chestermere", T1S: "okotoks", T1V: "okotoks", T4C: "cochrane",
              T3Z: "bragg", T1W: "canmore", T1L: "banff", T0L: null, T1Y: "calgary" };
  function fsaMarket(fsa) {
    if (fsa in FSA) return { ok: true, market: FSA[fsa] };
    if (/^T[23]/.test(fsa)) return { ok: true, market: "calgary" };
    return { ok: false };
  }
  function normPostal(v) { return (v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function checkPostal() {
    var p = normPostal($("#f-postal").value);
    hint.className = "hint span-3"; hint.textContent = defaultHint;
    if (p.length < 3) return true;
    var fsa = p.slice(0, 3);
    if (!/^[A-Z]\d[A-Z]$/.test(fsa)) { hint.className = "hint span-3 warn"; hint.textContent = "Please enter a valid Canadian postal code."; return false; }
    var r = fsaMarket(fsa);
    if (!r.ok) {
      hint.className = "hint span-3 warn";
      hint.textContent = "That postal code looks outside our service area. We currently manage properties in Calgary and the surrounding area out to Banff.";
      return false;
    }
    if (r.market && (!mSel.value || mSel.dataset.auto === "1")) { mSel.value = r.market; mSel.dataset.auto = "1"; mSel.classList.remove("invalid"); syncCommunity(); }
    hint.className = "hint span-3 ok";
    hint.textContent = "✓ You're in our service area." + (r.market === "calgary" ? " Pick your community so we can use data for your zone." : (r.market ? "" : " Please choose the closest area."));
    return true;
  }
  $("#f-postal").addEventListener("input", function (e) {
    var p = normPostal(e.target.value);
    if (p.length > 3) e.target.value = p.slice(0, 3) + " " + p.slice(3, 6);
    checkPostal();
  });
  mSel.addEventListener("change", function () {
    mSel.dataset.auto = "0"; syncCommunity();
    if (mSel.value === "outside") { hint.className = "hint span-3 warn"; hint.textContent = "We currently manage properties in Calgary and the surrounding area out to Banff, but leave your details below and we'll let you know if we expand to your area."; }
  });

  /* ---------- the model ---------- */
  function conditionFactor(built, reno) {
    var age = new Date().getFullYear() - Math.max(built || 0, reno || 0);
    for (var i = 0; i < D.condition.length; i++) if (age <= D.condition[i][0]) return { str: D.condition[i][1], ltr: D.condition[i][2], age: age };
    return { str: 1, ltr: 1, age: age };
  }
  function bathFactor(beds, baths) {
    var diff = baths - Math.max(1, beds * 0.6);
    return { str: clamp(1 + 0.04 * diff, 0.92, 1.08), ltr: clamp(1 + 0.02 * diff, 0.96, 1.04) };
  }

  function estimate(inp) {
    var M = D.markets[inp.market], T = D.types[inp.type], b = inp.beds;
    var Z = M.zoned ? D.zones[inp.zone] : null;
    var cond = conditionFactor(inp.built, inp.reno), bath = bathFactor(b, inp.baths);
    var zAdr = Z ? Z.adrIndex : 1, zOcc = Z ? Z.occDelta : 0, typeAdj = T.str / M.typeMix;
    var baseAdr = M.adr[b] * zAdr * typeAdj * cond.str * bath.str;
    var baseOcc = M.occ[b] + zOcc + T.occ;

    function run(sc) {
      var total = 0, nights = 0, rows = [];
      MONTHS.forEach(function (m, i) {
        var f = M.season[m];
        var adr = baseAdr * sc.adr * f[0];
        var occ = clamp(baseOcc * sc.occ * f[1], 0.12, D.maxOcc);
        var rev = adr * occ * DAYS[i];
        total += rev; nights += occ * DAYS[i];
        rows.push({ month: MONTH_NAMES[i], short: m, adr: adr, occ: occ, rev: rev });
      });
      return { monthly: total / 12, annual: total, avgOcc: nights / 365, rows: rows };
    }
    var ltrBase = Z ? Z.ltr[b] : M.ltr[b];
    return {
      cons: run(D.scenarios.conservative), mid: run(D.scenarios.likely), best: run(D.scenarios.best),
      ltrBase: ltrBase, ltr: ltrBase * T.ltr[b] * cond.ltr * bath.ltr,
      vacancy: Z ? Z.vacancy : M.vacancy,
      M: M, Z: Z, T: T, cond: cond, bath: bath, baseAdr: baseAdr, baseOcc: baseOcc, zAdr: zAdr, zOcc: zOcc, typeAdj: typeAdj
    };
  }

  function netCompare(inp, r) {
    var b = inp.beds, M = r.M;
    var util = K.utilities[b] * (inp.type === "condo" ? K.condoUtilityFactor : 1) * (M.profile === "mountain" ? K.mountainUtilityFactor : 1);
    var fixed = util + K.supplies[b] + (M.licenceCost || 15) + K.strInsuranceMonthly;
    var pctCost = K.platformFeePct + K.managementFeePct + K.strMaintenancePct;
    function strNet(g) { return g * (1 - pctCost) - fixed; }
    var g = r.mid.monthly, rent = r.ltr;
    var vac = rent * (r.vacancy + K.turnoverAllowance);
    var ltrMgmt = (rent - vac) * K.ltrManagementPct, ltrMaint = rent * K.ltrMaintenancePct;
    var ltrNet = rent - vac - ltrMgmt - ltrMaint;
    var k = (ltrNet + fixed) / (g * (1 - pctCost));
    return {
      g: g, rent: rent, util: util, supplies: K.supplies[b], licence: (M.licenceCost || 15) + K.strInsuranceMonthly,
      platform: g * K.platformFeePct, mgmt: g * K.managementFeePct, maint: g * K.strMaintenancePct,
      strNet: strNet(g), consNet: strNet(r.cons.monthly), bestNet: strNet(r.best.monthly),
      vac: vac, ltrMgmt: ltrMgmt, ltrMaint: ltrMaint, ltrNet: ltrNet,
      breakEvenOcc: k * r.mid.avgOcc
    };
  }

  /* ---------- estimator form ---------- */
  var form = $("#est-form"), err = $("#est-error");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    err.hidden = true;
    var fields = ["#f-address", "#f-postal", "#f-market", "#f-type", "#f-beds", "#f-baths", "#f-built"], bad = [];
    fields.concat(["#f-community", "#f-reno"]).forEach(function (s) { $(s).classList.remove("invalid"); });
    fields.forEach(function (s) { var el = $(s); if (!el.value.trim()) { el.classList.add("invalid"); bad.push(el); } });
    var yr = new Date().getFullYear() + 1;
    var built = parseInt($("#f-built").value, 10), reno = parseInt($("#f-reno").value, 10) || 0;
    if (built && (built < 1880 || built > yr)) { $("#f-built").classList.add("invalid"); bad.push($("#f-built")); }
    if (reno && (reno < 1880 || reno > yr || (built && reno < built))) { $("#f-reno").classList.add("invalid"); bad.push($("#f-reno")); }
    var community = null;
    if (mSel.value === "calgary") {
      community = comLookup[comIn.value.trim().toLowerCase()];
      if (!community) { comIn.classList.add("invalid"); bad.push(comIn); }
    }

    if ($("#f-postal").value.trim() && !checkPostal()) { $("#f-postal").classList.add("invalid"); showErr(hint.textContent); $("#f-postal").focus(); return; }
    if (mSel.value === "outside") { showErr("Sorry, we only serve Calgary and the surrounding area out to Banff for now. Leave your details below and we'll be in touch if we expand to your area."); return; }
    if (bad.length) {
      showErr(bad.indexOf(comIn) >= 0 && bad.length === 1 ? "Please pick your Calgary community from the list (start typing its name)." : "Please complete the highlighted fields.");
      bad[0].focus(); return;
    }

    var inp = {
      address: $("#f-address").value.trim(), postal: $("#f-postal").value.trim(),
      market: mSel.value, community: community, zone: community ? D.communities[community][0] : null,
      type: tSel.value, beds: parseInt($("#f-beds").value, 10), baths: parseFloat($("#f-baths").value), built: built, reno: reno
    };
    var r = estimate(inp), n = netCompare(inp, r);
    lastEstimate = { input: inp, result: r, net: n };
    render(inp, r, n);
  });
  function showErr(msg) { err.textContent = msg; err.hidden = false; }

  /* ---------- rendering ---------- */
  function render(inp, r, n) {
    var M = r.M, Z = r.Z, b = inp.beds;
    var bedTxt = b === 0 ? "studio" : (b === 6 ? "6+" : b) + "-bedroom";
    var place = inp.community ? inp.community + ", Calgary" : M.name;
    $("#res-sub").textContent = "A " + bedTxt + " " + r.T.label.toLowerCase() + " in " + place + (Z ? " (" + Z.name.replace(/ \(.*\)/, "") + " zone)" : "") + ". Market data to " + D.updated + ".";
    $("#r-cons").textContent = money(round50(r.cons.monthly));
    $("#r-mid").textContent = money(round50(r.mid.monthly));
    $("#r-best").textContent = money(round50(r.best.monthly));
    $("#r-ltr").textContent = money(round50(r.ltr));

    /* net table */
    var mf = Math.round(K.managementFeePct * 100), lm = Math.round(K.ltrManagementPct * 100);
    var vacPct = (r.vacancy + K.turnoverAllowance) * 100;
    var rows = [
      ["Booking revenue / rent", money(round10(n.g)), money(round10(n.rent)), "lead"],
      ["Airbnb service fee (" + Math.round(K.platformFeePct * 100) + "%)", "−" + money(n.platform), "—"],
      ["Management (" + mf + "% Airbnb · " + lm + "% long-term)", "−" + money(n.mgmt), "−" + money(n.ltrMgmt)],
      ["Utilities & internet", "−" + money(n.util), "Tenant pays"],
      ["Supplies & restocking", "−" + money(n.supplies), "—"],
      ["Licence & short-term rental insurance", "−" + money(n.licence), "—"],
      ["Maintenance reserve", "−" + money(n.maint), "−" + money(n.ltrMaint)],
      ["Vacancy & re-leasing (" + vacPct.toFixed(1) + "%)", "—", "−" + money(n.vac)],
      ["Net to you, per month", money(round10(n.strNet)), money(round10(n.ltrNet)), "total"]
    ];
    $("#net-body").innerHTML = rows.map(function (x) {
      return '<tr class="' + (x[3] || "") + '"><th scope="row">' + x[0] + "</th><td>" + x[1] + "</td><td>" + x[2] + "</td></tr>";
    }).join("");
    var diff = round10(n.strNet - n.ltrNet), consDiff = round10(n.consNet - n.ltrNet);
    $("#verdict").innerHTML = diff > 0
      ? "At mid-market performance, Airbnb would leave you about <strong>" + money(diff) + " more per month</strong> (" + money(diff * 12) + " a year) than a long-term lease, after costs. " +
        (consDiff > 0 ? "Even at the conservative level it's " + money(consDiff) + " a month ahead." : "At the conservative level the two are roughly even (" + money(consDiff) + " a month), so performance matters here.")
      : "Here, a long-term lease nets about <strong>" + money(-diff) + " more per month</strong> than Airbnb at mid-market performance. Short-term only wins in this location at the top of the market (best case: " + money(round10(n.bestNet - n.ltrNet)) + " a month). We'll tell you honestly on our call which strategy suits your property.";
    var be = n.breakEvenOcc, medOcc = r.cons.avgOcc, topOcc = r.best.avgOcc;
    $("#breakeven").textContent = be < 0.95
      ? "Break-even: Airbnb beats a long-term lease once the calendar is about " + pct(be) + " booked on average. The median comparable listing here books " + pct(medOcc) + " of nights; the top quarter books " + pct(topOcc) + "."
      : "Break-even: Airbnb would need to be booked more than 95% of nights to beat a long-term lease here.";

    /* month chart */
    var mid = r.mid.rows, maxV = Math.max(r.ltr, Math.max.apply(null, mid.map(function (x) { return x.rev; }))) * 1.08;
    var ltrPos = (r.ltr / maxV * 100).toFixed(1);
    $("#mchart").innerHTML = '<div class="mchart-plot"><div class="ltr-line" style="bottom:' + ltrPos + '%"><span>Long-term rent ' + money(round50(r.ltr)) + "</span></div>" +
      mid.map(function (x) {
        return '<div class="mcol" title="' + x.month + ": " + money(round10(x.rev)) + '"><div class="mbar" style="height:' + (x.rev / maxV * 100).toFixed(1) + '%"><span class="mval">' + (x.rev >= 1000 ? "$" + (x.rev / 1000).toFixed(1) + "k" : money(x.rev)) + "</span></div></div>";
      }).join("") + '</div><div class="mchart-x">' + mid.map(function (x) { return "<span>" + x.short + "</span>"; }).join("") + "</div>";

    /* market conditions */
    var tr = M.trend, L = [], cd = D.conditions;
    if (Z) {
      var nCom = D.communities[inp.community][1];
      var types = Z.topTypes.filter(function (t) { return TYPE_LABEL[t[0]]; }).slice(0, 2).map(function (t) { return TYPE_LABEL[t[0]] + " (" + pct(t[1]) + ")"; }).join(" and ");
      L.push("<strong>Competition near you:</strong> " + inp.community + " has " + nCom + " licensed short-term rental" + (nCom === 1 ? "" : "s") + ", and your zone has " + Z.licences.toLocaleString("en-CA") +
        ", mostly " + types + ". " + pct(Z.investorShare) + " are run as investment properties rather than in the host's own home. <span class=\"src\">City of Calgary licence data, Nov 2026</span>");
    }
    if (tr.revenue_yoy != null) {
      var supply = tr.supply_yoy != null ? (tr.supply_yoy >= 0 ? "while the number of active listings grew " + tr.supply_yoy + "%" : "while active listings fell " + Math.abs(tr.supply_yoy) + "%") : "";
      L.push("<strong>Short-term demand:</strong> revenue per listing in " + M.name.split(",")[0] + " is " + (tr.revenue_yoy >= 0 ? "up " : "down ") + Math.abs(tr.revenue_yoy) + "% on last year, " + supply + ". " +
        (tr.supply_yoy > tr.revenue_yoy ? "Supply is growing faster than revenue, so we don't build any growth into your estimate." : "We don't build any growth into your estimate.") + " <span class=\"src\">AirROI, 12 months to Oct 2026</span>");
    }
    if (tr.occ_p50 != null) L.push("<strong>Occupancy spread:</strong> the median listing in " + M.name.split(",")[0] + " books " + pct(tr.occ_p50) + " of open nights; the top quarter book " + pct(tr.occ_p75) + " or more. That gap is what professional pricing, photos and reviews are worth. <span class=\"src\">AirROI</span>");
    var peak = mid.slice().sort(function (a, c) { return c.rev - a.rev; }), top3 = (peak[0].rev + peak[1].rev + peak[2].rev) / r.mid.annual;
    L.push("<strong>Seasonality:</strong> " + peak[0].month + " is your strongest month and " + peak[11].month + " the slowest; the best three months bring in about " + pct(top3) + " of the year's revenue.");
    if (inp.market === "calgary") {
      L.push("<strong>Long-term rents:</strong> asking rents in " + Z.ltrQuadrant + " Calgary are " + Z.rentYoY.replace("-", "down ").replace("+", "up ") + " year over year. Citywide vacancy climbed from " + cd.calgaryVacancyHistory["2023"].toFixed(1) + "% in 2023 to " + cd.calgaryVacancyHistory["2025"].toFixed(1) +
        "% in 2025, and CMHC expects about " + cd.cmhcVacancyForecast2026 + "% in 2026, so landlords are competing harder for tenants. <span class=\"src\">liv.rent Nov 2026; CMHC</span>");
    } else {
      L.push("<strong>Long-term rents:</strong> rental vacancy in this area was about " + pct(r.vacancy) + " in CMHC's latest survey. <span class=\"src\">CMHC, Oct 2025</span>");
    }
    $("#cond-list").innerHTML = L.map(function (x) { return "<li>" + x + "</li>"; }).join("");

    /* method + monthly table */
    var curveNote = M.curveSource[Math.min(b, 5)] === "own" ? "" : " (few " + bedTxt + " listings here, so this size is scaled from the closest comparable market)";
    var m = [];
    m.push("<p><strong>1. Market starting point.</strong> Over the 12 months to October 2026, the average " + bedTxt + " Airbnb in " + M.name.split(",")[0] + " earned " + money(M.adr[b]) + " a night at " + pct(M.occ[b]) + " occupancy" + curveNote + ". <span class=\"src\">AirROI</span></p>");
    if (Z) m.push("<p><strong>2. Your zone.</strong> " + inp.community + " is in our " + Z.name.replace(/ \(.*\)/, "") + " zone: nightly rate ×" + r.zAdr.toFixed(2) + ", occupancy " + (r.zOcc >= 0 ? "+" : "") + (r.zOcc * 100).toFixed(1) + " pts. Zones are built from the City's community and development-era boundaries; the downtown and inner-city premiums come from neighbourhood nightly rates, and the rest are set so the citywide average matches Calgary's real data.</p>");
    m.push("<p><strong>" + (Z ? 3 : 2) + ". Your property.</strong> " + r.T.label + " ×" + r.typeAdj.toFixed(2) + "; condition (effective age " + r.cond.age + " years) ×" + r.cond.str.toFixed(2) + "; bathrooms ×" + r.bath.str.toFixed(2) + ". That gives a base of about " + money(r.baseAdr) + " a night at " + pct(r.baseOcc) + " occupancy.</p>");
    m.push("<p><strong>" + (Z ? 4 : 3) + ". Season and performance.</strong> Each month uses your market's actual nightly-rate and occupancy pattern from the last 12 months. Scenarios match the median, about the 65th percentile, and the top quarter of comparable listings. Booking revenue excludes guest-paid cleaning fees.</p>");
    m.push("<p><strong>" + (Z ? 5 : 4) + ". Long-term comparison.</strong> Current asking rent for a " + bedTxt + " " + (Z ? "in " + Z.ltrQuadrant + " Calgary (" + money(r.ltrBase) + ", liv.rent Nov 2026)" : "in " + M.name.split(",")[0] + " (" + money(r.ltrBase) + ")") + ", adjusted for property type and condition. Vacancy allowance uses CMHC's local vacancy rate plus " + pct(K.turnoverAllowance) + " for re-leasing gaps.</p>");
    $("#method").innerHTML = m.join("");
    $("#season-body").innerHTML = mid.map(function (x) {
      return "<tr><td>" + x.month + "</td><td>" + money(x.adr) + "</td><td>" + pct(x.occ) + "</td><td>" + money(round10(x.rev)) + "</td></tr>";
    }).join("") + "<tr class=\"total\"><td>Monthly average</td><td></td><td>" + pct(r.mid.avgOcc) + "</td><td>" + money(round50(r.mid.monthly)) + "</td></tr>";

    var by = $("#bylaw");
    if (M.bylaw) { by.textContent = M.bylaw; by.hidden = false; }
    else if (inp.market === "calgary") { by.textContent = "Calgary requires a short-term rental business licence and home-sharing insurance. Both are included in the costs above, and we handle the paperwork as part of onboarding."; by.hidden = false; }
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
      var i = lastEstimate.input, r = lastEstimate.result, n = lastEstimate.net;
      payload.property_address = i.address + ", " + i.postal;
      payload.area = D.markets[i.market].name + (i.community ? " — " + i.community + " (" + D.zones[i.zone].name.replace(/ \(.*\)/, "") + ")" : "");
      payload.property_type = D.types[i.type].label;
      payload.bedrooms = i.beds === 0 ? "Studio" : i.beds;
      payload.bathrooms = i.baths;
      payload.year_built = i.built;
      payload.last_renovated = i.reno || "";
      payload.str_conservative_month = round50(r.cons.monthly);
      payload.str_mid_month = round50(r.mid.monthly);
      payload.str_best_month = round50(r.best.monthly);
      payload.long_term_rent = round50(r.ltr);
      payload.net_str_mid = round10(n.strNet);
      payload.net_long_term = round10(n.ltrNet);
      payload.break_even_occupancy = pct(n.breakEvenOcc);
    }

    var btn = lead.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Sending…";
    if (C.formEndpoint) {
      fetch(C.formEndpoint, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(payload) })
        .then(function (res) { if (!res.ok) throw new Error(res.status); done(); })
        .catch(function () {
          btn.disabled = false; btn.textContent = "Claim my free projection";
          lerr.textContent = "We couldn't send your details. Please try again" + (C.email ? ", or email us at " + C.email : "") + ".";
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
