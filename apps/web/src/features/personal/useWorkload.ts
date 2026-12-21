import { useMemo } from "react";
import { useAcademic } from "../academic-context";
import { useAcademicPeriod } from "../academic-period";
import { usePlanner, useSchedule } from "./PersonalProvider";
import { forecast, type Forecast } from "../../domain/workload-forecast";
import { addDays } from "../../domain/marking-periods";
import { resolveDay } from "../../domain/school-schedule";
import { dateKeyOf, localTimeZone } from "../../domain/timezone";

/**
 * 5.0.7 workload forecast, one source for the Planner section and the dashboard card (§7, §13). Inputs: the shared
 * coursework classification, your effort estimates, exams on your calendar and tests in your school schedule. A count
 * weighted by your own estimates: not a prediction, and not AI.
 */
export function useWorkload(): Forecast & { today: string; periodEnd: string | null } {
  const { view } = useAcademic();
  const period = useAcademicPeriod();
  const { document: planner } = usePlanner();
  const { document: schedule } = useSchedule();
  const today = period.resolved.today;
  const periodEnd = period.resolved.current?.endsOn ?? null;
  return useMemo(() => {
    const zone = localTimeZone();
    const exams: { date: string; title: string; courseId?: string }[] = (view.events ?? []).filter(event => event.activity === "exam")
      .map(event => ({ date: event.allDay && event.startDate ? event.startDate : dateKeyOf(Date.parse(event.startsAt), zone), title: event.title, courseId: event.courseId }));
    const last = periodEnd && periodEnd > addDays(today, 13) ? periodEnd : addDays(today, 13);
    if (schedule.rotation) for (let date = today, guard = 0; date <= last && guard < 120; date = addDays(date, 1), guard++) {
      for (const test of resolveDay(schedule, date).periods.filter(p => p.kind === "test")) exams.push({ date, title: test.name || "Test", courseId: test.courseId });
    }
    return { ...forecast(period.coursework, exams, planner.effort, today, periodEnd), today, periodEnd };
  }, [view.events, period.coursework, planner.effort, schedule, today, periodEnd]);
}
