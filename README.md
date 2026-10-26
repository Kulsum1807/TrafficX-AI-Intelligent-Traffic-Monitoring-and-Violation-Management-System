# Intelligent Multi-Camera Traffic Analytics and Violation Management System

A MERN-stack traffic command center: a React dashboard, a Node/Express + MongoDB
API, and a real-time layer (Socket.IO) that streams new violations to the
dashboard the moment they're detected — matching the architecture from the
project brief:

```
Camera → Vehicle Detection → Tracking → Violation Detection → Number Plate → Evidence → Dashboard
```

## What's actually built here

This repo is the **MERN half** of the project: cameras, violations, vehicles,
the admin dashboard, human-verification workflow, and live updates — fully
working end to end.

The **computer-vision half** (YOLO detection, ByteTrack/DeepSORT tracking,
red-light/helmet/triple-riding logic, OCR) is a separate Python service in
the original architecture. Since that needs GPU inference and real camera
footage, this repo ships with a **detection simulator**
(`backend/simulator/detectionSimulator.js`) that generates realistic
violations on a timer, so the dashboard is fully demoable right now. When
your CV team's Python service is ready, it plugs into the exact same API
(see "AI service integration" below) and you flip `SIMULATE=false`.

## Project structure

```
smart-traffic-system/
├── backend/                     Node/Express + MongoDB + Socket.IO
│   ├── config/db.js             Mongo connection
│   ├── models/                  Camera, Violation, Vehicle schemas
│   ├── routes/                  /api/cameras, /api/violations, /api/dashboard
│   ├── simulator/               Stand-in for the Python CV service
│   ├── sockets/                 Socket.IO setup
│   ├── seed/seedData.js         Demo cameras + 24h of violation history
│   └── server.js                App entry point
└── frontend/                    React (Vite) + Tailwind + Recharts
    └── src/
        ├── api/                 REST client + Socket.IO client
        ├── components/          Sidebar, StatCard, CameraFeedCard, ViolationCard,
        │                        CongestionHeatmap, ViolationTrendChart, etc.
        ├── pages/Dashboard.jsx   Main dashboard screen
        └── utils.js              Severity/type labels, time formatting
```

## Running it locally

**Prerequisites:** Node.js 18+, and a MongoDB instance (local `mongod` or a
free MongoDB Atlas cluster).

### 1. Backend

```bash
cd backend
cp .env.example .env        # edit MONGO_URI if you're using Atlas
npm install
npm run seed                # loads 6 demo cameras + 120 sample violations
npm run dev                 # starts API + Socket.IO on http://localhost:5000
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env        # point VITE_API_URL at your backend if not localhost
npm install
npm run dev                 # opens http://localhost:5173
```

Leave both running. With `SIMULATE=true` (the default), a new violation
appears on the dashboard every few seconds without you doing anything —
useful for a live demo in your viva.

## Unique features (what makes this more than "YOLO detects violations")

| Feature | Where | What it does |
|---|---|---|
| **Evidence integrity chain** | `backend/utils/integrity.js`, `routes/integrity.js`, `IntegrityPanel.jsx` | Every violation is sealed with SHA-256 and linked to the previous record's hash. Editing or deleting any record breaks the chain; the dashboard shows exactly which record was altered. |
| **Explainable violations** | `backend/utils/explain.js`, "Why was this flagged?" on each card | A step-by-step decision timeline (signal state, line crossing, frames observed, speed calculation, decision). The CV service can send its own `explanation` in `POST /api/violations`. |
| **Repeat-offender risk score** | `backend/utils/risk.js`, `routes/offenders.js`, `OffenderTable.jsx` | 0-100 score per plate from severity and recency (30-day decay). Powers the "Priority queue" on the Violations page. |
| **Patrol recommendations** | `GET /api/dashboard/patrol-forecast`, `PatrolForecast.jsx` | Forecasts violation workload per camera for the next 6 hours from the last 14 days' hour-of-day pattern, and suggests officer counts. |

