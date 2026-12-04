# HealthAI Frontend — Chronic Care Management Ecosystem

[![Turborepo](https://img.shields.io/badge/monorepo-Turborepo-0284c7?logo=turborepo)](https://turbo.build/)
[![React](https://img.shields.io/badge/React-19.0-61dafb?logo=react)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-7.x-646cff?logo=vite)](https://vitejs.dev/)
[![Expo](https://img.shields.io/badge/Expo-SDK_57-000020?logo=expo)](https://expo.dev/)
[![React Native](https://img.shields.io/badge/React_Native-0.86-61dafb?logo=react)](https://reactnative.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06b6d4?logo=tailwindcss)](https://tailwindcss.com/)
[![pnpm](https://img.shields.io/badge/pnpm-10.20-f69220?logo=pnpm)](https://pnpm.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript)](https://www.typescriptlang.org/)

A multi-platform frontend monorepo for **HealthAI**, a remote chronic care monitoring and telehealth platform combining structured care programs, vital telemetry, online consultations (WebRTC audio/video & real-time chat), and clinical-guardrailed medical AI assistance.

> [!NOTE]
> **Clinical Scope Disclaimer:** HealthAI assists with chronic disease tracking, adherence workflows, and reference health education. It does **not** perform medical diagnoses, prescribe medication, or replace licensed clinicians and emergency medical services.

---

## Monorepo Architecture

The workspace is managed with **pnpm Workspaces** and **Turborepo** (`apps/*` and `packages/*`):

```mermaid
flowchart LR
    Mobile["apps/mobile (mobile)\nExpo SDK 57 / RN 0.86"]
    Admin["apps/web-admin (admin)\nVite 7 / React 19"]
    Client["apps/web-client (client)\nLegacy / Maintenance"]

    ApiClient["@healthcare/api-client"]
    Realtime["@healthcare/realtime-contracts"]
    Hooks["@repo/shared-hooks"]
    Types["@repo/shared-types"]
    UI["@repo/ui"]

    Backend["NestJS Backend API & Socket.IO\n(WebRTC Signaling / FCM / VNPAY)"]

    Mobile --> Hooks
    Mobile --> ApiClient
    Mobile --> Types
    Admin --> ApiClient
    Admin --> UI
    Client --> Hooks
    Client --> ApiClient
    Client --> UI
    Client --> Types
    Hooks --> ApiClient
    Hooks --> Realtime
    Hooks --> Types
    UI --> Types

    Mobile --> Backend
    Admin --> Backend
    Client --> Backend
```

### Applications (`apps/`)

| Application | Package Filter | Status | Tech Stack | Local Default Port | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **[`apps/mobile`](apps/mobile)** | `mobile` | Active Primary | Expo SDK 57, React Native 0.86, Expo Router, `twrnc`, `react-native-webrtc`, Firebase Messaging (FCM), `xlsx-js-style` | Metro `8081` | Cross-platform mobile app for **Patients** and **Doctors** (care tasks, vital metrics, AI chat & summaries, family companion, nearby facilities, WebRTC calls, FCM push). |
| **[`apps/web-admin`](apps/web-admin)** | `admin` | Active Primary | Vite 7, React 19, Tailwind CSS v4, Radix UI / shadcn, Chart.js, TanStack Query, `i18next` | `http://localhost:5173` *(auto-increments to `5174` if occupied)* | Role-based **Administration Portal** (`super_admin`, `ai_admin`, `user_admin`) for platform operations, AI knowledge base, campaigns, plans, and audit logs. |
| **[`apps/web-client`](apps/web-client)** | `client` | **Legacy / Maintenance** | Vite 7, React 19, Tailwind CSS v4, shadcn/ui | `http://localhost:5173` | Earlier web portal retained in the workspace and CI (`lint` / `typecheck`), while active product development focuses on `mobile` and `web-admin`. |

### Shared Packages (`packages/`) & Docs (`docs/`)

| Workspace Item | Package Name / Path | Purpose |
| :--- | :--- | :--- |
| **`packages/api-client`** | `@healthcare/api-client` | OpenAPI-generated Axios client and TanStack Query hooks (`@hey-api/openapi-ts`), plus a centralized API error catalog. |
| **`packages/realtime-contracts`** | `@healthcare/realtime-contracts` | Canonical Socket.IO event names (`SOCKET_EVENTS`) and payload contracts for chat, consultation queues, notifications, and WebRTC signaling. |
| **`packages/shared-hooks`** | `@repo/shared-hooks` | Shared Zustand auth store, token lifecycle/socket connections, mobile API wrappers, and state hooks. |
| **`packages/shared-types`** | `@repo/shared-types` | Shared TypeScript domain interfaces, DTOs, and enums used across applications. |
| **`packages/ui`** | `@repo/ui` | Shared web layout shell, RBAC navigation sidebar, charts, modals, and Radix/shadcn UI primitives. |
| **`packages/typescript-config`** | `@repo/typescript-config` | Shared base `tsconfig.json` presets. |
| **`packages/eslint-config`** | `@repo/eslint-config` | Shared ESLint rules for React and TypeScript workspaces. |
| **`docs/`** | [`docs/fe-api-integration.md`](docs/fe-api-integration.md), [`docs/fe-api-types.ts`](docs/fe-api-types.ts) | Frontend integration reference and generated API type definitions synchronized from the backend. |

---

## Key Features

### Mobile App — Patient (`apps/mobile`)

- **Authentication & Session Security:** Email registration with OTP verification, password reset flows, Google OAuth sign-in, account sign-in method awareness (email vs. Google), and active login session management.
- **Chronic Care Programs:** Hypertension and Diabetes care program enrollment with digital consent, Baseline Assessment survey, daily task checklists (`Today's Tasks`), and adherence percentage tracking.
- **Biometric Metrics & Trend Charts:** Blood Pressure, Blood Glucose, and Heart Rate logging with correction/void flows, 7/30/90-day interactive charts, and Care Alert monitoring.
- **Personal Health Reports & AI Summary:** Deterministic clinical health reports, formatted Excel (`.xlsx`) workbook export, and Markdown-rendered AI health profile summaries with automatic language synchronization.
- **Guardrailed Medical AI Assistant:** Multi-conversation AI chat threads grounded in verified medical RAG citations, image upload support, conversation pinning/archiving/search, and plan-based daily AI quota & token usage tracking.
- **Telehealth & Live Queue:** Scheduled consultation booking, on-demand requests, waiting-room check-in with live queue tracking, real-time consultation chat, and 1:1 WebRTC video/audio calling (RTC-02 30s ringing screen, TURN/ICE relay, explicit callee camera confirmation after connection).
- **Family Companion:** Invite/accept family companions within plan link limits and view linked family members' health metrics.
- **Medical Facilities Directory:** Search verified hospitals and clinics using device GPS coordinates (`expo-location`) or filter by administrative area, specialty, and care program.
- **Membership Plans & VNPAY Checkout:** Compare `FREE`, `PLUS`, and `CARE` tier quotas and upgrade via VNPAY Sandbox payment flow.
- **Notifications, Localization & Theme:** Android FCM push notifications (`@react-native-firebase/messaging`), in-app notification inbox, bilingual UI (`vi` / `en` via `i18next`), and dark/light theme support.

### Mobile App — Doctor (`apps/mobile`)

- **Schedule & Consultation Queue:** Manage weekly availability slots, accept/decline incoming requests, call queued patients, and transition consultation sessions.
- **Telehealth Video & Chat Room:** Real-time patient messaging, attachment sharing, 1:1 WebRTC video/audio call room with an in-call Clinical Notes modal and unobstructed remote video stage, plus session completion workflow.
- **Patient Management & Priority Inbox:** Monitor enrolled patients, triage open Care Alerts, review interactive biometric charts and pre-visit AI clinical summaries, and export patient health workbooks (`.xlsx`).

### Web Admin Portal (`apps/web-admin`)

Role-based access control across **`super_admin`**, **`ai_admin`**, and **`user_admin`**:

- **System Overview:** Real-time API readiness/liveness indicators (`/health/live`, `/health/ready`), growth trend charts, active care program metrics, and subscription tier quota visualizations.
- **User Management & Doctor Verification:** Manage patient/doctor accounts (filtering, status updates, bans) and review/approve/reject doctor credential documents.
- **Chronic Care Programs:** Create, clone, publish, and retire care program templates and automated evaluation rules.
- **Medical Facilities Directory:** Add, update, and manage verified medical facility records and geographic metadata.
- **AI Knowledge Base:** Upload, inspect, version, and delete RAG medical documents, plus maintain blacklist keywords and moderation guardrails.
- **Notification Campaigns:** Author, schedule, dispatch, cancel, and monitor inbox + FCM push campaigns across target audiences.
- **Subscription Plan Catalog & Versioning:** Deploy default tiers, create/clone plan drafts, configure pricing, cycle duration, AI quotas, consultation caps, care program limits, and family link limits, and publish or retire plan versions via `/api/v1/billing/plans`.
- **Appointments, Violation Reports & Audit Logs:** Inspect consultation schedules/statuses, resolve user/content violation reports, and audit administrative actions.

---

## Getting Started & Local Development

### 1. Prerequisites

- **Node.js:** `>= 20.x` (CI runs `22.x`; the NestJS backend runtime targets `24.9.0`).
- **pnpm:** `10.20.0` (`corepack enable && corepack prepare pnpm@10.20.0 --activate`).
- **Android Studio / Xcode & `adb`:** Required for running `apps/mobile` on Android Emulators, physical Android devices, or iOS Simulators.
- **Firebase Config (Android FCM):** `apps/mobile/android/app/google-services.json` is required for building the Android client with push notifications.

### 2. Install Dependencies

From the repository root (`Healthcare-System-FE/`):

```bash
pnpm install
```

### 3. Environment Variables

| App | File | Key Variables | Default / Example |
| :--- | :--- | :--- | :--- |
| **`apps/mobile`** | `apps/mobile/.env` *(copy from [`apps/mobile/.env.example`](apps/mobile/.env.example))* | `EXPO_PUBLIC_API_URL`<br>`EXPO_PUBLIC_AZURE_API_URL` *(optional, for `start:azure`)* | `http://10.0.2.2:3000/api/v1` |
| **`apps/web-admin`** | `apps/web-admin/.env.local` | `VITE_API_BASE_URL`<br>`VITE_AZURE_API_BASE_URL` *(optional, for `dev:azure`)*<br>`VITE_MOCK_AUTH` *(optional dev flag)* | `http://localhost:3000/api/v1` |
| **`apps/web-client`** *(Legacy)* | `apps/web-client/.env.local` | `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` |

### 4. Running Applications

- **Web Admin Portal (Local):**
  ```bash
  pnpm --filter admin dev
  ```
- **Web Admin Portal (Azure Backend):**
  ```bash
  pnpm --filter admin dev:azure
  ```
- **Mobile App (Expo Metro / Emulator / Device):**
  ```bash
  # Start Metro bundler (automatically runs adb reverse for local API URLs)
  pnpm --filter mobile start

  # Start with cleared Metro cache
  pnpm --filter mobile start:local

  # Start Metro targeting Azure staging API
  pnpm --filter mobile start:azure

  # Build and launch native Android / iOS dev client
  pnpm --filter mobile android
  pnpm --filter mobile ios

  # Manually forward local API port to connected Android device/emulator
  pnpm --filter mobile adb:reverse
  ```
  > When `EXPO_PUBLIC_API_URL` points to `localhost`, `127.0.0.1`, or `10.0.2.2`, [`apps/mobile/scripts/setup-android-reverse.mjs`](apps/mobile/scripts/setup-android-reverse.mjs) automatically runs `adb reverse` on connected online Android devices/emulators.

- **All Workspace Apps (Turborepo):**
  ```bash
  pnpm dev
  ```

### 5. OpenAPI SDK Regeneration & Mobile Builds

- **Regenerate `@healthcare/api-client`** from a running local backend (`http://localhost:3000/api/docs-json`):
  ```bash
  pnpm --filter @healthcare/api-client generate
  ```
- **EAS Build Profiles** configured in [`eas.json`](eas.json) and [`apps/mobile/eas.json`](apps/mobile/eas.json): `development`, `preview` (internal Android APK), and `production`.

---

## Quality Gates & CI

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on `Node 22.x` and `pnpm 10.20.0` for `main` and `develop`:

```bash
pnpm install --frozen-lockfile
pnpm --filter admin lint
pnpm --filter admin typecheck
pnpm --filter client lint
pnpm --filter client typecheck
pnpm --filter mobile typecheck
```

### Command Reference

| Command | Scope | Description |
| :--- | :--- | :--- |
| `pnpm install` | Root | Install all workspace dependencies |
| `pnpm dev` | Root | Run persistent `dev` tasks across workspace apps via Turborepo |
| `pnpm build` | Root | Build packages and web apps via Turborepo |
| `pnpm lint` | Root | Run ESLint across all workspace packages/apps |
| `pnpm typecheck` | Root | Run TypeScript checks across workspace packages/apps |
| `pnpm --filter admin dev` | Web Admin | Start Vite dev server for `apps/web-admin` |
| `pnpm --filter admin dev:azure` | Web Admin | Start `apps/web-admin` pointing at the Azure API |
| `pnpm --filter mobile start:local` | Mobile | Clear Metro cache, configure `adb reverse`, and start Expo |
| `pnpm --filter mobile start:azure` | Mobile | Clear Metro cache and point `apps/mobile` at the Azure API |
| `pnpm --filter mobile android` | Mobile | Compile and launch Android app via Expo (`run:android`) |
| `pnpm --filter mobile typecheck` | Mobile | Run `tsc --noEmit` inside `apps/mobile` |
| `pnpm --filter @healthcare/api-client generate` | API SDK | Regenerate OpenAPI client types and request wrappers |

---

## Authors & Contributors

- **Khang Do**
- **Huy Vu**

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
