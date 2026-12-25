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
    var S = D.scenarios[M.profile];   // tiers: typical listing, self-managed, professionally managed, top quarter
    var quad = Z ? D.communities[inp.community][2] : null;            // rent area: quadrant, or "City Centre"
    var ltrBase = (Z ? D.ltr[quad] : M.ltr)[inp.type][b];             // measured by home type and size
    return {
      cons: run(S.typical), self: run(S.self), mid: run(S.managed), best: run(S.top),
      ltrBase: ltrBase, ltr: ltrBase * cond.ltr * bath.ltr, quad: quad,
      vacancy: M.vacancy,
      M: M, Z: Z, T: T, cond: cond, bath: bath, baseAdr: baseAdr, baseOcc: baseOcc, zAdr: zAdr, zOcc: zOcc, typeAdj: typeAdj
    };
  }

  function netCompare(inp, r) {
    var b = inp.beds, M = r.M;
    var util = K.utilities[b] * (inp.type === "condo" ? K.condoUtilityFactor : 1) * (M.profile === "mountain" ? K.mountainUtilityFactor : 1);
    var fixed = util + K.supplies[b] + (M.licenceCost || 15) + K.strInsuranceMonthly;
    var pctCost = K.platformFeePct + K.managementFeePct + K.strMaintenancePct;
    function strNet(g) { return g * (1 - pctCost) - fixed; }
    // Self-managed: same Airbnb fee and running costs, no management fee (the owner does the work)
    var sg = r.self.monthly, selfNet = sg * (1 - K.platformFeePct - K.strMaintenancePct) - fixed;
    // Owner's hours when self-managing, task by task, from this home's own bookings
    var stays = r.self.avgOcc * 365 / 12 / K.avgStayNights[M.profile];
    var tasks = K.hoursPerStay.map(function (t) { return [t[0], t[1] * stays]; }).concat(K.hoursPerMonth.map(function (t) { return [t[0], t[1]]; }));
    var hours = Math.round(tasks.reduce(function (a, t) { return a + t[1]; }, 0)), timeCost = hours * K.hourValue;
    var g = r.mid.monthly, rent = r.ltr;
    var vac = rent * (r.vacancy + K.turnoverAllowance);
    var ltrMgmt = (rent - vac) * K.ltrManagementPct, ltrMaint = rent * K.ltrMaintenancePct;
    var ltrNet = rent - vac - ltrMgmt - ltrMaint;
    var k = (ltrNet + fixed) / (g * (1 - pctCost));
    return {
      g: g, rent: rent, util: util, supplies: K.supplies[b], licence: (M.licenceCost || 15) + K.strInsuranceMonthly,
      platform: g * K.platformFeePct, mgmt: g * K.managementFeePct, maint: g * K.strMaintenancePct,
      strNet: strNet(g), consNet: strNet(r.cons.monthly), bestNet: strNet(r.best.monthly),
      selfGross: sg, selfNet: selfNet, selfPlatform: sg * K.platformFeePct, selfMaint: sg * K.strMaintenancePct,
      stays: stays, tasks: tasks, hours: hours, timeCost: timeCost, selfNetTime: selfNet - timeCost,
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
    var mid = r.mid.rows, town = M.name.split(",")[0].replace(/ &.*/, "");
    $("#res-title").innerHTML = "Your property could earn <span class=\"hl\">" + money(round50(r.mid.monthly)) + "</span> a month on Airbnb";
    $("#res-sub").textContent = "A " + bedTxt + " " + r.T.label.toLowerCase() + " in " + place + ", managed by Northmere at Superhost level. Based on real market data to " + D.updated + ".";
    $("#r-self").textContent = money(round50(r.self.monthly));
    $("#r-mid").textContent = money(round50(r.mid.monthly));
    $("#r-best").textContent = money(round50(r.best.monthly));
    $("#r-ltr").textContent = money(round50(r.ltr));

    /* opportunity: extra income vs a lease, after every cost */
    var dMid = round10(n.strNet - n.ltrNet), dBest = round10(n.bestNet - n.ltrNet), dCons = round10(n.consNet - n.ltrNet);
    var label = $("#opp-label"), amt = $("#opp-amount"), sub = $("#opp-sub");
    if (dMid > 0 && dMid * 12 < 4000 && dBest > dMid) {
      label.textContent = "Money a long-term lease leaves on the table";
      amt.innerHTML = "Up to +" + money(dBest * 12) + "<small> a year</small>";
      sub.innerHTML = "That's what Guest Favourite-level performance would put in your pocket over a 12-month lease, after every cost. Even at our standard Superhost level you'd come out <strong>" + money(dMid) + " a month ahead</strong>.";
    } else if (dMid > 0) {
      label.textContent = "Money a long-term lease leaves on the table";
      amt.innerHTML = "+" + money(dMid * 12) + "<small> a year</small>";
      sub.innerHTML = "That's <strong>" + money(dMid) + " more every month</strong> in your pocket with Northmere than with a 12-month lease, after management, utilities, supplies and every other cost. " +
        "At Guest Favourite level it's up to <strong>" + money(dBest * 12) + " a year</strong>, or about " + money(round50(dMid * 60)) + " over five years at today's rates.";
    } else if (dBest > 0) {
      label.textContent = "Your upside at Guest Favourite level";
      amt.innerHTML = "Up to +" + money(dBest * 12) + "<small> a year</small>";
      sub.innerHTML = "In your area, the listings that win are the ones with sharp pricing, standout design and 5-star reviews: exactly what we build. At top-quarter performance you'd keep up to <strong>" + money(dBest) + " more a month</strong> than with a lease, after every cost.";
    } else {
      label.textContent = "Let's find your highest-earning strategy";
      amt.innerHTML = money(round50(r.best.monthly)) + "<small> / month potential</small>";
      sub.innerHTML = "Homes like yours earn the most with a tailored setup. In your free assessment we'll walk through the options for your property and show you the plan that puts the most in your pocket.";
    }
    var bars = [["Long-term lease", n.ltrNet, "ltr"], ["Airbnb, self-managed, after your " + n.hours + " hours", n.selfNetTime, "self"], ["Airbnb with Northmere", n.strNet, "mid"], ["Guest Favourite level", n.bestNet, "best"]];
    var bmax = Math.max.apply(null, bars.map(function (x) { return x[1]; }));
    $("#opp-bars").innerHTML = '<p class="opp-bars-title">Net to you each month</p>' + bars.map(function (x) {
      return '<div class="obar ' + x[2] + '"><span class="obar-l">' + x[0] + '</span><div class="obar-t"><div class="obar-f" data-w="' + Math.max(4, x[1] / bmax * 100).toFixed(1) + '"></div></div><span class="obar-v">' + money(round10(x[1])) + "</span></div>";
    }).join("");
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      document.querySelectorAll(".obar-f").forEach(function (el) { el.style.width = el.dataset.w + "%"; });
    }); });
    var be = n.breakEvenOcc, medOcc = r.cons.avgOcc, topOcc = r.best.avgOcc, saf = $("#opp-safety");
    if (be < medOcc) {
      saf.innerHTML = "<strong>Your safety margin:</strong> Airbnb out-earns a lease once the calendar is about " + pct(be) + " booked. The typical listing here already books " + pct(medOcc) + ", and the top quarter " + pct(topOcc) + ", so even an average listing comes out ahead.";
      saf.hidden = false;
    } else if (be < topOcc) {
      saf.innerHTML = "<strong>Your target:</strong> Airbnb out-earns a lease from about " + pct(be) + " of nights booked. Well-run listings here reach " + pct(topOcc) + ", and that's the level we manage to.";
      saf.hidden = false;
    } else saf.hidden = true;
    $("#opp-self").innerHTML = "<strong>Versus managing it yourself:</strong> you'd be about <strong>" + money(round10(n.strNet - n.selfNetTime)) + " a month better off</strong> with Northmere. " +
      "Running this home yourself takes about " + n.hours + " hours a month, and " + n.hours + " × $" + K.hourValue.toFixed(2) + " (Alberta's average wage) is " + money(n.timeCost) + " of your time.";
    $("#cta-note").textContent = daysLeft > 0 ? "Sign online by " + deadlineStr + " and we'll waive your staging fee." : "";

    /* full cost breakdown (collapsed) */
    var mf = Math.round(K.managementFeePct * 100), lm = Math.round(K.ltrManagementPct * 100);
    var vacPct = (r.vacancy + K.turnoverAllowance) * 100, hrs = n.hours, rate = "$" + K.hourValue.toFixed(2);
    var rows = [
      ["Booking revenue / rent", money(round10(n.g)), money(round10(n.selfGross)), money(round10(n.rent)), "lead"],
      ["Airbnb service fee (" + Math.round(K.platformFeePct * 100) + "%)", "−" + money(n.platform), "−" + money(n.selfPlatform), "—"],
      ["Management (" + mf + "%* Northmere · " + lm + "% long-term)", "−" + money(n.mgmt), "−" + money(n.timeCost) + "<small>your " + hrs + " hrs × " + rate + "</small>", "−" + money(n.ltrMgmt)],
      ["Utilities & internet", "−" + money(n.util), "−" + money(n.util), "Tenant pays"],
      ["Supplies & restocking", "−" + money(n.supplies), "−" + money(n.supplies), "—"],
      ["Licence & short-term rental insurance", "−" + money(n.licence), "−" + money(n.licence), "—"],
      ["Maintenance reserve", "−" + money(n.maint), "−" + money(n.selfMaint), "−" + money(n.ltrMaint)],
      ["Vacancy & re-leasing gaps (" + vacPct.toFixed(1) + "%)", "—", "—", "−" + money(n.vac)],
      ["Net to you, per month", money(round10(n.strNet)), money(round10(n.selfNetTime)), money(round10(n.ltrNet)), "total"]
    ];
    $("#fee-note").textContent = "* " + mf + "% is our average management fee. Your actual fee can vary depending on your property type, size and the services you need.";
    var h1 = function (x) { return x.toFixed(1); };
    $("#time-body").innerHTML = n.tasks.map(function (t) {
      return "<tr><td>" + t[0] + "</td><td>" + h1(t[1]) + "</td><td>" + money(t[1] * K.hourValue) + "</td></tr>";
    }).join("") + '<tr class="total"><td>Total, rounded</td><td>' + hrs + "</td><td>" + money(n.timeCost) + "</td></tr>";
    $("#time-note").textContent = "Based on about " + h1(n.stays) + " guest stays a month for this home if you run it yourself. Task times are our estimates; as a check, hosts with 1 to 4 listings report spending 8.3 hours a week in total (PriceLabs, 2025). Your time is valued at Alberta's average wage, " + rate + " an hour (November 2026). It isn't a bill you pay; it's what those hours could earn you elsewhere.";
    $("#net-body").innerHTML = rows.map(function (x) {
      return '<tr class="' + (x[4] || "") + '"><th scope="row">' + x[0] + "</th><td>" + x[1] + "</td><td>" + x[2] + "</td><td>" + x[3] + "</td></tr>";
    }).join("");

    /* month chart */
    var maxV = Math.max(r.ltr, Math.max.apply(null, mid.map(function (x) { return x.rev; }))) * 1.08;
    var ltrPos = (r.ltr / maxV * 100).toFixed(1);
    $("#mchart").innerHTML = '<div class="mchart-plot"><div class="ltr-line" style="bottom:' + ltrPos + '%"><span>Long-term rent ' + money(round50(r.ltr)) + "</span></div>" +
      mid.map(function (x) {
        return '<div class="mcol" title="' + x.month + ": " + money(round10(x.rev)) + '"><div class="mbar" style="height:' + (x.rev / maxV * 100).toFixed(1) + '%"><span class="mval">' + (x.rev >= 1000 ? "$" + (x.rev / 1000).toFixed(1) + "k" : money(x.rev)) + "</span></div></div>";
      }).join("") + '</div><div class="mchart-x">' + mid.map(function (x) { return "<span>" + x.short + "</span>"; }).join("") + "</div>";

    /* why now */
    var tr = M.trend, L = [], cd = D.conditions;
    if (tr.revenue_yoy != null && tr.revenue_yoy > 0) {
      L.push("<strong>Demand is growing.</strong> Airbnb revenue per listing in " + town + " is up " + tr.revenue_yoy + "% on last year. Your estimate doesn't even count on that growth continuing. <span class=\"src\">AirROI, 12 months to Oct 2026</span>");
    }
    if (tr.occ_p50 != null) {
      L.push("<strong>Management is the difference.</strong> The typical listing in " + town + " books " + pct(tr.occ_p50) + " of nights; the top quarter books " + pct(tr.occ_p75) + " or more" +
        (tr.supply_yoy > 0 ? ". With " + tr.supply_yoy + "% more listings than a year ago, guests choose the best-presented, best-reviewed homes, and that's what we build." : ". Pricing, presentation and reviews decide who gets booked, and that's what we build.") + " <span class=\"src\">AirROI</span>");
    }
    var mg = D.management[M.profile], area = M.profile === "city" ? "Calgary" : "Canmore and Bow Valley";
    L.push("<strong>Professional management pays for itself.</strong> Managed " + area + " Airbnbs earned " + mg.revenueLead + "% more than similar owner-run homes nearby and booked " + mg.nightsLead + "% more nights. <span class=\"src\">AirROI, " + mg.period + "</span>");
    if (Z) {
      var nCom = D.communities[inp.community][1];
      L.push("<strong>Proven location.</strong> " + (nCom > 0 ? inp.community + " already has " + nCom + " licensed short-term rental" + (nCom === 1 ? "" : "s") + ", and " : "") + "your zone has " + Z.licences.toLocaleString("en-CA") +
        ", " + pct(Z.investorShare) + " of them run as investment properties. Guests already book here. <span class=\"src\">City of Calgary, Nov 2026</span>");
    }
    var peak = mid.slice().sort(function (a, c) { return c.rev - a.rev; });
    L.push("<strong>Peak season pays.</strong> " + peak[0].month + " alone could bring in about " + money(round50(peak[0].rev)) + ", " + (peak[0].rev / r.ltr).toFixed(1) + "× a month of long-term rent.");
    if (inp.market === "calgary") {
      var yoy = cd.oneBedAskingYoY[r.quad];
      L.push("<strong>A lease isn't the safe bet it was.</strong> " + (yoy < 0 ? "One-bedroom asking rents in " + (r.quad === "City Centre" ? "the City Centre" : r.quad + " Calgary") + " are down " + Math.abs(yoy).toFixed(1) + "% on last year, and c" : "C") + "itywide apartment vacancy has more than quadrupled, from " +
        cd.calgaryVacancyHistory["2023"].toFixed(1) + "% in 2023 to " + cd.calgaryVacancyHistory["2026"].toFixed(1) + "% in 2026. More than half of the managed rentals that sat through November cut their asking rent. <span class=\"src\">liv.rent, CMHC and RentFaster data, Dec 2026</span>");
    } else {
      L.push("<strong>Stay flexible.</strong> A 12-month lease fixes your rent for a year. On Airbnb we reprice every night to match demand, and you can block dates to enjoy the property yourself.");
    }
    $("#cond-list").innerHTML = L.map(function (x) { return "<li>" + x + "</li>"; }).join("");

    /* method + monthly table */
    var curveNote = M.curveSource[Math.min(b, 5)] === "own" ? "" : " (few " + bedTxt + " listings here, so this size is scaled from the closest comparable market)";
    var m = [];
    m.push("<p><strong>1. Market starting point.</strong> Over the 12 months to October 2026, the average " + bedTxt + " Airbnb in " + M.name.split(",")[0] + " earned " + money(M.adr[b]) + " a night at " + pct(M.occ[b]) + " occupancy" + curveNote + ". <span class=\"src\">AirROI</span></p>");
    if (Z) m.push("<p><strong>2. Your zone.</strong> " + inp.community + " is in our " + Z.name.replace(/ \(.*\)/, "") + " zone: nightly rate ×" + r.zAdr.toFixed(2) + ", occupancy " + (r.zOcc >= 0 ? "+" : "") + (r.zOcc * 100).toFixed(1) + " pts. Zones are built from the City's community and development-era boundaries; the downtown and inner-city premiums come from neighbourhood nightly rates, and the rest are set so the citywide average matches Calgary's real data.</p>");
    m.push("<p><strong>" + (Z ? 3 : 2) + ". Your property.</strong> " + r.T.label + " ×" + r.typeAdj.toFixed(2) + "; condition (effective age " + r.cond.age + " years) ×" + r.cond.str.toFixed(2) + "; bathrooms ×" + r.bath.str.toFixed(2) + ". That gives a base of about " + money(r.baseAdr) + " a night at " + pct(r.baseOcc) + " occupancy.</p>");
    m.push("<p><strong>" + (Z ? 4 : 3) + ". Season and performance.</strong> Each month uses your market's actual nightly-rate and occupancy pattern from the last 12 months. The self-managed and Northmere figures come from how owner-run and professionally managed homes in " + area + " actually performed: managed homes earned " + mg.revenueLead + "% more than similar owner-run homes nearby (" + mg.homes + " managed homes, AirROI, " + mg.period + "); we use " + mg.leadUsed + "%. Guest Favourite level is the top quarter of managed homes. These are market results, not a record of Northmere's own listings, and managers choose the homes they take on. Booking revenue excludes guest-paid cleaning fees.</p>");
    var rentSrc = Z ? "the median asking rent for this home type in " + (r.quad === "City Centre" ? "the City Centre" : r.quad + " Calgary") + " (December 2026, RentFaster data analysed by AM PM Properties)"
      : M.profile === "city" ? "Calgary's December 2026 median asking rent for this home type, scaled to " + town + " with CMHC's October 2026 rents"
      : inp.market === "bragg" ? "Southwest Calgary's December 2026 median for this home type, the closest area with reliable rental data"
      : "recent asking rents and CMHC data for " + town + ", where few homes are listed";
    m.push("<p><strong>" + (Z ? 5 : 4) + ". Long-term comparison.</strong> About " + money(r.ltrBase) + " before condition and bathrooms: " + rentSrc + (M.profile === "city" || inp.market === "bragg" ? ", less 2.5% because many listings end up cutting their rent" : "") + ". Vacancy of " + (r.vacancy * 100).toFixed(1) + "% (CMHC" + (Z ? ", homes rented out by individual owners" : "") + ") plus " + pct(K.turnoverAllowance) + " for re-leasing gaps.</p>");
    $("#method").innerHTML = m.join("");
    $("#season-body").innerHTML = mid.map(function (x) {
      return "<tr><td>" + x.month + "</td><td>" + money(x.adr) + "</td><td>" + pct(x.occ) + "</td><td>" + money(round10(x.rev)) + "</td></tr>";
    }).join("") + "<tr class=\"total\"><td>Monthly average</td><td></td><td>" + pct(r.mid.avgOcc) + "</td><td>" + money(round50(r.mid.monthly)) + "</td></tr>";

    var by = $("#bylaw");
    if (M.bylaw) { by.textContent = M.bylaw; by.hidden = false; }
    else if (inp.market === "calgary") { by.textContent = "Calgary requires a short-term rental business licence and home-sharing insurance. Both are included in the costs above, and we handle the paperwork as part of onboarding."; by.hidden = false; }
    else by.hidden = true;

    var la = $("#l-address"); if (la && !la.value.trim()) la.value = inp.address + (inp.community ? ", " + inp.community : "") + ", " + inp.postal;
    resultsShown = true; updateSticky();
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
    ["name", "email", "phone", "lead_address"].forEach(function (n) { f[n].classList.remove("invalid"); });
    lead.querySelector(".consent").classList.remove("invalid");
    if (!f.name.value.trim()) bad.push(f.name);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim())) bad.push(f.email);
    if (f.phone.value.replace(/\D/g, "").length < 10) bad.push(f.phone);
    if (f.lead_address.value.trim().length < 5) bad.push(f.lead_address);
    bad.forEach(function (el) { el.classList.add("invalid"); });
    if (!f.consent.checked) { lead.querySelector(".consent").classList.add("invalid"); if (!bad.length) bad.push(f.consent); }
    if (bad.length) { lerr.textContent = "Please enter your name, a valid email and phone number, the property address, and tick the consent box."; lerr.hidden = false; bad[0].focus(); return; }

    var payload = {
      name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(),
      offer: "Staging fee waived if signed online by " + deadlineStr,
      property_address: f.lead_address.value.trim(),
      property_status: f.lead_status.value, furnished: f.lead_furnished.value, start_timeline: f.lead_timeline.value,
      questions: f.lead_questions.value.trim().slice(0, 1000),
      submitted: new Date().toISOString(), page: location.href
    };
    if (lastEstimate) {
      var i = lastEstimate.input, r = lastEstimate.result, n = lastEstimate.net;
      payload.estimated_address = i.address + ", " + i.postal;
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
      payload.str_self_managed_month = round50(r.self.monthly);
      payload.net_str_mid = round10(n.strNet);
      payload.net_self_managed = round10(n.selfNetTime);
      payload.net_long_term = round10(n.ltrNet);
      payload.break_even_occupancy = pct(n.breakEvenOcc);
    }

    if (f["bot-field"] && f["bot-field"].value) { done(); return; }   // spam bot filled the hidden field
    var btn = lead.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Sending…";
    function failed() {
      btn.disabled = false; btn.textContent = "Claim my free property plan";
      lerr.textContent = "We couldn't send your details. Please try again" + (C.email ? ", or email us at " + C.email : "") + ".";
      lerr.hidden = false;
    }
    if (C.formEndpoint === "netlify") {
      // Netlify Forms: free, built into Netlify hosting (form "owner-leads" in index.html)
      var fd = new URLSearchParams(); fd.append("form-name", "owner-leads");
      Object.keys(payload).forEach(function (k) { fd.append(k, payload[k]); });
      fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: fd.toString() })
        .then(function (res) { if (!res.ok) throw new Error(res.status); done(); })
        .catch(failed);
    } else if (C.formEndpoint) {
      // Formspree, FormSubmit (formsubmit.co/ajax/…), a webhook, etc.
      var body = Object.assign({ _subject: "New Northmere owner lead: " + payload.name + (payload.property_address ? " — " + payload.property_address : "") }, payload);
      if (/formsubmit\.co/.test(C.formEndpoint)) { body._template = "table"; body._captcha = "false"; }
      fetch(C.formEndpoint, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(body) })
        .then(function (res) { if (!res.ok) throw new Error(res.status); done(); })
        .catch(failed);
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

  /* ---------- questions box character counter ---------- */
  var lq = $("#l-questions"), lc = $("#l-counter");
  if (lq && lc) lq.addEventListener("input", function () {
    lc.textContent = lq.value.length + " / 1000"; lc.classList.toggle("near", lq.value.length > 900);
  });

  /* ---------- guest reviews (reviews.js) ---------- */
  var RV = (window.NM_REVIEWS || []).filter(function (r) { return r && r.text; });
  if (RV.length) {
    $("#reviews-grid").innerHTML = RV.map(function (r) {
      var st = Math.round(r.stars || 5);
      return '<figure class="rv"><div class="rv-stars" aria-label="' + st + ' out of 5 stars">' + "★★★★★".slice(0, st) + '<span>' + "★★★★★".slice(st) + "</span></div>" +
        "<blockquote>" + esc(r.text) + "</blockquote><figcaption><b>" + esc(r.name || "Guest") + "</b>" +
        (r.date || r.place ? "<span>" + esc([r.date, r.place].filter(Boolean).join(" · ")) + "</span>" : "") + "</figcaption></figure>";
    }).join("");
    $("#reviews").hidden = false; $("#nav-reviews").hidden = false;
  }

  /* ---------- floating review (rotates through reviews.js) ---------- */
  var fr = $("#float-rv"), frShown = false, frIdx = 0, frTimer = null, frDismissed = false;
  try { frDismissed = sessionStorage.getItem("nm_float_rv") === "off"; } catch (e) {}
  function frFill() {
    var r = RV[frIdx % RV.length]; frIdx++;
    var t = r.text.length > 150 ? r.text.slice(0, r.text.lastIndexOf(" ", 147)) + "…" : r.text;
    $("#float-rv-text").textContent = "“" + t + "”";
    $("#float-rv-who").textContent = (r.name || "Guest") + (r.date ? " · " + r.date : "") + " · Airbnb";
  }
  function frCycle() {
    fr.classList.remove("in");
    setTimeout(function () { frFill(); fr.classList.add("in"); }, 450);
  }
  function frUpdate() {
    var mobile = window.matchMedia("(max-width: 720px)").matches;
    var blocked = frDismissed || !RV.length || !frShown || inView.signup || inView.estimate || (mobile && sticky.hidden);
    fr.hidden = blocked;
  }
  if (RV.length && !frDismissed) {
    setTimeout(function () {
      frShown = true; frFill(); frUpdate();
      requestAnimationFrame(function () { fr.classList.add("in"); });
      if (RV.length > 1) frTimer = setInterval(frCycle, 9000);
    }, 6000);
  }
  $("#float-rv-x").addEventListener("click", function () {
    frDismissed = true; fr.hidden = true; clearInterval(frTimer);
    try { sessionStorage.setItem("nm_float_rv", "off"); } catch (e) {}
  });

  /* ---------- sticky mobile CTA ---------- */
  var sticky = $("#sticky-cta"), stickyBtn = $("#sticky-btn"), resultsShown = false, inView = {};
  function updateSticky() {
    if (resultsShown) { stickyBtn.textContent = "Claim my free property plan"; stickyBtn.setAttribute("href", "#signup"); }
    sticky.hidden = !!(inView.estimate || inView.signup || inView.top);
    if (typeof frUpdate === "function") frUpdate();
  }
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { inView[e.target.dataset.watch] = e.isIntersecting; });
      updateSticky();
    }, { threshold: 0.15 });
    [["#est-form", "estimate"], ["#signup", "signup"], [".hero", "top"]].forEach(function (x) {
      var el = $(x[0]); if (el) { el.dataset.watch = x[1]; io.observe(el); }
    });
  }

  /* ---------- footer ---------- */
  $("#year").textContent = new Date().getFullYear();
  var phones = (C.phones || (C.phone ? [C.phone] : [])).filter(Boolean);
  var tel = function (p) { var d = p.replace(/\D/g, ""); return "tel:+" + (d.length === 10 ? "1" + d : d); };
  var phoneLinks = phones.map(function (p) { return '<a href="' + tel(p) + '">' + esc(p) + "</a>"; });
  var mailLink = C.email ? '<a href="mailto:' + esc(C.email) + '">' + esc(C.email) + "</a>" : "";
  $("#footer-contact").innerHTML = phoneLinks.concat(mailLink ? [mailLink] : []).join("");
  if (phoneLinks.length || mailLink) {
    var cl = $("#contact-line");
    cl.innerHTML = "Prefer to talk? Call or text " + phoneLinks.join(" or ") + (mailLink ? ", or email " + mailLink : "") + ".";
    cl.hidden = false;
  }
})();
