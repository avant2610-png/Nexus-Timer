import { useState, useEffect, useCallback, useMemo, useRef } from "react";

// ═══════════════════════════════════════════════════════════════
// THEME
// ═══════════════════════════════════════════════════════════════
const T = {
  bg: "#07070f",
  s0: "#0a0a14",
  s1: "#0f0f1c",
  s2: "#161628",
  s3: "#1d1d36",
  s4: "#252548",
  border: "#23234a",
  borderSoft: "#1a1a35",
  text: "#e8e8f4",
  muted: "#6a6a96",
  mutedDim: "#3d3d63",
  accent: "#e8a020",
  amber: "#f59e0b",
  teal: "#00bfa5",
  red: "#ff3d5a",
  blue: "#4da6ff",
  purple: "#a855f7",
  green: "#22c55e",
  pink: "#ec4899",
  warn: "#ffd600",
};

const SPACE_PALETTE = [
  "#e8a020", "#00bfa5", "#4da6ff", "#a855f7",
  "#ff3d5a", "#22c55e", "#ec4899", "#f97316",
];

// ═══════════════════════════════════════════════════════════════
// UTILS
// ═══════════════════════════════════════════════════════════════
const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();
const pad = (n: number) => String(n).padStart(2, "0");
const fmtTime = (s: number) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
const fmtMin = (s: number) => `${Math.round(s / 60)}m`;
const daysBetween = (ts: string | null | undefined) =>
  ts ? Math.floor((Date.now() - new Date(ts).getTime()) / 86400000) : 999;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// recall scoring with exponential forgetting curve
const DECAY = 0.05;
const recallFromLast = (lastScore: number, days: number) =>
  Math.round(lastScore * Math.exp(-DECAY * days));

const scoreColor = (s: number) => {
  if (s >= 75) return T.green;
  if (s >= 50) return T.amber;
  if (s > 0) return T.red;
  return T.mutedDim;
};

// ═══════════════════════════════════════════════════════════════
// DATA MODEL
// Hierarchy: Space -> Server -> Channel -> SubChannel -> Element -> SubLevel1
// Stats (calendar/streak/recall/avgScore) terminate at Element level.
// SubLevel1 has its own attempts, last score, avg, revision count.
// Everything is renameable. No fixed types — user names everything.
// ═══════════════════════════════════════════════════════════════
type Attempt = { id: string; score: number; ts: string; note?: string };
type SubLevel1 = {
  id: string;
  name: string;
  attempts: Attempt[];
  done: boolean;
  revisions: number;
  notes?: string;
};
type ElementVisit = { date: string; mins: number };
type ElementNode = {
  id: string;
  name: string;
  emoji?: string;
  subLevels: SubLevel1[];
  visits: ElementVisit[];
  revisions: number;
  notes?: string;
};
type SubChannel = {
  id: string;
  name: string;
  emoji?: string;
  elements: ElementNode[];
};
type Channel = {
  id: string;
  name: string;
  emoji?: string;
  color?: string;
  subChannels: SubChannel[];
  revisions: number;
};
type Server = {
  id: string;
  name: string;
  emoji?: string;
  color?: string;
  channels: Channel[];
};
type Space = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  servers: Server[];
};
type ActivityLog = {
  id: string;
  ts: string;
  date: string;
  action: string;
  xp: number;
  ref?: string;
};
type ChatMsg = { role: "user" | "assistant"; content: string; ts: string };

type AppData = {
  version: number;
  spaces: Space[];
  activeSpaceId: string | null;
  activityLog: ActivityLog[];
  xp: number;
  settings: { userName: string };
  // chat history per persona
  wardenChat: ChatMsg[];
  cryptologistChat: ChatMsg[];
  // last analysis reports
  wardenReport: string;
  cryptologistReport: string;
};

const STORAGE_KEY = "nexus_v1";

const initialData = (): AppData => {
  const wsId = uid();
  const srvId = uid();
  const chId = uid();
  const subId = uid();
  const elId = uid();
  return {
    version: 1,
    spaces: [
      {
        id: wsId,
        name: "Workspace",
        emoji: "⚡",
        color: SPACE_PALETTE[0],
        servers: [
          {
            id: srvId,
            name: "Physics",
            emoji: "⚛",
            color: T.blue,
            channels: [
              {
                id: chId,
                name: "Mechanics",
                emoji: "🛞",
                color: T.amber,
                revisions: 0,
                subChannels: [
                  {
                    id: subId,
                    name: "Kinematics",
                    emoji: "📐",
                    elements: [
                      {
                        id: elId,
                        name: "DPP",
                        emoji: "📊",
                        revisions: 0,
                        visits: [],
                        subLevels: [
                          { id: uid(), name: "DPP 1", attempts: [], done: false, revisions: 0 },
                          { id: uid(), name: "DPP 2", attempts: [], done: false, revisions: 0 },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: uid(),
        name: "Habits",
        emoji: "🌱",
        color: SPACE_PALETTE[5],
        servers: [],
      },
      {
        id: uid(),
        name: "My Space",
        emoji: "✦",
        color: SPACE_PALETTE[3],
        servers: [],
      },
    ],
    activeSpaceId: wsId,
    activityLog: [],
    xp: 0,
    settings: { userName: "Scholar" },
    wardenChat: [],
    cryptologistChat: [],
    wardenReport: "",
    cryptologistReport: "",
  };
};

const loadData = (): AppData => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialData();
    const parsed = JSON.parse(raw) as AppData;
    if (!parsed.version) return initialData();
    return parsed;
  } catch {
    return initialData();
  }
};

const saveData = (d: AppData) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
  } catch {
    /* quota */
  }
};

// ═══════════════════════════════════════════════════════════════
// SCORING
// ═══════════════════════════════════════════════════════════════
const subLevelLastScore = (sl: SubLevel1) =>
  sl.attempts.length ? sl.attempts[sl.attempts.length - 1].score : 0;

const subLevelAvgScore = (sl: SubLevel1) => {
  if (!sl.attempts.length) return 0;
  return Math.round(
    sl.attempts.reduce((s, a) => s + a.score, 0) / sl.attempts.length
  );
};

const subLevelRecall = (sl: SubLevel1) => {
  if (!sl.attempts.length) return 0;
  const last = sl.attempts[sl.attempts.length - 1];
  return recallFromLast(last.score, daysBetween(last.ts));
};

const elementAvgScore = (el: ElementNode) => {
  const scores = el.subLevels.map(subLevelAvgScore).filter(Boolean);
  if (!scores.length) return 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
};

const elementRecallScore = (el: ElementNode) => {
  const scores = el.subLevels.map(subLevelRecall).filter(Boolean);
  if (!scores.length) return 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
};

const elementProgress = (el: ElementNode) => {
  if (!el.subLevels.length) return 0;
  const done = el.subLevels.filter((s) => s.done).length;
  return Math.round((done / el.subLevels.length) * 100);
};

const elementMinutes = (el: ElementNode) =>
  el.visits.reduce((s, v) => s + v.mins, 0);

const elementStreak = (el: ElementNode) => {
  const dates = [...new Set(el.visits.map((v) => v.date))].sort().reverse();
  if (!dates.length) return 0;
  let s = 0;
  let cur = new Date(today());
  for (const d of dates) {
    const diff = Math.round((cur.getTime() - new Date(d).getTime()) / 86400000);
    if (diff > 1) break;
    s++;
    cur = new Date(d);
  }
  return s;
};

const subChannelAvg = (sc: SubChannel) => {
  const scores = sc.elements.map(elementAvgScore).filter(Boolean);
  if (!scores.length) return 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
};

const channelAvg = (c: Channel) => {
  const scores = c.subChannels.map(subChannelAvg).filter(Boolean);
  if (!scores.length) return 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
};

const serverAvg = (s: Server) => {
  const scores = s.channels.map(channelAvg).filter(Boolean);
  if (!scores.length) return 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
};

const spaceAvg = (sp: Space) => {
  const scores = sp.servers.map(serverAvg).filter(Boolean);
  if (!scores.length) return 0;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
};

// global daily logs across all elements
const allElementVisits = (data: AppData) => {
  const out: { date: string; mins: number; spaceId: string }[] = [];
  data.spaces.forEach((sp) =>
    sp.servers.forEach((sv) =>
      sv.channels.forEach((c) =>
        c.subChannels.forEach((sc) =>
          sc.elements.forEach((e) =>
            e.visits.forEach((v) =>
              out.push({ date: v.date, mins: v.mins, spaceId: sp.id })
            )
          )
        )
      )
    )
  );
  return out;
};

const buildDailyLogs = (visits: { date: string; mins: number }[]) => {
  const map: Record<string, { mins: number; visited: boolean }> = {};
  visits.forEach((v) => {
    if (!map[v.date]) map[v.date] = { mins: 0, visited: true };
    map[v.date].mins += v.mins;
  });
  return map;
};

const calcStreak = (logs: Record<string, { mins: number; visited: boolean }>) => {
  const dates = Object.keys(logs).sort().reverse();
  if (!dates.length) return 0;
  let s = 0;
  let cur = new Date(today());
  for (const d of dates) {
    const diff = Math.round((cur.getTime() - new Date(d).getTime()) / 86400000);
    if (diff > 1) break;
    s++;
    cur = new Date(d);
  }
  return s;
};

const LVL_XP = 250;
const getLevel = (xp: number) => Math.floor(xp / LVL_XP) + 1;
const getLevelPct = (xp: number) => ((xp % LVL_XP) / LVL_XP) * 100;

// ═══════════════════════════════════════════════════════════════
// UI PRIMITIVES
// ═══════════════════════════════════════════════════════════════
function Btn({
  children,
  onClick,
  variant = "primary",
  small,
  full,
  disabled,
  style,
  color,
}: {
  children: React.ReactNode;
  onClick?: (e: React.MouseEvent) => void;
  variant?: "primary" | "secondary" | "danger" | "ghost" | "accent";
  small?: boolean;
  full?: boolean;
  disabled?: boolean;
  style?: React.CSSProperties;
  color?: string;
}) {
  const accent = color || T.accent;
  const variants: Record<string, React.CSSProperties> = {
    primary: { background: accent, color: "#000", border: "none" },
    accent: { background: accent + "22", color: accent, border: `1px solid ${accent}55` },
    secondary: { background: T.s3, color: T.text, border: `1px solid ${T.border}` },
    danger: { background: T.red + "22", color: T.red, border: `1px solid ${T.red}44` },
    ghost: { background: "transparent", color: T.muted, border: `1px solid ${T.border}` },
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        ...variants[variant],
        fontFamily: "Outfit, sans-serif",
        fontWeight: 700,
        fontSize: small ? 11 : 13,
        padding: small ? "6px 12px" : "10px 18px",
        borderRadius: 8,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        width: full ? "100%" : "auto",
        transition: "all 0.15s",
        letterSpacing: 0.3,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </button>
  );
}

function Inp({
  value,
  onChange,
  placeholder,
  type = "text",
  multiline,
  onKeyDown,
  style,
  autoFocus,
}: {
  value: string | number;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  style?: React.CSSProperties;
  autoFocus?: boolean;
}) {
  const base: React.CSSProperties = {
    background: T.s1,
    border: `1px solid ${T.border}`,
    borderRadius: 8,
    color: T.text,
    fontFamily: "Outfit, sans-serif",
    fontSize: 13,
    padding: "10px 12px",
    width: "100%",
    outline: "none",
    transition: "border-color 0.15s",
    ...style,
  };
  if (multiline)
    return (
      <textarea
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        rows={3}
        autoFocus={autoFocus}
        onKeyDown={onKeyDown as (e: React.KeyboardEvent<HTMLTextAreaElement>) => void}
        style={{ ...base, resize: "vertical", minHeight: 60 }}
      />
    );
  return (
    <input
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      type={type}
      autoFocus={autoFocus}
      onKeyDown={onKeyDown as (e: React.KeyboardEvent<HTMLInputElement>) => void}
      style={base}
    />
  );
}

function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(7,7,15,0.85)",
        backdropFilter: "blur(8px)",
        zIndex: 200,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: T.s2,
          border: `1px solid ${T.border}`,
          borderRadius: 16,
          padding: 22,
          width: "100%",
          maxWidth: wide ? 640 : 440,
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 24px 80px rgba(0,0,0,0.6)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 18,
          }}
        >
          <span
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 13,
              color: T.accent,
              letterSpacing: 1.5,
              fontWeight: 700,
            }}
          >
            {title}
          </span>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: T.muted,
              cursor: "pointer",
              fontSize: 20,
              lineHeight: 1,
              padding: 4,
            }}
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Ring({
  pct,
  size = 56,
  stroke = 5,
  color = T.accent,
  label,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  color?: string;
  label?: string;
}) {
  const r = (size - stroke * 2) / 2;
  const circ = 2 * Math.PI * r;
  const dash = (clamp(pct, 0, 100) / 100) * circ;
  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        flexShrink: 0,
      }}
    >
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={T.s3}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={pct >= 100 ? T.green : color}
          strokeWidth={stroke}
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          style={{ transition: "stroke-dasharray 0.6s ease" }}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span
          style={{
            fontFamily: "JetBrains Mono, monospace",
            fontSize: size * 0.22,
            fontWeight: 700,
            color: T.text,
          }}
        >
          {label ?? `${pct}%`}
        </span>
      </div>
    </div>
  );
}

