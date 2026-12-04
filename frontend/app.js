/* EcoPulse негізгі UI логикасы.
 * Тәуелділіктер: config.js -> i18n.js (T, t, lang) -> api.js (api, getToken) -> app.js -> auth.js
 *
 * Күй (state):
 *   user       - /auth/me (null = анонимді)
 *   volunteer  - /api/volunteers/{id} (ағымдағы user-дің профилі, events тізімімен)
 *   reports, events, stats - көпшілікке ашық деректер
 *   volunteers - id -> волонтер (тек кірген пайдаланушыға, аттарды көрсету үшін)
 */
const $ = s => document.querySelector(s);
const state = { user: null, volunteer: null, reports: [], events: [], stats: null, volunteers: {} };
const CATEGORIES = [["Waste", "cat_Waste"], ["Air", "cat_Air"], ["Water", "cat_Water"], ["Green space", "cat_Green"], ["Other", "cat_Other"]];
const STATUSES = [["Open", "st_Open"], ["In Progress", "st_InProgress"], ["Resolved", "st_Resolved"]];
const isAdmin = () => state.user && state.user.role === "admin";

function safe(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function toast(m, kind) { const el = $("#toast"); el.textContent = m; el.className = "toast show" + (kind ? " " + kind : ""); clearTimeout(toast.tm); toast.tm = setTimeout(() => el.classList.remove("show"), 3600); }
function fmtDate(s) { if (!s) return ""; const d = new Date(s); return isNaN(d) ? s : d.toLocaleDateString(lang === "kk" ? "kk-KZ" : lang === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: "short", year: "numeric" }); }
const statusLabel = s => t((STATUSES.find(x => x[0] === s) || [s, s])[1]);
const categoryLabel = c => t((CATEGORIES.find(x => x[0] === c) || [c, c])[1]);
const formData = form => Object.fromEntries(new FormData(form).entries());

/* Батырманы сұраныс кезінде өшіреді (екі рет басудан қорғау). */
async function busy(btn, fn) {
  if (btn) { if (btn.disabled) return; btn.disabled = true; btn.classList.add("loading"); }
  try { return await fn(); } finally { if (btn) { btn.disabled = false; btn.classList.remove("loading"); } }
}
/* Қатені көрсету: 401 -> логин терезесі, қалғаны -> toast немесе форма астындағы хабарлама */
function showError(res, msgEl) {
  if (res.status === 401) { if (window.openAuth) openAuth("login"); toast(t("loginNeeded"), "err"); return; }
  if (msgEl) { msgEl.textContent = res.error; msgEl.className = "formmsg err"; }
  else toast(res.error, "err");
}
function okMsg(el, text) { el.textContent = text; el.className = "formmsg ok"; }

/* ---------------- Тіл ---------------- */
function setLanguage() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach(el => { const v = T[lang][el.dataset.i18n] || T.en[el.dataset.i18n]; if (v) el.innerHTML = v; });
  $("#language").value = lang;
  try { localStorage.setItem("ecopulse-lang", lang); } catch (e) { }
  fillSelects();
  $("#fSearch").placeholder = t("searchPh");
}
function fillSelects() {
  const keep = el => el.value;
  const rc = $("#reportCategory"), v1 = keep(rc);
  rc.innerHTML = CATEGORIES.map(([v, k]) => `<option value="${v}">${t(k)}</option>`).join(""); if (v1) rc.value = v1;
  const fs = $("#fStatus"), v2 = keep(fs);
  fs.innerHTML = `<option value="">${t("allStatuses")}</option>` + STATUSES.map(([v, k]) => `<option value="${v}">${t(k)}</option>`).join(""); fs.value = v2 || "";
  const fc = $("#fCategory"), v3 = keep(fc);
  fc.innerHTML = `<option value="">${t("allCategories")}</option>` + CATEGORIES.map(([v, k]) => `<option value="${v}">${t(k)}</option>`).join(""); fc.value = v3 || "";
}
$("#language").addEventListener("change", e => { lang = e.target.value; setLanguage(); renderAll(); if (window.renderAuthBox) renderAuthBox(); });

