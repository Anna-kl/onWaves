import {Injectable} from "@angular/core";
import {environment} from "../enviroments/environment";
import {HttpClient, HttpHeaders} from "@angular/common/http";
import {CookieService} from "ngx-cookie-service";
import {Record} from "../app/DTO/classes/records/record";
import {IResponse} from "../app/DTO/classes/IResponse";
import {BehaviorSubject, Observable, tap} from "rxjs";

import {IViewRecordUser} from "../app/DTO/views/records/IViewRecordUser";

import {ISendRecord} from "../app/DTO/requests/ISendRecord";
import {IViewRecordData} from "../app/DTO/views/records/IViewRecordData";
import { IViewUpdateTime } from "src/app/DTO/views/records/IViewUpdateTime";
import { ICoupon } from "src/app/DTO/classes/promo/IPoupon";
import { ISendPromo } from "src/app/DTO/views/promo/ISendPromo";
import { formatDateTimeForApi } from "src/helpers/dateUtils/dateUtils";
import { MobileVisitDraft } from '../app/profile-ba/mobile-visit/mobile-visit.models';

@Injectable()

export class RecordService {
  private url = environment.Uri + 'records/';
  private readonly mobileVisits = environment.Uri + 'mobile-visit-requests/';

  public recordsUser$ = new BehaviorSubject<IViewRecordUser[]>([]);
  constructor(private http: HttpClient, private cookies: CookieService) {
  }

  updateTime(userId: string, data: IViewUpdateTime){
    return this.http.put<IResponse>(`${this.url}update-time/${userId}`, data, { headers: this.authHeaders() });
  }

  getSale(id: string){
    
  }

  ckeckPin(recordId: string, pin: string): Observable<ISendPromo>{
    return this.http.post<ISendPromo>(`${this.url}check-coupon`, {recordId, pin});
  }
  
  saveRecord(id: string, record: Record, fromMasterCabinet = false){
    const headers = fromMasterCabinet || (record.confirmedPayableAmount != null && record.clientId) ||
      record.useWelcomeCoupon || record.usePromoSeat ||
      record.prizeAwardId || record.reviewRewardCouponIds?.length ? this.authHeaders() : new HttpHeaders();
    return this.http.post<IResponse>(`${this.url}add-user/${id}`, record, {headers});
  }

  private authHeaders(): HttpHeaders {
    const token = this.cookies.get('auth-token-ocpio');
    return token ? new HttpHeaders().set('Authorization', 'Bearer ' + token) : new HttpHeaders();
  }

  getCoupon(id: string){
    return this.http.get<number>(`${this.url}get-coupon/${id}`);
  }

  mobileVisitQuote(serviceId: string): Observable<IResponse> {
    return this.http.get<IResponse>(`${this.mobileVisits}quote/${encodeURIComponent(serviceId)}`, { params: { _: String(Date.now()) } });
  }

  mobileVisitRequests(profileId: string, requestId?: string): Observable<IResponse> {
    return this.http.get<IResponse>(`${this.mobileVisits}${profileId}${requestId ? '/' + requestId : ''}`, {
      headers: this.authHeaders(), params: { _: String(Date.now()) },
    });
  }

  activeMobileVisitRequests(profileId: string): Observable<IResponse> {
    return this.http.get<IResponse>(this.mobileVisits + profileId, {
      headers: this.authHeaders(), params: { activeOnly: 'true' },
    });
  }

  mobileVisitCalendar(profileId: string): Observable<IResponse> {
    return this.http.get<IResponse>(`${this.mobileVisits}${profileId}/calendar`, { headers: this.authHeaders() });
  }

  createMobileVisit(profileId: string, body: MobileVisitDraft & { serviceId: string; quotedAmount: number; duration: number }) {
    return this.http.post<IResponse>(this.mobileVisits + profileId, body, { headers: this.authHeaders() });
  }

  changeMobileVisit(profileId: string, id: string, action: 'accept' | 'counter' | 'decline' | 'withdraw', body: object) {
    return this.http.post<IResponse>(`${this.mobileVisits}${profileId}/${id}/${action}`, body, { headers: this.authHeaders() });
  }

  getRecord(id: string){
    return this.http.get<IViewRecordUser>(`${this.url}get/${id}`);
  }

  confirmRecord(id: string, record: ISendRecord){
    // Смена статуса требует JWT: без токена сервер не принимает «выполнено» и отмену.
    let headers = new HttpHeaders();
    if (this.cookies.check('auth-token-ocpio')) {
      headers = headers.set('Authorization', 'Bearer ' + this.cookies.get('auth-token-ocpio'));
    }
    return this.http.post<IResponse>(`${this.url}confirm-record/${id}`, record, {headers});
  }

  /**
   * Перенос мастером: слот меняется сразу, клиенту уходит уведомление.
   * Просьба клиента ждёт подтверждения мастера — отдельные ручки ниже.
   */
  rescheduleRecord(profileId: string, body: { recordId: string; dayId: string; start: string }) {
    return this.http.post<IResponse>(`${this.url}reschedule/${profileId}`, body, { headers: this.authHeaders() });
  }

  /** Клиент просит другое время. Визит остаётся на месте, пока мастер не подтвердит. */
  createRescheduleRequest(clientProfileId: string, body: { recordId: string; dayId: string; start: string }) {
    return this.http.post<IResponse>(`${this.url}reschedule-requests/${clientProfileId}`, body, { headers: this.authHeaders() });
  }

  confirmRescheduleRequest(masterProfileId: string, requestId: string) {
    return this.http.post<IResponse>(`${this.url}reschedule-requests/${masterProfileId}/confirm`, { requestId }, { headers: this.authHeaders() });
  }

  rejectRescheduleRequest(masterProfileId: string, requestId: string) {
    return this.http.post<IResponse>(`${this.url}reschedule-requests/${masterProfileId}/reject`, { requestId }, { headers: this.authHeaders() });
  }

  cancelRescheduleRequest(clientProfileId: string, requestId: string) {
    return this.http.post<IResponse>(`${this.url}reschedule-requests/${clientProfileId}/cancel`, { requestId }, { headers: this.authHeaders() });
  }

  getUserRecords(id: string, date: string){
    return this.http.get<IViewRecordUser[]>(`${this.url}get-user/${id}`, {
      headers: this.authHeaders(),
      params: { dateTimeStr: date },
    }).pipe(
      tap(data => this.recordsUser$.next(data)));
  }

  getCountRecordsForToday(id: string, date: Date = new Date()){
    const dateStr = formatDateTimeForApi(date);
    return this.http.get<number>(`${this.url}get-count-record-today/${id}?dateStr=${encodeURIComponent(dateStr)}`);
  }

  getDataForRecord(recordId: string){
    return this.http.get<IViewRecordData>(`${this.url}get-data-for-record/${recordId}`);
  }
}