function ScorePill({ score, small }: { score: number; small?: boolean }) {
  const c = scoreColor(score);
  return (
    <span
      style={{
        background: c + "22",
        color: c,
        border: `1px solid ${c}55`,
        borderRadius: 999,
        padding: small ? "2px 8px" : "3px 10px",
        fontSize: small ? 10 : 11,
        fontWeight: 800,
        fontFamily: "JetBrains Mono, monospace",
        letterSpacing: 0.5,
      }}
    >
      {score}
    </span>
  );
}

function StatCard({
  label,
  value,
  color = T.accent,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  color?: string;
  sub?: string;
}) {
  return (
    <div
      style={{
        background: T.s2,
        border: `1px solid ${T.borderSoft}`,
        borderRadius: 12,
        padding: "14px 12px",
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontSize: 24,
          fontWeight: 900,
          color,
          lineHeight: 1,
          fontFamily: "JetBrains Mono, monospace",
        }}
      >
        {value}
      </div>
      <div
        style={{
          fontSize: 9,
          color: T.muted,
          textTransform: "uppercase",
          letterSpacing: 1.2,
          marginTop: 6,
          fontFamily: "Cinzel, serif",
          fontWeight: 700,
        }}
      >
        {label}
      </div>
      {sub && (
        <div style={{ fontSize: 9, color: T.mutedDim, marginTop: 2 }}>{sub}</div>
      )}
    </div>
  );
}

