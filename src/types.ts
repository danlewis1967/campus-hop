/** Data models. Times of day are "HH:mm"; dates "YYYY-MM-DD"; moments "YYYY-MM-DDTHH:mm" (local time). */

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Monday
export type TransitMode = 'walk' | 'rail' | 'metro' | 'bus' | 'tram' | 'other';

export interface Place { label: string; lat: number; lon: number }

export interface Meeting {
  id: string;
  day: Weekday;
  start: string;
  end: string;
  room: string;
  campus: string; // matches a Campus.label
  kind: string;   // Lecture, Lab, Seminar…
}

export interface Course {
  id: string;
  code: string;
  name: string;
  instructor: string;
  colour: number; // index into the badge palette
  from: string;   // first date taught
  to: string;     // last date taught
  meetings: Meeting[];
  sample?: boolean;
}

/** One dated class. Built from Course + Override, never stored. */
export interface AttendanceEvent {
  id: string;       // `${meetingId}@${originalDate}`
  courseId: string;
  meetingId: string;
  date: string;
  start: string;    // moment
  end: string;      // moment
  code: string;
  title: string;
  kind: string;
  room: string;
  campus: string;
  instructor: string;
  colour: number;
  cancelled: boolean;
  modified: boolean;
  note: string;
}

/** A user's change to one dated class. */
export interface Override {
  date?: string;
  start?: string; // HH:mm
  end?: string;
  room?: string;
  cancelled?: boolean;
  note?: string;
}

export interface Leg {
  mode: TransitMode;
  from: string;
  to: string;
  start: string; // moment
  end: string;
  line?: string;
}

export type TravelSource = 'transitous' | 'tfl' | 'estimate' | 'sample' | 'manual';

export interface TravelSegment {
  id: string;            // `travel:out:DATE` or `travel:return:DATE`
  date: string;
  direction: 'out' | 'return';
  start: string;         // moment you should leave
  end: string;           // moment you get there
  from: string;
  to: string;
  legs: Leg[];
  bufferMinutes: number;
  source: TravelSource;
  signature: string;     // what it was worked out from; a change means "recalculate"
  note?: string;
}

export interface SyncRecord {
  externalId: string;
  start: string;
  end: string;
  location: string;
}

export interface Settings {
  home: Place | null;
  campuses: Place[];
  bufferMinutes: number;
  walkEstimateMinutes: number; // used only when no route service answers
  modes: { rail: boolean; metro: boolean; bus: boolean };
  term: { name: string; from: string; to: string };
  googleClientId: string;
}

export interface OAuthToken { accessToken: string; expiresAt: number }

export interface AppState {
  version: 1;
  courses: Course[];
  overrides: Record<string, Override>;
  travel: Record<string, TravelSegment>;
  settings: Settings;
  tokens: { google?: OAuthToken };
  sync: {
    google?: { calendarId?: string; records: Record<string, SyncRecord> };
  };
}