### Viva demo script for the integrity chain
1. Overview page, Evidence Integrity panel: click **Verify entire chain** (green, intact).
2. Click **Demo: tamper a record** (edits a plate directly in MongoDB, bypassing the API).
3. Click **Verify entire chain** again: it reports the exact record and why it failed.
4. Click **Restore**, then verify again (green).

### Notes
- Risk scores and forecasts are statistics over stored data; they are decision support, not automatic penalties. Violations still require human review.
- The demo plates come from a small fixed pool (`backend/utils/plates.js`) so repeat offenders exist in the simulator. Real ANPR output replaces this.
- After pulling this update, run `npm run seed` once to load 14 days of sealed history (needed for meaningful forecasts). Existing records are auto-sealed on server start if you skip it.
- New env options: `DEMO_MODE`, `TIMEZONE` (see `backend/.env`).

## Real-time detection on the camera videos (no Python)

Detection runs **in the browser** with TensorFlow.js (COCO-SSD) on the same `<video>` elements you see on the dashboard (`frontend/src/detection/`). On a violation it captures the frame, uploads it to `POST /api/evidence` (stored in `backend/evidence/`, SHA-256 sealed into the integrity chain), then posts the violation to `POST /api/violations` with an explanation built from what was actually observed.

| Rule | Needs setup | Notes |
|---|---|---|
| Triple riding | none | 3+ persons on one motorcycle for consecutive checks |
| Red light | stop line + signal point | vehicle crosses the line moving with traffic while the signal was red for 1s+ |
| Wrong side | traffic direction | **one-way roads only**, off by default |

**Setup per camera:** click the sliders button on a camera's video, then *Set stop line* (click two points), *Set signal point* (click the traffic light), choose the traffic direction. Settings are saved in the browser.

**On a violation** the camera view zooms onto the offending vehicle and follows it for ~7 seconds, while the system tries to read its number plate (Tesseract.js OCR on the lower part of the vehicle, validated against Indian state codes and plate formats, accepted after repeated matching reads). The plate is shown on the video, saved with the violation, and feeds the repeat-offender score. If no valid plate can be read, the violation is saved with no plate and the explanation says so. There is no dedicated plate-detector model, so reading works only when the vehicle is large and the plate faces the camera; low-resolution CCTV will often fail.

**Not detectable with a standard model:** no-helmet, distracted driving, calibrated over-speeding. These need custom-trained models. The OCR engine downloads its language data from a CDN on first use (internet needed).

**Notes:** the first run needs internet to download the model. Detection only runs while the dashboard is open. `SIMULATE=false` in `backend/.env` turns off the fake alert generator (set `true` to bring it back). Results are decision support: expect misses and false alarms, which is why every violation goes to human review.

## Going fully real (live camera + live data)

1. **Remove all fake data** (seeded violations, random counts): in `backend` run `npm run setup:real`, then restart the backend. Do not run `npm run seed` again; it creates demo data.
2. **Use a live video source** per camera: click the sliders button on the camera, then *Video source*:
   - **Webcam / phone camera**: the browser asks for camera permission. A phone works as a webcam with DroidCam or Iriun.
   - **Stream URL**: an `https://...m3u8` (HLS) link, or an `rtsp://` / `rtmp://` camera address. RTSP/RTMP is converted to HLS by the backend with **ffmpeg** (Windows: `winget install Gyan.FFmpeg`, then reopen the terminal).
   - **Recorded clip**: the mp4 files in `public/videos` (badge shows "RECORDED CLIP" so it is never mistaken for live).
3. Vehicle counts and congestion come from the detector every ~10 seconds (approximate: a vehicle lost and re-detected can be counted twice).

## Login, roles and audit log (JWT)

Log in with a real account. The first admin is created from `ADMIN_USERNAME` / `ADMIN_PASSWORD` in `backend/.env` (default `admin` / `admin123`; **change it**, e.g. in the Admin page or `.env`). Roles:

