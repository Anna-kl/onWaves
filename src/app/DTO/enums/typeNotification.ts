export enum TypeNotification {
  NEW_RECORD,
  CANCEL_RECORD,
  NEW_MESSAGE,
  CONFIRM_RECORD,
  /** Мастер перенёс запись, либо подтвердил просьбу клиента. Код 4. */
  RESCHEDULE_RECORD,
  REVIEW_AVAILABLE,
  REVIEW_REWARDED,
  REVIEW_ATTENDANCE_REQUESTED,
  /**
   * Клиент просит перенос, мастер должен подтвердить. Код 8.
   * Контракт: docs/backend/client-reschedule-request-2026-11-23.md
   */
  RESCHEDULE_REQUEST,
  /** Мастер не подтвердил перенос, либо срок просьбы вышел. Код 9. */
  RESCHEDULE_REJECTED,
  /** Клиент снял просьбу о переносе, визит не отменял. Код 10. */
  RESCHEDULE_WITHDRAWN
}