/* ---------------- Карта ---------------- */
const map = L.map("mapView").setView([43.2389, 76.8897], 12);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
const reportLayer = L.layerGroup().addTo(map), eventLayer = L.layerGroup().addTo(map);
const markers = {}; let userMarker = null, pickMarker = null;
const STATUS_COLOR = { "Open": "#d9622b", "In Progress": "#d3a21a", "Resolved": "#24865c" };

function setReportLocation(lat, lng) {
  $("#reportLat").value = lat.toFixed(6); $("#reportLng").value = lng.toFixed(6);
  $("#reportCoords").textContent = t("locationSet", { lat: lat.toFixed(4), lng: lng.toFixed(4) });
  if (pickMarker) map.removeLayer(pickMarker);
  pickMarker = L.circleMarker([lat, lng], { radius: 8, color: "#fff", weight: 3, fillColor: "#176b4b", fillOpacity: 1 }).addTo(map);
}
map.on("click", e => setReportLocation(e.latlng.lat, e.latlng.lng));

function locate() {
  if (!navigator.geolocation) { toast(t("geoUnsupported"), "err"); return; }
  $("#locationStatus").textContent = t("geoWaiting");
  navigator.geolocation.getCurrentPosition(p => {
    const { latitude, longitude } = p.coords;
    map.setView([latitude, longitude], 14);
    if (userMarker) map.removeLayer(userMarker);
    userMarker = L.circleMarker([latitude, longitude], { radius: 9, color: "#fff", weight: 3, fillColor: "#2676d2", fillOpacity: 1 }).addTo(map).bindPopup(t("youAreHere")).openPopup();
    $("#locationStatus").textContent = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
    setReportLocation(latitude, longitude); toast(t("locAdded"));
  }, err => { const m = err.code === 1 ? t("geoDenied") : t("geoFail"); $("#locationStatus").textContent = m; toast(m, "err"); },
    { enableHighAccuracy: true, timeout: 10000 });
}
$("#locBtn").addEventListener("click", locate); $("#locBtn2").addEventListener("click", locate);

function renderMap() {
  reportLayer.clearLayers(); eventLayer.clearLayers();
  state.reports.forEach(r => {
    if (r.lat == null || r.lng == null) return;
    markers[r.id] = L.circleMarker([r.lat, r.lng], { radius: 9, color: "#fff", weight: 2, fillColor: STATUS_COLOR[r.status] || "#555", fillOpacity: .95 })
      .addTo(reportLayer).bindPopup(`<b>${safe(r.title)}</b><br>${safe(categoryLabel(r.category))} · ${safe(statusLabel(r.status))}<br>${safe(r.city)}, ${safe(r.country)}`);
  });
  state.events.forEach(e => {
    if (e.lat == null || e.lng == null) return;
    L.marker([e.lat, e.lng]).addTo(eventLayer).bindPopup(`<b>📅 ${safe(e.title)}</b><br>${safe(fmtDate(e.event_date))} · ${safe(e.city)}`);
  });
}

/* ---------------- Деректерді жүктеу ---------------- */
async function loadPublic() {
  const [reports, stats, events] = await Promise.all([
    api("/api/reports"), api("/api/stats"), api("/api/events?upcoming_only=true")]);
  const failed = [reports, stats, events].find(r => !r.ok);
  $("#loadError").classList.toggle("hidden", !failed);
  if (failed) { $("#loadErrorDetail").textContent = failed.error; return false; }
  state.reports = reports.data; state.stats = stats.data; state.events = events.data;
  return true;
}
/* Кірген пайдаланушыға: өз волонтер профилі (+ тіркелген іс-шаралар) және волонтер аттары */
async function loadPrivate() {
  state.volunteer = null; state.volunteers = {};
  if (!state.user) return;
  const [me, all] = await Promise.all([api("/api/volunteers/me"), api("/api/volunteers")]);
  if (all.ok) all.data.forEach(v => { state.volunteers[v.id] = v; });
  if (me.ok) {
    const detail = await api(`/api/volunteers/${me.data.id}`);
    state.volunteer = detail.ok ? detail.data : { ...me.data, events: [], active_reports: [] };
  }
}
async function refresh() {
  await Promise.all([loadPublic(), loadPrivate()]);
  renderAll();
  if (isAdmin()) loadUsers();
}
window.refresh = refresh;
$("#retryBtn").addEventListener("click", e => busy(e.target, refresh));