| Role | Can do |
|---|---|
| admin | everything, plus the **Admin** page (users, audit log), camera management, tamper demo |
| officer | review violations (verify/dismiss), run AI detection, start streams |
| viewer | read-only dashboards |

The login token lives in memory only: refreshing the page logs you out. Every login, review, user change and integrity check is written to the append-only **audit log** (Admin page). An external detector (for example a Python service) can post violations with the `X-API-Key` header set to `INGEST_API_KEY` from `.env`. Set a long random `JWT_SECRET` before any real deployment.

## Map view
The **Map** page shows each camera at its latitude/longitude (live congestion colour, size by violations). Tiles come from OpenStreetMap, so it needs internet. Cameras without coordinates are listed as missing.

## Pre/post-event clips
For cameras being analysed, the browser records overlapping 10-second windows of a downscaled copy of the video. On a violation it keeps the window that began about 5 seconds earlier (about 5 s before and after), uploads it as `.webm`, and SHA-256 seals it into the evidence chain; the violation card plays it. Toggle per camera with **Record 10s evidence clip**. Needs a Chromium-based browser.

## Helmet detection
Needs a model you train yourself. See `HELMET_TRAINING.md` (collect images from your own video with the built-in collector, train in Teachable Machine, drop three files into `frontend/public/models/helmet/`).

## Challans, alerts, reports, live analytics (latest additions)

**Challans.** Verifying a violation automatically drafts a challan (fine amount from a table you can override with `FINES_JSON`). The **Challans** page lists them with a PDF (evidence image and seal included); an officer must **issue** a draft. Payment and owner lookup are not implemented (they need official access); amounts are demo defaults, not legal advice.

**Email and SMS alerts.** Fill the `SMTP_*`/`ALERT_EMAILS` and/or `TWILIO_*`/`ALERT_SMS_TO` lines in `backend/.env`. New violations of the types in `ALERT_TYPES` (default red light, wrong side, over-speeding) alert the control room, at most once per camera and type per `ALERT_COOLDOWN_SEC`. Issuing a challan also sends one. Admin page: status and a **Send test alert** button. Unconfigured channels are skipped.

**Reports.** The **Reports** page filters by date, camera, type and status, shows totals and a weekday x hour heatmap, and exports **CSV** (formula-injection safe, Excel-friendly) and a **PDF** summary.

**Live analytics.** Cameras being analysed send vehicle counts every ~3 seconds; every open dashboard updates congestion, counts and the Live analytics panel instantly over Socket.IO (no 30-second wait). The panel shows vehicles in view, violations per 5 min / hour, a sparkline per camera and the latest events.

**New detection rules** (per camera, in the sliders panel):
- **Over-speeding:** draw speed line A and B, enter the real distance between them and the limit. Speed = distance / time between crossings. It flags only above limit + 20%, because timing at 2-3 checks per second is approximate. Use 30 m or more for better accuracy.
- **Stop-line:** a vehicle stationary just past the stop line while the signal is red (needs stop line + signal point).
- **Missing plate (experimental, off by default):** a large vehicle with 5+ failed plate reads. Confidence is fixed at 0.5 and the explanation says OCR failure is not proof of a missing plate.

## Run with Docker

```
docker compose up --build
```
App on http://localhost:8080, API on http://localhost:5000, API docs on http://localhost:5000/api-docs. MongoDB runs in a container; evidence files and your `public/videos` / `public/models` folders are mounted from the host. If the browser will not reach the API at `localhost:5000`, change `VITE_API_URL` in `docker-compose.yml` and rebuild.

## Tests and API docs

```
cd backend  && npm test     # auth/roles, hashing, risk, fines, CSV, alerts, PDF, evidence upload
cd frontend && npm test     # detection rules (red light, speed, stop-line, triple riding, ...), tracker, plate parser
```
Interactive API docs: http://localhost:5000/api-docs (Swagger UI; click Authorize and paste a token from `POST /api/auth/login`).

## If the page lags

