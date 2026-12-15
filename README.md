# Qui
Kahoot like app for studying

Użytkownicy wrzucają materiały z zajęć (PDF, notatki, slajdy), AI generuje z nich quiz,
a grupa gra razem w czasie rzeczywistym — każdy na swoim telefonie.

# PREZENTACJA
[qui prezentacja.pdf](https://github.com/user-attachments/files/34315636/qui.prezentacja.pdf)



# Stack
Frontend: React — dwa widoki:
**Host** (duży ekran / rzutnik) 
**Gracz** (telefon)
AI: NVIDIA API (`integrate.api.nvidia.com`, API kompatybilne z OpenAI) — generowanie pytań i wskazówek
Backend: Python + FastAPI, WebSockets, Sqlite 

---

# Architektura

```
 ┌──────────────┐  REST (upload, tworzenie gry)   ┌─────────────────────────────┐
 │  Host (web)  │ ──────────────────────────────▶ │          FastAPI            │
 │ duży ekran   │ ◀════════ WebSocket ══════════▶ │                             │
 └──────────────┘                                 │  materials/  → parsowanie   │
        │ wyświetla kod QR                        │  quiz/       → NVIDIA API   │──▶ NVIDIA API
        ▼                                         │  party/      → pokoje, stan │
 ┌──────────────┐                                 │  scoring/    → punkty       │
 │ Gracz (tel.) │ ◀════════ WebSocket ══════════▶ │                             │
 │ skanuje QR   │                                 └──────────────┬──────────────┘
 └──────────────┘                                                │
                                                              SQLite 
```

## Przepływ gry

1. **Upload** — host wrzuca materiały (`PDF`, `DOCX`, `TXT`, `MD`). Backend wyciąga tekst i dzieli go na fragmenty.
2. **Generowanie** — backend wysyła fragmenty do NVIDIA API i dostaje pytania (JSON) z odpowiedziami i wskazówkami.
   Host może przejrzeć i usunąć/edytować pytania przed grą.
3. **Party** — host tworzy party, backend zwraca 6-cyfrowy kod. Frontend hosta pokazuje kod QR z linkiem
   `https://<frontend>/join/<KOD>`.
4. **Dołączanie** — gracz skanuje QR telefonem → otwiera się strona → wpisuje nick → łączy się przez WebSocket.
5. **Gra** — host startuje; backend rozsyła pytanie wszystkim, liczy czas, zbiera odpowiedzi.
6. **Odsłonięcie** — po upływie czasu (lub gdy wszyscy odpowiedzą): poprawna odpowiedź, punkty, ranking **i wskazówka jak zapamiętać**.
7. **Koniec** — podium + podsumowanie: na które pytania grupa odpowiadała najsłabiej (do powtórki).

---

# Backend — moduły

```
backend/
├── app/
│   ├── main.py            # FastAPI app, CORS, routery
│   ├── config.py          # zmienne środowiskowe (NVIDIA_API_KEY itd.)
│   ├── db.py              # SQLModel / SQLAlchemy
│   ├── materials/         # upload + ekstrakcja tekstu (pypdf, python-docx) + chunking
│   ├── quiz/              # klient NVIDIA API, prompty, walidacja JSON pytań
│   ├── party/             # menedżer pokoi w pamięci, obsługa WebSocket, maszyna stanów gry
│   └── scoring/           # liczenie punktów, ranking, statystyki
└── tests/
```

## REST API

| Metoda | Ścieżka | Opis |
|---|---|---|
| `POST` | `/api/materials` | Upload pliku (multipart). Zwraca `material_id`. |
| `POST` | `/api/quizzes` | `{ material_ids, question_count, difficulty, language }` → generuje quiz. Zwraca `quiz_id`. |
| `GET` | `/api/quizzes/{id}` | Pytania do podglądu przez hosta. |
| `PATCH` | `/api/quizzes/{id}/questions/{qid}` | Edycja / usunięcie pytania. |
| `POST` | `/api/parties` | `{ quiz_id }` → `{ code, host_token }`. |
| `GET` | `/api/parties/{code}` | Czy party istnieje i czy przyjmuje graczy (sprawdzane po zeskanowaniu QR). |

## WebSocket

- Host: `ws://<backend>/ws/party/{code}/host?token=<host_token>`
- Gracz: `ws://<backend>/ws/party/{code}/player?nick=<nick>`

Każda wiadomość to JSON `{ "type": "...", "data": { ... } }`.

## Stan party (maszyna stanów)

```
LOBBY ──start_game──▶ QUESTION ──czas minął / wszyscy odpowiedzieli──▶ REVEAL
                         ▲                                                │
                         └──────────────next_question─────────────────────┤
                                                                          ▼
                                                     (ostatnie pytanie) GAME_OVER
```

# Punktacja

- Zła odpowiedź / brak odpowiedzi: `0`
- Dobra odpowiedź: `round(1000 * (1 - 0.5 * czas_odpowiedzi / limit_czasu))` → od 500 do 1000 pkt (szybciej = więcej)
- Seria (streak): +100 za każdą kolejną dobrą odpowiedź z rzędu, maks. +500
- Czas mierzy **serwer** (od wysłania `question` do otrzymania `answer`), nie telefon — żeby nie dało się oszukać.
- Liczy się tylko pierwsza odpowiedź gracza na dane pytanie.

# Uruchomienie (dev)

```bash
cd Backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # NVIDIA_API_KEY
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

---

## Kolejność prac

1. Party + WebSocket z pytaniami wpisanymi na sztywno.
2. Upload PDF/TXT + generowanie pytań przez NVIDIA API.
5. Reconnect, edycja pytań przez hosta, kolejne formaty plików.


# Wyniki testów (15.12.2026)

## Testy backendu

**103 z 103 testów przechodzi** (3,7 s, commit `b497f20`), lint `ruff` bez błędów.
Testy działają na tymczasowej bazie SQLite, bez prawdziwego AI i bucketu.

| Plik | Testy | Co sprawdza |
|---|---|---|
| `test_quiz_ai.py` | 31 | walidacja odpowiedzi AI, ponawianie, generowanie quizu |
| `test_materials.py` | 14 | upload plików, dostęp tylko dla właściciela |
| `test_ws_validation.py` | 13 | błędne wiadomości, limity, nicki |
| `test_auth.py` | 11 | rejestracja, logowanie, tokeny |
| `test_pdf.py` | 11 | tekst z PDF i jego czyszczenie |
| `test_party_api.py` | 6 | podgląd party, limit graczy |
| `test_cleanup.py` | 5 | usuwanie starych party |
| `test_game_history.py` | 4 | zapis wyników, historia, powtórki |
| `test_reconnect.py` | 4 | powrót gracza i hosta po rozłączeniu |
| `test_health.py` | 3 | `/health` i `/health/full` |
| `test_question_stats.py` | 1 | statystyki pytań |

Bez testów automatycznych: edycja i usuwanie pytań (`PATCH` / `DELETE`), sprawdzone tylko jednorazowo przy tym pomiarze.

Uruchomienie: `cd Backend && pytest -q`

## Czas odpowiedzi REST

Mediana i p95 (95% zapytań było szybszych) w milisekundach. „Lokalnie” to sam backend z SQLite na MacBooku.
„Render” to darmowy serwer z bazą Neon, mierzony z laptopa razem z siecią, po wybudzeniu serwera.

| Zapytanie | Lokalnie: mediana | Lokalnie: p95 | Render: mediana | Render: p95 |
|---|---:|---:|---:|---:|
| `GET /health` | 0,4 | 0,5 | 214 | 261 |
| `POST /api/parties` | 0,8 | 1,2 | 204 | 223 |
| `GET /api/parties/{code}` | 0,4 | 0,6 | 204 | 221 |
| `GET /api/auth/me` | 1,1 | 1,7 | 391 | 774 |
| `GET /api/users/me/quizzes` | 1,4 | 2,2 | 442 | 602 |
| `POST /api/auth/login` | 35 | 57 | 1823 | 1899 |
| `POST /api/materials` (PDF, 19 stron) | 63 | 100 | 2577 | 3520 |
| `DELETE /api/materials/{id}` | 2,3 | 3,4 | 698 | 846 |
| `PATCH /api/quizzes/{id}/questions/{qid}` | 2,8 | 4,1 | – | – |
| `DELETE /api/quizzes/{id}/questions/{qid}` | 3,3 | 4,0 | – | – |
| `POST /api/quizzes/generate` (5 pytań, Groq) | – | – | 4548 | max 5101 |

Liczba prób: lokalnie 10–50, na Renderze 10–20, generowanie quizu tylko 3. Lokalny upload nie wysyła pliku do bucketu.
Na Renderze działał commit `5558306`, jeszcze bez edycji pytań.

## Gra na żywo: 50 graczy przez WebSocket

Cała gra z 3 pytaniami (`Backend/scripts/load_test.py`), p95 w milisekundach. Na Renderze dwa przebiegi.

| | Lokalnie | Render |
|---|---:|---:|
| dołączenie gracza | 16 | 1550–1727 |
| pytanie dociera do gracza | 5 | 252–254 |
| wynik po ostatniej odpowiedzi | 8 | 265–314 |

Wszyscy gracze dołączyli i skończyli grę w obu przebiegach na Renderze.

# Deploy (darmowy)

Frontend → **Vercel**, backend → **Render**. Backend nie może stać na Vercelu: funkcje serverless nie utrzymują
połączeń WebSocket ani stanu party w pamięci. Oba serwisy dają publiczny adres HTTPS, więc telefony nie muszą być w tej samej sieci.

**1. Backend (Render)**
1. render.com → *New* → *Blueprint* → wybierz to repo (Render czyta [render.yaml](render.yaml)).
2. W ustawieniach serwisu dodaj `CORS_ORIGINS` = adres z Vercela (po kroku 2, np. `https://qui.vercel.app`) i `NVIDIA_API_KEY`.
3. Sprawdź `https://qui-backend.onrender.com/health` → `{"status":"ok"}`.

Darmowy plan usypia serwer po 15 min bez ruchu — pierwsze wejście trwa wtedy do ~1 min. Restart/uśpienie kasuje trwające party.

**2. Frontend (Vercel)**
1. Wpisz adres backendu z Render w [Frontend/config.js](Frontend/config.js) (`window.QUI_API_URL = "https://…onrender.com"`) i zrób push.
2. vercel.com → *Add New Project* → to repo → **Root Directory: `Frontend`**, Framework: *Other*, bez build command.
3. Otwórz adres z Vercela na laptopie → *Utwórz party* → zeskanuj QR telefonem.

**Lokalnie (ta sama sieć Wi-Fi):** backend `uvicorn app.main:app --host 0.0.0.0 --port 8000` w `Backend/`,
frontend `python3 -m http.server 5173` w `Frontend/`, na laptopie otwórz `http://<IP laptopa>:5173` (nie `localhost`, bo QR prowadziłby do `localhost` na telefonie).
