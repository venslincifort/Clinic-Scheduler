import { useEffect, useRef, useState, type FormEvent } from "react";
import { DateTime } from "luxon";
import { api, ApiError } from "../api/http";
import { errorMessage, type Patient, type VisitType } from "../scheduling";
import Modal from "./Modal";
import SlotPicker from "./SlotPicker";

interface Props {
  timezone: string;
  initialDate?: string;
  onClose: () => void;
  onBooked: (date: string) => void;
}

const dobLabel = (iso: string) => DateTime.fromISO(iso, { zone: "utc" }).toFormat("LLL d, yyyy");

export default function BookingDialog({ timezone, initialDate, onClose, onBooked }: Props) {
  const today = DateTime.now().setZone(timezone).toISODate() ?? "";

  // Patient
  const [patient, setPatient] = useState<Patient | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Patient[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [dob, setDob] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [creating, setCreating] = useState(false);
  const [patientError, setPatientError] = useState<string | null>(null);

  // Visit
  const [visitTypes, setVisitTypes] = useState<VisitType[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [visitTypeId, setVisitTypeId] = useState("");
  const [date, setDate] = useState(initialDate ?? today);
  const [slot, setSlot] = useState<string | null>(null);
  const [slotsRefresh, setSlotsRefresh] = useState(0);
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // One idempotency key per selection, so a double-click can't book twice.
  const keyRef = useRef(crypto.randomUUID());
  useEffect(() => {
    keyRef.current = crypto.randomUUID();
  }, [patient?.id, visitTypeId, slot]);

  useEffect(() => {
    let cancelled = false;
    api<VisitType[]>("/visit-types")
      .then((res) => {
        if (!cancelled) setVisitTypes(res);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Search as the provider types (an empty search lists the first patients).
  useEffect(() => {
    if (patient || adding) return;
    let cancelled = false;
    setSearching(true);
    setSearchError(null);

    const timer = setTimeout(() => {
      api<Patient[]>(`/patients?search=${encodeURIComponent(query.trim())}`)
        .then((res) => {
          if (!cancelled) setResults(res);
        })
        .catch((err) => {
          if (!cancelled) setSearchError(errorMessage(err));
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, patient, adding]);

  async function handleCreatePatient() {
    if (creating) return;
    if (!first.trim() || !last.trim() || !dob) {
      setPatientError("First name, last name, and date of birth are required.");
      return;
    }

    setCreating(true);
    setPatientError(null);
    try {
      const created = await api<Patient>("/patients", {
        method: "POST",
        body: {
          firstName: first.trim(),
          lastName: last.trim(),
          dateOfBirth: dob,
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
        },
      });
      setPatient(created);
      setAdding(false);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) setPatientError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!patient || !visitTypeId || !slot || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      await api("/appointments", {
        method: "POST",
        headers: { "Idempotency-Key": keyRef.current },
        body: { patientId: patient.id, visitTypeId, startsAt: slot, notes: notes.trim() || undefined },
      });
      onBooked(date);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      setError(errorMessage(err));
      if (err instanceof ApiError && err.code === "slot_taken") {
        setSlot(null);
        setSlotsRefresh((k) => k + 1); // show the fresh list of open times
      }
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = Boolean(patient && visitTypeId && slot) && !submitting;

  return (
    <Modal title="New appointment" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate>
        <fieldset className="group">
          <legend>Patient</legend>

          {patient ? (
            <div className="chip">
              <span>
                {patient.lastName}, {patient.firstName} · {dobLabel(patient.dateOfBirth)}
              </span>
              <button type="button" className="btn btn--quiet btn--auto" onClick={() => setPatient(null)}>
                Change
              </button>
            </div>
          ) : adding ? (
            <div className="stack">
              <div className="field">
                <label htmlFor="np-first">First name</label>
                <input id="np-first" value={first} onChange={(e) => setFirst(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="np-last">Last name</label>
                <input id="np-last" value={last} onChange={(e) => setLast(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="np-dob">Date of birth</label>
                <input id="np-dob" type="date" max={today} value={dob} onChange={(e) => setDob(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="np-email">Email (optional)</label>
                <input id="np-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="np-phone">Phone (optional)</label>
                <input id="np-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              {patientError && <p role="alert" className="alert">{patientError}</p>}
              <div className="row">
                <button type="button" className="btn btn--auto" disabled={creating} onClick={handleCreatePatient}>
                  {creating ? "Saving…" : "Save patient"}
                </button>
                <button type="button" className="btn btn--quiet btn--auto" onClick={() => setAdding(false)}>
                  Back to search
                </button>
              </div>
            </div>
          ) : (
            <div className="stack">
              <div className="field">
                <label htmlFor="patient-search">Search by name</label>
                <input
                  id="patient-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoComplete="off"
                />
              </div>
              {searchError && <p role="alert" className="alert">{searchError}</p>}
              <ul className="picklist">
                {results.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="pick" onClick={() => setPatient(p)}>
                      {p.lastName}, {p.firstName} <span className="muted">· {dobLabel(p.dateOfBirth)}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {!searching && !searchError && results.length === 0 && (
                <p className="muted">No patients found.</p>
              )}
              <button type="button" className="btn btn--quiet btn--auto" onClick={() => setAdding(true)}>
                Add a new patient
              </button>
            </div>
          )}
        </fieldset>

        <div className="field">
          <label htmlFor="visit-type">Visit type</label>
          <select
            id="visit-type"
            value={visitTypeId}
            onChange={(e) => {
              setVisitTypeId(e.target.value);
              setSlot(null);
            }}
          >
            <option value="">Choose a visit type</option>
            {visitTypes.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.durationMinutes} min)
              </option>
            ))}
          </select>
          {loadError && <p role="alert" className="field__error">{loadError}</p>}
        </div>

        <div className="field">
          <label htmlFor="visit-date">Date</label>
          <input
            id="visit-date"
            type="date"
            min={today}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setSlot(null);
            }}
          />
        </div>

        <fieldset className="group">
          <legend>Time</legend>
          {visitTypeId && date ? (
            <SlotPicker
              date={date}
              visitTypeId={visitTypeId}
              selected={slot}
              onSelect={setSlot}
              refreshKey={slotsRefresh}
            />
          ) : (
            <p className="muted">Choose a visit type and a date to see open times.</p>
          )}
        </fieldset>

        <div className="field">
          <label htmlFor="visit-notes">Notes (optional)</label>
          <textarea id="visit-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {error && <p role="alert" className="alert">{error}</p>}

        <div className="row row--end">
          <button type="submit" className="btn btn--auto" disabled={!canSubmit} aria-busy={submitting}>
            {submitting ? "Booking…" : "Book appointment"}
          </button>
        </div>
      </form>
    </Modal>
  );
}