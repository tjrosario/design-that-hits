"use client";

import { useState } from "react";
import { StoryCardView, type VersionView } from "@/components/studio/StoryCardView";

/** One design a day can post: the card's own props, plus which version was planned. */
export interface CalendarOption {
  /** The listing slug, which is what tells two designs apart when their names match. */
  id: string;
  title: string;
  reason: string;
  music: string[];
  versions: VersionView[];
  version: number;
  /** Set when this design is already another day's post, naming that day. */
  also?: string;
}

export interface CalendarDayView {
  date: string;
  label: string;
  weekday: number;
  holiday: string | null;
  today: boolean;
  /** The day's post first, then what it could post instead. */
  options: CalendarOption[];
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * The month as a grid of days, with the chosen day's post beside it.
 *
 * Every day draws on the same pool the cards below do, so whatever a day offers can be
 * saved and posted now: the plan is which design goes out when, not a promise about a
 * catalog that has not synced yet.
 */
export function PostingCalendar({ days, opensOn }: { days: CalendarDayView[]; opensOn: number }) {
  const [at, setAt] = useState(opensOn);
  // Reset with the day, so stepping to another design does not carry across days.
  const [option, setOption] = useState(0);
  const day = days[at];
  const shown = day.options[Math.min(option, day.options.length - 1)];

  const pickDay = (i: number) => {
    setAt(i);
    setOption(0);
  };

  return (
    <section
      className="mb-10 rounded-2xl p-5"
      style={{ background: "var(--surface)", border: "1px solid var(--border-soft)" }}
      aria-label="Posting calendar"
    >
      <div className="flex flex-col gap-6 md:flex-row">
        <div className="md:w-80 md:shrink-0">
          <p
            className="inline-flex rounded-full px-3 py-1 text-[0.65rem] font-bold uppercase tracking-[0.18em]"
            style={{ background: "var(--gradient-brand)", color: "var(--brand-ink)" }}
          >
            Post today · {days.find((d) => d.today)?.label ?? days[0].label}
          </p>

          <div className="mt-4 grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((name) => (
              <span
                key={name}
                className="pb-1 text-[0.6rem] font-bold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
              >
                {name}
              </span>
            ))}
            {/* Blank cells line the first day up under its weekday. */}
            {Array.from({ length: days[0].weekday }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {days.map((d, i) => (
              <button
                key={d.date}
                type="button"
                aria-pressed={i === at}
                aria-current={d.today ? "date" : undefined}
                aria-label={`${d.label}${d.holiday ? `, ${d.holiday}` : ""}`}
                onClick={() => pickDay(i)}
                className="mx-auto flex aspect-square w-full max-w-11 cursor-pointer items-center justify-center rounded-full text-sm font-medium"
                style={{
                  background: i === at ? "var(--gradient-brand)" : "transparent",
                  color: i === at ? "var(--brand-ink)" : "var(--text)",
                  border: d.today ? "2px solid var(--brand)" : "1px solid var(--border-soft)",
                  textDecoration: d.holiday ? "underline" : undefined,
                  textUnderlineOffset: "3px",
                }}
              >
                {d.date.slice(8).replace(/^0/, "")}
              </button>
            ))}
          </div>

          <p className="mt-3 text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Today is outlined. Underlined days are planned around a holiday the shop has
            designs for; one it has nothing for steps aside, so an underline always means
            the day is posting for that holiday.
          </p>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            {day.label}
            {day.holiday && (
              <span style={{ color: "var(--text-muted)" }}> · {day.holiday}</span>
            )}
          </p>

          {day.options.length > 1 && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setOption((o) => (o + 1) % day.options.length)}
                className="btn-outline min-h-11 cursor-pointer text-xs uppercase tracking-wider"
              >
                Show another design
              </button>
              {shown.also && (
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Also {shown.also}&rsquo;s post
                </span>
              )}
            </div>
          )}

          {/* Keyed by what it shows, so the card opens on the planned version each time. */}
          <div className="mt-4">
            <StoryCardView
              key={`${day.date}-${shown.id}-${shown.version}`}
              title={shown.title}
              reason={shown.reason}
              music={shown.music}
              versions={shown.versions}
              initial={shown.version}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