function AttendanceCalendar({
  logs,
  accent = T.accent,
  compact,
}: {
  logs: Record<string, { mins: number; visited: boolean }>;
  accent?: string;
  compact?: boolean;
}) {
  const [view, setView] = useState<"month" | "week">(compact ? "week" : "month");
  const now = new Date();

  const dayColor = (mins: number, visited: boolean) => {
    if (!visited && mins === 0) return T.s1;
    if (mins >= 120) return T.green;
    if (mins >= 45) return T.amber;
    if (mins > 0) return T.red;
    return T.red + "55";
  };

  if (view === "month") {
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthName = now.toLocaleString("default", { month: "long" });
    const cells: ({ d: number; dateStr: string; mins: number; visited: boolean } | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${pad(month + 1)}-${pad(d)}`;
      const log = logs[dateStr] || { mins: 0, visited: false };
      cells.push({ d, dateStr, mins: log.mins, visited: log.visited });
    }
    return (
      <div
        style={{
          background: T.s2,
          border: `1px solid ${T.borderSoft}`,
          borderRadius: 14,
          padding: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 10,
          }}
        >
          <span
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 11,
              color: accent,
              letterSpacing: 1.2,
              fontWeight: 700,
            }}
          >
            {monthName.toUpperCase()} {year}
          </span>
          <div style={{ display: "flex", gap: 4 }}>
            {(["week", "month"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                style={{
                  background: view === v ? accent + "22" : "transparent",
                  border: `1px solid ${view === v ? accent : T.border}`,
                  color: view === v ? accent : T.muted,
                  borderRadius: 6,
                  padding: "3px 9px",
                  fontSize: 10,
                  cursor: "pointer",
                  fontWeight: 700,
                  fontFamily: "Outfit",
                  textTransform: "uppercase",
                  letterSpacing: 0.6,
                }}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 3,
            marginBottom: 4,
          }}
        >
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <div
              key={i}
              style={{
                textAlign: "center",
                fontSize: 9,
                color: T.mutedDim,
                fontWeight: 700,
                padding: "2px 0",
                fontFamily: "JetBrains Mono",
              }}
            >
              {d}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, 1fr)",
            gap: 3,
          }}
        >
          {cells.map((c, i) =>
            !c ? (
              <div key={i} />
            ) : (
              <div
                key={i}
                title={`${c.dateStr}${c.mins ? ` — ${c.mins}m` : ""}`}
                style={{
                  aspectRatio: "1",
                  borderRadius: 6,
                  background: dayColor(c.mins, c.visited),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10,
                  color: c.visited ? "#000" : T.mutedDim,
                  fontWeight: 800,
                  outline: c.dateStr === today() ? `2px solid ${accent}` : "none",
                  outlineOffset: -1,
                  fontFamily: "JetBrains Mono",
                }}
              >
                {c.d}
              </div>
            )
          )}
        </div>
        <div
          style={{
            display: "flex",
            gap: 12,
            marginTop: 12,
            flexWrap: "wrap",
          }}
        >
          {[
            [T.green, "2h+"],
            [T.amber, "45m+"],
            [T.red, "<45m"],
          ].map(([c, l]) => (
            <div
              key={l}
              style={{ display: "flex", alignItems: "center", gap: 5 }}
            >
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: c,
                }}
              />
              <span style={{ fontSize: 9, color: T.muted }}>{l}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // week
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - d.getDay() + i);
    const dateStr = d.toISOString().slice(0, 10);
    const log = logs[dateStr] || { mins: 0, visited: false };
    return {
      dateStr,
      dayName: d.toLocaleString("default", { weekday: "short" }),
      dayNum: d.getDate(),
      ...log,
    };
  });
  return (
    <div
      style={{
        background: T.s2,
        border: `1px solid ${T.borderSoft}`,
        borderRadius: 14,
        padding: 14,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <span
          style={{
            fontFamily: "Cinzel, serif",
            fontSize: 11,
            color: accent,
            letterSpacing: 1.2,
            fontWeight: 700,
          }}
        >
          THIS WEEK
        </span>
        <div style={{ display: "flex", gap: 4 }}>
          {(["week", "month"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              style={{
                background: view === v ? accent + "22" : "transparent",
                border: `1px solid ${view === v ? accent : T.border}`,
                color: view === v ? accent : T.muted,
                borderRadius: 6,
                padding: "3px 9px",
                fontSize: 10,
                cursor: "pointer",
                fontWeight: 700,
                textTransform: "uppercase",
                fontFamily: "Outfit",
              }}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: 6,
        }}
      >
        {weekDays.map((day) => (
          <div key={day.dateStr} style={{ textAlign: "center" }}>
            <div
              style={{
                fontSize: 9,
                color: T.mutedDim,
                marginBottom: 4,
                fontWeight: 700,
                fontFamily: "JetBrains Mono",
              }}
            >
              {day.dayName}
            </div>
            <div
              style={{
                aspectRatio: "1",
                borderRadius: 10,
                background: dayColor(day.mins, day.visited),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 13,
                fontWeight: 800,
                color: day.visited ? "#000" : T.mutedDim,
                outline: day.dateStr === today() ? `2px solid ${accent}` : "none",
                outlineOffset: -1,
                fontFamily: "JetBrains Mono",
              }}
            >
              {day.dayNum}
            </div>
            {day.mins > 0 && (
              <div
                style={{
                  fontSize: 9,
                  color: T.muted,
                  marginTop: 4,
                  fontFamily: "JetBrains Mono",
                }}
              >
                {day.mins}m
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ScoreChart({
  attempts,
  color = T.accent,
}: {
  attempts: Attempt[];
  color?: string;
}) {
  if (attempts.length < 2)
    return (
      <div
        style={{
          height: 60,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: T.mutedDim,
          fontSize: 11,
          fontStyle: "italic",
        }}
      >
        Need 2+ attempts for trend
      </div>
    );
  const max = 100;
  const pts = attempts.map((a, i) => ({
    x: (i / (attempts.length - 1)) * 100,
    y: 100 - (a.score / max) * 100,
  }));
  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const areaPath = path + ` L 100 100 L 0 100 Z`;
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{ width: "100%", height: 80 }}
    >
      <defs>
        <linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#grad)" />
      <path d={path} fill="none" stroke={color} strokeWidth="1.5" />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="2" fill={color} />
      ))}
    </svg>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN APP STATE
// ═══════════════════════════════════════════════════════════════
type Nav =
  | { screen: "home" }
  | { screen: "space" }
  | { screen: "server"; serverId: string }
  | { screen: "channel"; serverId: string; channelId: string }
  | { screen: "subChannel"; serverId: string; channelId: string; subChannelId: string }
  | { screen: "element"; serverId: string; channelId: string; subChannelId: string; elementId: string }
  | { screen: "subLevel"; serverId: string; channelId: string; subChannelId: string; elementId: string; subLevelId: string }
  | { screen: "warden" }
  | { screen: "cryptologist" }
  | { screen: "activity" };

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData());
  const [nav, setNav] = useState<Nav>({ screen: "home" });
  const [navStack, setNavStack] = useState<Nav[]>([]);

  useEffect(() => {
    saveData(data);
  }, [data]);

  const mutate = useCallback((fn: (d: AppData) => void) => {
    setData((prev) => {
      const next: AppData = JSON.parse(JSON.stringify(prev));
      fn(next);
      return next;
    });
  }, []);

  const goTo = (n: Nav) => {
    setNavStack((s) => [...s, nav]);
    setNav(n);
  };
  const goBack = () => {
    setNavStack((s) => {
      if (!s.length) {
        setNav({ screen: "home" });
        return [];
      }
      const last = s[s.length - 1];
      setNav(last);
      return s.slice(0, -1);
    });
  };
  const goHome = () => {
    setNavStack([]);
    setNav({ screen: "home" });
  };

  const logActivity = (action: string, xp: number, ref?: string) => {
    mutate((d) => {
      d.activityLog.unshift({
        id: uid(),
        ts: nowIso(),
        date: today(),
        action,
        xp,
        ref,
      });
      d.activityLog = d.activityLog.slice(0, 500);
      d.xp += xp;
    });
  };

  const activeSpace = data.spaces.find((s) => s.id === data.activeSpaceId) || data.spaces[0];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: T.bg,
        color: T.text,
        display: "flex",
      }}
    >
      <SpaceRail
        spaces={data.spaces}
        activeId={activeSpace?.id}
        onSelect={(id) => {
          mutate((d) => {
            d.activeSpaceId = id;
          });
          goHome();
        }}
        onAdd={() =>
          mutate((d) => {
            const color =
              SPACE_PALETTE[d.spaces.length % SPACE_PALETTE.length];
            d.spaces.push({
              id: uid(),
              name: "New Space",
              emoji: "✦",
              color,
              servers: [],
            });
          })
        }
        onWarden={() => goTo({ screen: "warden" })}
        onCryptologist={() => goTo({ screen: "cryptologist" })}
        onActivity={() => goTo({ screen: "activity" })}
      />
      <main
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          maxWidth: "calc(100vw - 70px)",
        }}
      >
        {nav.screen === "home" && (
          <HomeScreen
            data={data}
            space={activeSpace}
            onNav={goTo}
            mutate={mutate}
            logActivity={logActivity}
          />
        )}
        {nav.screen === "warden" && (
          <PersonaScreen
            data={data}
            mutate={mutate}
            persona="warden"
            onBack={goBack}
          />
        )}
        {nav.screen === "cryptologist" && (
          <PersonaScreen
            data={data}
            mutate={mutate}
            persona="cryptologist"
            onBack={goBack}
          />
        )}
        {nav.screen === "activity" && (
          <ActivityScreen data={data} onBack={goBack} />
        )}
        {nav.screen === "server" && activeSpace && (
          <ServerScreen
            space={activeSpace}
            serverId={nav.serverId}
            mutate={mutate}
            onNav={goTo}
            onBack={goBack}
            logActivity={logActivity}
          />
        )}
        {nav.screen === "channel" && activeSpace && (
          <ChannelScreen
            space={activeSpace}
            serverId={nav.serverId}
            channelId={nav.channelId}
            mutate={mutate}
            onNav={goTo}
            onBack={goBack}
            logActivity={logActivity}
          />
        )}
        {nav.screen === "subChannel" && activeSpace && (
          <SubChannelScreen
            space={activeSpace}
            serverId={nav.serverId}
            channelId={nav.channelId}
            subChannelId={nav.subChannelId}
            mutate={mutate}
            onNav={goTo}
            onBack={goBack}
            logActivity={logActivity}
          />
        )}
        {nav.screen === "element" && activeSpace && (
          <ElementScreen
            space={activeSpace}
            serverId={nav.serverId}
            channelId={nav.channelId}
            subChannelId={nav.subChannelId}
            elementId={nav.elementId}
            mutate={mutate}
            onNav={goTo}
            onBack={goBack}
            logActivity={logActivity}
          />
        )}
        {nav.screen === "subLevel" && activeSpace && (
          <SubLevelScreen
            space={activeSpace}
            serverId={nav.serverId}
            channelId={nav.channelId}
            subChannelId={nav.subChannelId}
            elementId={nav.elementId}
            subLevelId={nav.subLevelId}
            mutate={mutate}
            onBack={goBack}
            logActivity={logActivity}
          />
        )}
      </main>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SPACE RAIL (left sidebar — Discord style)
// ═══════════════════════════════════════════════════════════════
function SpaceRail({
  spaces,
  activeId,
  onSelect,
  onAdd,
  onWarden,
  onCryptologist,
  onActivity,
}: {
  spaces: Space[];
  activeId?: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onWarden: () => void;
  onCryptologist: () => void;
  onActivity: () => void;
}) {
  return (
    <aside
      style={{
        width: 70,
        background: T.s0,
        borderRight: `1px solid ${T.borderSoft}`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "14px 0",
        gap: 8,
        flexShrink: 0,
      }}
    >
      {spaces.map((sp) => {
        const active = sp.id === activeId;
        return (
          <button
            key={sp.id}
            onClick={() => onSelect(sp.id)}
            title={sp.name}
            style={{
              width: 46,
              height: 46,
              borderRadius: active ? 14 : 23,
              background: active ? sp.color + "33" : T.s2,
              border: `2px solid ${active ? sp.color : "transparent"}`,
              color: active ? sp.color : T.text,
              fontSize: 22,
              cursor: "pointer",
              transition: "all 0.2s",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 0,
            }}
          >
            {sp.emoji}
          </button>
        );
      })}
      <button
        onClick={onAdd}
        title="Add space"
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          background: T.s2,
          border: `1px dashed ${T.border}`,
          color: T.muted,
          fontSize: 20,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 0,
        }}
      >
        +
      </button>
      <div
        style={{
          width: 30,
          height: 1,
          background: T.border,
          margin: "8px 0",
        }}
      />
      <button
        onClick={onWarden}
        title="The Warden — discipline & motivation"
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          background: T.red + "22",
          border: `1px solid ${T.red}55`,
          color: T.red,
          fontSize: 18,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        🛡
      </button>
      <button
        onClick={onCryptologist}
        title="The Cryptologist — analysis & insight"
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          background: T.purple + "22",
          border: `1px solid ${T.purple}55`,
          color: T.purple,
          fontSize: 18,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        ⚗
      </button>
      <button
        onClick={onActivity}
        title="Activity log"
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          background: T.s2,
          border: `1px solid ${T.border}`,
          color: T.muted,
          fontSize: 18,
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        ◷
      </button>
    </aside>
  );
}

// ═══════════════════════════════════════════════════════════════
// HEADER (page top)
// ═══════════════════════════════════════════════════════════════
function PageHeader({
  crumbs,
  onBack,
  right,
  accent = T.accent,
}: {
  crumbs: { label: string; emoji?: string; onClick?: () => void }[];
  onBack?: () => void;
  right?: React.ReactNode;
  accent?: string;
}) {
  return (
    <div
      style={{
        padding: "16px 20px",
        borderBottom: `1px solid ${T.borderSoft}`,
        background: T.s0,
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      {onBack && (
        <button
          onClick={onBack}
          style={{
            background: "none",
            border: "none",
            color: T.muted,
            cursor: "pointer",
            fontSize: 22,
            lineHeight: 1,
            padding: 4,
          }}
        >
          ←
        </button>
      )}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          alignItems: "center",
          gap: 6,
          flexWrap: "wrap",
        }}
      >
        {crumbs.map((c, i) => (
          <span
            key={i}
            onClick={c.onClick}
            style={{
              cursor: c.onClick ? "pointer" : "default",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            {c.emoji && <span style={{ fontSize: 16 }}>{c.emoji}</span>}
            <span
              style={{
                fontFamily: i === crumbs.length - 1 ? "Cinzel, serif" : "Outfit",
                fontWeight: i === crumbs.length - 1 ? 700 : 500,
                fontSize: i === crumbs.length - 1 ? 16 : 13,
                color: i === crumbs.length - 1 ? accent : T.muted,
                letterSpacing: i === crumbs.length - 1 ? 0.5 : 0,
              }}
            >
              {c.label}
            </span>
            {i < crumbs.length - 1 && (
              <span style={{ color: T.mutedDim, marginLeft: 4 }}>›</span>
            )}
          </span>
        ))}
      </div>
      {right}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// HOME SCREEN
// ═══════════════════════════════════════════════════════════════
function HomeScreen({
  data,
  space,
  onNav,
  mutate,
  logActivity,
}: {
  data: AppData;
  space: Space;
  onNav: (n: Nav) => void;
  mutate: (fn: (d: AppData) => void) => void;
  logActivity: (action: string, xp: number, ref?: string) => void;
}) {
  const [editingSpace, setEditingSpace] = useState(false);
  const [addServerOpen, setAddServerOpen] = useState(false);
  const [serverName, setServerName] = useState("");
  const [serverEmoji, setServerEmoji] = useState("📚");

  const allVisits = useMemo(() => allElementVisits(data), [data]);
  const spaceVisits = useMemo(
    () => allVisits.filter((v) => v.spaceId === space.id),
    [allVisits, space.id]
  );
  const dailyLogs = useMemo(() => buildDailyLogs(allVisits), [allVisits]);
  const spaceLogs = useMemo(() => buildDailyLogs(spaceVisits), [spaceVisits]);
  const streak = useMemo(() => calcStreak(dailyLogs), [dailyLogs]);
  const todayMins = dailyLogs[today()]?.mins || 0;
  const totalMins = Object.values(dailyLogs).reduce((s, l) => s + l.mins, 0);

  const level = getLevel(data.xp);
  const lvlPct = getLevelPct(data.xp);

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      <PageHeader
        accent={space.color}
        crumbs={[{ label: data.settings.userName, emoji: space.emoji }]}
        right={
          <div style={{ display: "flex", gap: 8 }}>
            <Btn
              small
              variant="ghost"
              onClick={() => setEditingSpace(true)}
            >
              ⚙
            </Btn>
          </div>
        }
      />

      <div style={{ padding: 20, paddingBottom: 80 }}>
        {/* Profile / level card */}
        <div
          style={{
            background: `linear-gradient(135deg, ${space.color}22, ${T.s2})`,
            border: `1px solid ${space.color}55`,
            borderRadius: 18,
            padding: 20,
            marginBottom: 18,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: "Cinzel, serif",
                  fontSize: 10,
                  color: space.color,
                  letterSpacing: 1.5,
                  fontWeight: 700,
                }}
              >
                {space.name.toUpperCase()}
              </div>
              <div
                style={{
                  fontFamily: "Cinzel, serif",
                  fontSize: 24,
                  fontWeight: 700,
                  marginTop: 4,
                }}
              >
                Level {level}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: T.muted,
                  marginTop: 2,
                  fontFamily: "JetBrains Mono",
                }}
              >
                {data.xp} XP · {Math.round(LVL_XP - (data.xp % LVL_XP))} to next
              </div>
            </div>
            <Ring pct={lvlPct} size={70} stroke={6} color={space.color} label={`${level}`} />
          </div>
          <div
            style={{
              height: 6,
              background: T.s3,
              borderRadius: 3,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${lvlPct}%`,
                height: "100%",
                background: `linear-gradient(90deg, ${space.color}, ${space.color}aa)`,
                transition: "width 0.5s",
              }}
            />
          </div>
        </div>

        {/* Stats */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 8,
            marginBottom: 16,
          }}
        >
          <StatCard label="Streak" value={streak} sub="days" color={T.amber} />
          <StatCard label="Today" value={`${todayMins}m`} color={T.teal} />
          <StatCard label="Total" value={`${Math.round(totalMins / 60)}h`} color={space.color} />
        </div>

        <div style={{ marginBottom: 18 }}>
          <AttendanceCalendar logs={spaceLogs} accent={space.color} />
        </div>

        {/* Servers list */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 12,
              letterSpacing: 1.5,
              color: T.muted,
              fontWeight: 700,
            }}
          >
            SERVERS · {space.servers.length}
          </span>
          <Btn small color={space.color} onClick={() => setAddServerOpen(true)}>
            + ADD
          </Btn>
        </div>

        {space.servers.length === 0 && (
          <EmptyState
            icon="✦"
            title="No servers yet"
            subtitle="Servers group your channels — like Physics, Books, Habits…"
            cta="Create your first server"
            onCta={() => setAddServerOpen(true)}
            color={space.color}
          />
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {space.servers.map((srv) => {
            const score = serverAvg(srv);
            return (
              <div
                key={srv.id}
                onClick={() => onNav({ screen: "server", serverId: srv.id })}
                style={{
                  background: T.s2,
                  border: `1px solid ${T.borderSoft}`,
                  borderRadius: 14,
                  padding: 16,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  transition: "all 0.15s",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLDivElement).style.borderColor =
                    (srv.color || space.color) + "88";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLDivElement).style.borderColor =
                    T.borderSoft;
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 12,
                    background: (srv.color || space.color) + "22",
                    border: `1px solid ${(srv.color || space.color) + "55"}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 22,
                    flexShrink: 0,
                  }}
                >
                  {srv.emoji || "📚"}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: "Cinzel, serif",
                      fontSize: 15,
                      fontWeight: 700,
                      color: srv.color || space.color,
                    }}
                  >
                    {srv.name}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: T.muted,
                      marginTop: 2,
                      fontFamily: "JetBrains Mono",
                    }}
                  >
                    {srv.channels.length} channels · avg {score}
                  </div>
                </div>
                {score > 0 && <ScorePill score={score} />}
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={addServerOpen}
        onClose={() => {
          setAddServerOpen(false);
          setServerName("");
        }}
        title="NEW SERVER"
      >
        <div style={{ marginBottom: 14 }}>
          <Label>Emoji</Label>
          <Inp
            value={serverEmoji}
            onChange={(e) => setServerEmoji(e.target.value)}
            placeholder="📚"
            autoFocus
          />
        </div>
        <div style={{ marginBottom: 18 }}>
          <Label>Name</Label>
          <Inp
            value={serverName}
            onChange={(e) => setServerName(e.target.value)}
            placeholder="Physics, Books, Daily Habits…"
            onKeyDown={(e) => {
              if (e.key === "Enter" && serverName.trim()) {
                createServer();
              }
            }}
          />
        </div>
        <Btn
          full
          color={space.color}
          disabled={!serverName.trim()}
          onClick={createServer}
        >
          Create Server
        </Btn>
      </Modal>

      <Modal
        open={editingSpace}
        onClose={() => setEditingSpace(false)}
        title="EDIT SPACE"
      >
        <SpaceEditor
          space={space}
          mutate={mutate}
          allSpaces={data.spaces}
          onClose={() => setEditingSpace(false)}
        />
      </Modal>
    </div>
  );

  function createServer() {
    const name = serverName.trim();
    if (!name) return;
    mutate((d) => {
      const sp = d.spaces.find((s) => s.id === space.id);
      if (!sp) return;
      sp.servers.push({
        id: uid(),
        name,
        emoji: serverEmoji || "📚",
        color: space.color,
        channels: [],
      });
    });
    logActivity(`Created server "${name}"`, 5);
    setAddServerOpen(false);
    setServerName("");
    setServerEmoji("📚");
  }
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 10,
        color: T.muted,
        marginBottom: 6,
        textTransform: "uppercase",
        letterSpacing: 1.2,
        fontWeight: 700,
        fontFamily: "Cinzel, serif",
      }}
    >
      {children}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  subtitle,
  cta,
  onCta,
  color = T.accent,
}: {
  icon: string;
  title: string;
  subtitle: string;
  cta?: string;
  onCta?: () => void;
  color?: string;
}) {
  return (
    <div
      style={{
        background: T.s2,
        border: `1px dashed ${T.border}`,
        borderRadius: 14,
        padding: "32px 20px",
        textAlign: "center",
      }}
    >
      <div style={{ fontSize: 36, marginBottom: 10, opacity: 0.6 }}>{icon}</div>
      <div
        style={{
          fontFamily: "Cinzel, serif",
          fontSize: 14,
          color: T.text,
          fontWeight: 700,
          marginBottom: 6,
        }}
      >
        {title}
      </div>
      <div style={{ fontSize: 12, color: T.muted, marginBottom: cta ? 16 : 0 }}>
        {subtitle}
      </div>
      {cta && onCta && (
        <Btn small color={color} onClick={onCta}>
          {cta}
        </Btn>
      )}
    </div>
  );
}

function SpaceEditor({
  space,
  mutate,
  allSpaces,
  onClose,
}: {
  space: Space;
  mutate: (fn: (d: AppData) => void) => void;
  allSpaces: Space[];
  onClose: () => void;
}) {
  const [name, setName] = useState(space.name);
  const [emoji, setEmoji] = useState(space.emoji);
  const [color, setColor] = useState(space.color);

  return (
    <div>
      <Label>Name</Label>
      <Inp
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
        style={{ marginBottom: 14 }}
      />
      <Label>Emoji</Label>
      <Inp
        value={emoji}
        onChange={(e) => setEmoji(e.target.value)}
        style={{ marginBottom: 14 }}
      />
      <Label>Color</Label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {SPACE_PALETTE.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: c,
              border: color === c ? `3px solid ${T.text}` : `1px solid ${T.border}`,
              cursor: "pointer",
            }}
          />
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <Btn
          full
          color={color}
          onClick={() => {
            mutate((d) => {
              const sp = d.spaces.find((s) => s.id === space.id);
              if (sp) {
                sp.name = name.trim() || sp.name;
                sp.emoji = emoji || sp.emoji;
                sp.color = color;
              }
            });
            onClose();
          }}
        >
          Save
        </Btn>
        {allSpaces.length > 1 && (
          <Btn
            variant="danger"
            onClick={() => {
              if (!confirm(`Delete "${space.name}" and everything in it?`)) return;
              mutate((d) => {
                d.spaces = d.spaces.filter((s) => s.id !== space.id);
                d.activeSpaceId = d.spaces[0]?.id || null;
              });
              onClose();
            }}
          >
            Delete
          </Btn>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SERVER SCREEN — list of channels
// ═══════════════════════════════════════════════════════════════
function ServerScreen({
  space,
  serverId,
  mutate,
  onNav,
  onBack,
  logActivity,
}: {
  space: Space;
  serverId: string;
  mutate: (fn: (d: AppData) => void) => void;
  onNav: (n: Nav) => void;
  onBack: () => void;
  logActivity: (a: string, xp: number, ref?: string) => void;
}) {
  const server = space.servers.find((s) => s.id === serverId);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("📁");

  if (!server)
    return (
      <PageHeader crumbs={[{ label: "Server not found" }]} onBack={onBack} />
    );

  const accent = server.color || space.color;

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      <PageHeader
        accent={accent}
        onBack={onBack}
        crumbs={[
          { label: space.name, emoji: space.emoji },
          { label: server.name, emoji: server.emoji },
        ]}
        right={
          <Btn small variant="ghost" onClick={() => setEditOpen(true)}>
            ⚙
          </Btn>
        }
      />
      <div style={{ padding: 20, paddingBottom: 80 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 12,
              letterSpacing: 1.5,
              color: T.muted,
              fontWeight: 700,
            }}
          >
            CHANNELS · {server.channels.length}
          </span>
          <Btn small color={accent} onClick={() => setAddOpen(true)}>
            + ADD
          </Btn>
        </div>

        {server.channels.length === 0 && (
          <EmptyState
            icon="#"
            title="No channels yet"
            subtitle="Channels are big buckets — like Mechanics, Organic Chemistry, Atomic Habits."
            cta="Create channel"
            onCta={() => setAddOpen(true)}
            color={accent}
          />
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {server.channels.map((ch) => {
            const score = channelAvg(ch);
            const subCount = ch.subChannels.length;
            return (
              <div
                key={ch.id}
                onClick={() =>
                  onNav({
                    screen: "channel",
                    serverId: server.id,
                    channelId: ch.id,
                  })
                }
                style={{
                  background: T.s2,
                  border: `1px solid ${T.borderSoft}`,
                  borderRadius: 14,
                  padding: 14,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 10,
                    background: (ch.color || accent) + "22",
                    border: `1px solid ${(ch.color || accent) + "55"}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                    flexShrink: 0,
                  }}
                >
                  {ch.emoji || "#"}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: "Cinzel, serif",
                      fontSize: 14,
                      fontWeight: 700,
                      color: ch.color || accent,
                    }}
                  >
                    {ch.name}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: T.muted,
                      marginTop: 2,
                      fontFamily: "JetBrains Mono",
                    }}
                  >
                    {subCount} sub · revisions {ch.revisions}
                  </div>
                </div>
                {score > 0 && <ScorePill score={score} small />}
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setName("");
        }}
        title="NEW CHANNEL"
      >
        <Label>Emoji</Label>
        <Inp
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          autoFocus
          style={{ marginBottom: 14 }}
        />
        <Label>Name</Label>
        <Inp
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Mechanics, Organic, Atomic Habits…"
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim()) doCreate();
          }}
          style={{ marginBottom: 18 }}
        />
        <Btn full color={accent} disabled={!name.trim()} onClick={doCreate}>
          Create Channel
        </Btn>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="EDIT SERVER"
      >
        <ServerEditor
          server={server}
          space={space}
          mutate={mutate}
          onClose={() => setEditOpen(false)}
          onDelete={onBack}
        />
      </Modal>
    </div>
  );

  function doCreate() {
    const n = name.trim();
    if (!n) return;
    mutate((d) => {
      const sp = d.spaces.find((s) => s.id === space.id);
      const sv = sp?.servers.find((s) => s.id === serverId);
      if (sv) {
        sv.channels.push({
          id: uid(),
          name: n,
          emoji: emoji || "#",
          color: accent,
          subChannels: [],
          revisions: 0,
        });
      }
    });
    logActivity(`Created channel "${n}"`, 5);
    setAddOpen(false);
    setName("");
    setEmoji("📁");
  }
}