- The detector analyses a **downscaled copy** (640 px wide) of each video, not the full HD frame.
- Videos scrolled off-screen are paused, and only the cameras on screen are analysed (set "Analyse" to 1 or 2).
- Turn on **Light mode** (next to the AI pill): 1 camera, smaller frames, no clip recording, slower overlay drawing.
- If the page drops below 20 fps for ~6 seconds, **performance mode** switches on automatically.
- Make sure browser hardware acceleration is on (Chrome: Settings, System, "Use graphics acceleration when available"). Without it the model runs on the CPU and is very slow.
- Shrink your videos: `ffmpeg -i Cam-001.mp4 -vf scale=960:-2 -crf 28 -an Cam-001-small.mp4`
- Use a live source (webcam/stream) on one camera and leave the others stopped or on recordings.

## AI service integration (for the CV team)

Your Python service (YOLO + tracker + violation logic + OCR) should call
this single endpoint whenever it flags a violation:

```
POST http://localhost:5000/api/violations
Content-Type: application/json

{
  "type": "no_helmet",                  // one of the VIOLATION_TYPES in models/Violation.js
  "cameraId": "CAM-001",                 // must already exist (see /api/cameras)
  "confidence": 0.94,
  "vehicle": {
    "trackId": 217,
    "vehicleType": "motorcycle",
    "plateNumber": "GJ01AB1234",         // optional, from your OCR step
    "plateConfidence": 0.88
  },
  "evidence": {
    "imageUrl": "https://.../frame.jpg", // wherever your service stores evidence
    "clipUrl": "https://.../clip.mp4"
  }
}
```

The API assigns severity automatically, saves the record, increments the
camera's violation counter, and pushes it to every connected dashboard over
Socket.IO (`violation:new` event) — no polling needed. Once this is wired
up, set `SIMULATE=false` in `backend/.env` to turn off the placeholder
generator.

Registering a camera your Python service will report against:

```
POST /api/cameras
{ "cameraId": "CAM-007", "name": "Highway Toll Plaza", "location": { "lat": 23.01, "lng": 72.52 } }
```

## Human verification workflow

Every violation lands as `pending_review`. An admin verifies or dismisses it
from the dashboard (or via `PATCH /api/violations/:id/review`), which is the
"human/admin verification before a record is finalized" step from the
project brief — deliberately kept in the loop rather than auto-issuing
fines, since CV systems can produce false positives.

## API reference

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/cameras` | List all cameras |
| POST | `/api/cameras` | Register a camera |
| PATCH | `/api/cameras/:id` | Update status/congestion |
| GET | `/api/violations` | List violations (filter by `type`, `severity`, `status`, `camera`; paginated) |
| POST | `/api/violations` | Report a new violation (called by the CV service) |
| PATCH | `/api/violations/:id/review` | Verify or dismiss a violation |
| GET | `/api/dashboard/summary` | Top stat-card numbers |
| GET | `/api/dashboard/violation-trends?hours=24` | Hourly violation counts |
| GET | `/api/dashboard/violations-by-type` | Breakdown for the bar chart |
| GET | `/api/dashboard/heatmap` | Violations grouped by camera/location |

## Suggested team split (matches the brief)

- **Member 1 — Computer Vision:** builds the Python YOLO + tracking service, POSTs to `/api/violations`.
- **Member 2 — Violation Engine:** owns the rule logic inside that Python service (red light, wrong side, triple riding, speed).
- **Member 3 — ANPR + Backend:** owns everything in `backend/` here, plus the OCR step upstream.
- **Member 4 — Frontend + Deployment:** owns everything in `frontend/` here, plus deploying both services.

## Notes on scope

Camera feeds in the dashboard are placeholders (styled feed cards with a
live clock and a bounding-box overlay when a detection fires) rather than
real video, since this environment has no camera hardware or GPU. Swap
`CameraFeedCard.jsx`'s placeholder block for a `<video>`/HLS player once you
have a real RTSP→WebRTC bridge running.
