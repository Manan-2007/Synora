<div align="center">

<a href="https://synora-v1.vercel.app/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/assets/logo-lockup-dark.png">
    <img alt="Synora" src="src/assets/logo-lockup-light.png" width="300">
  </picture>
</a>

### One calm home for everything you're studying

Sign in with your college roll number and your attendance, timetable and grade card fill themselves in
from the college portal. Plan your bunks, track your CGPA, and keep tasks, notes and a focus timer
beside them, in one quiet workspace.

<br>

[![Live site](https://img.shields.io/badge/Live-synora--v1.vercel.app-53655C?style=for-the-badge&logo=vercel&logoColor=white&labelColor=22252B)](https://synora-v1.vercel.app/)
&nbsp;
[![Try the demo](https://img.shields.io/badge/Try-the_demo_account-B09F95?style=for-the-badge&labelColor=22252B)](https://synora-v1.vercel.app/login)

[![React](https://img.shields.io/badge/React-19-53655C?style=flat-square&logo=react&logoColor=white&labelColor=22252B)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-53655C?style=flat-square&logo=vite&logoColor=white&labelColor=22252B)](https://vite.dev/)
[![React Router](https://img.shields.io/badge/React_Router-8-53655C?style=flat-square&logo=reactrouter&logoColor=white&labelColor=22252B)](https://reactrouter.com/)
[![Express](https://img.shields.io/badge/Express-5-53655C?style=flat-square&logo=express&logoColor=white&labelColor=22252B)](https://expressjs.com/)
[![MySQL](https://img.shields.io/badge/MySQL-TiDB_Cloud-53655C?style=flat-square&logo=mysql&logoColor=white&labelColor=22252B)](database/README.md)
[![Vercel](https://img.shields.io/badge/Hosted_on-Vercel-53655C?style=flat-square&logo=vercel&logoColor=white&labelColor=22252B)](https://synora-v1.vercel.app/)
[![Themes](https://img.shields.io/badge/Themes-Light_·_Dark-B09F95?style=flat-square&labelColor=22252B)](#-design-system)

<br>

<a href="https://synora-v1.vercel.app/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/landing.webp">
    <img alt="The Synora landing page" src="docs/screenshots/light/landing.webp" width="100%">
  </picture>
</a>

<sub>Screenshots follow your GitHub theme. Switch between light and dark to see both.</sub>

</div>

<br>

<div align="center">

**[What it is](#-what-is-synora)** ·
**[What's new](#-whats-new-december-2026)** ·
**[Features](#-features)** ·
**[Screens](#-a-tour-of-the-app)** ·
**[Architecture](#-architecture)** ·
**[Database](#-the-database)** ·
**[Design system](#-design-system)** ·
**[Run it](#-run-it-locally)** ·
**[Deployment](#-deployment)** ·
**[FAQ](#-faq)**

</div>

---

## ✦ What is Synora?

Academic life is scattered across fragmented tools: assignment deadlines lost in chat groups,
attendance percentages scribbled in notebooks, grades on buried spreadsheets, timetables saved as
gallery screenshots. When the pieces live apart, deadlines become Thursday-night surprises and
attendance drops below the cut-off before anyone notices.

**Synora brings it all into one calm workspace.** It answers *"Can I skip this class, and what do I
need to focus on today?"* at a glance, with no ads, no subscriptions and no visual noise. Students at
CUIET (any stream, any semester) sign in with their roll number and Chalkpad password: Synora then reads
their attendance, register, subjects and grade card from the college portal by itself. The subject list
sits at the centre: the timetable, attendance, grades and tasks all point at it, so renaming a subject
once updates it everywhere.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "primaryColor": "#EEF2EF", "primaryTextColor": "#22252B", "primaryBorderColor": "#53655C", "lineColor": "#8A968F"}}}%%
flowchart LR
    CP[["Chalkpad<br/>college portal"]] -.->|"attendance · register ·<br/>subjects · grade card"| S
    S(["Your subjects<br/>the single source of truth"])
    S --> T["Tasks &<br/>deadlines"]
    S --> W["Timetable &<br/>calendar"]
    S --> N["Quick<br/>notes"]
    S --> A["Attendance<br/>& bunk planner"]
    S --> G["CGPA &<br/>grade card"]
    T & W & A & G --> D(["Home<br/>attendance first"])
    classDef hub fill:#53655C,stroke:#43524A,color:#FFFFFF
    classDef out fill:#22252B,stroke:#22252B,color:#EDEFF1
    class S hub
    class D out
```

---

## ✦ What's new (December 2026)

Synora started as a general study planner. In December it became an attendance-first app for the
college, built around students' feedback that attendance is what they open it for:

- **Sign in with your roll number:** no sign-up form; Chalkpad checks the password the first time.
- **Attendance syncs from Chalkpad** every couple of hours, with the full **register** (every class,
  day by day) and the **grade card** (official SGPA / CGPA).
- **Open to every stream:** course, semester, subjects and credits come from Chalkpad (BE, BBA,
  B.Pharm, MBA, BA-JMC, …), with your Chalkpad photo as an optional avatar.
- **The timetable fills itself:** Synora learns each subject's week from the register.
- **One-calendar bunk planner** per subject, and a **holiday planner** on the calendar.
- **A simpler Home:** attendance first, then today's classes ("Safe to skip" / "Don't skip").
- **Simpler tasks:** one *To do / Done* switch, grouped by deadline.
- **In-app feedback** that reaches the team, with replies in your notifications.
- A **landing page** made of real Synora screens instead of stock photos.

---

## ✦ Features

<table>
<tr>
<td width="50%" valign="top">

### 📋 Tasks & assignments
- Subject, deadline and **4 priorities** (critical → low). One **To do / Done** switch, always in deadline order, grouped *Overdue*, *Today*, *Tomorrow*, *This week*, *Later* and *No date*.
- Slim rows (title plus one quiet line); tap a task to open it. Search appears once there are eight or more.
- **Repeating tasks** (daily, weekly, monthly): finish one and the next is queued for you.
- A **checklist** inside any task, tickable straight from the list.
- **Attach photos, PDFs and documents**: a photo of the board, the assignment sheet.

</td>
<td width="50%" valign="top">

### 🗓️ Timetable & calendar
- **This week's timetable, straight from the college PDF:** every weekend Synora asks whether next week's timetable is the same (on the dashboard, and as a Friday-evening notification). If it changed, pick the college's class-wise PDF (aSc Timetables): Synora reads it on your device, exactly and without AI, opens straight on your class (e.g. CSE-AIML 3G3, saved in your profile), counts labs as their subject (SDE Lab is SDE, as on Chalkpad), joins back-to-back slots, and shows the week for checking before it's saved. A photo or other PDF still works through the AI scanner.
- **Fills itself from the register:** for a Chalkpad account Synora learns each subject's week from the classes actually held (the most common count and periods per weekday, ignoring the odd makeup Saturday) and keeps the timetable up to date after every sync, until you edit or import one yourself.
- A real week board: classes sized by their times, a line for *now*, and a colour for every subject. Day cards on phones.
- A **month or week** calendar with every deadline and class on its day. **Tap a day** to see its classes: past days show what Chalkpad marked (present, absent, leave), days ahead come from the timetable.
- **Plan a holiday:** pick the first and last day off and every subject shows the classes it misses, its attendance before and after, and whether it stays above the target.
- **Export to your calendar** as an `.ics` file (Google, Apple, Outlook): deadlines plus weekly classes.

</td>
</tr>
<tr>
<td valign="top">

### 🎓 CGPA across semesters
- **Official results from Chalkpad's grade card:** CGPA, SGPA for every semester and the grades per subject, with a **what-if** for this semester's grades and a target CGPA. Your guesses never touch the real CGPA.
- Credit-weighted on the 10-point scale: **Σ(credits × grade point) ÷ Σ(credits)**, with `E1` / `E2` / `E3` failures at 0 points.
- **Semester history:** SGPA for every semester, a trend chart, and the **overall CGPA** across all of them.
- **"What grade do I need?"**: type a target CGPA and see the average you need in the subjects still ungraded.
- **What if?**: try grades for this semester and watch the SGPA and overall CGPA move, without saving.

</td>
<td valign="top">

### 📊 Attendance & bunk planner
- **Fills itself in from Chalkpad** (CUIET): the same sign-in that makes your account links the portal, and Synora reads your attendance every couple of hours, tells you what changed ("DBMS · Mon 1 Dec: present ×2"), warns you when a subject drops below target, and picks up a new semester by itself. The password is never stored. ([database/README.md](database/README.md), part 9)
- **Planner, one calendar per subject:** past days coloured present / absent / leave; upcoming class days outlined. Tap once to attend, twice to bunk, three times to clear, and see where the percentage lands and how many more you can bunk.
- **Register:** every class, newest first, grouped by month with the weekday and a mark per class; filter to one subject or to absent days.
- Exactly how many classes you can **safely miss** or **must attend** to reach your target, riskiest subject first.
- For subjects Chalkpad doesn't fill in: one-tap **+ / −**, and a **"Did you attend?"** notification after each class (Attended / Missed buttons), counted **by the hour**: a 2-hour lab counts as 2 classes.
- **Duty leave (DL) and medical leave (ML)** per subject, kept apart from *Attended* as on the college portal: they count as present, so the percentage is (attended + DL + ML) ÷ held.
- Subjects can opt out of attendance and still count towards the CGPA.

</td>
</tr>
<tr>
<td valign="top">

### 📝 Notes in Markdown
- `**bold**`, *italics*, headings, lists, code and links, rendered safely (no HTML is ever injected).
- `- [ ]` checklists that tick right from the note card. Write / Preview while editing.
- Photos and files attached to any note.

</td>
<td valign="top">

### ⏱️ Focus timer
- Pomodoro blocks (15–60 min) with short and long breaks, for a subject and a task.
- Keeps running across pages and reloads, with a countdown in the top bar.
- Finished sessions are saved: today, this week, minutes per subject.

</td>
</tr>
<tr>
<td valign="top">

### ⌘ Search everything
- **⌘K / Ctrl+K** (or the search box) finds tasks, notes, subjects and pages, and runs actions like *New task*.
- Fully keyboard-driven: ↑ ↓ to move, Enter to open.

</td>
<td valign="top">

### 🔔 Reminders, badges & notifications
- **Reminders** before each class, a "Did you attend?" after it, and each morning for what's due, **even with Synora closed** (push notifications; on iPhone, from the home-screen app).
- **33 badges** in bronze, silver and gold, earning XP and levels, with *Up next* showing what's closest. One notification centre for deadlines, attendance and badges.
- **Feedback** from inside the app (a mood, problem / idea, message); the team's reply arrives as a notification.

</td>
</tr>
<tr>
<td valign="top">

### 🔐 Accounts that follow you
- **Sign in with your roll number** (CUIET): your Chalkpad roll number and password are your Synora account. There is no sign-up form: Chalkpad checks the password the first time (with the code it emails), and later sign-ins skip the code. That one sign-in brings your name, course, semester, subjects with credits, attendance, register and grade card. Forgot the password? It's reset on Chalkpad; Synora never stores it.
- Onboarding is five short steps: **photo** (upload one or use your Chalkpad photo), **you** (read from Chalkpad), **attendance target**, **theme**, done.
- Your workspace is saved in **MySQL** and loads on any device. Open the site again and you're straight back on Home.
- Delete the account and everything in it from Settings.
- A **demo account** with a full semester of sample data, one click from the sign-in page.

</td>
<td valign="top">

### 📱 Installable, glassy, light & dark
- **Install it** like an app (home screen or dock, with step-by-step help on iPhone). It opens instantly and works offline.
- A frosted-glass, iOS-style look in two hand-tuned themes, with a floating tab bar on phones.
- **Home puts attendance first:** an overall ring, every subject riskiest first ("Can bunk 6", "Attend 3 in a row"), then today's classes marked *Safe to skip* or *Don't skip*, and tasks only when some are due.
- A short **tour** on first sign-in, and friendly illustrations whenever a page is empty. On phones the tab bar is Home · Attendance · Timetable · Tasks · More.
- Loads fast: each page is fetched on demand (the first visit downloads about a quarter of the code).

</td>
</tr>
</table>

---

## ✦ A tour of the app

The screens below come from the app signed in to the demo account. Its Chalkpad link, register and
grade card are **sample data** made up for the screenshots: a real account shows the student's own.

<table>
<tr>
<td width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/dashboard.webp">
  <img alt="Home" src="docs/screenshots/light/dashboard.webp">
</picture>
<p align="center"><b>Home</b>: attendance first, today's classes marked safe to skip or not, tasks due soon</p>
</td>
<td width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/attendance.webp">
  <img alt="Attendance" src="docs/screenshots/light/attendance.webp">
</picture>
<p align="center"><b>Attendance</b>: synced from Chalkpad, with DL / ML and what you can still miss</p>
</td>
</tr>
<tr>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/planner.webp">
  <img alt="Bunk planner" src="docs/screenshots/light/planner.webp">
</picture>
<p align="center"><b>Bunk planner</b>: tap class days to attend or bunk and watch the percentage move</p>
</td>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/register.webp">
  <img alt="Attendance register" src="docs/screenshots/light/register.webp">
</picture>
<p align="center"><b>Register</b>: every class, day by day, with the absent days a tap away</p>
</td>
</tr>
<tr>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/calendar.webp">
  <img alt="Calendar" src="docs/screenshots/light/calendar.webp">
</picture>
<p align="center"><b>Calendar</b>: deadlines and classes; tap a day to see what was marked</p>
</td>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/holiday.webp">
  <img alt="Holiday planner" src="docs/screenshots/light/holiday.webp">
</picture>
<p align="center"><b>Holiday planner</b>: pick days off and see what they do to each subject</p>
</td>
</tr>
<tr>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/timetable.webp">
  <img alt="Timetable" src="docs/screenshots/light/timetable.webp">
</picture>
<p align="center"><b>Timetable</b>: the week board, filled in from the register</p>
</td>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/cgpa.webp">
  <img alt="CGPA" src="docs/screenshots/light/cgpa.webp">
</picture>
<p align="center"><b>CGPA</b>: official results from the grade card, plus a what-if for this semester</p>
</td>
</tr>
<tr>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/tasks.webp">
  <img alt="Tasks" src="docs/screenshots/light/tasks.webp">
</picture>
<p align="center"><b>Tasks</b>: one To do / Done switch, grouped by deadline</p>
</td>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/notes.webp">
  <img alt="Quick notes" src="docs/screenshots/light/notes.webp">
</picture>
<p align="center"><b>Notes</b>: Markdown, with checklists that tick</p>
</td>
</tr>
<tr>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/focus.webp">
  <img alt="Focus timer" src="docs/screenshots/light/focus.webp">
</picture>
<p align="center"><b>Focus</b>: Pomodoro timer and where the week's time went</p>
</td>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/search.webp">
  <img alt="Search with Command K" src="docs/screenshots/light/search.webp">
</picture>
<p align="center"><b>⌘K search</b>: tasks, notes, subjects, pages and actions</p>
</td>
</tr>
<tr>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/achievements.webp">
  <img alt="Achievements" src="docs/screenshots/light/achievements.webp">
</picture>
<p align="center"><b>Achievements</b>: 33 badges, XP and levels</p>
</td>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/onboarding.webp">
  <img alt="Onboarding" src="docs/screenshots/light/onboarding.webp">
</picture>
<p align="center"><b>Onboarding</b>: five short steps, starting with your photo</p>
</td>
</tr>
</table>

<details>
<summary><b>More screens</b>: sign-in, notifications, settings and feedback</summary>
<br>
<table>
<tr>
<td width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/login.webp">
  <img alt="Sign in" src="docs/screenshots/light/login.webp">
</picture>
<p align="center"><b>Sign in</b> with your roll number, or the one-click demo account</p>
</td>
<td width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/notifications.webp">
  <img alt="Notifications" src="docs/screenshots/light/notifications.webp">
</picture>
<p align="center"><b>Notifications</b>: deadlines, attendance and badges in one place</p>
</td>
</tr>
<tr>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/settings.webp">
  <img alt="Settings" src="docs/screenshots/light/settings.webp">
</picture>
<p align="center"><b>Settings</b>: profile, class, subjects and colours, reminders</p>
</td>
<td>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/feedback.webp">
  <img alt="Feedback" src="docs/screenshots/light/feedback.webp">
</picture>
<p align="center"><b>Feedback</b>: tell the team what's broken or what you'd like</p>
</td>
</tr>
</table>
</details>

### On your phone

<table>
<tr>
<td width="20%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/phone-dashboard.webp">
  <img alt="Home on a phone" src="docs/screenshots/light/phone-dashboard.webp">
</picture>
</td>
<td width="20%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/phone-attendance.webp">
  <img alt="Attendance on a phone" src="docs/screenshots/light/phone-attendance.webp">
</picture>
</td>
<td width="20%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/phone-timetable.webp">
  <img alt="Timetable as day cards on a phone" src="docs/screenshots/light/phone-timetable.webp">
</picture>
</td>
<td width="20%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/phone-tasks.webp">
  <img alt="Tasks on a phone" src="docs/screenshots/light/phone-tasks.webp">
</picture>
</td>
<td width="20%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dark/phone-cgpa.webp">
  <img alt="CGPA on a phone" src="docs/screenshots/light/phone-cgpa.webp">
</picture>
</td>
</tr>
<tr>
<td align="center"><sub>Home</sub></td>
<td align="center"><sub>Attendance</sub></td>
<td align="center"><sub>Timetable as day cards</sub></td>
<td align="center"><sub>Tasks</sub></td>
<td align="center"><sub>CGPA</sub></td>
</tr>
</table>

---

## ✦ How it works

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "primaryColor": "#EEF2EF", "primaryTextColor": "#22252B", "primaryBorderColor": "#53655C", "lineColor": "#8A968F", "edgeLabelBackground": "#FFFFFF"}}}%%
flowchart LR
    A["1 · Sign in with your roll number<br/><sub>Chalkpad password + the emailed code,<br/>first time only</sub>"] --> B["2 · Make Synora yours<br/><sub>photo · your details from Chalkpad ·<br/>attendance target · theme</sub>"] --> C["3 · Everything is already there<br/><sub>attendance, register, timetable,<br/>subjects & grade card, kept in sync</sub>"]
    classDef step fill:#EEF2EF,stroke:#53655C,color:#22252B
    class A,B,C step
```

1. **Sign in with your roll number.** Chalkpad checks the password (and, the first time, the code it emails). The account is stored in the database, so it works on every device.
2. **Make Synora yours.** Five short steps: photo, your details (course, semester and subjects come from Chalkpad, nothing to type), attendance target, theme, done.
3. **Everything is already there.** Attendance, the register, the grade card and a timetable learned from the register; every page reads from the same subject list, so nothing has to be typed twice.

### Pages & routes

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "primaryColor": "#EEF2EF", "primaryTextColor": "#22252B", "primaryBorderColor": "#53655C", "lineColor": "#8A968F", "clusterBkg": "#FAF9F7", "clusterBorder": "#CFD5D8", "titleColor": "#22252B"}}}%%
flowchart TB
    L["/ · Landing"] --> LI["/login<br/>roll number · demo account"]
    LI -->|"first sign-in"| OB["/onboarding<br/>5 steps"] --> D
    LI --> D["/dashboard<br/>Home"]
    D --> ACAD & PLAN & ACC
    subgraph ACAD["Main"]
        direction TB
        AT["/attendance"] ~~~ TT["/timetable"] ~~~ G["/cgpa"]
    end
    subgraph PLAN["Study"]
        direction TB
        T["/tasks"] ~~~ C["/calendar"] ~~~ N["/notes"] ~~~ F["/focus"] ~~~ AC["/achievements"]
    end
    subgraph ACC["Account"]
        direction TB
        NO["/notifications"] ~~~ SE["/settings"] ~~~ FB["/feedback"]
    end
    classDef entry fill:#22252B,stroke:#22252B,color:#EDEFF1
    classDef hub fill:#53655C,stroke:#43524A,color:#FFFFFF
    class L entry
    class D hub
```

Opening the site while signed in skips the landing and sign-in pages and goes straight to
`/dashboard`. `/signup` and `/forgot` now lead to `/login` (accounts are made by signing in with a roll
number, and passwords are reset on Chalkpad). Any unknown URL redirects to `/`. Old links from the first, vanilla version
(`/app/dashboard.html` and so on) permanently redirect to their new routes.

---

## ✦ Architecture

Synora is a React single-page app with a small Express API next to it. On the live site both run
on **Vercel**: the app as a static build, the API as a serverless function. The data lives in a
**MySQL** database on **TiDB Cloud** (MySQL-compatible, free Starter plan). The API talks to the
college portal (**Chalkpad**) through its mobile API, either directly or through a small relay on a
home connection when the portal's firewall turns Vercel's servers away.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "primaryColor": "#EEF2EF", "primaryTextColor": "#22252B", "primaryBorderColor": "#53655C", "lineColor": "#8A968F", "clusterBkg": "#FAF9F7", "clusterBorder": "#CFD5D8", "titleColor": "#22252B", "edgeLabelBackground": "#FFFFFF"}}}%%
flowchart LR
    subgraph BROWSER["Browser"]
        direction TB
        UI["React 19 pages<br/>React Router 8"]
        LS[("localStorage<br/>working copy")]
        SY["sync.js<br/>mirrors every save"]
        UI <-->|"useStore()"| LS
        LS -->|"onWrite"| SY
    end
    subgraph VERCEL["Vercel"]
        direction TB
        CDN["Static build<br/>Vite → dist/"]
        FN["Serverless API<br/>api/index.js → Express"]
    end
    subgraph TIDB["TiDB Cloud (Singapore)"]
        direction TB
        DB[("MySQL · synora<br/>25 tables")]
        WB["MySQL Workbench"]
    end
    CP[["Chalkpad<br/>college portal"]]
    RL["Home relay<br/>(optional)"]
    UI -->|"loaded from"| CDN
    UI -->|"/api/auth/roll · /api/login"| FN
    SY -->|"PUT /api/data"| FN
    FN -->|"mysql2 pool · TLS"| DB
    FN -->|"sign-in · sync every 2 h"| CP
    FN -.->|"sealed, when blocked"| RL -.-> CP
    WB -.->|"TLS"| DB
    classDef dark fill:#22252B,stroke:#22252B,color:#EDEFF1
    classDef data fill:#F6F0EC,stroke:#B09F95,color:#22252B
    class FN dark
    class DB,LS data
```

| Layer | What it does | Where |
| :--- | :--- | :--- |
| **Pages** | One React component per route, styled with the design-system CSS | `src/pages/` |
| **Framework-free logic** | Tasks, grades, attendance maths, notifications & achievements engine, auth | `src/lib/` |
| **Store** | `localStorage` is the working copy. `useStore()` re-renders pages on every write (`useSyncExternalStore`) | `src/lib/storage.js` |
| **Sync** | Sends only what changed (items added, edited, deleted) and re-loads changes from other devices | `src/lib/sync.js` |
| **API** | Express routes for sign-in, sign-out, account deletion, saving / loading data, contact and feedback | `server/app.js` |
| **Roll-number sign-in** | Chalkpad checks the password (+ OTP the first time); creates or opens the account | `server/rollAuth.js` |
| **Chalkpad sync** | Talks to the portal's mobile API, seals the session (AES-256-GCM), syncs attendance, register, subjects and grade card on a schedule | `server/chalkpad.js`, `server/portal.js` |
| **Portal relay** | Optional: makes the portal calls from a home machine, HMAC-signed and end-to-end sealed | `relay/` |
| **Feedback** | In-app feedback, pushed to the admins and answered from Settings | `server/feedback.js` |
| **Self-upgrading schema** | Adds new tables and columns to an existing database on the first request after a deploy | `server/migrate.js` |
| **Serverless entry** | Runs the same Express app as a Vercel function | `api/index.js` |
| **Database** | 25 MySQL tables (20 per-account, 5 shared) | `database/schema.sql` |
| **Push** | Stores push subscriptions; a scheduled call sends class, due-today and low-attendance reminders and runs the Chalkpad sync | `server/push.js` |
| **Timetable PDF** | Reads the college's class-wise timetable PDF in the browser (pdf.js, no AI) | `src/lib/ascTimetable.js` |
| **Learned schedule** | Works out each subject's week from the Chalkpad register | `src/lib/schedule.js` |
| **Timetable scan** | Sends a timetable photo or other PDF to Google Gemini (or Claude) and returns the classes it lists | `server/scan.js` |
| **Offline & install** | Web app manifest and a service worker that caches the app shell | `public/sw.js` |

### Every change, saved twice

The app always works from the browser copy, so pages open instantly and keep working if the
network drops. In the background, each change is mirrored into MySQL:

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "actorBkg": "#EEF2EF", "actorBorder": "#53655C", "actorTextColor": "#22252B", "actorLineColor": "#8A968F", "signalColor": "#53655C", "signalTextColor": "#22252B", "noteBkgColor": "#F6F0EC", "noteBorderColor": "#B09F95", "noteTextColor": "#22252B", "labelBoxBkgColor": "#EEF2EF", "labelBoxBorderColor": "#53655C", "labelTextColor": "#22252B", "loopTextColor": "#22252B", "sequenceNumberColor": "#FFFFFF"}}}%%
sequenceDiagram
    autonumber
    participant S as Student
    participant P as Page (React)
    participant L as localStorage
    participant Y as sync.js
    participant A as API (Vercel)
    participant D as MySQL (TiDB Cloud)
    rect rgb(250, 249, 247)
    S->>P: adds a task
    P->>L: store.set("tasks", list)
    L-->>P: re-render (useStore)
    L->>Y: onWrite(tasks)
    Note over Y: waits 400 ms so a burst of edits becomes one save
    Y->>Y: compare with the last synced copy (the "base")
    Y->>A: PUT /api/data with only the changed items
    A->>A: check the session token and that it owns this account
    A->>D: BEGIN, upsert changed rows, delete removed ones, COMMIT
    D-->>A: ok
    A-->>Y: 204 No Content
    end
```

- **Only what changed:** each browser keeps a copy of what it last synced (the *base*) and sends just
  the difference. An item added on your phone is never deleted by a laptop that hasn't seen it yet.
- **Every device catches up:** the app re-loads from MySQL when it opens, when the tab comes back into
  view and every 2 minutes. It never overwrites edits that are still waiting to be saved.
- **Every tab stays current:** a second tab of the app re-renders as soon as the first one saves.
- **Always visible:** a small pill in the top bar shows *Saved*, *Saving…*, *Offline* (changes kept on
  this device and retried) or *This device* (not connected to an account database).
- **One transaction per save:** either every row lands or none does.
- **Never stuck:** a failed save retries with growing gaps (5 s up to 60 s). If the database can't be
  reached at all, the changes wait in the browser and upload as soon as it can be, with no need to sign in
  again.

### Signing in with a roll number

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "actorBkg": "#EEF2EF", "actorBorder": "#53655C", "actorTextColor": "#22252B", "actorLineColor": "#8A968F", "signalColor": "#53655C", "signalTextColor": "#22252B", "noteBkgColor": "#F6F0EC", "noteBorderColor": "#B09F95", "noteTextColor": "#22252B", "labelBoxBkgColor": "#EEF2EF", "labelBoxBorderColor": "#53655C", "labelTextColor": "#22252B", "loopTextColor": "#22252B"}}}%%
sequenceDiagram
    participant S as Student
    participant B as Browser
    participant A as API
    participant C as Chalkpad
    participant D as MySQL
    rect rgb(250, 249, 247)
    S->>B: roll number + Chalkpad password
    B->>A: POST /api/auth/roll (password, and key = PBKDF2(password))
    alt seen before and the key matches portal_key_hash
        A->>D: open the account
        A-->>B: token + workspace (no OTP)
    else first time
        A->>C: mobile login
        C-->>S: emails a 4-digit code
        S->>B: the code
        B->>A: POST /api/auth/roll/otp
        A->>C: verify the code, save the session
        A->>D: create the account (username = roll number), seal and store the portal session
        A-->>B: token + workspace
    end
    A->>C: read details, subjects, attendance, register, grade card
    end
```

- The Chalkpad password is used for that one call and never stored. Synora keeps only
  `bcrypt(key)` (so later sign-ins skip the OTP) and the portal's session, sealed with AES-256-GCM under
  a server secret (`PORTAL_SECRET`).
- From Chalkpad's details Synora keeps the roll number, name, course line, semester, subject list and
  (if you ask) the photo. Parents' details, addresses and phone numbers are dropped on the spot.
- A scheduled job syncs every linked account every 2 hours, 7 am to 8 pm IST, in small batches. If
  Chalkpad ends the session you're asked to reconnect in place (a notification opens the dialog); if the
  portal's firewall blocks the request, the link is kept and retried later.
- Limits: 5 Chalkpad sign-ins per roll number per 15 minutes; per address, 400 attempts per 10 minutes
  (a whole class often shares one Wi-Fi address).

### The key that never leaves the browser

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "actorBkg": "#EEF2EF", "actorBorder": "#53655C", "actorTextColor": "#22252B", "actorLineColor": "#8A968F", "signalColor": "#53655C", "signalTextColor": "#22252B", "noteBkgColor": "#F6F0EC", "noteBorderColor": "#B09F95", "noteTextColor": "#22252B", "labelBoxBkgColor": "#EEF2EF", "labelBoxBorderColor": "#53655C", "labelTextColor": "#22252B", "loopTextColor": "#22252B"}}}%%
sequenceDiagram
    participant S as Student
    participant B as Browser
    participant A as API
    participant D as MySQL
    rect rgb(250, 249, 247)
    S->>B: username + password
    B->>B: key = PBKDF2(password, username), 210,000 rounds
    Note over B: the password itself is never sent
    B->>A: POST /api/login with username + key
    A->>D: SELECT password_hash
    A->>A: bcrypt.compare(key, hash)
    alt account found, key matches
        A->>D: INSERT a 64-character session token
        A-->>B: 200, token + the whole workspace
        B->>B: load the workspace into localStorage
    else not in the database yet
        A-->>B: 404
        B->>B: sign in from this browser's copy
        B->>A: POST /api/signup with the key (auto-connect)
        A-->>B: 201, token
        B->>A: PUT /api/data, uploads everything
    else wrong password
        A-->>B: 401, "doesn't match an account"
    end
    end
```

- The server stores only **`bcrypt(key)`**, never the password or the key itself. The key is
  PBKDF2-SHA256 salted with the username, so a leaked key is slow to turn back into a password.
- **Signing out** of a database account removes its key and workspace from that browser. On a
  shared computer, the next person finds nothing. Changes that couldn't be saved yet stay until the next
  sign-in uploads them.
- Each browser session token is tied to its account, and the API refuses (`409`) a save addressed to a
  different account.
- **Older username accounts** (from before roll-number sign-in) keep this flow, and can still
  change their password in Settings. The shared demo account signs in this way too.
- **Auto-connect:** while someone is signed in without a database session (a cold start, the
  database powered off, an expired token), the app retries on load, every 30 seconds, and when the tab
  comes back into view. It links the account the moment it can.

---

## ✦ The database

Twenty-five tables in a database called `synora`. Twenty hold the accounts and their workspaces: every
row belongs to a user (`user_id`), and deleting an account deletes everything it owns (`ON DELETE
CASCADE`). Five are shared: `contact_messages` (the landing page's *Get in Touch* form), `feedback`
(in-app feedback; kept without the name if the account is deleted), and three for Chalkpad sign-in:
`portal_signins` (a sign-in waiting for its OTP, sealed, at most an hour), `portal_attempts` (the
per-roll limit) and `portal_session_ends` (how long portal sessions last, with no user attached). New tables and columns reach an existing database by themselves: the API adds
whatever is missing on its first request after a deploy (`server/migrate.js`). Full setup guide (TiDB Cloud →
MySQL Workbench → Vercel): **[`database/README.md`](database/README.md)**.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"fontFamily": "Inter, -apple-system, Segoe UI, sans-serif", "primaryColor": "#EEF2EF", "primaryTextColor": "#22252B", "primaryBorderColor": "#53655C", "lineColor": "#8A968F", "attributeBackgroundColorOdd": "#FFFFFF", "attributeBackgroundColorEven": "#FAF9F7", "relationLabelBackground": "#FFFFFF", "relationLabelColor": "#22252B"}}}%%
erDiagram
    users ||--o{ sessions : "signs in with"
    users ||--o| profiles : has
    users ||--o| user_meta : has
    users ||--o{ subjects : studies
    users ||--o{ tasks : plans
    users ||--o{ notes : writes
    users ||--o{ achievements : unlocks
    users ||--o{ notifications : receives
    users ||--o{ semesters : completed
    semesters ||--o{ semester_grades : contains
    users ||--o{ focus_sessions : focuses
    users ||--o{ password_resets : "may request"
    users ||--o{ attachments : "attaches files"
    users ||--o{ push_subscriptions : "gets pushes on"
    users ||--o{ push_sent : "was reminded"
    users ||--o| portal_links : "linked to Chalkpad"
    users |o--o{ feedback : "sends"
    subjects ||--o{ timetable_classes : "scheduled as"
    subjects ||--o{ attendance : "tracked in"
    subjects ||--o{ grades : "graded in"

    users {
        int id PK
        varchar username UK "case-insensitive"
        varchar first_name
        varchar last_name
        varchar email
        varchar roll_no UK "college roll number"
        char password_hash "bcrypt"
        char portal_key_hash "bcrypt, skips the OTP"
        datetime created_at
    }
    sessions {
        char token PK "64 hex chars"
        int user_id FK
        datetime created_at "valid 30 days"
    }
    profiles {
        int user_id PK, FK
        enum avatar_type
        mediumtext avatar_photo "256 px JPEG"
        varchar program
        varchar semester
        varchar class_name "e.g. CSE-AIML 3G3"
        tinyint target_attendance
        enum appearance "light / dark"
        boolean onboarded
    }
    user_meta {
        int user_id PK, FK
        int streak
        date last_completion_date
        boolean checklist_dismissed
    }
    subjects {
        int user_id PK, FK
        varchar id PK
        varchar name
        tinyint credits
        boolean track_attendance
        varchar color
    }
    tasks {
        int user_id PK, FK
        varchar id PK
        varchar title
        varchar subject
        date deadline
        enum priority "critical … low"
        enum status
        enum repeat_rule "none / daily / weekly / monthly"
        json subtasks "the checklist"
        datetime completed_at
    }
    notes {
        int user_id PK, FK
        varchar id PK
        varchar title
        text body
        varchar category
    }
    timetable_classes {
        int user_id PK, FK
        varchar id PK
        varchar subject_id FK
        enum day "Monday … Sunday"
        time start_time
        time end_time
        varchar room
        date last_marked "attendance asked"
    }
    attendance {
        int user_id PK, FK
        varchar id PK
        varchar subject_id FK
        int total
        int attended
        smallint dl "duty leave"
        smallint ml "medical leave"
        datetime synced_at "from Chalkpad"
    }
    grades {
        int user_id PK, FK
        varchar id PK
        varchar subject_id FK
        enum grade "O … B, E1 / E2 / E3"
    }
    achievements {
        int user_id PK, FK
        varchar achievement_id PK
        datetime unlocked_at
    }
    notifications {
        int user_id PK, FK
        varchar id PK
        varchar type
        varchar title
        boolean is_read
    }
    semesters {
        int user_id PK, FK
        varchar id PK
        varchar name
    }
    semester_grades {
        int user_id PK, FK
        varchar id PK
        varchar semester_id FK
        varchar name
        tinyint credits
        enum grade
    }
    focus_sessions {
        int user_id PK, FK
        varchar id PK
        varchar subject_id
        smallint minutes
        datetime ended_at
    }
    password_resets {
        char token_hash PK "SHA-256"
        int user_id FK
        datetime expires_at "30 minutes"
    }
    attachments {
        int user_id PK, FK
        varchar id PK
        enum owner_type "task / note"
        varchar owner_id
        varchar name
        varchar mime
        mediumblob data "up to 3.5 MB"
    }
    push_subscriptions {
        char id PK "SHA-256 of endpoint"
        int user_id FK
        text endpoint
        varchar tz "the browser's time zone"
    }
    push_sent {
        int user_id PK, FK
        varchar key PK "class:<id>:<date>"
        datetime sent_at
    }
    portal_links {
        int user_id PK, FK
        varchar roll_no
        enum state "pending / active / expired"
        text session_data "AES-256-GCM sealed"
        json subject_map "portal code → subject"
        json register "every class held"
        json grade_card
        json student "course, semester, subjects"
        datetime next_sync_at
    }
    feedback {
        int id PK
        int user_id FK "SET NULL on delete"
        enum kind "problem / idea / other"
        tinyint mood "1 … 5"
        text message
        enum status "new / seen / done"
        text reply
    }
    contact_messages {
        int id PK
        varchar name
        varchar email
        varchar phone
        text message
        datetime created_at
    }
```

<details>
<summary><b>Ready-made SQL</b>: CGPA computed in the database</summary>
<br>

[`database/queries.sql`](database/queries.sql) has eleven queries to run in MySQL Workbench: every
account, rows per user, attendance against the target, overdue tasks, the weekly timetable, unread
notifications, who is signed in, contact-form messages, and this one, which works out the CGPA in SQL:

```sql
SELECT u.username,
       SUM(s.credits) AS total_credits,
       ROUND(SUM(s.credits * CASE g.grade
               WHEN 'O' THEN 10 WHEN 'A+' THEN 9 WHEN 'A' THEN 8
               WHEN 'B+' THEN 7 WHEN 'B' THEN 6 ELSE 0 END)
             / SUM(s.credits), 2) AS cgpa
FROM grades g
JOIN subjects s ON s.user_id = g.user_id AND s.id = g.subject_id
JOIN users u    ON u.id = g.user_id
WHERE g.grade IS NOT NULL
GROUP BY u.username;
```

</details>

---

## ✦ Design system

Everything is built from one set of CSS custom properties in [`src/styles/tokens.css`](src/styles/tokens.css):
colour, type, spacing, radii, shadows and motion. Each token has a light and a dark value. A tiny
inline script in `index.html` applies the saved theme before the first paint, so there is never a
flash of the wrong one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/palette-dark.svg">
  <img alt="The Synora colour palette" src="docs/brand/palette-light.svg" width="100%">
</picture>

| | Light | Dark | Used for |
| :--- | :--- | :--- | :--- |
| **Brand · sage** | `#53655C` | `#8FA697` | primary buttons, active navigation, focus |
| **Accent · taupe** | `#B09F95` | `#C6B4A9` | warm highlights, badges |
| **Ink** | `#22252B` | `#E8EAED` | headings and body text |
| **Muted** | `#5F6A70` | `#9CA5AC` | secondary text |
| **Border · mist** | `#E5E8EB` | `#2C3138` | dividers, card edges |
| **Background** | `#FAF9F7` | `#16181C` | the page itself |

- **Type:** *Manrope* for headings, *Inter* for everything else.
- **Principles:** calm by design (soft tones, generous whitespace, no red-badge panic); one source of
  truth (the subject list); private by default (no ads, no tracking cookies, hashed passwords).
- **Accessible:**
  - **0 violations** in an axe accessibility scan of every page, in both themes, including colour contrast;
  - semantic landmarks and a *Skip to content* link;
  - every input has a real `<label>` and its own error message;
  - dialogs trap focus and close with `Escape`;
  - `prefers-reduced-motion` respected (the splash loader shortens from 2 s to 0.6 s).

### The glass look

Since October 2026 Synora wears an iOS-style **frosted glass** finish, built from a second set of
tokens (`--glass-*` and `--app-ambient` in `tokens.css`):

- **A colour wash behind everything:** soft sage, taupe, blue and mint glows fixed under the page
  (and slowly drifting on the landing page), so translucent panels have something to frost.
- **Glass panels:** cards, the sidebar, top bar, dialogs, menus and toasts are translucent
  (`--glass-bg`), blur what's behind them (`backdrop-filter: blur(24px) saturate(180%)`), and carry a
  bright top edge, a hairline and a long soft shadow.
- **Capsules:** buttons, segmented controls, chips and the phone tab bar are pill-shaped; primary
  buttons have a gentle top-to-bottom gradient.
- **Floating chrome:** on wide screens the sidebar and top bar float inside the page; on phones a glass
  tab bar floats above the content and toasts drop in from the top like iOS banners.
- **Readable first:** the same contrast rules apply (axe scans stay at 0 violations), and a blur never
  sits inside another blur (menus inside the frosted top bar are nearly solid instead).

---

## ✦ Tech stack

| | |
| :--- | :--- |
| **UI** | React 19 (function components and hooks), React Router 8 |
| **Build** | Vite 8 |
| **Styling** | Hand-written CSS with design tokens: no framework, no UI kit |
| **API** | Node.js + Express 5, `mysql2` (connection pool, TLS), `bcryptjs` |
| **Database** | TiDB Cloud Starter (MySQL-compatible, cloud), or any local MySQL 8+ |
| **Hosting** | Vercel (Singapore region, next to the database): static build, serverless API, Web Analytics |
| **Email** | Brevo's transactional API, for password-reset links (one `fetch`, no SDK) |
| **Quality** | ESLint (React hooks rules) and a GitHub Actions check (lint + build) on every push |
| **College portal** | Chalkpad's mobile API (sign-in, attendance, register, subjects, grade card), sessions sealed with AES-256-GCM; optional home relay (`relay/`) |
| **PDF** | `pdfjs-dist` reads the college's timetable PDF in the browser, loaded only when needed |
| **AI** | Google Gemini (free tier) or Claude reads timetable photos and other PDFs, server-side |
| **Push** | Web Push with VAPID (`web-push`), scheduled every minute by cron-job.org (GitHub Actions and Vercel cron as backstops) |
| **Runtime dependencies** | `react`, `react-dom`, `react-router`, `pdfjs-dist` in the app, and `express`, `mysql2`, `bcryptjs`, `web-push` in the API. Nothing else. |

---

## ✦ Project structure

```text
Synora/
├── index.html              # HTML shell: fonts, pre-paint theme script, analytics
├── vite.config.js          # Vite build; proxies /api to the local API
├── vercel.json             # SPA rewrite, /api routing, redirects, headers, region
├── eslint.config.js        # Lint rules (npm run lint)
├── .github/workflows/      # CI: lint + build on every push
├── start.sh / start.bat    # One-click launchers (app + API)
│
├── api/
│   └── index.js            # Vercel serverless function → server/app.js
├── server/                 # The API
│   ├── app.js              # Routes: health, sign-in, logout, account, data, portal, contact, feedback
│   ├── rollAuth.js         # Roll-number sign-in, checked by Chalkpad
│   ├── chalkpad.js         # Chalkpad mobile API client + parsers (direct or via the relay)
│   ├── portal.js           # Link, sync and reconnect; the scheduled sync of every account
│   ├── push.js             # Web Push reminders and attendance alerts
│   ├── scan.js             # Timetable from a photo (Gemini / Claude)
│   ├── feedback.js         # In-app feedback and the admins' inbox
│   ├── collections.js      # The app's collections ⇄ table rows
│   ├── migrate.js          # Adds new tables / columns to an existing database
│   ├── db.js               # MySQL pool (TLS for the cloud), transactions
│   └── index.js            # Runs the API locally (npm run server)
├── relay/                  # Optional home relay for the portal's firewall (see relay/README.md)
├── database/
│   ├── schema.sql          # Creates the `synora` database and its 25 tables
│   ├── local-user.sql      # The API's login on a local MySQL
│   ├── queries.sql         # Ready-made queries for MySQL Workbench
│   └── README.md           # Setup guide: TiDB Cloud, Workbench, Vercel
│
├── public/                 # Icons, web app manifest, service worker (sw.js)
├── docs/                   # README screenshots and brand images
└── src/
    ├── main.jsx            # Entry: router, sync, auto-connect
    ├── App.jsx             # Route table
    ├── pages/              # One component per route (landing, auth, onboarding, …)
    ├── layouts/            # App shell: sidebar, topbar, auth layout
    ├── components/         # Shared UI: dialogs, toasts, icons, avatar picker, …
    ├── hooks/              # useStore, useTheme, usePageStyles, …
    ├── lib/                # Framework-free logic: storage, sync, api, auth, engine, …
    ├── data/               # Navigation items, avatar definitions
    ├── styles/             # tokens · base · components · landing · auth · onboarding · app
    └── assets/             # Logos, 12 avatars, landing imagery
```

---

## ✦ Run it locally

You need **Node.js 22.22+**.

```bash
git clone https://github.com/Manan-2007/Synora.git
cd Synora
npm install
npm run dev            # http://localhost:5173
```

Or run **`./start.sh`** (macOS / Linux) or double-click **`start.bat`** (Windows). It installs what's
missing, starts everything and opens the browser.

> **Try it:** **Sign in → Use the demo account** for a workspace already full of a semester's tasks,
> grades, attendance and notes. Signing in with a roll number needs the API, a database and
> `PORTAL_SECRET` (see below).

**With a database:** without one, the app runs on browser storage alone. To save to MySQL while
developing, create `server/.env` (pointing at the cloud database, or a local MySQL set up with
`database/schema.sql` + `database/local-user.sql`). `./start.sh` then starts the API too. See
[`database/README.md`](database/README.md), part 5.

| Command | |
| :--- | :--- |
| `npm run dev` | the app with hot reload |
| `npm run server` | the API on `127.0.0.1:4000` (reads `server/.env`) |
| `npm run build` | production build into `dist/` |
| `npm run lint` | ESLint over the app, the API and the service worker |
| `npm run preview` | serve the production build |

---

## ✦ Deployment

The live site deploys automatically from `main` on **Vercel**.

- Vercel builds the app with Vite and serves `dist/`. `api/index.js` becomes a serverless function.
- [`vercel.json`](vercel.json) sends `/api/*` to that function and every other path to `index.html`, so deep links like `/dashboard` work on refresh.
- It also permanently redirects old `/app/*.html` links, and caches hashed assets for a year.
- The database connection comes only from Vercel's environment variables (`DB_HOST`, `DB_PASSWORD`, `DB_SSL_CA`, …), never from the repository.
- The API runs in Vercel's Singapore region (`sin1`), in the same AWS region as the TiDB database (`ap-southeast-1`).
- New tables and columns are added to the live database automatically after a deploy.
- Password-reset emails need `BREVO_API_KEY` and `MAIL_FROM` (a sender verified in Brevo). Without them, *Forgot password?* says email isn't set up yet. See [`database/README.md`](database/README.md#6-password-reset-emails-brevo).
- Push reminders need `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `CRON_SECRET` in Vercel, and the same `CRON_SECRET` in an every-minute [cron-job.org](https://cron-job.org) job (GitHub's `.github/workflows/push-tick.yml` and Vercel's daily cron are backstops). See [part 7](database/README.md#7-push-reminders-with-synora-closed).
- Timetable scanning needs `GEMINI_API_KEY` (free, from Google AI Studio) or `ANTHROPIC_API_KEY`. See [part 8](database/README.md#8-timetable-from-a-photo-gemini-free).
- Roll-number sign-in and Chalkpad sync need `PORTAL_SECRET` (it seals the stored portal sessions: keep it, or every link has to be made again). See [part 9](database/README.md#9-attendance-from-the-college-portal-chalkpad).
- If the portal's firewall turns Vercel away, run the relay at home and set `PORTAL_RELAY_URL` and `PORTAL_RELAY_SECRET` (the relay must run the same version as the site). See [`relay/README.md`](relay/README.md).
- `SYNORA_ADMINS` (comma-separated roll numbers) shows the *Synora status* card and the feedback inbox in Settings.
- Every one of these is optional: without its keys a feature says it isn't set up, and everything else works.
- Until those variables are set, `/api/health` answers *no database* and the site runs on browser storage.
- Security headers on every response:
  - a strict **Content-Security-Policy** (scripts only from the site itself);
  - `X-Frame-Options: DENY` (no clickjacking);
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `Permissions-Policy`.
- Sign-ins are capped per address (400 per 10 minutes) and per roll number (5 Chalkpad sign-ins per 15 minutes); new accounts at 600 an hour site-wide.

---

## ✦ FAQ

<details>
<summary><b>Is Synora free?</b></summary>
<br>Yes. No paid tier, no trial, no ads, nothing locked behind an upgrade.
</details>

<details>
<summary><b>Who can sign in?</b></summary>
<br>Any CUIET student with a Chalkpad account, in any stream and semester: Synora reads the course,
semester and subjects from Chalkpad. Anyone else can look around with the demo account.
</details>

<details>
<summary><b>Does Synora keep my Chalkpad password?</b></summary>
<br>No. It is used to sign in to Chalkpad and then forgotten. Synora keeps a bcrypt hash of a key made
from it (so the next sign-in needs no OTP) and the portal's session, encrypted. Personal details such as
parents' contacts and addresses are never saved.
</details>

<details>
<summary><b>My attendance hasn't updated.</b></summary>
<br>Synora syncs every couple of hours during the day, and <b>Sync now</b> on Attendance asks straight
away. If Chalkpad ended the session, Attendance asks you to reconnect; if the portal itself isn't
answering, Synora keeps your numbers and tries again later.
</details>

<details>
<summary><b>Where is my data stored?</b></summary>
<br>In Synora's MySQL database, linked to your account, so signing in anywhere brings your workspace
with you. A copy also lives in your browser so every page opens instantly. Passwords are stored only as
bcrypt hashes.
</details>

<details>
<summary><b>What is the demo account?</b></summary>
<br>A sample student, Arshpreet Kaur, with a full semester of tasks, timetable, grades, attendance and
notes. It is one shared account: anyone who uses it on the live site sees the same workspace. It resets
itself to fresh sample data once a day, so its deadlines always look current.
</details>

<details>
<summary><b>Does it work on my phone?</b></summary>
<br>Yes. Every page is responsive. Sign in with the same account and your workspace is already there.
</details>

<details>
<summary><b>Can I install it like an app?</b></summary>
<br>Yes. In Chrome or Edge use <b>Install Synora</b> (or Settings → <i>Install the app</i>); on an iPhone,
Safari's <b>Share → Add to Home Screen</b>. It opens full screen, straight into your workspace, and loads
offline from its own copy.
</details>

<details>
<summary><b>I forgot my password.</b></summary>
<br>Your password is your Chalkpad password, so reset it on Chalkpad (the college app or website), then
sign in to Synora with the new one.
</details>

<details>
<summary><b>Do reminders work when Synora is closed?</b></summary>
<br>Yes, once you turn reminders on in Settings: the server pushes them to your device. On an iPhone or
iPad that works from the home-screen app (Safari's Share → Add to Home Screen), then turn reminders on
inside it.
</details>

<details>
<summary><b>What happens if the database is down?</b></summary>
<br>Nothing visible. The app keeps working from the browser copy and uploads everything as soon as the
database is back, without asking you to sign in again.
</details>

---

## ✦ Roadmap

- [x] **Calendar export:** timetable and deadlines as an `.ics` file
- [x] **Reminders** while the app is open: classes and what's due today
- [x] **Demo reset:** the shared demo account restores its sample data every day
- [x] **Semesters, focus timer, ⌘K search, Markdown notes, installable app**
- [x] **Push reminders** that arrive with the app closed (Web Push)
- [x] **Attachments, timetable from a photo, what-if grades, first-run tour, glass design**
- [x] **Chalkpad:** roll-number sign-in, attendance sync, register, grade card, every stream
- [x] **Timetable from the college PDF**, and learned from the register
- [x] **Bunk planner, holiday planner, attendance-first Home, in-app feedback**
- [ ] **Syllabus tracker:** topic-by-topic progress inside each subject
- [ ] **Contact form delivery:** send *Get in touch* messages by email
- [ ] **Data export:** download your whole workspace as a file

---

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/assets/logo-mark-dark.png">
  <img alt="" src="src/assets/logo-mark-light.png" width="48">
</picture>

**Synora**: *Organize · Focus · Progress*

<sub>Built as a student project with care for calm, focused studying.</sub>

</div>
