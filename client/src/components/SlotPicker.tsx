import { useEffect, useState } from "react";
import { DateTime } from "luxon";
import { api } from "../api/http";
import { errorMessage } from "../scheduling";

interface Slot {
  startsAt: string;
  endsAt: string;
}

interface SlotsResponse {
  timezone: string;
  slots: Slot[];
}

interface Props {
  date: string; // YYYY-MM-DD, read in the provider's time zone by the server
  visitTypeId: string;
  selected: string | null;
  onSelect: (startsAt: string) => void;
  refreshKey?: number; // bump this to refetch, e.g. after "slot taken"
}

export default function SlotPicker({ date, visitTypeId, selected, onSelect, refreshKey = 0 }: Props) {
  const [data, setData] = useState<SlotsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api<SlotsResponse>(`/slots?date=${date}&visitTypeId=${visitTypeId}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [date, visitTypeId, refreshKey, retry]);

  if (loading) return <p role="status" className="muted">Loading open times…</p>;

  if (error) {
    return (
      <p role="alert" className="alert">
        {error}{" "}
        <button type="button" className="btn btn--quiet btn--auto" onClick={() => setRetry((k) => k + 1)}>
          Retry
        </button>
      </p>
    );
  }

  if (!data || data.slots.length === 0) {
    return <p className="muted">No open times on this day.</p>;
  }

  return (
    <div className="slots" role="group" aria-label="Open times">
      {data.slots.map((s) => (
        <button
          key={s.startsAt}
          type="button"
          className={s.startsAt === selected ? "slot slot--on" : "slot"}
          aria-pressed={s.startsAt === selected}
          onClick={() => onSelect(s.startsAt)}
        >
          {DateTime.fromISO(s.startsAt, { zone: data.timezone }).toFormat("h:mm a")}
        </button>
      ))}
    </div>
  );
}