function ServerEditor({
  server,
  space,
  mutate,
  onClose,
  onDelete,
}: {
  server: Server;
  space: Space;
  mutate: (fn: (d: AppData) => void) => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(server.name);
  const [emoji, setEmoji] = useState(server.emoji || "📚");
  const [color, setColor] = useState(server.color || space.color);

  return (
    <div>
      <Label>Name</Label>
      <Inp
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
        style={{ marginBottom: 14 }}
      />
      <Label>Emoji</Label>
      <Inp
        value={emoji}
        onChange={(e) => setEmoji(e.target.value)}
        style={{ marginBottom: 14 }}
      />
      <Label>Color</Label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {SPACE_PALETTE.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: c,
              border: color === c ? `3px solid ${T.text}` : "none",
              cursor: "pointer",
            }}
          />
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <Btn
          full
          color={color}
          onClick={() => {
            mutate((d) => {
              const sp = d.spaces.find((s) => s.id === space.id);
              const sv = sp?.servers.find((s) => s.id === server.id);
              if (sv) {
                sv.name = name.trim() || sv.name;
                sv.emoji = emoji;
                sv.color = color;
              }
            });
            onClose();
          }}
        >
          Save
        </Btn>
        <Btn
          variant="danger"
          onClick={() => {
            if (!confirm(`Delete server "${server.name}"?`)) return;
            mutate((d) => {
              const sp = d.spaces.find((s) => s.id === space.id);
              if (sp) sp.servers = sp.servers.filter((s) => s.id !== server.id);
            });
            onDelete();
          }}
        >
          Delete
        </Btn>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// CHANNEL SCREEN — list of sub-channels
// ═══════════════════════════════════════════════════════════════
function ChannelScreen({
  space,
  serverId,
  channelId,
  mutate,
  onNav,
  onBack,
  logActivity,
}: {
  space: Space;
  serverId: string;
  channelId: string;
  mutate: (fn: (d: AppData) => void) => void;
  onNav: (n: Nav) => void;
  onBack: () => void;
  logActivity: (a: string, xp: number, ref?: string) => void;
}) {
  const server = space.servers.find((s) => s.id === serverId);
  const channel = server?.channels.find((c) => c.id === channelId);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("📑");

  if (!server || !channel)
    return <PageHeader crumbs={[{ label: "Not found" }]} onBack={onBack} />;
  const accent = channel.color || server.color || space.color;

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      <PageHeader
        accent={accent}
        onBack={onBack}
        crumbs={[
          { label: server.name, emoji: server.emoji, onClick: () => onNav({ screen: "server", serverId }) },
          { label: channel.name, emoji: channel.emoji },
        ]}
        right={
          <Btn small variant="ghost" onClick={() => setEditOpen(true)}>
            ⚙
          </Btn>
        }
      />
      <div style={{ padding: 20, paddingBottom: 80 }}>
        <div
          style={{
            background: T.s2,
            border: `1px solid ${T.borderSoft}`,
            borderRadius: 12,
            padding: 14,
            marginBottom: 18,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: "Cinzel, serif",
                fontSize: 10,
                color: T.muted,
                letterSpacing: 1.2,
                fontWeight: 700,
              }}
            >
              CHANNEL REVISIONS
            </div>
            <div
              style={{
                fontFamily: "JetBrains Mono",
                fontSize: 22,
                fontWeight: 800,
                color: accent,
                marginTop: 4,
              }}
            >
              {channel.revisions}
            </div>
          </div>
          <Btn
            color={accent}
            small
            onClick={() => {
              mutate((d) => {
                const ch = d.spaces
                  .find((s) => s.id === space.id)
                  ?.servers.find((s) => s.id === serverId)
                  ?.channels.find((c) => c.id === channelId);
                if (ch) ch.revisions += 1;
              });
              logActivity(`Revised "${channel.name}" channel`, 25);
            }}
          >
            + REVISION
          </Btn>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 12,
              letterSpacing: 1.5,
              color: T.muted,
              fontWeight: 700,
            }}
          >
            SUB-CHANNELS · {channel.subChannels.length}
          </span>
          <Btn small color={accent} onClick={() => setAddOpen(true)}>
            + ADD
          </Btn>
        </div>

        {channel.subChannels.length === 0 && (
          <EmptyState
            icon="📑"
            title="No sub-channels yet"
            subtitle="Sub-channels are chapters, books, topics — name them anything."
            cta="Create sub-channel"
            onCta={() => setAddOpen(true)}
            color={accent}
          />
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {channel.subChannels.map((sc) => {
            const score = subChannelAvg(sc);
            return (
              <div
                key={sc.id}
                onClick={() =>
                  onNav({
                    screen: "subChannel",
                    serverId,
                    channelId,
                    subChannelId: sc.id,
                  })
                }
                style={{
                  background: T.s2,
                  border: `1px solid ${T.borderSoft}`,
                  borderRadius: 12,
                  padding: 14,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 22 }}>{sc.emoji || "📑"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 14,
                      color: T.text,
                    }}
                  >
                    {sc.name}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: T.muted,
                      marginTop: 2,
                      fontFamily: "JetBrains Mono",
                    }}
                  >
                    {sc.elements.length} elements
                  </div>
                </div>
                {score > 0 && <ScorePill score={score} small />}
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setName("");
        }}
        title="NEW SUB-CHANNEL"
      >
        <Label>Emoji</Label>
        <Inp
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          autoFocus
          style={{ marginBottom: 14 }}
        />
        <Label>Name</Label>
        <Inp
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Chapter 1, Atomic Habits, Topic A…"
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim()) doCreate();
          }}
          style={{ marginBottom: 18 }}
        />
        <Btn full color={accent} disabled={!name.trim()} onClick={doCreate}>
          Create
        </Btn>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="EDIT CHANNEL"
      >
        <RenameDelete
          name={channel.name}
          emoji={channel.emoji || "#"}
          color={channel.color || accent}
          onSave={(n, e, c) =>
            mutate((d) => {
              const ch = d.spaces
                .find((s) => s.id === space.id)
                ?.servers.find((s) => s.id === serverId)
                ?.channels.find((cc) => cc.id === channelId);
              if (ch) {
                ch.name = n;
                ch.emoji = e;
                ch.color = c;
              }
            })
          }
          onDelete={() => {
            mutate((d) => {
              const sv = d.spaces
                .find((s) => s.id === space.id)
                ?.servers.find((s) => s.id === serverId);
              if (sv) sv.channels = sv.channels.filter((c) => c.id !== channelId);
            });
            onBack();
          }}
          onClose={() => setEditOpen(false)}
        />
      </Modal>
    </div>
  );

  function doCreate() {
    const n = name.trim();
    if (!n) return;
    mutate((d) => {
      const ch = d.spaces
        .find((s) => s.id === space.id)
        ?.servers.find((s) => s.id === serverId)
        ?.channels.find((c) => c.id === channelId);
      if (ch) {
        ch.subChannels.push({
          id: uid(),
          name: n,
          emoji: emoji || "📑",
          elements: [],
        });
      }
    });
    logActivity(`Created sub-channel "${n}"`, 4);
    setAddOpen(false);
    setName("");
    setEmoji("📑");
  }
}