function renderAll() {
  const s = state.stats;
  if (s) {
    $("#reportCount").textContent = s.reports_total;
    $("#resolvedCount").textContent = s.reports_by_status["Resolved"] || 0;
    $("#volunteerCount").textContent = s.volunteers_total;
  }
  $("#eventCount").textContent = state.events.length;
  renderVisibility(); renderMap(); renderReports(); renderEvents(); renderProfile();
}
function renderVisibility() {
  const logged = !!state.user;
  $("#reportLoginNote").classList.toggle("hidden", logged);
  $("#volLoginNote").classList.toggle("hidden", logged);
  $("#fMineWrap").classList.toggle("hidden", !logged);
  ["#navAdmin", "#admin", "#eventCreate"].forEach(sel => $(sel).classList.toggle("hidden", !isAdmin()));
}

/* ---------------- Reports ---------------- */
function canEditReport(r) { return state.user && (isAdmin() || r.owner_id === state.user.id); }
function canResolve(r) { return r.status === "In Progress" && (isAdmin() || (state.volunteer && r.assigned_volunteer_id === state.volunteer.id)); }

function renderReports() {
  const st = $("#fStatus").value, cat = $("#fCategory").value, q = $("#fSearch").value.trim().toLowerCase(), mine = $("#fMine").checked;
  const list = state.reports.filter(r => (!st || r.status === st) && (!cat || r.category === cat)
    && (!q || (r.title + " " + r.description + " " + r.city).toLowerCase().includes(q))
    && (!mine || (state.user && (r.owner_id === state.user.id || (state.volunteer && r.assigned_volunteer_id === state.volunteer.id)))));
  if (!list.length) { $("#reportList").innerHTML = `<p class="empty">${t("noReports")}</p>`; return; }
  $("#reportList").innerHTML = list.map(r => {
    const v = r.assigned_volunteer_id ? state.volunteers[r.assigned_volunteer_id] : null;
    const assigned = r.assigned_volunteer_id ? `<div class="meta">🙋 ${t("assignedTo")}: <b>${safe(v ? v.name : "#" + r.assigned_volunteer_id)}</b></div>` : "";
    const own = state.user && r.owner_id === state.user.id ? ` · <span class="mine">${t("byYou")}</span>` : "";
    const btns = [];
    if (r.lat != null) btns.push(`<button class="chip" data-act="map" data-id="${r.id}">📍 ${t("showOnMap")}</button>`);
    if (canEditReport(r) && r.status !== "Resolved") btns.push(`<button class="chip" data-act="edit" data-id="${r.id}">✎ ${t("edit")}</button>`);
    if (isAdmin() && r.status === "Open") btns.push(`<button class="chip strong" data-act="assign" data-id="${r.id}">${t("assign")}</button>`);
    if (canResolve(r)) btns.push(`<button class="chip strong" data-act="resolve" data-id="${r.id}">✓ ${t("resolve")}</button>`);
    if (isAdmin() && r.status === "Resolved") btns.push(`<button class="chip" data-act="reopen" data-id="${r.id}">↺ ${t("reopen")}</button>`);
    if (canEditReport(r) && r.status !== "In Progress") btns.push(`<button class="chip danger" data-act="delete" data-id="${r.id}">${t("del")}</button>`);
    return `<article class="report-card"><div class="cardtop"><span class="badge cat">${safe(categoryLabel(r.category))}</span><span class="badge st-${r.status.replace(" ", "")}">${safe(statusLabel(r.status))}</span></div>
      <h3>${safe(r.title)}</h3><p>${safe(r.description)}</p>
      <div class="meta">📍 ${safe(r.city)}, ${safe(r.country)} · ${t("reportedOn")} ${safe(fmtDate(r.created_at))}${own}</div>${assigned}
      <div class="cardbtns">${btns.join("")}</div></article>`;
  }).join("");
}
$("#reportFilters").addEventListener("input", renderReports);
$("#reportFilters").addEventListener("submit", e => e.preventDefault());

