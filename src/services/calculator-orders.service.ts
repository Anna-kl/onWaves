import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { CookieService } from 'ngx-cookie-service';
import { environment } from '../enviroments/environment';
import { ICalculatorBreakdownItem } from '../app/DTO/views/calculator/ICalculator';

export interface OrderSummary { rows: ICalculatorBreakdownItem[]; originalAmount: number; giftDiscountAmount: number; couponDiscountAmount: number; total: number; amountIsFrom: boolean; }
export interface OrderPreview extends OrderSummary { quoteId: string; revision: number; couponStatus: string; couponReason: string | null; }
export interface CalculatorOrder { quoteId: string; revision: number; masterId: string; masterName: string; clientName: string; clientPhone?: string; recordId: string; status: number; summary: OrderSummary; accepted: boolean; }
@Injectable({ providedIn: 'root' })
export class CalculatorOrdersService {
  private readonly base = environment.Uri;
  private readSequence = 0;
  constructor(private http: HttpClient, private cookies: CookieService) {}
  get loggedIn(): boolean { return !!this.cookies.get('auth-token-ocpio'); }
  private headers(token?: string, key?: string): HttpHeaders {
    let headers = new HttpHeaders();
    if (this.loggedIn) headers = headers.set('Authorization', 'Bearer ' + this.cookies.get('auth-token-ocpio'));
    if (token) headers = headers.set('X-Quote-Token', token);
    if (key) headers = headers.set('Idempotency-Key', key);
    return headers;
  }
  private freshRead() { return `${Date.now()}-${++this.readSequence}`; }
  preview(id: string, token: string, useCoupon: boolean) { return this.http.get<OrderPreview | CalculatorOrder>(`${this.base}calculators/quotes/${id}/booking`, { headers: this.headers(token), params: { useCoupon, read: this.freshRead() } }); }
  request(id: string, token: string, input: object, key: string) { return this.http.post<CalculatorOrder>(`${this.base}calculators/quotes/${id}/booking`, input, { headers: this.headers(token, key) }); }
  list(master?: string) { return this.http.get<CalculatorOrder[]>(this.base + (master ? `calculator-orders/master/${master}` : 'calculator-orders/mine'), { headers: this.headers(), params: { read: this.freshRead() } }); }
  change(order: CalculatorOrder, action: string, key: string, confirmFinalPrice = false) { return this.http.post<CalculatorOrder>(`${this.base}calculator-orders/${order.quoteId}/${action}`, { expectedRevision: order.revision, confirmFinalPrice }, { headers: this.headers(undefined, key) }); }
}
