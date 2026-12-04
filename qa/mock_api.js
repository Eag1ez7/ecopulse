// QA үшін жалған API (FastAPI жоқ ортада фронтендті тексеру үшін). Бөлек порттарда:
// 5500 - статикалық фронтенд (config.js -> http://localhost:8001), 8001 - API + CORS
const http = require("http"), fs = require("fs"), path = require("path");
const FRONT = process.argv[2];
let id = { u: 1, r: 1, v: 1, e: 1 };
const users = [], reports = [], vols = [], events = [], regs = [];
const tokens = {};
function addUser(email, username, password, role = "user") { const u = { id: id.u++, email, username, password, role, is_active: true, created_at: new Date().toISOString() }; users.push(u); return u; }
addUser("admin@x.com", "admin", "Admin12345", "admin");
events.push({ id: id.e++, title: "Almaty Park Cleanup", description: "Cleanup day", city: "Almaty", country: "Kazakhstan", event_date: "2030-01-10", lat: 43.2, lng: 76.9, capacity: 2 });
reports.push({ id: id.r++, title: "Seed report", description: "Seeded one", category: "Waste", city: "Almaty", country: "Kazakhstan", lat: 43.22, lng: 76.93, status: "Open", assigned_volunteer_id: null, owner_id: null, created_at: new Date().toISOString(), resolved_at: null });
const evOut = e => { const c = regs.filter(r => r.event_id === e.id).length; return { ...e, registered_count: c, spots_left: e.capacity - c }; };
const userOut = u => { const { password, ...rest } = u; return rest; };

function send(res, status, data) { res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "X-Request-ID", "X-Request-ID": "mock" + Math.random().toString(16).slice(2, 8) }); res.end(data === undefined ? "" : JSON.stringify(data)); }
const err = (res, s, d) => send(res, s, { detail: d });

http.createServer((req, res) => {
  const fp = path.join(FRONT, req.url.split("?")[0] === "/" ? "index.html" : req.url.split("?")[0]);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    const type = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css" }[path.extname(fp)] || "text/plain";
    res.writeHead(200, { "Content-Type": type });
    return res.end(req.url.startsWith("/config.js") ? 'window.ECOPULSE_API_BASE="http://localhost:8001";' : fs.readFileSync(fp));
  }
  res.writeHead(404); res.end();
}).listen(5500);