$("#reportList").addEventListener("click", async e => {
  const btn = e.target.closest("button[data-act]"); if (!btn) return;
  const r = state.reports.find(x => x.id === Number(btn.dataset.id)); if (!r) return;
  const act = btn.dataset.act;
  if (act === "map") { map.setView([r.lat, r.lng], 15); markers[r.id] && markers[r.id].openPopup(); $("#map").scrollIntoView({ behavior: "smooth" }); return; }
  if (act === "edit") return editReport(r);
  if (act === "assign") return assignReport(r);
  if (act === "delete") {
    if (!confirm(t("confirmDelete"))) return;
    const res = await busy(btn, () => api(`/api/reports/${r.id}`, { method: "DELETE" }));
    if (!res.ok) return showError(res);
    toast(t("deleted")); return refresh();
  }
  if (act === "resolve" || act === "reopen") {
    const res = await busy(btn, () => api(`/api/reports/${r.id}/${act}`, { method: "PATCH" }));
    if (!res.ok) return showError(res);
    toast(t(act === "resolve" ? "resolvedOk" : "reopenedOk")); return refresh();
  }
});

$("#reportForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, msg = $("#reportMsg"); msg.textContent = "";
  if (!getToken()) { openAuth("login"); return; }
  if (!form.reportValidity()) return;
  const f = formData(form);
  f.lat = f.lat ? Number(f.lat) : null; f.lng = f.lng ? Number(f.lng) : null;
  const res = await busy(form.querySelector("[type=submit]"), () => api("/api/reports", { body: f }));
  if (!res.ok) return showError(res, msg);
  okMsg(msg, t("reportAdded"));
  form.reset(); $("#reportCity").value = "Almaty"; $("#reportCountry").value = "Kazakhstan"; $("#reportCoords").textContent = "";
  if (pickMarker) { map.removeLayer(pickMarker); pickMarker = null; }
  await refresh();
  if (res.data.lat != null) map.setView([res.data.lat, res.data.lng], 14);
});

/* ---------------- Әмбебап модаль ---------------- */
let modalSubmit = null;
function openModal(title, bodyHtml, onSubmit, { okText, hideOk } = {}) {
  $("#modalTitle").textContent = title; $("#modalBody").innerHTML = bodyHtml;
  $("#modalMsg").textContent = ""; $("#modalMsg").className = "formmsg";
  $("#modalOk").textContent = okText || t("save"); $("#modalOk").classList.toggle("hidden", !!hideOk);
  $("#modalCancel").textContent = hideOk ? t("close") : t("cancel");
  modalSubmit = onSubmit; $("#modal").showModal();
}
$("#modalCancel").addEventListener("click", () => $("#modal").close());
$("#modalForm").addEventListener("submit", async e => {
  e.preventDefault(); if (!modalSubmit) return;
  if (!e.target.reportValidity()) return;
  const res = await busy($("#modalOk"), () => modalSubmit(formData(e.target)));
  if (res && !res.ok) return showError(res, $("#modalMsg"));
  $("#modal").close();
});

function editReport(r) {
  openModal(t("editReport"), `
    <label>${t("issueName")}</label><input name="title" required minlength="3" maxlength="120" value="${safe(r.title)}">
    <label>${t("category")}</label><select name="category">${CATEGORIES.map(([v, k]) => `<option value="${v}" ${v === r.category ? "selected" : ""}>${t(k)}</option>`).join("")}</select>
    <label>${t("description")}</label><textarea name="description" required minlength="5" maxlength="1000">${safe(r.description)}</textarea>`,
    async f => { const res = await api(`/api/reports/${r.id}`, { method: "PATCH", body: f }); if (res.ok) { toast(t("saved")); refresh(); } return res; });
}
async function assignReport(r) {
  const res = await api(`/api/volunteers?city=${encodeURIComponent(r.city)}`);
  if (!res.ok) return showError(res);
  if (!res.data.length) { toast(t("noVolInCity", { city: r.city }), "err"); return; }
  openModal(`${t("assignTitle")}: ${r.title}`, `<label>${t("chooseVolunteer")}</label><select name="volunteer_id">${res.data.map(v => `<option value="${v.id}">${safe(v.name)} — ${safe(v.city)} (${safe(v.email)})</option>`).join("")}</select>`,
    async f => { const out = await api(`/api/reports/${r.id}/assign`, { body: { volunteer_id: Number(f.volunteer_id) } }); if (out.ok) { toast(t("assignedOk")); refresh(); } return out; },
    { okText: t("assign") });
}

