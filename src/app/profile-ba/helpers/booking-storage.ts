/** Две точки не должны восстанавливать одну выбранную дату и dayId. Старый ключ сохраняется для выезда/онлайна. */
export function bookingSelectionKey(
  profileId: string, serviceId: string, pointId?: string | null, serviceIds?: readonly string[],
): string {
  const base = `choose-date-selection:${profileId}:${serviceId}`;
  const scoped = pointId ? `${base}:point:${pointId}` : base;
  return serviceIds && serviceIds.length > 1 ? `${scoped}:services:${serviceIds.join(',')}` : scoped;
}
