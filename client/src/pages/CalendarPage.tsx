import { useEffect, useMemo, useState } from "react";
import { DateTime } from "luxon";
import { useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/http";
import { useAuth } from "../auth/AuthContext";
import AppointmentPanel from "../components/AppointmentPanel";
import BookingDialog from "../components/BookingDialog";
import {
  FALLBACK_TZ,
  STATUS_LABEL,
  type Appointment,
  type AppointmentsResponse,
} from "../scheduling";
import "../calendar.css";

const iso = (d: DateTime) => d.toISODate() ?? "";

export default function CalendarPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const [weekStart, setWeekStart] = useState(() => iso(DateTime.local().startOf("week"))); // Monday
  const [data, setData] = useState<AppointmentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [booking, setBooking] = useState<{ date?: string } | null>(null);
  const [selected, setSelected] = useState<Appointment | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const to = iso(DateTime.fromISO(weekStart).plus({ days: 6 }));
    api<AppointmentsResponse>(`/appointments?from=${weekStart}&to=${to}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        // The helper already redirects to login on a 401.
        if (!cancelled && !(err instanceof ApiError && err.status === 401)) {
          setError("Couldn't load appointments. Try again.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [weekStart, reloadKey]);

  // Show times in the provider's time zone, not the browser's.
  const tz = data?.timezone ?? FALLBACK_TZ;

  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of data?.appointments ?? []) {
      const key = iso(DateTime.fromISO(a.startsAt, { zone: tz }));
      map.set(key, [...(map.get(key) ?? []), a]);
    }
    return map;
  }, [data, tz]);

  const days = Array.from({ length: 7 }, (_, i) => DateTime.fromISO(weekStart).plus({ days: i }));
  const today = iso(DateTime.now().setZone(tz));
  const weekLabel = `${days[0].toFormat("LLL d")} – ${days[6].toFormat("LLL d, yyyy")}`;

  const shiftWeek = (weeks: number) =>
    setWeekStart(iso(DateTime.fromISO(weekStart).plus({ weeks })));

  const reload = () => setReloadKey((k) => k + 1);

  function handleBooked(date: string) {
    setBooking(null);
    setWeekStart(iso(DateTime.fromISO(date).startOf("week"))); // jump to the week that was booked
    reload();
  }

  function handleChanged() {
    setSelected(null);
    reload();
  }

  async function handleSignOut() {
    try {
      await signOut();
    } finally {
      navigate("/login", { replace: true });
    }
  }

  return (
    <div className="cal">
      <header className="cal__bar">
        <div>
          <h1>Schedule</h1>
          <p className="cal__sub">
            {user?.name} · {weekLabel}
          </p>
        </div>
        <div className="cal__nav">
          <button type="button" className="btn btn--auto" onClick={() => setBooking({})}>
            New appointment
          </button>
          <button type="button" className="btn btn--quiet btn--auto" onClick={() => shiftWeek(-1)}>
            Previous
          </button>
          <button
            type="button"
            className="btn btn--quiet btn--auto"
            onClick={() => setWeekStart(iso(DateTime.local().startOf("week")))}
          >
            This week
          </button>
          <button type="button" className="btn btn--quiet btn--auto" onClick={() => shiftWeek(1)}>
            Next
          </button>
          <button type="button" className="btn btn--quiet btn--auto" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      {loading && (
        <p role="status" className="cal__sub">
          Loading appointments…
        </p>
      )}

      {error && (
        <p role="alert" className="alert">
          {error}{" "}
          <button type="button" className="btn btn--quiet btn--auto" onClick={reload}>
            Retry
          </button>
        </p>
      )}

      {!error && (
        <div className="cal__week">
          {days.map((day) => {
            const key = iso(day);
            const list = byDay.get(key) ?? [];
            return (
              <section key={key} className={key === today ? "cal__day cal__day--today" : "cal__day"}>
                <div className="cal__dayhead">
                  <h2 className="cal__date">{day.toFormat("ccc, LLL d")}</h2>
                  {key >= today && (
                    <button
                      type="button"
                      className="cal__add"
                      aria-label={`Book an appointment on ${day.toFormat("LLLL d")}`}
                      onClick={() => setBooking({ date: key })}
                    >
                      + Add
                    </button>
                  )}
                </div>

                {!loading && list.length === 0 && <p className="cal__empty">No appointments</p>}

                {list.map((a) => {
                  const start = DateTime.fromISO(a.startsAt, { zone: tz });
                  const end = DateTime.fromISO(a.endsAt, { zone: tz });
                  return (
                    <button key={a.id} type="button" className="appt" onClick={() => setSelected(a)}>
                      <span className="appt__time">
                        {start.toFormat("h:mm a")} – {end.toFormat("h:mm a")}
                      </span>
                      <span>
                        {a.patient.firstName} {a.patient.lastName}
                      </span>
                      <span className="cal__empty">{a.visitType.name}</span>
                      {a.status !== "SCHEDULED" && <span className="appt__tag">{STATUS_LABEL[a.status]}</span>}
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      {booking && (
        <BookingDialog
          timezone={tz}
          initialDate={booking.date}
          onClose={() => setBooking(null)}
          onBooked={handleBooked}
        />
      )}

      {selected && (
        <AppointmentPanel
          appointment={selected}
          timezone={tz}
          onClose={() => setSelected(null)}
          onChanged={handleChanged}
        />
      )}
    </div>
  );
}