function RenameDelete({
  name: initialName,
  emoji: initialEmoji,
  color: initialColor,
  showColor = true,
  onSave,
  onDelete,
  onClose,
}: {
  name: string;
  emoji: string;
  color?: string;
  showColor?: boolean;
  onSave: (n: string, e: string, c: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [emoji, setEmoji] = useState(initialEmoji);
  const [color, setColor] = useState(initialColor || T.accent);
  return (
    <div>
      <Label>Name</Label>
      <Inp
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
        style={{ marginBottom: 14 }}
      />
      <Label>Emoji</Label>
      <Inp
        value={emoji}
        onChange={(e) => setEmoji(e.target.value)}
        style={{ marginBottom: showColor ? 14 : 18 }}
      />
      {showColor && (
        <>
          <Label>Color</Label>
          <div
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              marginBottom: 18,
            }}
          >
            {SPACE_PALETTE.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: c,
                  border: color === c ? `3px solid ${T.text}` : "none",
                  cursor: "pointer",
                }}
              />
            ))}
          </div>
        </>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <Btn
          full
          color={color}
          onClick={() => {
            onSave(name.trim() || initialName, emoji, color);
            onClose();
          }}
        >
          Save
        </Btn>
        <Btn
          variant="danger"
          onClick={() => {
            if (!confirm(`Delete "${initialName}"?`)) return;
            onDelete();
            onClose();
          }}
        >
          Delete
        </Btn>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// SUB-CHANNEL SCREEN — list of elements
// ═══════════════════════════════════════════════════════════════
function SubChannelScreen({
  space,
  serverId,
  channelId,
  subChannelId,
  mutate,
  onNav,
  onBack,
  logActivity,
}: {
  space: Space;
  serverId: string;
  channelId: string;
  subChannelId: string;
  mutate: (fn: (d: AppData) => void) => void;
  onNav: (n: Nav) => void;
  onBack: () => void;
  logActivity: (a: string, xp: number, ref?: string) => void;
}) {
  const server = space.servers.find((s) => s.id === serverId);
  const channel = server?.channels.find((c) => c.id === channelId);
  const sub = channel?.subChannels.find((s) => s.id === subChannelId);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("◆");

  if (!server || !channel || !sub)
    return <PageHeader crumbs={[{ label: "Not found" }]} onBack={onBack} />;
  const accent = channel.color || server.color || space.color;

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      <PageHeader
        accent={accent}
        onBack={onBack}
        crumbs={[
          {
            label: channel.name,
            emoji: channel.emoji,
            onClick: () => onNav({ screen: "channel", serverId, channelId }),
          },
          { label: sub.name, emoji: sub.emoji },
        ]}
        right={
          <Btn small variant="ghost" onClick={() => setEditOpen(true)}>
            ⚙
          </Btn>
        }
      />
      <div style={{ padding: 20, paddingBottom: 80 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 12,
              letterSpacing: 1.5,
              color: T.muted,
              fontWeight: 700,
            }}
          >
            ELEMENTS · {sub.elements.length}
          </span>
          <Btn small color={accent} onClick={() => setAddOpen(true)}>
            + ADD
          </Btn>
        </div>
        {sub.elements.length === 0 && (
          <EmptyState
            icon="◆"
            title="No elements yet"
            subtitle="Elements are study units — DPP, Lecture, PYQ, Practice Sheet…"
            cta="Add element"
            onCta={() => setAddOpen(true)}
            color={accent}
          />
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {sub.elements.map((el) => {
            const pct = elementProgress(el);
            const avg = elementAvgScore(el);
            const recall = elementRecallScore(el);
            return (
              <div
                key={el.id}
                onClick={() =>
                  onNav({
                    screen: "element",
                    serverId,
                    channelId,
                    subChannelId,
                    elementId: el.id,
                  })
                }
                style={{
                  background: T.s2,
                  border: `1px solid ${T.borderSoft}`,
                  borderRadius: 14,
                  padding: 14,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                }}
              >
                <Ring pct={pct} size={48} stroke={4} color={accent} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: "Cinzel, serif",
                      fontSize: 14,
                      fontWeight: 700,
                      color: T.text,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    {el.emoji && <span>{el.emoji}</span>}
                    {el.name}
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      color: T.muted,
                      marginTop: 4,
                      fontFamily: "JetBrains Mono",
                      display: "flex",
                      gap: 10,
                    }}
                  >
                    <span>{el.subLevels.length} items</span>
                    <span>↻ {el.revisions}</span>
                    {avg > 0 && <span>avg {avg}</span>}
                    {recall > 0 && <span>recall {recall}</span>}
                  </div>
                </div>
                {avg > 0 && <ScorePill score={avg} small />}
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setName("");
        }}
        title="NEW ELEMENT"
      >
        <Label>Emoji</Label>
        <Inp
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          autoFocus
          style={{ marginBottom: 14 }}
        />
        <Label>Name</Label>
        <Inp
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="DPP, Lecture, PYQ, Practice Sheet…"
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim()) doCreate();
          }}
          style={{ marginBottom: 18 }}
        />
        <Btn full color={accent} disabled={!name.trim()} onClick={doCreate}>
          Create Element
        </Btn>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="EDIT SUB-CHANNEL"
      >
        <RenameDelete
          name={sub.name}
          emoji={sub.emoji || "📑"}
          showColor={false}
          onSave={(n, e) =>
            mutate((d) => {
              const s = d.spaces
                .find((sp) => sp.id === space.id)
                ?.servers.find((sv) => sv.id === serverId)
                ?.channels.find((c) => c.id === channelId)
                ?.subChannels.find((sb) => sb.id === subChannelId);
              if (s) {
                s.name = n;
                s.emoji = e;
              }
            })
          }
          onDelete={() => {
            mutate((d) => {
              const ch = d.spaces
                .find((sp) => sp.id === space.id)
                ?.servers.find((sv) => sv.id === serverId)
                ?.channels.find((c) => c.id === channelId);
              if (ch)
                ch.subChannels = ch.subChannels.filter((s) => s.id !== subChannelId);
            });
            onBack();
          }}
          onClose={() => setEditOpen(false)}
        />
      </Modal>
    </div>
  );

  function doCreate() {
    const n = name.trim();
    if (!n) return;
    mutate((d) => {
      const s = d.spaces
        .find((sp) => sp.id === space.id)
        ?.servers.find((sv) => sv.id === serverId)
        ?.channels.find((c) => c.id === channelId)
        ?.subChannels.find((sb) => sb.id === subChannelId);
      if (s) {
        s.elements.push({
          id: uid(),
          name: n,
          emoji: emoji || "◆",
          subLevels: [],
          visits: [],
          revisions: 0,
        });
      }
    });
    logActivity(`Added element "${n}"`, 4);
    setAddOpen(false);
    setName("");
    setEmoji("◆");
  }
}

