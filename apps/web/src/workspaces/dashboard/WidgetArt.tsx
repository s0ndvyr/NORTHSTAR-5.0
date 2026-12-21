import type { ReactNode } from "react";

/**
 * 5.0.6.5 card-library artwork (docs/5.0.6/QUALITY-OF-LIFE-5.0.6.5.md §4): one small drawing per card, built from a few
 * shared shapes, so every card is recognisable at a glance without an image library. Colours are classes (a: accent,
 * b/c: chart colours, m: muted line, s: surface, d: danger, w: warning, g: success) defined from tokens.css roles, so the
 * drawings follow every Theme World. 120 × 72 view box; decorative-but-labelled (role="img" with the card's name).
 */
type Shape = ReactNode;
const R = (x: number, y: number, w: number, h: number, c = "m", r = 2): Shape => <rect key={`${x},${y},${w},${h},${c}`} x={x} y={y} width={w} height={h} rx={r} className={c}/>;
const C = (x: number, y: number, r: number, c = "a"): Shape => <circle key={`c${x},${y},${r},${c}`} cx={x} cy={y} r={r} className={c}/>;
const P = (d: string, c = "k"): Shape => <path key={d} d={d} className={c}/>;
/** A list row: marker, then a line. */
const row = (y: number, mark = "a", w = 64, x = 14): Shape[] => [C(x, y + 3, 3.5, mark), R(x + 9, y, w, 6)];
const rows = (marks: string[], y = 14, gap = 15, w = 64): Shape[] => marks.flatMap((mark, i) => row(y + i * gap, mark, w - i * 6));
const ring = (pct: number, x = 60, y = 36, r = 22, c = "ka"): Shape[] => [<circle key="rt" cx={x} cy={y} r={r} className="kt"/>, <circle key="rv" cx={x} cy={y} r={r} className={c} strokeDasharray={`${(pct * 2 * Math.PI * r).toFixed(1)} 999`} transform={`rotate(-90 ${x} ${y})`}/>];
const bars = (hs: number[], c = "b", x0 = 18, w = 10, gap = 14): Shape[] => hs.map((h, i) => R(x0 + i * gap, 60 - h, w, h, i === hs.length - 2 ? "a" : c, 2));

