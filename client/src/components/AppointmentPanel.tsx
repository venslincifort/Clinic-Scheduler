import { useState } from "react";
import { DateTime } from "luxon";
import { api, ApiError } from "../api/http";
import { STATUS_LABEL, errorMessage, type Appointment, type AppointmentStatus } from "../scheduling";
import Modal from "./Modal";
import SlotPicker from "./SlotPicker";

interface Props {
  appointment: Appointment;
  timezone: string;
  onClose: () => void;
  onChanged: () => void;
}

type Mode = "view" | "reschedule" | "confirm-cancel";

export default function AppointmentPanel({ appointment, timezone, onClose, onChanged }: Props) {
  const start = DateTime.fromISO(appointment.startsAt, { zone: timezone });
  const end = DateTime.fromISO(appointment.endsAt, { zone: timezone });
  const today = DateTime.now().setZone(timezone).toISODate() ?? "";
  const name = `${appointment.patient.firstName} ${appointment.patient.lastName}`;
  const when = `${start.toFormat("cccc, LLL d, yyyy")} · ${start.toFormat("h:mm a")} – ${end.toFormat("h:mm a")}`;
  const url = `/appointments/${appointment.id}`;

  const [mode, setMode] = useState<Mode>("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState(start.toISODate() ?? today);
  const [slot, setSlot] = useState<string | null>(null);
  const [slotsRefresh, setSlotsRefresh] = useState(0);

  // Runs one change, then tells the calendar to reload. Shows an error if it fails.
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(errorMessage(err));
      if (err instanceof ApiError && err.code === "slot_taken") {
        setSlot(null);
        setSlotsRefresh((k) => k + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  const setStatus = (status: AppointmentStatus) =>
    run(() => api(url, { method: "PATCH", body: { status } }));

  const cancel = () => run(() => api(url, { method: "DELETE" }));

  function reschedule() {
    if (!slot) return;
    void run(() => api(url, { method: "PATCH", body: { startsAt: slot } }));
  }

  return (
    <Modal title={name} onClose={onClose}>
      {mode === "view" && (
        <>
          <dl className="details">
            <dt>When</dt>
            <dd>{when}</dd>
            <dt>Visit</dt>
            <dd>
              {appointment.visitType.name} ({appointment.visitType.durationMinutes} min)
            </dd>
            <dt>Status</dt>
            <dd>{STATUS_LABEL[appointment.status]}</dd>
            {appointment.notes && (
              <>
                <dt>Notes</dt>
                <dd>{appointment.notes}</dd>
              </>
            )}
          </dl>

          {error && <p role="alert" className="alert">{error}</p>}

          {appointment.status === "SCHEDULED" ? (
            <div className="row">
              <button type="button" className="btn btn--auto" onClick={() => setMode("reschedule")}>
                Reschedule
              </button>
              <button type="button" className="btn btn--quiet btn--auto" disabled={busy} onClick={() => setStatus("COMPLETED")}>
                Mark completed
              </button>
              <button type="button" className="btn btn--quiet btn--auto" disabled={busy} onClick={() => setStatus("NO_SHOW")}>
                Mark no-show
              </button>
              <button type="button" className="btn btn--quiet btn--auto" onClick={() => setMode("confirm-cancel")}>
                Cancel appointment
              </button>
            </div>
          ) : (
            <div className="row">
              <button type="button" className="btn btn--quiet btn--auto" disabled={busy} onClick={() => setStatus("SCHEDULED")}>
                Set back to scheduled
              </button>
            </div>
          )}
        </>
      )}

      {mode === "confirm-cancel" && (
        <>
          <p>
            Cancel the appointment with {name} on {when}? The time will open up for other bookings.
          </p>
          {error && <p role="alert" className="alert">{error}</p>}
          <div className="row">
            <button type="button" className="btn btn--danger btn--auto" disabled={busy} onClick={cancel}>
              {busy ? "Cancelling…" : "Yes, cancel appointment"}
            </button>
            <button type="button" className="btn btn--quiet btn--auto" disabled={busy} onClick={() => setMode("view")}>
              Keep appointment
            </button>
          </div>
        </>
      )}

      {mode === "reschedule" && (
        <>
          <p className="muted">Currently {when}. Pick a new time.</p>
          <div className="field">
            <label htmlFor="resched-date">New date</label>
            <input
              id="resched-date"
              type="date"
              min={today}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSlot(null);
              }}
            />
          </div>

          {date && (
            <SlotPicker
              date={date}
              visitTypeId={appointment.visitType.id}
              selected={slot}
              onSelect={setSlot}
              refreshKey={slotsRefresh}
            />
          )}

          {error && <p role="alert" className="alert">{error}</p>}
          <div className="row">
            <button type="button" className="btn btn--auto" disabled={!slot || busy} onClick={reschedule}>
              {busy ? "Moving…" : "Move appointment"}
            </button>
            <button type="button" className="btn btn--quiet btn--auto" disabled={busy} onClick={() => setMode("view")}>
              Back
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}