// ═══════════════════════════════════════════════════════════════
// ELEMENT SCREEN — list of sub-levels with calendar/streak/recall/avg
// ═══════════════════════════════════════════════════════════════
function ElementScreen({
  space,
  serverId,
  channelId,
  subChannelId,
  elementId,
  mutate,
  onNav,
  onBack,
  logActivity,
}: {
  space: Space;
  serverId: string;
  channelId: string;
  subChannelId: string;
  elementId: string;
  mutate: (fn: (d: AppData) => void) => void;
  onNav: (n: Nav) => void;
  onBack: () => void;
  logActivity: (a: string, xp: number, ref?: string) => void;
}) {
  const server = space.servers.find((s) => s.id === serverId);
  const channel = server?.channels.find((c) => c.id === channelId);
  const sub = channel?.subChannels.find((s) => s.id === subChannelId);
  const el = sub?.elements.find((e) => e.id === elementId);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [logTimeOpen, setLogTimeOpen] = useState(false);
  const [name, setName] = useState("");
  const [bulkCount, setBulkCount] = useState("");
  const [mins, setMins] = useState("30");

  if (!server || !channel || !sub || !el)
    return <PageHeader crumbs={[{ label: "Not found" }]} onBack={onBack} />;

  const accent = channel.color || server.color || space.color;
  const pct = elementProgress(el);
  const avg = elementAvgScore(el);
  const recall = elementRecallScore(el);
  const totalMins = elementMinutes(el);
  const streak = elementStreak(el);
  const logs = useMemo(
    () =>
      buildDailyLogs(el.visits.map((v) => ({ date: v.date, mins: v.mins }))),
    [el.visits]
  );

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      <PageHeader
        accent={accent}
        onBack={onBack}
        crumbs={[
          {
            label: sub.name,
            emoji: sub.emoji,
            onClick: () =>
              onNav({ screen: "subChannel", serverId, channelId, subChannelId }),
          },
          { label: el.name, emoji: el.emoji },
        ]}
        right={
          <Btn small variant="ghost" onClick={() => setEditOpen(true)}>
            ⚙
          </Btn>
        }
      />
      <div style={{ padding: 20, paddingBottom: 80 }}>
        {/* Top progress card */}
        <div
          style={{
            background: `linear-gradient(135deg, ${accent}22, ${T.s2})`,
            border: `1px solid ${accent}55`,
            borderRadius: 16,
            padding: 18,
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            gap: 16,
          }}
        >
          <Ring pct={pct} size={80} stroke={6} color={accent} />
          <div style={{ flex: 1 }}>
            <div
              style={{
                fontFamily: "Cinzel, serif",
                fontSize: 11,
                color: accent,
                letterSpacing: 1.2,
                fontWeight: 700,
              }}
            >
              {el.emoji} {el.name.toUpperCase()}
            </div>
            <div
              style={{
                fontSize: 22,
                fontWeight: 800,
                marginTop: 4,
                fontFamily: "JetBrains Mono",
              }}
            >
              {el.subLevels.filter((s) => s.done).length}
              <span style={{ color: T.muted, fontSize: 16 }}>
                /{el.subLevels.length}
              </span>
            </div>
            <div
              style={{
                fontSize: 11,
                color: T.muted,
                marginTop: 2,
              }}
            >
              completed items
            </div>
          </div>
        </div>

        {/* Stats grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr 1fr",
            gap: 8,
            marginBottom: 16,
          }}
        >
          <StatCard label="Streak" value={streak} color={T.amber} sub="days" />
          <StatCard label="Time" value={`${Math.round(totalMins / 60)}h`} color={T.teal} />
          <StatCard
            label="Avg"
            value={avg || "—"}
            color={avg ? scoreColor(avg) : T.mutedDim}
          />
          <StatCard
            label="Recall"
            value={recall || "—"}
            color={recall ? scoreColor(recall) : T.mutedDim}
          />
        </div>

        {/* Revisions card */}
        <div
          style={{
            background: T.s2,
            border: `1px solid ${T.borderSoft}`,
            borderRadius: 12,
            padding: 14,
            marginBottom: 16,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: "Cinzel, serif",
                fontSize: 10,
                color: T.muted,
                letterSpacing: 1.2,
                fontWeight: 700,
              }}
            >
              FULL REVISIONS
            </div>
            <div
              style={{
                fontFamily: "JetBrains Mono",
                fontSize: 22,
                fontWeight: 800,
                color: accent,
                marginTop: 4,
              }}
            >
              {el.revisions}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn small variant="ghost" onClick={() => setLogTimeOpen(true)}>
              + TIME
            </Btn>
            <Btn
              small
              color={accent}
              onClick={() => {
                mutate((d) => {
                  const e = d.spaces
                    .find((sp) => sp.id === space.id)
                    ?.servers.find((sv) => sv.id === serverId)
                    ?.channels.find((c) => c.id === channelId)
                    ?.subChannels.find((sb) => sb.id === subChannelId)
                    ?.elements.find((ee) => ee.id === elementId);
                  if (e) e.revisions += 1;
                });
                logActivity(`Revised "${el.name}"`, 15);
              }}
            >
              + REVISION
            </Btn>
          </div>
        </div>

        {/* Calendar */}
        <div style={{ marginBottom: 16 }}>
          <AttendanceCalendar logs={logs} accent={accent} compact />
        </div>

        {/* Sub-levels list */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <span
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 12,
              letterSpacing: 1.5,
              color: T.muted,
              fontWeight: 700,
            }}
          >
            ITEMS · {el.subLevels.length}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <Inp
              value={bulkCount}
              onChange={(e) => setBulkCount(e.target.value)}
              placeholder="N"
              type="number"
              style={{
                width: 60,
                padding: "6px 8px",
                fontSize: 12,
                textAlign: "center",
              }}
            />
            <Btn
              small
              variant="ghost"
              onClick={() => {
                const n = parseInt(bulkCount, 10);
                if (!n || n < 1) return;
                mutate((d) => {
                  const e = d.spaces
                    .find((sp) => sp.id === space.id)
                    ?.servers.find((sv) => sv.id === serverId)
                    ?.channels.find((c) => c.id === channelId)
                    ?.subChannels.find((sb) => sb.id === subChannelId)
                    ?.elements.find((ee) => ee.id === elementId);
                  if (e) {
                    const start = e.subLevels.length + 1;
                    for (let i = 0; i < n; i++) {
                      e.subLevels.push({
                        id: uid(),
                        name: `${el.name} ${start + i}`,
                        attempts: [],
                        done: false,
                        revisions: 0,
                      });
                    }
                  }
                });
                setBulkCount("");
              }}
            >
              + BULK
            </Btn>
            <Btn small color={accent} onClick={() => setAddOpen(true)}>
              + ADD
            </Btn>
          </div>
        </div>

        {el.subLevels.length === 0 && (
          <EmptyState
            icon="◇"
            title="No items yet"
            subtitle={`Items are individual ${el.name}s — like ${el.name} 1, ${el.name} 2…`}
            cta="Add item"
            onCta={() => setAddOpen(true)}
            color={accent}
          />
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {el.subLevels.map((sl) => {
            const last = subLevelLastScore(sl);
            const slAvg = subLevelAvgScore(sl);
            return (
              <div
                key={sl.id}
                onClick={() =>
                  onNav({
                    screen: "subLevel",
                    serverId,
                    channelId,
                    subChannelId,
                    elementId,
                    subLevelId: sl.id,
                  })
                }
                style={{
                  background: T.s2,
                  border: `1px solid ${sl.done ? accent + "55" : T.borderSoft}`,
                  borderRadius: 10,
                  padding: "12px 14px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    mutate((d) => {
                      const sub = d.spaces
                        .find((sp) => sp.id === space.id)
                        ?.servers.find((sv) => sv.id === serverId)
                        ?.channels.find((c) => c.id === channelId)
                        ?.subChannels.find((sb) => sb.id === subChannelId)
                        ?.elements.find((ee) => ee.id === elementId)
                        ?.subLevels.find((s) => s.id === sl.id);
                      if (sub) sub.done = !sub.done;
                    });
                    if (!sl.done) logActivity(`Completed ${sl.name}`, 8);
                  }}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 6,
                    border: `2px solid ${sl.done ? accent : T.border}`,
                    background: sl.done ? accent : "transparent",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    transition: "all 0.15s",
                  }}
                >
                  {sl.done && (
                    <span
                      style={{
                        color: "#000",
                        fontSize: 11,
                        fontWeight: 900,
                      }}
                    >
                      ✓
                    </span>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 13,
                      color: sl.done ? T.muted : T.text,
                      textDecoration: sl.done ? "line-through" : "none",
                    }}
                  >
                    {sl.name}
                  </div>
                  <div
                    style={{
                      fontSize: 10,
                      color: T.muted,
                      marginTop: 2,
                      fontFamily: "JetBrains Mono",
                      display: "flex",
                      gap: 8,
                    }}
                  >
                    <span>{sl.attempts.length} attempts</span>
                    {sl.revisions > 0 && <span>↻ {sl.revisions}</span>}
                    {slAvg > 0 && <span>avg {slAvg}</span>}
                  </div>
                </div>
                {last > 0 && <ScorePill score={last} small />}
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          setName("");
        }}
        title="NEW ITEM"
      >
        <Label>Name</Label>
        <Inp
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          placeholder={`${el.name} ${el.subLevels.length + 1}`}
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim()) doCreate();
          }}
          style={{ marginBottom: 18 }}
        />
        <Btn full color={accent} disabled={!name.trim()} onClick={doCreate}>
          Add
        </Btn>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="EDIT ELEMENT"
      >
        <RenameDelete
          name={el.name}
          emoji={el.emoji || "◆"}
          showColor={false}
          onSave={(n, e) =>
            mutate((d) => {
              const ee = d.spaces
                .find((sp) => sp.id === space.id)
                ?.servers.find((sv) => sv.id === serverId)
                ?.channels.find((c) => c.id === channelId)
                ?.subChannels.find((sb) => sb.id === subChannelId)
                ?.elements.find((eee) => eee.id === elementId);
              if (ee) {
                ee.name = n;
                ee.emoji = e;
              }
            })
          }
          onDelete={() => {
            mutate((d) => {
              const sb = d.spaces
                .find((sp) => sp.id === space.id)
                ?.servers.find((sv) => sv.id === serverId)
                ?.channels.find((c) => c.id === channelId)
                ?.subChannels.find((s) => s.id === subChannelId);
              if (sb)
                sb.elements = sb.elements.filter((e) => e.id !== elementId);
            });
            onBack();
          }}
          onClose={() => setEditOpen(false)}
        />
      </Modal>

      <Modal
        open={logTimeOpen}
        onClose={() => setLogTimeOpen(false)}
        title="LOG STUDY TIME"
      >
        <Label>Minutes spent today</Label>
        <Inp
          value={mins}
          onChange={(e) => setMins(e.target.value)}
          type="number"
          autoFocus
          style={{ marginBottom: 18 }}
        />
        <Btn
          full
          color={accent}
          onClick={() => {
            const m = parseInt(mins, 10) || 0;
            if (m <= 0) return;
            mutate((d) => {
              const ee = d.spaces
                .find((sp) => sp.id === space.id)
                ?.servers.find((sv) => sv.id === serverId)
                ?.channels.find((c) => c.id === channelId)
                ?.subChannels.find((sb) => sb.id === subChannelId)
                ?.elements.find((eee) => eee.id === elementId);
              if (ee) ee.visits.push({ date: today(), mins: m });
            });
            logActivity(`Logged ${m}m on "${el.name}"`, Math.round(m / 5));
            setLogTimeOpen(false);
            setMins("30");
          }}
        >
          Log {mins}m
        </Btn>
      </Modal>
    </div>
  );

  function doCreate() {
    const n = name.trim();
    if (!n) return;
    mutate((d) => {
      const ee = d.spaces
        .find((sp) => sp.id === space.id)
        ?.servers.find((sv) => sv.id === serverId)
        ?.channels.find((c) => c.id === channelId)
        ?.subChannels.find((sb) => sb.id === subChannelId)
        ?.elements.find((eee) => eee.id === elementId);
      if (ee) {
        ee.subLevels.push({
          id: uid(),
          name: n,
          attempts: [],
          done: false,
          revisions: 0,
        });
      }
    });
    setAddOpen(false);
    setName("");
  }
}

