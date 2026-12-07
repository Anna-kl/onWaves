import { RecordStatus } from '../../DTO/enums/recordStatus';
import { CurrencyType } from '../../DTO/enums/currencyType';

export interface JournalPeriod {
  start: string;
  end: string;
}

export interface JournalVisit extends JournalPeriod {
  id: string;
  negotiationRequestId?: string | null;
  client?: string | null;
  avatarUrl?: string | null;
  services: string[];
  status: RecordStatus;
  price: number | null;
  priceFrom: boolean;
  currency: CurrencyType | null;
}

export interface JournalDay {
  date: string;
  dayId: string | null;
  work: JournalPeriod | null;
  break: JournalPeriod | null;
  closed: JournalPeriod[];
  free: JournalPeriod[];
  visits: JournalVisit[];
}

export interface BookingJournalWeek {
  today: string;
  pointId: string | null;
  hasGeneralSchedule: boolean;
  points: { id: string; label: string }[];
  days: JournalDay[];
}
