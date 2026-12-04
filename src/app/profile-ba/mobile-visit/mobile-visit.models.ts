export interface MobileVisitQuote {
  serviceId: string;
  masterId: string;
  masterName: string;
  serviceName: string;
  city?: string;
  duration: number;
  amount: number;
  offsetMinutes: number;
}

export interface MobileVisitAddress {
  city: string;
  street: string;
  house: string;
  apartment: string;
  comment: string;
}

export interface MobileVisitTimeDraft {
  date: string;
  start: string;
  readyBy?: string;
}

export interface MobileVisitTime extends MobileVisitTimeDraft {
  id: string;
  past?: boolean;
  busy?: boolean;
  end?: string;
  neighbors?: { start: string; end: string }[];
}

export interface MobileVisitListItem {
  id: string;
  serviceName: string;
  status: string;
  amount: number;
  updatedAt: string;
}

export interface MobileVisitRequest extends MobileVisitListItem {
  masterId: string;
  masterName: string;
  masterLink?: string;
  clientId: string;
  clientName?: string;
  clientPhone?: string;
  serviceId: string;
  recordId?: string;
  acceptedTimeId?: string;
  revision: number;
  duration: number;
  offsetMinutes: number;
  originalAmount: number;
  priceReason?: string;
  endReason?: string;
  beforeMinutes: number;
  afterMinutes: number;
  location: MobileVisitAddress;
  allowedActions: string[];
  requestedTimes: MobileVisitTime[];
  times: MobileVisitTime[];
  events: { action: string; role: string; at: string; revision: number }[];
}

export interface MobileVisitDraft {
  id: string;
  authQuote?: { amount: number; duration: number; expiresAt: number };
  location: MobileVisitAddress;
  times: MobileVisitTimeDraft[];
}
