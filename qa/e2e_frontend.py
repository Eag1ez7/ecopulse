# Фронтендтің E2E тесті (Playwright). Іске қосу: README-дегі "QA" бөлімін қараңыз.
import sys, time
from playwright.sync_api import sync_playwright

LEAFLET_STUB = """
window.L=(function(){const chain=()=>{const o={addTo:()=>o,bindPopup:()=>o,openPopup:()=>o,setView:()=>o,on:()=>o,clearLayers:()=>o};return o};
return {map:()=>{const m=chain();m.removeLayer=()=>m;return m},tileLayer:chain,layerGroup:chain,circleMarker:chain,marker:chain}})();
"""
errors = []
def step(name): print("--", name)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text))
    pg.route("**/unpkg.com/**", lambda r: r.fulfill(body=LEAFLET_STUB if r.request.url.endswith(".js") else "", content_type="application/javascript" if r.request.url.endswith(".js") else "text/css"))
    pg.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    pg.on("dialog", lambda d: d.accept())  # confirm()
    pg.goto("http://localhost:5500/?debug=1"); pg.wait_for_timeout(800)

    step("public data from API on other origin")
    assert pg.text_content("#reportCount") == "1", pg.text_content("#reportCount")
    assert "Seed report" in pg.text_content("#reportList")
    assert "Almaty Park Cleanup" in pg.text_content("#eventGrid")
    assert pg.is_visible("#reportLoginNote")
    assert not pg.is_visible("#admin")

    step("anonymous submit -> login dialog")
    pg.fill("#reportForm [name=title]", "Trash at lake"); pg.fill("#reportForm [name=description]", "Lots of trash")
    pg.click("#reportForm [type=submit]"); pg.wait_for_timeout(200)
    assert pg.is_visible("#authDialog")

    step("signup validation + server 409")
    pg.click("#authSwitch")
    pg.fill("#authForm [name=email]", "admin@x.com"); pg.fill("#authForm [name=username]", "alice"); pg.fill("#authForm [name=password]", "short")
    pg.click("#authSubmit"); assert "8" in pg.text_content("#authMsg"), pg.text_content("#authMsg")
    pg.fill("#authForm [name=password]", "Passw0rd123"); pg.click("#authSubmit"); pg.wait_for_timeout(300)
    assert "already registered" in pg.text_content("#authMsg"), pg.text_content("#authMsg")
    pg.fill("#authForm [name=email]", "alice@x.com"); pg.click("#authSubmit"); pg.wait_for_timeout(600)
    assert not pg.is_visible("#authDialog"); assert "alice" in pg.text_content("#authBox")

    step("create report as alice")
    pg.fill("#reportForm [name=title]", "Trash at lake"); pg.fill("#reportForm [name=description]", "Lots of trash")
    pg.click("#reportForm [type=submit]"); pg.wait_for_timeout(500)
    assert "Thanks" in pg.text_content("#reportMsg"); assert pg.text_content("#reportCount") == "2"
    card = pg.locator(".report-card", has_text="Trash at lake")
    assert card.locator("[data-act=edit]").count() == 1
    assert pg.locator(".report-card", has_text="Seed report").locator("[data-act=edit]").count() == 0

    step("edit report")
    card.locator("[data-act=edit]").click(); pg.fill("#modal [name=title]", "Trash at the lake"); pg.click("#modalOk"); pg.wait_for_timeout(400)
    assert "Trash at the lake" in pg.text_content("#reportList")

    step("join event without profile -> hint; create profile; join; leave")
    pg.locator("#eventGrid [data-act=join]").first.click(); pg.wait_for_timeout(200)
    assert "profile" in pg.text_content("#toast").lower()
    pg.fill("#volunteerForm [name=name]", "Alice A"); pg.fill("#volunteerForm [name=city]", "Almaty"); pg.fill("#volunteerForm [name=country]", "Kazakhstan")
    pg.click("#volunteerForm [type=submit]"); pg.wait_for_timeout(500)
    assert pg.is_visible("#profileCard") and "Alice A" in pg.text_content("#profileCard")
    pg.locator("#eventGrid [data-act=join]").first.click(); pg.wait_for_timeout(500)
    assert pg.locator("#eventGrid [data-act=leave]").count() == 1
    assert "Almaty Park Cleanup" in pg.text_content("#profileCard")
    pg.locator("#eventGrid [data-act=leave]").first.click(); pg.wait_for_timeout(500)
    assert pg.locator("#eventGrid [data-act=leave]").count() == 0
    pg.locator("#eventGrid [data-act=join]").first.click(); pg.wait_for_timeout(500)

    step("logout -> login as admin")
    pg.click("#logoutBtn"); pg.wait_for_timeout(400)
    assert pg.locator("#reportList [data-act=edit]").count() == 0
    pg.click("#loginBtn"); pg.fill("#authForm [name=username]", "admin"); pg.fill("#authForm [name=password]", "wrongpass1")
    pg.click("#authSubmit"); pg.wait_for_timeout(300); assert "Incorrect" in pg.text_content("#authMsg")
    pg.fill("#authForm [name=password]", "Admin12345"); pg.click("#authSubmit"); pg.wait_for_timeout(700)
    assert pg.is_visible("#admin") and "alice" in pg.text_content("#userRows")

    step("admin assigns alice's report")
    pg.locator(".report-card", has_text="Trash at the lake").locator("[data-act=assign]").click(); pg.wait_for_timeout(300)
    assert "Alice A" in pg.text_content("#modal select"); pg.click("#modalOk"); pg.wait_for_timeout(500)
    c = pg.locator(".report-card", has_text="Trash at the lake")
    assert "In progress" in c.text_content() and "Alice A" in c.text_content()

    step("admin: participants, create event, delete blocked (409)")
    pg.locator("#eventGrid [data-act=people]").first.click(); pg.wait_for_timeout(300)
    assert "Alice A" in pg.text_content("#modalBody"); pg.click("#modalCancel")
    pg.click("#eventCreate summary"); pg.fill("#eventForm [name=title]", "River day"); pg.fill("#eventForm [name=event_date]", "2031-05-05"); pg.fill("#eventForm [name=description]", "Clean the river")
    pg.click("#eventForm [type=submit]"); pg.wait_for_timeout(500); assert "River day" in pg.text_content("#eventGrid")
    pg.locator(".event-card", has_text="Almaty Park Cleanup").locator("[data-act=delete]").click(); pg.wait_for_timeout(400)
    assert "registered volunteers" in pg.text_content("#toast"), pg.text_content("#toast")

    step("admin role change")
    pg.select_option("#userRows select[data-user='2']", "admin"); pg.wait_for_timeout(300)
    assert "Role updated" in pg.text_content("#toast")

    step("alice resolves assigned report (as admin now, also fine) via role->user")
    pg.select_option("#userRows select[data-user='2']", "user"); pg.wait_for_timeout(300)
    pg.click("#logoutBtn"); pg.wait_for_timeout(300)
    pg.click("#loginBtn"); pg.fill("#authForm [name=username]", "alice"); pg.fill("#authForm [name=password]", "Passw0rd123"); pg.click("#authSubmit"); pg.wait_for_timeout(700)
    c = pg.locator(".report-card", has_text="Trash at the lake")
    assert c.locator("[data-act=resolve]").count() == 1; assert c.locator("[data-act=delete]").count() == 0
    c.locator("[data-act=resolve]").click(); pg.wait_for_timeout(500)
    assert "Resolved" in pg.locator(".report-card", has_text="Trash at the lake").text_content()

    step("filters + language")
    pg.select_option("#fStatus", "Open"); assert "Trash at the lake" not in pg.text_content("#reportList"); pg.select_option("#fStatus", "")
    pg.select_option("#language", "kk"); pg.wait_for_timeout(200)
    assert "Хабарламалар" in pg.text_content("nav"); assert "Шешілді" in pg.text_content("#reportList")
    pg.screenshot(path="./shot_kk.png", full_page=True)
    pg.select_option("#language", "en")

    step("expired token -> 401 handled")
    pg.evaluate("localStorage.setItem('ecopulse-token','bogus')")
    pg.evaluate("api('/auth/me')"); pg.wait_for_timeout(300)
    assert "expired" in pg.text_content("#toast").lower(); assert "Log in" in pg.text_content("#authBox")

    step("server 500 shows request id; API down shows network error + retry")
    r = pg.evaluate("api('/boom')"); assert r["status"] == 500 and "id:" in r["error"], r
    pg.route("http://localhost:8001/**", lambda r: r.abort())
    pg.reload(); pg.wait_for_timeout(800)
    assert pg.is_visible("#loadError"), "load error banner"
    print("   ", pg.text_content("#loadError").strip()[:120])
    pg.unroute("http://localhost:8001/**"); pg.click("#retryBtn"); pg.wait_for_timeout(600)
    assert not pg.is_visible("#loadError")

    pg.set_viewport_size({"width": 1300, "height": 900}); pg.goto("http://localhost:5500/#reports"); pg.wait_for_timeout(700)
    pg.screenshot(path="./shot_en.png", full_page=True)
    b.close()

print("JS errors:", errors or "none")
print("ALL OK")
