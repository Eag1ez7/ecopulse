# EcoPulse

Қоршаған орта хабарламалары, волонтерлер және іс-шаралар платформасы.

**Assignment 8 — Full-Stack Integration & Deployment:** фронтенд FastAPI бэкендке толық қосылды,
JWT аутентификация UI арқылы жұмыс істейді, Assignment 7-дегі рұқсат ережелері интерфейсте сақталады,
жоба бұлтқа деплойлауға дайын (Render: PostgreSQL + API + Static Site).

| Құжат | Мазмұны |
|---|---|
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Render-ге қадамдық деплой, environment variables, тексеру |
| [`DEBUGGING.md`](DEBUGGING.md) | Табылған және түзетілген қателер, debug құралдары, AI қолдану |
| [`backend/README.md`](backend/README.md) | API, дерекқор схемасы, рұқсаттар матрицасы (Assignment 6–7) |

## Архитектура
```
 Браузер (frontend/)                       FastAPI (backend/)                 PostgreSQL
 index.html + app.js ──fetch + JWT──►  /auth/*  /api/*  (CORS)  ──SQLAlchemy──►  users, reports,
 config.js: API_BASE                   routers → services → models               volunteers, events,
 api.js: Bearer токен, қате өңдеу      Alembic migration-дар                      registrations
```
Фронтенд екі режимде жұмыс істейді:
1. **Бір домен** — FastAPI `frontend/` папкасын өзі береді (`API_BASE = ""`), CORS керек емес.
2. **Бөлек домендер** — фронтенд Static Site-та, `config.js`-тегі `API_BASE` бэкенд URL-ін көрсетеді,
   бэкенд `CORS_ORIGINS` арқылы сол доменге рұқсат береді.

## Құрылым
```
ecopulse-project/
├── render.yaml            # Render Blueprint: DB + API + фронтенд
├── backend/
│   ├── main.py            # CORS, request-id лог, қате өңдегіштер, фронтендті беру
│   ├── start.sh           # деплой старты: alembic upgrade → seed → uvicorn
│   ├── Dockerfile         # балама деплой (Railway / Fly.io / VPS)
│   ├── app/               # config, models, schemas, routers, services, permissions
│   └── tests/             # pytest (auth, permissions, api, integration)
├── frontend/
│   ├── index.html, style.css
│   ├── config.js          # API_BASE (деплойда build.sh жасайды)
│   ├── build.sh           # API_BASE_URL env → config.js
│   ├── api.js             # API клиенті: JWT, timeout, қате форматы, 401 өңдеу
│   ├── i18n.js            # EN / RU / ҚАЗ
│   ├── app.js             # карта, хабарламалар, іс-шаралар, профиль, admin панелі
│   └── auth.js            # тіркелу / кіру / шығу
├── qa/                    # фронтендтің E2E тесті (Playwright + жалған API)
└── .github/workflows/ci.yml
```

## Интерфейстегі функциялар
| Функция | Кім | API |
|---|---|---|
| Тіркелу / кіру / шығу, сессия бітсе автоматты шығу | барлығы | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Карта: хабарламалар (статус түсімен) және іс-шаралар; картаны басып орын таңдау | барлығы | `GET /api/reports`, `GET /api/events` |
| Статистика | барлығы | `GET /api/stats` |
| Хабарлама жіберу | кірген user | `POST /api/reports` |
| Хабарламаларды сүзу (статус, санат, іздеу, «тек менікі») | барлығы | клиент жағында |
| Өз хабарламасын өзгерту / өшіру | иесі, admin | `PATCH/DELETE /api/reports/{id}` |
| Волонтер тағайындау, қайта ашу | admin | `POST .../assign`, `PATCH .../reopen` |
| Шешілді деп белгілеу | тағайындалған волонтер, admin | `PATCH .../resolve` |
| Волонтер профилін құру / өзгерту / өшіру | кірген user (тек өзінікі) | `POST/PATCH/DELETE /api/volunteers` |
| Іс-шараға тіркелу / бас тарту | профилі бар user | `POST/DELETE /api/events/{id}/registrations` |
| Қатысушыларды көру | кірген user | `GET /api/events/{id}/volunteers` |
| Іс-шара құру / өшіру | admin | `POST/DELETE /api/events` |
| Пайдаланушылар тізімі, рөл өзгерту | admin | `GET /api/users`, `PATCH /api/users/{id}/role` |

Батырмалар рұқсат ережелері бойынша көрсетіледі/жасырылады, бірақ **нақты тексеру әрқашан серверде**:
UI-ды айналып өтсе де, бэкенд 401/403 қайтарады.

**Қате өңдеу (UI):** 401 → логин терезесі; 403/404/409 → сервер хабарламасы; 422 → өріс атымен
валидация қатесі; 5xx → «Server error (id: …)»; желі жоқ / timeout → баннер + «Қайталау»;
сервер ұзақ оянса (тегін хостинг) → «Connecting to the server…» баннері. Сұраныс кезінде батырма өшеді.

## Локалда іске қосу (Mac / Linux)
```bash
cd backend
docker compose up -d              # PostgreSQL
cp .env.example .env              # SECRET_KEY және ADMIN_* мәндерін өзгертіңіз
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head              # кестелер
python -m app.seed                # демо деректер + admin
uvicorn main:app --reload
```
- Сайт (бір домен режимі): http://127.0.0.1:8000
- Swagger: http://127.0.0.1:8000/docs

**Бөлек домен режимін локалда тексеру:**
```bash
cd frontend
API_BASE_URL=http://127.0.0.1:8000 sh build.sh   # config.js жаңарады
python3 -m http.server 5500                       # http://localhost:5500
# соңында config.js-ті қайтарыңыз: sh build.sh  (API_BASE_URL-сіз)
```

## Тесттер
```bash
cd backend && pip install -r requirements-dev.txt && pytest
```
- `tests/test_auth.py`, `test_permissions.py`, `test_api.py` — Assignment 7
- `tests/test_integration.py` — CORS, `DATABASE_URL` нормализациясы, фронтендті беру, request-id, фронтенд сұраныстар тізбегі

**QA (фронтенд E2E):** `qa/` ішінде — нақты Chromium браузерде 14 сценарий (тіркелу, хабарлама,
профиль, іс-шара, admin, рөлдер, 401/500/желі қатесі, тіл ауыстыру):
```bash
node qa/mock_api.js frontend &                     # 5500 фронтенд, 8001 жалған API
pip install playwright && playwright install chromium
cd qa && python e2e_frontend.py
```
