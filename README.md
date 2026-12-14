# Campus Hop: design and setup guide

A timetable and commute planner for students and parents. It is a PWA (Progressive Web App: a website you can install like an app, which also works offline). There is no server and no paid service.

## Phase 1: Tech stack and architecture

| Part | Choice | Why |
| --- | --- | --- |
| Screens | React + TypeScript, built with Vite | Small modular pieces; TypeScript (JavaScript with type checking) catches mistakes before they reach you |
| Styling | Plain CSS with variables, not Tailwind | High-contrast and print modes are just a swap of variables |
| Storage | IndexedDB (the browser's built-in database), own 25-line wrapper | No extra library needed |
| Encryption | Web Crypto API: PBKDF2 (600,000 rounds) then AES-GCM 256 | Built into the browser |
| London journeys | TfL Unified API | Free, no key needed at this level of use, includes the Underground |
| Other journeys | Transitous (community-run) | Free, no key. For non-commercial, open-source apps |
| Postcodes | postcodes.io | Free UK postcode lookup |
| PDF | The browser's own "Save as PDF" with print styles | Free, sharp selectable text |
| Calendars | .ics file, Google Calendar API | Sign-in happens in the browser, with no secret to hide |

Google Maps was left out because it needs a billing account.

```
 Screens (components/)
        |
 useAppState  ----> encrypt (crypto/) ----> IndexedDB (db/)
   |        |
 logic/     sync/  ----> Google Calendar
 (classes, trips,
  import, .ics)
   |
 providers/ ----> TfL / Transitous / postcodes.io
```

The golden rule: classes are never stored one by one. The app stores each **course** and its weekly pattern, plus any **override** (a change to one date). Dated classes are worked out when needed.

## Phase 2: Data models

The full set is in `src/types.ts`.

```ts
interface Course {
  id: string; code: string; name: string; instructor: string; colour: number;
  from: string; to: string;               // first and last date taught
  meetings: { id: string; day: 0|1|2|3|4|5|6; start: string; end: string;
              room: string; campus: string; kind: string }[];
  sample?: boolean;
}

interface AttendanceEvent {               // one dated class, built from Course + override
  id: string; courseId: string; meetingId: string; date: string;
  start: string; end: string;             // "2027-01-11T09:00", local time
  code: string; title: string; kind: string; room: string; campus: string;
  instructor: string; colour: number;
  cancelled: boolean; modified: boolean; note: string;
}

interface TravelSegment {
  id: string; date: string; direction: 'out' | 'return';
  start: string; end: string; from: string; to: string;
  legs: { mode: 'walk'|'rail'|'metro'|'bus'|'tram'|'other';
          from: string; to: string; start: string; end: string; line?: string }[];
  bufferMinutes: number;
  source: 'transitous'|'tfl'|'estimate'|'sample'|'manual';
  signature: string;                      // if this changes, the trip is worked out again
  note?: string;
}
```

## Phase 3: Where the code is

| What you asked for | File |
| --- | --- |
| Main screen and views | `src/App.tsx`, `src/components/Views.tsx` |
| Edit drawer | `src/components/EventDrawer.tsx` |
| Encryption | `src/crypto/vault.ts` |
| Travel block generator | `src/logic/travel.ts` |
| Journey services | `src/providers/routing.ts` |
| Calendar file and live sync | `src/logic/ics.ts`, `src/sync/` |
| PDF export | `src/pdf/print.ts` and the print section of `src/styles.css` |
| Offline support and install | `public/sw.js`, `public/manifest.json` |
| Invite-key lock | `public/gate.js` |
| Automated checks | `tests/logic.test.ts` |

## Phase 4: Setup

### Run it on your computer
1. Install **Node.js** (the free "LTS" version) from nodejs.org.
2. Unzip the project and open a **terminal** (a window where you type commands) in the `campus-hop` folder.
3. Type `npm install` (fetches the building blocks, once).
4. Type `npm run dev` and open the address it shows, normally http://localhost:5173.
5. Optional: `npm test` runs the checks. `npm run build` makes the finished website in `dist`.

The invite lock is skipped on your own computer (`localhost`).

### First use
1. Choose a passphrase. If you forget it, the data cannot be recovered.
2. Try the sample data, or go to Settings and set your home, campus and term dates.
3. Add courses by hand or with Import.

### Journey services
No keys and no setup. Transitous asks for:
- the source code to be public under an open-source licence (a `LICENSE` file is included),
- non-commercial use,
- a contact address (admin@dansailab.org is shown in Settings),
- light use: ask them first above 720 journey requests a day. One full refresh uses up to 28.

### Google Calendar (free)
An **API** is a doorway one program uses to talk to another. A **client ID** is your app's public name badge at that doorway.
1. Go to console.cloud.google.com and create a project. Do not add billing.
2. Under *APIs & Services*, enable **Google Calendar API**.
3. Set up the consent screen: *External*, leave it in *Testing*, and add your family's addresses as **test users**.
4. Create credentials: **OAuth client ID**, type *Web application*.
5. Under *Authorised JavaScript origins* add `http://localhost:5173`, and later your live address.
6. Copy the client ID into Campus Hop Settings and press **Connect Google Calendar**.

The app asks only for access to calendars it creates, so it cannot read your other calendars. It makes one called "Campus Hop". Sign-in lasts about an hour; press **Sync now** to renew it.

### Online
The app lives at https://campus.dansailab.org. Cloudflare builds it from this repository (`npm run build`, then `npx wrangler deploy`) each time the `main` branch changes. It is invite only, under the key service app id `campus-hop`. For Google Calendar there, add that address to the authorised JavaScript origins.

## What this first version does not do
- Journeys are looked up for the next 14 days only.
- Nothing happens while the app is closed. It does not watch for train or bus delays by itself; you change the time and it recalculates.
- Calendar changes come back when a sync runs.
- Outlook is not linked live. Use the .ics file.
- There is no course search: you type, paste or import courses. It does not read PDF handbooks.
- One person per planner.
- Accessibility passed an automated check at AAA level. It has not been tried by screen-reader users.
- Times assume the device is in the same time zone as the campus.
