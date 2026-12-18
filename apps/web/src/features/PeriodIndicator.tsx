import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { CalendarRange } from "lucide-react";
import { formatLocalDate } from "../domain/coursework";
import { useAcademicPeriod } from "./academic-period";

/**
 * 5.0.6.5 top-bar marking period (docs/5.0.6/QUALITY-OF-LIFE-5.0.6.5.md §3). It reads the same resolved calendar as the
 * dashboard's Marking Period card (AcademicPeriodContext), so the two can never disagree. Dates come only from the
 * periods the student saved in Settings › Academic Calendar; when there are none it says so and links there.
 */
const plural = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");

export function PeriodIndicator() {
  const { resolved } = useAcademicPeriod();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => { if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const { current, next } = resolved;
  const short = (date: string) => formatLocalDate(date, "short").replace(/^\w+, /, "").replace(/, \d{4}$/, "");
  const label = current ? current.name : !resolved.configured ? "Marking periods" : next ? "Between periods" : "No current period";
  const range = current ? short(current.startsOn) + " – " + short(current.endsOn) : next ? "Next " + short(next.startsOn) : resolved.configured ? "" : "Not set up";
  return <div className="period-indicator" ref={box}>
    <button type="button" className="period-chip" aria-expanded={open} aria-haspopup="dialog" aria-label={"Marking period: " + label + (range ? ", " + range : "")} onClick={() => setOpen(value => !value)}>
      <CalendarRange size={13} aria-hidden="true"/><span><b>{label}</b>{range && <small>{range}</small>}</span>
    </button>
    {open && <div className="period-pop" role="dialog" aria-label="Marking period details">
      {!resolved.configured ? <p>NORTHSTAR does not know your school's marking periods yet, so it never guesses them. Add them once and every page uses them.</p>
        : current ? <><b>{current.name}</b><p>{formatLocalDate(current.startsOn)} – {formatLocalDate(current.endsOn)}</p><p><b>{plural(resolved.daysRemaining ?? 0, "day")}</b> left, including today · {Math.round((resolved.progress ?? 0) * 100)}% through</p></>
        : <p>{next ? "Between marking periods." : "All saved marking periods have ended. Add the new school year's periods."}</p>}
      {next && <p>Next: <b>{next.name}</b> starts {formatLocalDate(next.startsOn)}{resolved.daysUntilNext !== null ? " · in " + plural(resolved.daysUntilNext, "day") : ""}</p>}
      <NavLink className="text-link" to="/settings#academic-calendar" onClick={() => setOpen(false)}>{resolved.configured ? "Edit marking periods" : "Set up marking periods"}</NavLink>
    </div>}
  </div>;
}