// ═══════════════════════════════════════════════════════════════
// SUB-LEVEL SCREEN — attempts log, score chart, revisions
// ═══════════════════════════════════════════════════════════════
function SubLevelScreen({
  space,
  serverId,
  channelId,
  subChannelId,
  elementId,
  subLevelId,
  mutate,
  onBack,
  logActivity,
}: {
  space: Space;
  serverId: string;
  channelId: string;
  subChannelId: string;
  elementId: string;
  subLevelId: string;
  mutate: (fn: (d: AppData) => void) => void;
  onBack: () => void;
  logActivity: (a: string, xp: number, ref?: string) => void;
}) {
  const server = space.servers.find((s) => s.id === serverId);
  const channel = server?.channels.find((c) => c.id === channelId);
  const sub = channel?.subChannels.find((s) => s.id === subChannelId);
  const el = sub?.elements.find((e) => e.id === elementId);
  const sl = el?.subLevels.find((s) => s.id === subLevelId);
  const [scoreInput, setScoreInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [editOpen, setEditOpen] = useState(false);

  if (!server || !channel || !sub || !el || !sl)
    return <PageHeader crumbs={[{ label: "Not found" }]} onBack={onBack} />;
  const accent = channel.color || server.color || space.color;

  const last = subLevelLastScore(sl);
  const avg = subLevelAvgScore(sl);
  const best = sl.attempts.length
    ? Math.max(...sl.attempts.map((a) => a.score))
    : 0;

  const recordAttempt = () => {
    const n = parseInt(scoreInput, 10);
    if (isNaN(n) || n < 0 || n > 100) return;
    mutate((d) => {
      const s = d.spaces
        .find((sp) => sp.id === space.id)
        ?.servers.find((sv) => sv.id === serverId)
        ?.channels.find((c) => c.id === channelId)
        ?.subChannels.find((sb) => sb.id === subChannelId)
        ?.elements.find((ee) => ee.id === elementId)
        ?.subLevels.find((sl) => sl.id === subLevelId);
      if (s) {
        s.attempts.push({
          id: uid(),
          score: n,
          ts: nowIso(),
          note: noteInput || undefined,
        });
      }
    });
    logActivity(`${sl.name}: scored ${n}`, n >= 75 ? 12 : 8);
    setScoreInput("");
    setNoteInput("");
  };

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      <PageHeader
        accent={accent}
        onBack={onBack}
        crumbs={[
          { label: el.name, emoji: el.emoji },
          { label: sl.name },
        ]}
        right={
          <Btn small variant="ghost" onClick={() => setEditOpen(true)}>
            ⚙
          </Btn>
        }
      />
      <div style={{ padding: 20, paddingBottom: 80 }}>
        {/* Big last score */}
        <div
          style={{
            background: `linear-gradient(135deg, ${accent}22, ${T.s2})`,
            border: `1px solid ${accent}55`,
            borderRadius: 16,
            padding: 22,
            marginBottom: 16,
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 11,
              color: accent,
              letterSpacing: 1.5,
              fontWeight: 700,
            }}
          >
            LAST SCORE
          </div>
          <div
            style={{
              fontSize: 60,
              fontWeight: 900,
              fontFamily: "JetBrains Mono",
              color: last ? scoreColor(last) : T.mutedDim,
              lineHeight: 1,
              marginTop: 8,
            }}
          >
            {last || "—"}
          </div>
          {sl.attempts.length > 0 && (
            <div
              style={{
                fontSize: 11,
                color: T.muted,
                marginTop: 8,
                fontFamily: "JetBrains Mono",
              }}
            >
              {new Date(sl.attempts[sl.attempts.length - 1].ts).toLocaleString()}
            </div>
          )}
        </div>

        {/* Stats */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr 1fr",
            gap: 8,
            marginBottom: 16,
          }}
        >
          <StatCard label="Attempts" value={sl.attempts.length} />
          <StatCard
            label="Avg"
            value={avg || "—"}
            color={avg ? scoreColor(avg) : T.mutedDim}
          />
          <StatCard
            label="Best"
            value={best || "—"}
            color={best ? scoreColor(best) : T.mutedDim}
          />
          <StatCard label="Revs" value={sl.revisions} color={T.purple} />
        </div>

        {/* Trend */}
        <div
          style={{
            background: T.s2,
            border: `1px solid ${T.borderSoft}`,
            borderRadius: 12,
            padding: 14,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 11,
              color: T.muted,
              letterSpacing: 1.2,
              fontWeight: 700,
              marginBottom: 8,
            }}
          >
            SCORE TREND
          </div>
          <ScoreChart attempts={sl.attempts} color={accent} />
        </div>

        {/* New attempt */}
        <div
          style={{
            background: T.s2,
            border: `1px solid ${T.borderSoft}`,
            borderRadius: 12,
            padding: 14,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              fontFamily: "Cinzel, serif",
              fontSize: 11,
              color: T.muted,
              letterSpacing: 1.2,
              fontWeight: 700,
              marginBottom: 10,
            }}
          >
            LOG NEW ATTEMPT
          </div>
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <Inp
              value={scoreInput}
              onChange={(e) => setScoreInput(e.target.value)}
              placeholder="Score (0-100)"
              type="number"
              onKeyDown={(e) => {
                if (e.key === "Enter") recordAttempt();
              }}
            />
            <Btn color={accent} onClick={recordAttempt} disabled={!scoreInput}>
              SAVE
            </Btn>
          </div>
          <Inp
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Optional note…"
            multiline
          />
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <Btn
              small
              variant="ghost"
              full
              onClick={() => {
                mutate((d) => {
                  const s = d.spaces
                    .find((sp) => sp.id === space.id)
                    ?.servers.find((sv) => sv.id === serverId)
                    ?.channels.find((c) => c.id === channelId)
                    ?.subChannels.find((sb) => sb.id === subChannelId)
                    ?.elements.find((ee) => ee.id === elementId)
                    ?.subLevels.find((sll) => sll.id === subLevelId);
                  if (s) {
                    s.done = !s.done;
                  }
                });
                if (!sl.done) logActivity(`Completed ${sl.name}`, 8);
              }}
            >
              {sl.done ? "✓ MARKED DONE" : "MARK DONE"}
            </Btn>
            <Btn
              small
              variant="ghost"
              full
              onClick={() => {
                mutate((d) => {
                  const s = d.spaces
                    .find((sp) => sp.id === space.id)
                    ?.servers.find((sv) => sv.id === serverId)
                    ?.channels.find((c) => c.id === channelId)
                    ?.subChannels.find((sb) => sb.id === subChannelId)
                    ?.elements.find((ee) => ee.id === elementId)
                    ?.subLevels.find((sll) => sll.id === subLevelId);
                  if (s) s.revisions += 1;
                });
                logActivity(`Revised ${sl.name}`, 6);
              }}
            >
              + REVISION ({sl.revisions})
            </Btn>
          </div>
        </div>

        {/* Attempts history */}
        <div
          style={{
            fontFamily: "Cinzel, serif",
            fontSize: 12,
            letterSpacing: 1.5,
            color: T.muted,
            fontWeight: 700,
            marginBottom: 10,
          }}
        >
          ATTEMPT HISTORY
        </div>
        {sl.attempts.length === 0 && (
          <EmptyState
            icon="◇"
            title="No attempts logged yet"
            subtitle="Log your first score above to start tracking progress."
            color={accent}
          />
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[...sl.attempts].reverse().map((a, i) => (
            <div
              key={a.id}
              style={{
                background: T.s2,
                border: `1px solid ${T.borderSoft}`,
                borderRadius: 10,
                padding: 12,
                display: "flex",
                gap: 12,
                alignItems: "center",
              }}
            >
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  color: scoreColor(a.score),
                  fontFamily: "JetBrains Mono",
                  minWidth: 50,
                  textAlign: "center",
                }}
              >
                {a.score}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 11,
                    color: T.muted,
                    fontFamily: "JetBrains Mono",
                  }}
                >
                  Attempt #{sl.attempts.length - i} ·{" "}
                  {new Date(a.ts).toLocaleDateString()}
                </div>
                {a.note && (
                  <div style={{ fontSize: 12, color: T.text, marginTop: 4 }}>
                    {a.note}
                  </div>
                )}
              </div>
              <button
                onClick={() => {
                  if (!confirm("Delete this attempt?")) return;
                  mutate((d) => {
                    const s = d.spaces
                      .find((sp) => sp.id === space.id)
                      ?.servers.find((sv) => sv.id === serverId)
                      ?.channels.find((c) => c.id === channelId)
                      ?.subChannels.find((sb) => sb.id === subChannelId)
                      ?.elements.find((ee) => ee.id === elementId)
                      ?.subLevels.find((sll) => sll.id === subLevelId);
                    if (s) s.attempts = s.attempts.filter((aa) => aa.id !== a.id);
                  });
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: T.mutedDim,
                  cursor: "pointer",
                  fontSize: 14,
                  padding: 4,
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="EDIT ITEM"
      >
        <RenameDelete
          name={sl.name}
          emoji=""
          showColor={false}
          onSave={(n) =>
            mutate((d) => {
              const s = d.spaces
                .find((sp) => sp.id === space.id)
                ?.servers.find((sv) => sv.id === serverId)
                ?.channels.find((c) => c.id === channelId)
                ?.subChannels.find((sb) => sb.id === subChannelId)
                ?.elements.find((ee) => ee.id === elementId)
                ?.subLevels.find((sll) => sll.id === subLevelId);
              if (s) s.name = n;
            })
          }
          onDelete={() => {
            mutate((d) => {
              const ee = d.spaces
                .find((sp) => sp.id === space.id)
                ?.servers.find((sv) => sv.id === serverId)
                ?.channels.find((c) => c.id === channelId)
                ?.subChannels.find((sb) => sb.id === subChannelId)
                ?.elements.find((eee) => eee.id === elementId);
              if (ee)
                ee.subLevels = ee.subLevels.filter((s) => s.id !== subLevelId);
            });
            onBack();
          }}
          onClose={() => setEditOpen(false)}
        />
      </Modal>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// PERSONA SCREEN — Warden + Cryptologist (chat + analysis)
// ═══════════════════════════════════════════════════════════════
type Persona = "warden" | "cryptologist";

const PERSONA_CFG: Record<
  Persona,
  {
    name: string;
    title: string;
    emoji: string;
    color: string;
    system: string;
    reportPrompt: string;
    chatHelloPlaceholder: string;
  }
> = {
  warden: {
    name: "The Warden",
    title: "DISCIPLINE & MOTIVATION",
    emoji: "🛡",
    color: T.red,
    system: `You are The Warden — a stern but caring discipline coach for a serious student preparing for competitive exams (JEE/NEET style). You speak with conviction, care, and zero sugar-coating. You celebrate real wins and call out drift. You are not cruel, you are honest. Keep replies tight: 2-5 short paragraphs at most. Use the user's data verbatim — quote specific elements, scores, streaks, or gaps. Never invent metrics.`,
    reportPrompt: `Read the student's snapshot below and produce a Warden Report:
1) Open with one bracing sentence about where they actually stand right now.
2) Three concrete observations from their data — what's working, what's slipping.
3) One specific, achievable challenge for the next 48 hours, tied to a real element/sub-channel from their data.
4) Close with a single rallying line.
Keep it under 250 words. Quote real names and numbers from the data.`,
    chatHelloPlaceholder: "Ask the Warden about discipline, plans, accountability…",
  },
  cryptologist: {
    name: "The Cryptologist",
    title: "ANALYSIS & INSIGHT",
    emoji: "⚗",
    color: T.purple,
    system: `You are The Cryptologist — a precise, analytical study analyst. You read patterns in scores, recall, time-on-task, and revision counts. You produce clean, evidence-based observations and recommendations. You speak in calm, measured language and use bullet points or short numbered lists. Quote actual numbers and named items from the data — never invent.`,
    reportPrompt: `Analyze the student's snapshot below and return:
**Pattern Analysis** — 3 bullets identifying real patterns (decay, plateaus, strong areas, weak areas) using actual element names and scores.
**Risk Map** — 2-3 specific items where recall is decaying or scores are below 50.
**Suggested Next Session** — exactly one element + one sub-level item from the data, with reasoning (1-2 sentences).
Be terse. Quote real names and numbers. Under 300 words.`,
    chatHelloPlaceholder: "Ask the Cryptologist about patterns, weaknesses, plans…",
  },
};

function buildSnapshot(data: AppData): string {
  const lines: string[] = [];
  lines.push(`User: ${data.settings.userName}`);
  lines.push(`Level: ${getLevel(data.xp)} · Total XP: ${data.xp}`);
  const allVisits = allElementVisits(data);
  const dailyLogs = buildDailyLogs(allVisits);
  const streak = calcStreak(dailyLogs);
  lines.push(`Global streak: ${streak} day(s)`);
  lines.push("");

  data.spaces.forEach((sp) => {
    if (!sp.servers.length) return;
    lines.push(`SPACE — ${sp.name}`);
    sp.servers.forEach((sv) => {
      lines.push(`  Server: ${sv.name} (avg ${serverAvg(sv)})`);
      sv.channels.forEach((ch) => {
        lines.push(
          `    Channel: ${ch.name} (avg ${channelAvg(ch)} · revisions ${ch.revisions})`
        );
        ch.subChannels.forEach((sc) => {
          lines.push(`      Sub-channel: ${sc.name} (avg ${subChannelAvg(sc)})`);
          sc.elements.forEach((el) => {
            const done = el.subLevels.filter((s) => s.done).length;
            lines.push(
              `        Element: ${el.name} — ${done}/${el.subLevels.length} done · avg ${elementAvgScore(
                el
              )} · recall ${elementRecallScore(el)} · revisions ${el.revisions} · time ${Math.round(
                elementMinutes(el) / 60
              )}h`
            );
            el.subLevels.forEach((sl) => {
              if (sl.attempts.length === 0 && !sl.done) return;
              const last = subLevelLastScore(sl);
              lines.push(
                `          - ${sl.name}: ${sl.attempts.length} attempts · last ${
                  last || "—"
                } · avg ${subLevelAvgScore(sl)} · revs ${sl.revisions}${
                  sl.done ? " · DONE" : ""
                }`
              );
            });
          });
        });
      });
    });
  });

  if (data.activityLog.length) {
    lines.push("");
    lines.push("RECENT ACTIVITY (last 20):");
    data.activityLog.slice(0, 20).forEach((l) => {
      lines.push(`  ${l.date}: ${l.action} (+${l.xp} XP)`);
    });
  }

  return lines.join("\n");
}

async function callAI(
  system: string,
  messages: { role: "user" | "assistant"; content: string }[]
): Promise<string> {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  const url = `${base}/api/ai/chat`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system, messages }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`AI request failed (${res.status}): ${t}`);
  }
  const json = (await res.json()) as { content?: string; error?: string };
  if (json.error) throw new Error(json.error);
  return json.content || "";
}