const ART: Record<string, () => Shape[]> = {
  "course-overview": () => [R(12, 10, 44, 24, "s", 5), R(64, 10, 44, 24, "s", 5), R(12, 40, 44, 24, "s", 5), R(64, 40, 44, 24, "s", 5), R(18, 16, 10, 4, "a"), R(70, 16, 10, 4, "b"), R(18, 46, 10, 4, "c"), R(70, 46, 10, 4, "g")],
  "course-progress": () => [0, 1, 2].flatMap(i => [R(14, 14 + i * 18, 92, 7, "s", 4), R(14, 14 + i * 18, [70, 46, 82][i], 7, ["a", "b", "c"][i], 4)]),
  "course-info": () => [R(14, 12, 30, 40, "a", 4), R(18, 18, 22, 3, "s"), R(52, 14, 54, 6), R(52, 26, 44, 5), R(52, 36, 50, 5), R(52, 46, 30, 5)],
  grades: () => [...bars([22, 34, 28, 44, 38]), R(88, 12, 22, 22, "s", 5), P("M93 28l6-12 6 12M95.5 23h7", "kg")],
  workload: () => [...bars([14, 30, 44, 22, 36, 10], "b", 14, 11, 16), R(10, 62, 100, 2)],
  "coursework-status": () => [R(10, 18, 30, 36, "s", 5), R(45, 18, 30, 36, "s", 5), R(80, 18, 30, 36, "s", 5), R(10, 18, 30, 4, "g", 2), R(45, 18, 30, 4, "d", 2), R(80, 18, 30, 4, "w", 2), R(16, 30, 12, 10, "m"), R(51, 30, 12, 10, "m"), R(86, 30, 12, 10, "m")],
  "missing-work": () => [...rows(["d", "d", "w"], 18, 16, 62), P("M90 14l14 24H76z", "d"), R(89, 22, 2, 8, "s", 1), C(90, 33, 1.5, "s")],
  "marking-period": () => [R(10, 30, 23, 10, "g", 3), R(36, 30, 23, 10, "a", 3), R(62, 30, 23, 10, "s", 3), R(88, 30, 23, 10, "s", 3), P("M52 22v26", "ka"), C(52, 20, 4, "a"), R(36, 50, 40, 4)],
  schedule: () => [P("M24 10v54", "kt"), ...[14, 32, 50].flatMap((y, i) => [C(24, y + 3, 4, ["a", "b", "c"][i]), R(34, y, 58 - i * 8, 6), R(34, y + 9, 30, 4)])],
  week: () => Array.from({ length: 7 }, (_, i) => [R(9 + i * 15, 14, 12, 46, i === 2 ? "s" : "kt0", 4), C(15 + i * 15, 24 + (i % 3) * 10, 2.5, i === 2 ? "a" : "b")]).flat(),
  month: () => Array.from({ length: 28 }, (_, i) => R(14 + (i % 7) * 13.5, 10 + Math.floor(i / 7) * 14, 10, 10, i === 16 ? "a" : i % 5 === 0 ? "b" : "s", 2)),
  deadlines: () => [...[12, 30, 48].flatMap((y, i) => [P(`M16 ${y}v12M16 ${y}h8l-2 3 2 3h-8`, ["kd", "kw", "ka"][i]), R(32, y + 2, 64 - i * 10, 6)])],
  priorities: () => [12, 30, 48].flatMap((y, i) => [R(12, y, 4, 14, ["d", "w", "a"][i], 2), R(22, y + 1, 12, 12, "s", 3), R(40, y + 4, 62 - i * 12, 6)]),
  "upcoming-work": () => [...rows(["a", "b", "c"], 14, 17, 56), P("M96 26l10 10-10 10", "ka"), R(84, 35, 20, 2, "a")],
  checklist: () => [12, 30, 48].flatMap((y, i) => [R(14, y, 12, 12, i === 0 ? "g" : "kt0", 3), R(34, y + 3, 64 - i * 10, 6), ...(i === 0 ? [P(`M17 ${y + 6}l3 3 5-6`, "ks")] : [])]),
  "study-queue": () => [R(30, 26, 64, 36, "s", 6), R(24, 18, 64, 36, "kt0", 6), R(18, 10, 64, 36, "b", 6), R(26, 20, 36, 5, "s"), R(26, 30, 24, 4, "s")],
  "progress-chart": () => [R(12, 62, 96, 2), P("M14 54l20-12 18 6 20-20 18 4 16-16", "ka"), C(106, 16, 3, "a")],
  "deadline-chart": () => [...bars([18, 30, 12, 40, 24, 8], "c", 14, 11, 16), R(10, 62, 100, 2)],
  "status-ring": () => [...ring(0.68), C(60, 36, 12, "s")],
  note: () => [P("M22 8h60l16 16v42H22z", "s"), P("M82 8v16h16", "kt"), R(30, 30, 52, 4), R(30, 40, 58, 4), R(30, 50, 40, 4)],
  message: () => [P("M14 12h92v38H44l-14 12V50H14z", "s"), R(24, 22, 60, 5, "a"), R(24, 34, 44, 5)],
  "custom-list": () => [14, 28, 42, 56].flatMap((y, i) => [C(18, y + 2, 2.5, "a"), R(26, y, 70 - i * 8, 5)]),
  resources: () => [P("M14 18h30l6 6h56v36H14z", "s"), P("M14 28h92", "kt"), R(24, 36, 40, 5), R(24, 46, 56, 5)],
  reminders: () => [P("M30 46V32a12 12 0 0 1 24 0v14l4 5H26z", "w"), C(42, 56, 3, "w"), R(66, 24, 40, 5), R(66, 36, 32, 5), R(66, 48, 36, 5)],
  "quick-links": () => [R(12, 14, 44, 16, "s", 8), R(64, 14, 44, 16, "s", 8), R(12, 40, 44, 16, "s", 8), R(64, 40, 44, 16, "a", 8), P("M34 22h0M86 22h0", "ka")],
  countdown: () => [R(18, 14, 36, 44, "s", 6), R(66, 14, 36, 44, "s", 6), R(26, 24, 20, 24, "a", 3), R(74, 24, 20, 24, "b", 3), R(18, 35, 84, 2, "kt0")],
  milestones: () => [P("M12 52C40 52 40 20 70 20s30 10 38 10", "kt"), ...[[20, 51], [60, 24], [104, 30]].map(([x, y], i) => <rect key={"m" + i} x={x - 5} y={y - 5} width={10} height={10} transform={`rotate(45 ${x} ${y})`} className={i === 0 ? "g" : i === 1 ? "a" : "s"}/>)],
  today: () => [R(28, 10, 64, 52, "s", 8), R(28, 10, 64, 14, "a", 8), R(28, 18, 64, 6, "a", 0), R(44, 32, 32, 20, "kt0", 3), C(97, 12, 7, "w")],
  "custom-metric": () => [R(16, 16, 46, 30, "a", 4), R(16, 52, 30, 5), P("M78 44l12-14 12 14M90 30v26", "kg")],
  services: () => [14, 32, 50].flatMap((y, i) => [R(14, y, 92, 12, "s", 4), C(24, y + 6, 3, i === 1 ? "w" : "g"), R(32, y + 4, 40 - i * 6, 4)]),
  "exam-prep": () => [R(30, 8, 50, 58, "s", 4), R(38, 18, 34, 4), R(38, 28, 26, 4), R(38, 38, 30, 4), C(84, 50, 12, "g"), P("M78 50l4 4 8-8", "ks")],
  device: () => [R(26, 22, 62, 30, "kt0", 6), R(88, 31, 5, 12, "m", 2), R(30, 26, 38, 22, "g", 3), P("M48 30l-6 9h7l-4 7", "ks")],
  // 5.0.7 school schedule, planner and academic intelligence
  "class-now": () => [R(12, 12, 96, 48, "s", 8), R(20, 20, 44, 6, "a"), R(20, 31, 30, 4), R(20, 44, 80, 5, "s", 3), R(20, 44, 52, 5, "a", 3), R(78, 18, 24, 9, "b", 4)],
  "class-next": () => [R(14, 16, 92, 40, "s", 8), P("M24 36h26M44 30l6 6-6 6", "ka"), R(60, 26, 38, 6, "b"), R(60, 38, 26, 4)],
  "school-today": () => [0, 1, 2, 3].flatMap(i => [R(14, 10 + i * 14, 18, 8, i === 1 ? "a" : "s", 3), R(38, 11 + i * 14, [56, 42, 50, 36][i], 6, i === 1 ? "b" : "m")]),
  timetable: () => Array.from({ length: 5 }, (_, d) => [R(10 + d * 21, 10, 17, 8, d === 0 ? "a" : "b", 3), ...[0, 1, 2].map(k => R(10 + d * 21, 22 + k * 13, 17, 9, (d + k) % 3 === 0 ? "s" : "kt0", 2))]).flat(),
  "ab-day": () => [R(16, 14, 40, 44, "a", 8), P("M28 48l8-24 8 24M31 40h10", "ks"), R(64, 22, 40, 6), R(64, 34, 28, 5), R(64, 44, 34, 5)],
  "school-countdown": () => [C(60, 38, 24, "s"), P("M60 38V22M60 38l10 8", "ka"), R(52, 8, 16, 5, "a", 2), C(60, 38, 3, "a")],
  "school-progress": () => [...ring(0.62, 60, 36, 22, "kg"), R(52, 33, 16, 6, "a", 3)],
  "daily-plan": () => [R(12, 10, 46, 52, "s", 6), ...[0, 1, 2].map(i => R(18, 18 + i * 13, 34, 6, i === 0 ? "a" : "m")), ...row(16, "g", 36, 66), ...row(32, "w", 30, 66), ...row(48, "b", 34, 66)],
  "planner-tasks": () => [0, 1, 2].flatMap(i => [R(16, 14 + i * 16, 10, 10, i === 0 ? "a" : "s", 3), R(32, 16 + i * 16, [60, 48, 54][i], 6)]).concat([P("M18 19l3 3 5-6", "ks")]),
  "focus-today": () => [C(46, 36, 22, "s"), P("M46 36V20", "ka"), C(46, 36, 3, "a"), R(78, 26, 28, 8, "a", 4), R(78, 40, 20, 5)],
  "workload-forecast": () => Array.from({ length: 14 }, (_, i) => R(10 + (i % 7) * 14.5, 14 + Math.floor(i / 7) * 22, 11, 16, [ "s", "b", "a", "w", "s", "b", "d"][(i * 3) % 7], 3)),
  "grade-goals": () => [R(14, 46, 14, 14, "b"), R(34, 34, 14, 26, "b"), R(54, 26, 14, 34, "a"), R(74, 40, 14, 20, "b"), P("M10 22h100", "kw"), R(92, 14, 18, 8, "w", 3)],
};

export const hasArt = (type: string) => type in ART;

export function WidgetArt({ type, name }: { type: string; name: string }) {
  const draw = ART[type];
  return <svg className="dash-art" viewBox="0 0 120 72" role="img" aria-label={name + " card illustration"} focusable="false">{draw ? draw() : rows(["a", "b", "c"])}</svg>;
}
