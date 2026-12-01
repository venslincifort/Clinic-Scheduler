import { ApiError } from "./api/http";

export type AppointmentStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

export interface Appointment {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  notes: string | null;
  patient: { id: string; firstName: string; lastName: string };
  visitType: { id: string; name: string; durationMinutes: number };
}

export interface AppointmentsResponse {
  timezone: string;
  appointments: Appointment[];
}

export interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  email: string | null;
  phone: string | null;
}

export interface VisitType {
  id: string;
  name: string;
  durationMinutes: number;
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  SCHEDULED: "Scheduled",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "No-show",
};

// Used until the server tells us the provider's time zone.
export const FALLBACK_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

// Turns the backend's error codes into messages a person can act on.
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case "slot_taken":
        return "That time was just taken. Pick another time.";
      case "not_available":
        return "That time is outside the provider's working hours.";
      case "slot_in_past":
        return "That time has already passed.";
      case "patient_not_found":
        return "That patient could not be found.";
      case "visit_type_not_found":
        return "That visit type could not be found.";
      case "appointment_cancelled":
        return "This appointment was already cancelled.";
      case "cannot_reschedule":
        return "Only scheduled appointments can be rescheduled.";
      case "cannot_cancel":
        return "Only scheduled appointments can be cancelled.";
      case "not_found":
        return "That appointment no longer exists.";
      case "bad_request":
      case "invalid_date_of_birth":
        return "Check the details you entered and try again.";
    }
  }
  return "Something went wrong. Try again.";
}