/* ---------------- Events ---------------- */
function renderEvents() {
  if (!state.events.length) { $("#eventGrid").innerHTML = `<p class="empty">${t("noEvents")}</p>`; return; }
  const mine = new Set(state.volunteer ? state.volunteer.events : []);
  $("#eventGrid").innerHTML = state.events.map(e => {
    const joined = mine.has(e.id);
    const btns = [];
    if (joined) btns.push(`<button class="outline" data-act="leave" data-id="${e.id}">${t("leaveEvent")}</button>`);
    else btns.push(`<button class="outline join-btn" data-act="join" data-id="${e.id}" ${e.spots_left <= 0 ? "disabled" : ""}>${e.spots_left <= 0 ? t("full") : t("joinEvent")}</button>`);
    if (state.user) btns.push(`<button class="chip" data-act="people" data-id="${e.id}">👥 ${t("participants")}</button>`);
    if (isAdmin()) btns.push(`<button class="chip danger" data-act="delete" data-id="${e.id}">${t("del")}</button>`);
    return `<article class="event-card ${joined ? "joined" : ""}"><div class="date">📅 ${safe(fmtDate(e.event_date))}${joined ? " · ✓" : ""}</div><h3>${safe(e.title)}</h3><p>${safe(e.description)}</p>
      <small>📍 ${safe(e.city)}, ${safe(e.country)}</small><div class="spots"><div style="width:${Math.min(100, 100 * e.registered_count / e.capacity)}%"></div></div>
      <small>${t("spotsLeft", { n: e.spots_left, cap: e.capacity })}</small><div class="cardbtns">${btns.join("")}</div></article>`;
  }).join("");
}

$("#eventGrid").addEventListener("click", async e => {
  const btn = e.target.closest("button[data-act]"); if (!btn) return;
  const ev = state.events.find(x => x.id === Number(btn.dataset.id)); if (!ev) return;
  const act = btn.dataset.act;
  if (act === "join") {
    if (!state.user) { openAuth("login"); return; }
    if (!state.volunteer) { toast(t("needProfile"), "err"); $("#volunteer").scrollIntoView({ behavior: "smooth" }); return; }
    const res = await busy(btn, () => api(`/api/events/${ev.id}/registrations`, { body: { volunteer_id: state.volunteer.id } }));
    if (!res.ok) return showError(res);
    toast(t("joined")); return refresh();
  }
  if (act === "leave") {
    const res = await busy(btn, () => api(`/api/events/${ev.id}/registrations/${state.volunteer.id}`, { method: "DELETE" }));
    if (!res.ok) return showError(res);
    toast(t("left")); return refresh();
  }
  if (act === "people") {
    const res = await busy(btn, () => api(`/api/events/${ev.id}/volunteers`));
    if (!res.ok) return showError(res);
    const body = res.data.length ? `<ul class="plist">${res.data.map(v => `<li><b>${safe(v.name)}</b> · ${safe(v.city)}${v.skills ? ` · <span class="muted">${safe(v.skills)}</span>` : ""}</li>`).join("")}</ul>` : `<p class="muted">${t("noParticipants")}</p>`;
    return openModal(`${t("participants")}: ${ev.title}`, body, null, { hideOk: true });
  }
  if (act === "delete") {
    if (!confirm(t("confirmDelete"))) return;
    const res = await busy(btn, () => api(`/api/events/${ev.id}`, { method: "DELETE" }));
    if (!res.ok) return showError(res);
    toast(t("deleted")); return refresh();
  }
});

$("#eventForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, msg = $("#eventMsg"); msg.textContent = "";
  if (!form.reportValidity()) return;
  const f = formData(form); f.capacity = Number(f.capacity);
  const res = await busy(form.querySelector("[type=submit]"), () => api("/api/events", { body: f }));
  if (!res.ok) return showError(res, msg);
  okMsg(msg, t("eventCreated")); form.reset(); refresh();
});