function PersonaScreen({
  data,
  mutate,
  persona,
  onBack,
}: {
  data: AppData;
  mutate: (fn: (d: AppData) => void) => void;
  persona: Persona;
  onBack: () => void;
}) {
  const cfg = PERSONA_CFG[persona];
  const [tab, setTab] = useState<"chat" | "report">("chat");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const chat = persona === "warden" ? data.wardenChat : data.cryptologistChat;
  const report = persona === "warden" ? data.wardenReport : data.cryptologistReport;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chat.length, tab]);

  const sendChat = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setError("");
    const userMsg: ChatMsg = { role: "user", content: text, ts: nowIso() };
    mutate((d) => {
      const target = persona === "warden" ? d.wardenChat : d.cryptologistChat;
      target.push(userMsg);
    });

    setBusy(true);
    try {
      const snapshot = buildSnapshot(data);
      const sys = `${cfg.system}\n\nThe student's current data snapshot:\n${snapshot}`;
      const history: { role: "user" | "assistant"; content: string }[] = [
        ...chat.map((m) => ({ role: m.role, content: m.content })),
        { role: "user" as const, content: text },
      ];
      const reply = await callAI(sys, history);
      mutate((d) => {
        const target = persona === "warden" ? d.wardenChat : d.cryptologistChat;
        target.push({ role: "assistant", content: reply, ts: nowIso() });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI request failed");
    } finally {
      setBusy(false);
    }
  };

  const runReport = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const snapshot = buildSnapshot(data);
      const reply = await callAI(cfg.system, [
        {
          role: "user",
          content: `${cfg.reportPrompt}\n\n--- DATA SNAPSHOT ---\n${snapshot}`,
        },
      ]);
      mutate((d) => {
        if (persona === "warden") d.wardenReport = reply;
        else d.cryptologistReport = reply;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI request failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <PageHeader
        accent={cfg.color}
        onBack={onBack}
        crumbs={[{ label: cfg.name, emoji: cfg.emoji }]}
        right={
          <span
            style={{
              fontFamily: "Cinzel",
              fontSize: 9,
              color: cfg.color,
              letterSpacing: 1.5,
              fontWeight: 700,
            }}
          >
            {cfg.title}
          </span>
        }
      />

      <div
        style={{
          padding: "12px 20px 0",
          display: "flex",
          gap: 8,
          borderBottom: `1px solid ${T.borderSoft}`,
        }}
      >
        {(["chat", "report"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              background: "none",
              border: "none",
              padding: "10px 6px 14px",
              borderBottom: tab === t ? `2px solid ${cfg.color}` : "2px solid transparent",
              color: tab === t ? cfg.color : T.muted,
              fontFamily: "Cinzel, serif",
              fontSize: 11,
              letterSpacing: 1.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {t === "chat" ? "CHAT" : "ANALYSIS REPORT"}
          </button>
        ))}
      </div>

      {tab === "chat" && (
        <>
          <div
            ref={scrollRef}
            style={{
              flex: 1,
              overflowY: "auto",
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            {chat.length === 0 && (
              <div style={{ marginTop: 20 }}>
                <EmptyState
                  icon={cfg.emoji}
                  title={`${cfg.name} is here`}
                  subtitle={cfg.chatHelloPlaceholder}
                  color={cfg.color}
                />
              </div>
            )}
            {chat.map((m, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  justifyContent: m.role === "user" ? "flex-end" : "flex-start",
                }}
              >
                <div
                  style={{
                    maxWidth: "82%",
                    background: m.role === "user" ? T.s3 : cfg.color + "18",
                    border: `1px solid ${
                      m.role === "user" ? T.border : cfg.color + "44"
                    }`,
                    color: T.text,
                    borderRadius: 14,
                    padding: "12px 14px",
                    fontSize: 13,
                    lineHeight: 1.55,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {busy && (
              <div style={{ display: "flex", justifyContent: "flex-start" }}>
                <div
                  style={{
                    background: cfg.color + "18",
                    border: `1px solid ${cfg.color}44`,
                    color: cfg.color,
                    borderRadius: 14,
                    padding: "12px 14px",
                    fontSize: 13,
                    fontFamily: "JetBrains Mono",
                  }}
                >
                  thinking…
                </div>
              </div>
            )}
            {error && (
              <div
                style={{
                  background: T.red + "22",
                  border: `1px solid ${T.red}55`,
                  color: T.red,
                  borderRadius: 10,
                  padding: 10,
                  fontSize: 12,
                }}
              >
                {error}
              </div>
            )}
          </div>
          <div
            style={{
              padding: 16,
              borderTop: `1px solid ${T.borderSoft}`,
              background: T.s0,
              display: "flex",
              gap: 8,
            }}
          >
            <Inp
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Talk to ${cfg.name}…`}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendChat();
                }
              }}
            />
            <Btn color={cfg.color} disabled={busy || !input.trim()} onClick={sendChat}>
              SEND
            </Btn>
            {chat.length > 0 && (
              <Btn
                variant="ghost"
                small
                onClick={() => {
                  if (!confirm(`Clear chat with ${cfg.name}?`)) return;
                  mutate((d) => {
                    if (persona === "warden") d.wardenChat = [];
                    else d.cryptologistChat = [];
                  });
                }}
              >
                ⌫
              </Btn>
            )}
          </div>
        </>
      )}

      {tab === "report" && (
        <div style={{ flex: 1, overflowY: "auto", padding: 20 }}>
          <div
            style={{
              background: `linear-gradient(135deg, ${cfg.color}22, ${T.s2})`,
              border: `1px solid ${cfg.color}55`,
              borderRadius: 14,
              padding: 18,
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div
                style={{
                  fontFamily: "Cinzel, serif",
                  fontSize: 11,
                  color: cfg.color,
                  letterSpacing: 1.5,
                  fontWeight: 700,
                }}
              >
                {cfg.emoji} {cfg.name.toUpperCase()} REPORT
              </div>
              <div style={{ fontSize: 11, color: T.muted, marginTop: 4 }}>
                Run a fresh analysis based on your latest data.
              </div>
            </div>
            <Btn color={cfg.color} disabled={busy} onClick={runReport}>
              {busy ? "ANALYZING…" : report ? "REFRESH" : "RUN"}
            </Btn>
          </div>
          {error && (
            <div
              style={{
                background: T.red + "22",
                border: `1px solid ${T.red}55`,
                color: T.red,
                borderRadius: 10,
                padding: 12,
                fontSize: 12,
                marginBottom: 14,
              }}
            >
              {error}
            </div>
          )}
          {report ? (
            <div
              style={{
                background: T.s2,
                border: `1px solid ${T.borderSoft}`,
                borderRadius: 12,
                padding: 18,
                fontSize: 13,
                lineHeight: 1.7,
                color: T.text,
                whiteSpace: "pre-wrap",
              }}
            >
              {report}
            </div>
          ) : !busy ? (
            <EmptyState
              icon={cfg.emoji}
              title="No report yet"
              subtitle={`Tap RUN to have ${cfg.name} read your data and respond.`}
              color={cfg.color}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// ACTIVITY SCREEN
// ═══════════════════════════════════════════════════════════════
function ActivityScreen({
  data,
  onBack,
}: {
  data: AppData;
  onBack: () => void;
}) {
  const grouped = useMemo(() => {
    const by: Record<string, ActivityLog[]> = {};
    data.activityLog.forEach((l) => {
      if (!by[l.date]) by[l.date] = [];
      by[l.date].push(l);
    });
    return Object.entries(by).sort(([a], [b]) => b.localeCompare(a));
  }, [data.activityLog]);

  return (
    <div style={{ flex: 1, overflowY: "auto" }}>
      <PageHeader
        onBack={onBack}
        crumbs={[{ label: "Activity Log", emoji: "◷" }]}
      />
      <div style={{ padding: 20, paddingBottom: 80 }}>
        {grouped.length === 0 && (
          <EmptyState
            icon="◷"
            title="No activity yet"
            subtitle="Your actions and earned XP will appear here."
          />
        )}
        {grouped.map(([date, logs]) => {
          const dayXp = logs.reduce((s, l) => s + l.xp, 0);
          return (
            <div key={date} style={{ marginBottom: 18 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  marginBottom: 8,
                }}
              >
                <span
                  style={{
                    fontFamily: "Cinzel, serif",
                    fontSize: 11,
                    letterSpacing: 1.2,
                    color: T.accent,
                    fontWeight: 700,
                  }}
                >
                  {new Date(date).toLocaleDateString(undefined, {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  })}
                </span>
                <span
                  style={{
                    fontFamily: "JetBrains Mono",
                    fontSize: 11,
                    color: T.green,
                  }}
                >
                  +{dayXp} XP
                </span>
              </div>
              <div
                style={{
                  background: T.s2,
                  border: `1px solid ${T.borderSoft}`,
                  borderRadius: 12,
                  padding: 6,
                }}
              >
                {logs.map((l) => (
                  <div
                    key={l.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 12px",
                      borderBottom: `1px solid ${T.borderSoft}`,
                      fontSize: 12,
                    }}
                  >
                    <span style={{ color: T.text }}>{l.action}</span>
                    <span
                      style={{
                        color: T.muted,
                        fontFamily: "JetBrains Mono",
                        fontSize: 11,
                      }}
                    >
                      +{l.xp}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
