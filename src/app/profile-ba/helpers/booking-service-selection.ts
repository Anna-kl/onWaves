import { forkJoin, map, Observable } from 'rxjs';
import { subGroup } from '../../DTO/views/services/IViewSubGroups';
import { GroupService } from '../../../services/groupservice';
import { applyHourlyDuration, isHourly } from '../../../helpers/common/hourly';

export function bookingServiceIds(firstId: string | null, raw: string | null): string[] {
  if (!firstId) return [];
  const ids = raw?.split(',').filter(Boolean) ?? [];
  return ids.includes(firstId) ? [...new Set([firstId, ...ids])] : [firstId];
}

export function bookingHours(raw: string | null): Map<string, number> {
  const durations = new Map<string, number>();
  for (const entry of raw?.split(',') ?? []) {
    const [id, value] = entry.split(':');
    const minutes = Number(value);
    if (id && minutes >= 60 && minutes <= 1440 && minutes % 60 === 0) {
      durations.set(id, minutes);
    }
  }
  return durations;
}

export function loadBookingServices(
  catalog: GroupService, profileId: string, ids: string[], hours: Map<string, number>, legacyDuration?: number | null,
): Observable<subGroup[]> {
  return forkJoin(ids.map(id => catalog.getServiceById(profileId, id))).pipe(
    map(rows => rows.map(row => {
      if (!isHourly(row)) return row;
      const service = { ...row, price: { ...row.price } };
      applyHourlyDuration(service, hours.get(row.id!) ?? (ids.length === 1 ? legacyDuration : undefined));
      return service;
    })),
  );
}
