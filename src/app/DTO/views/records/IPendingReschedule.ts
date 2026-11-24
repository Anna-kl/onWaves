/** Живая просьба перенести визит. Числа статуса совпадают с RescheduleRequestStatus на сервере. */
export interface IRescheduleSlot {
  dayId: string;
  date: string;
  start: string;
}

export interface IPendingReschedule {
  requestId: string;
  status: number;
  expiresAt: string;
  previous: IRescheduleSlot;
  proposed: IRescheduleSlot;
}