/* ---------------- Волонтер профилі ---------------- */
function renderProfile() {
  const v = state.volunteer, card = $("#profileCard"), form = $("#volunteerForm");
  card.classList.toggle("hidden", !v); form.classList.toggle("hidden", !!v);
  if (!v) return;
  const evNames = (v.events || []).map(id => (state.events.find(e => e.id === id) || {}).title || "#" + id);
  card.innerHTML = `<h3>🙋 ${t("myProfile")}</h3>
    <p><b>${safe(v.name)}</b> · ${safe(v.city)}, ${safe(v.country)}</p><p class="muted">${safe(v.email)}${v.skills ? " · " + safe(v.skills) : ""}</p>
    <p class="small">📅 ${t("myEvents")}: ${evNames.length ? evNames.map(safe).join(", ") : t("noneYet")}</p>
    <p class="small">🧹 ${t("myTasks")}: ${(v.active_reports || []).length ? v.active_reports.map(id => "#" + id).join(", ") : t("noneYet")}</p>
    <div class="cardbtns"><button class="chip" id="profEdit">✎ ${t("editProfile")}</button><button class="chip danger" id="profDelete">${t("deleteProfile")}</button></div>`;
  $("#profEdit").onclick = () => openModal(t("editProfile"), `
    <label>${t("fullName")}</label><input name="name" required minlength="2" maxlength="80" value="${safe(v.name)}">
    <div class="formrow"><div><label>${t("city")}</label><input name="city" required minlength="2" value="${safe(v.city)}"></div><div><label>${t("country")}</label><input name="country" required minlength="2" value="${safe(v.country)}"></div></div>
    <label>${t("skills")}</label><input name="skills" maxlength="300" value="${safe(v.skills)}">`,
    async f => { const res = await api(`/api/volunteers/${v.id}`, { method: "PATCH", body: f }); if (res.ok) { toast(t("saved")); refresh(); } return res; });
  $("#profDelete").onclick = async e => {
    if (!confirm(t("confirmDelete"))) return;
    const res = await busy(e.target, () => api(`/api/volunteers/${v.id}`, { method: "DELETE" }));
    if (!res.ok) return showError(res);
    toast(t("profileDeleted")); refresh();
  };
}

$("#volunteerForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, msg = $("#volMsg"); msg.textContent = "";
  if (!getToken()) { openAuth("signup"); return; }
  if (!form.reportValidity()) return;
  const res = await busy(form.querySelector("[type=submit]"), () => api("/api/volunteers", { body: formData(form) }));
  if (!res.ok) return showError(res, msg);
  form.reset(); toast(t("profileCreated")); refresh();
});

/* ---------------- Admin: пайдаланушылар ---------------- */
async function loadUsers() {
  const res = await api("/api/users");
  if (!res.ok) { $("#userRows").innerHTML = `<tr><td colspan="5" class="err">${safe(res.error)}</td></tr>`; return; }
  $("#userRows").innerHTML = res.data.map(u => `<tr><td>${u.id}</td><td><b>${safe(u.username)}</b>${u.id === state.user.id ? ` <span class="muted">(${t("you")})</span>` : ""}</td><td>${safe(u.email)}</td>
    <td><select data-user="${u.id}" ${u.id === state.user.id ? "disabled" : ""}><option value="user" ${u.role === "user" ? "selected" : ""}>user</option><option value="admin" ${u.role === "admin" ? "selected" : ""}>admin</option></select></td><td>${safe(fmtDate(u.created_at))}</td></tr>`).join("");
}
$("#userRows").addEventListener("change", async e => {
  const sel = e.target.closest("select[data-user]"); if (!sel) return;
  sel.disabled = true;
  const res = await api(`/api/users/${sel.dataset.user}/role`, { method: "PATCH", body: { role: sel.value } });
  sel.disabled = false;
  if (!res.ok) { showError(res); return loadUsers(); }
  toast(t("roleChanged"));
});

/* Бэкенд бөлек доменде болса, "Developer API" сілтемесі сол доменге бағытталады */
if (API_BASE) $("#apiDocsLink").href = API_BASE + "/docs";
setLanguage();