http.createServer((req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE" }); return res.end(); }
  let raw = ""; req.on("data", c => raw += c); req.on("end", () => {
    const url = new URL(req.url, "http://x"), p = url.pathname, m = req.method;
    let body = {}; try { body = req.headers["content-type"]?.includes("json") ? JSON.parse(raw || "{}") : Object.fromEntries(new URLSearchParams(raw)); } catch (e) { }
    const tok = (req.headers.authorization || "").replace("Bearer ", ""); const me = tokens[tok];
    const need = () => { if (!me) { err(res, 401, "Not authenticated."); return false; } return true; };
    const admin = () => { if (!need()) return false; if (me.role !== "admin") { err(res, 403, "Administrator privileges required."); return false; } return true; };
    let mm;
    if (p === "/api/stats") { const by = { "Open": 0, "In Progress": 0, "Resolved": 0 }; reports.forEach(r => by[r.status]++); return send(res, 200, { reports_total: reports.length, reports_by_status: by, volunteers_total: vols.length, events_total: events.length, registrations_total: regs.length }); }
    if (p === "/auth/register") { if (users.find(u => u.email === body.email)) return err(res, 409, "This email is already registered."); if ((body.password || "").length < 8) return send(res, 422, { detail: [{ loc: ["body", "password"], msg: "String should have at least 8 characters" }] }); return send(res, 201, userOut(addUser(body.email, body.username.toLowerCase(), body.password))); }
    if (p === "/auth/login") { const u = users.find(u => (u.username === body.username.toLowerCase() || u.email === body.username) && u.password === body.password); if (!u) return err(res, 401, "Incorrect username/email or password."); const tk = "tk" + u.id + Math.random(); tokens[tk] = u; return send(res, 200, { access_token: tk, token_type: "bearer" }); }
    if (p === "/auth/me") { if (!need()) return; return send(res, 200, userOut(me)); }
    if (p === "/api/reports" && m === "GET") return send(res, 200, [...reports].reverse());
    if (p === "/api/reports" && m === "POST") { if (!need()) return; const r = { id: id.r++, ...body, status: "Open", assigned_volunteer_id: null, owner_id: me.id, created_at: new Date().toISOString(), resolved_at: null }; reports.push(r); return send(res, 201, r); }
    if ((mm = p.match(/^\/api\/reports\/(\d+)(\/(\w+))?$/))) {
      const r = reports.find(x => x.id === +mm[1]); if (!r) return err(res, 404, "Report not found."); if (!need()) return;
      const act = mm[3];
      if (!act && m === "PATCH") { if (me.role !== "admin" && r.owner_id !== me.id) return err(res, 403, "You can only edit your own reports."); Object.assign(r, body); return send(res, 200, r); }
      if (!act && m === "DELETE") { if (me.role !== "admin" && r.owner_id !== me.id) return err(res, 403, "You can only delete your own reports."); if (r.status === "In Progress") return err(res, 409, "Report is in progress."); reports.splice(reports.indexOf(r), 1); return send(res, 200, { message: "Report deleted." }); }
      if (act === "assign") { if (me.role !== "admin") return err(res, 403, "Administrator privileges required."); r.assigned_volunteer_id = body.volunteer_id; r.status = "In Progress"; return send(res, 200, r); }
      if (act === "resolve") { const v = vols.find(v => v.id === r.assigned_volunteer_id); if (me.role !== "admin" && (!v || v.user_id !== me.id)) return err(res, 403, "Only an administrator or the assigned volunteer can resolve this report."); r.status = "Resolved"; return send(res, 200, r); }
      if (act === "reopen") { if (me.role !== "admin") return err(res, 403, "Administrator privileges required."); r.status = "Open"; r.assigned_volunteer_id = null; return send(res, 200, r); }
    }
    if (p === "/api/events" && m === "GET") return send(res, 200, events.map(evOut));
    if (p === "/api/events" && m === "POST") { if (!admin()) return; const e = { id: id.e++, lat: null, lng: null, ...body }; events.push(e); return send(res, 201, evOut(e)); }
    if ((mm = p.match(/^\/api\/events\/(\d+)$/)) && m === "DELETE") { if (!admin()) return; const e = events.find(x => x.id === +mm[1]); if (regs.some(r => r.event_id === e.id)) return err(res, 409, "Event has registered volunteers. Unregister them first."); events.splice(events.indexOf(e), 1); return send(res, 200, { message: "Event deleted." }); }
    if ((mm = p.match(/^\/api\/events\/(\d+)\/volunteers$/))) { if (!need()) return; return send(res, 200, regs.filter(r => r.event_id === +mm[1]).map(r => vols.find(v => v.id === r.volunteer_id))); }
    if ((mm = p.match(/^\/api\/events\/(\d+)\/registrations$/))) { if (!need()) return; const e = events.find(x => x.id === +mm[1]); if (regs.some(r => r.event_id === e.id && r.volunteer_id === body.volunteer_id)) return err(res, 409, "Volunteer is already registered for this event."); if (regs.filter(r => r.event_id === e.id).length >= e.capacity) return err(res, 409, "Event is full."); regs.push({ event_id: e.id, volunteer_id: body.volunteer_id }); return send(res, 201, { event_id: e.id, volunteer_id: body.volunteer_id, message: "Volunteer registered successfully." }); }
    if ((mm = p.match(/^\/api\/events\/(\d+)\/registrations\/(\d+)$/))) { if (!need()) return; const i = regs.findIndex(r => r.event_id === +mm[1] && r.volunteer_id === +mm[2]); regs.splice(i, 1); return send(res, 200, { message: "Registration cancelled." }); }
    if (p.startsWith("/api/volunteers")) {
      if (!need()) return;
      if (p === "/api/volunteers" && m === "GET") { const c = url.searchParams.get("city"); return send(res, 200, vols.filter(v => !c || v.city.toLowerCase() === c.toLowerCase())); }
      if (p === "/api/volunteers" && m === "POST") { if (vols.find(v => v.user_id === me.id)) return err(res, 409, "You already have a volunteer profile."); const v = { id: id.v++, ...body, email: me.email, user_id: me.id, created_at: new Date().toISOString() }; vols.push(v); return send(res, 201, v); }
      if (p === "/api/volunteers/me") { const v = vols.find(v => v.user_id === me.id); return v ? send(res, 200, v) : err(res, 404, "You do not have a volunteer profile yet."); }
      mm = p.match(/^\/api\/volunteers\/(\d+)$/); const v = vols.find(x => x.id === +mm[1]); if (!v) return err(res, 404, "Volunteer not found.");
      if (m === "GET") return send(res, 200, { ...v, active_reports: reports.filter(r => r.assigned_volunteer_id === v.id && r.status === "In Progress").map(r => r.id), events: regs.filter(r => r.volunteer_id === v.id).map(r => r.event_id) });
      if (m === "PATCH") { Object.assign(v, body); return send(res, 200, v); }
      if (m === "DELETE") { vols.splice(vols.indexOf(v), 1); return send(res, 200, { message: "Volunteer deleted." }); }
    }
    if (p === "/api/users") { if (!admin()) return; return send(res, 200, users.map(userOut)); }
    if ((mm = p.match(/^\/api\/users\/(\d+)\/role$/))) { if (!admin()) return; const u = users.find(x => x.id === +mm[1]); u.role = body.role; return send(res, 200, userOut(u)); }
    if (p === "/boom") return err(res, 500, "Internal server error.");
    err(res, 404, "Not Found");
  });
}).listen(8001, () => console.log("mock up"));
