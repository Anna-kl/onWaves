import { Component, Inject, OnInit, PLATFORM_ID, DestroyRef } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { Store } from '@ngrx/store';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize, take } from 'rxjs';
import { v4 as uuid } from 'uuid';
import { CalculatorOrder, CalculatorOrdersService, OrderPreview } from 'src/services/calculator-orders.service';
import { ModalRegisterComponent } from '../components/modals/register-profile/modal-register/modal-register.component';
import { setLinkAction } from '../ngrx-store/links/link.action';
import { LoginService } from '../auth/login.service';

@Component({ selector: 'app-calculator-orders', standalone: true, imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './calculator-orders.component.html', styleUrls: ['./calculator-orders.component.scss'] })
export class CalculatorOrdersComponent implements OnInit {
  quoteId = ''; token = ''; master = ''; preview: OrderPreview | null = null; orders: CalculatorOrder[] = [];
  busy = false; error = ''; useCoupon = true; consent = false;
  finalPriceConfirmed: Record<string,boolean> = {};
  private requestKey = uuid();
  constructor(public api: CalculatorOrdersService, private route: ActivatedRoute, private router: Router,
    private modal: NgbModal, private store: Store, private loginService: LoginService, private destroy: DestroyRef, @Inject(PLATFORM_ID) private platform: object) {}
  ngOnInit(): void {
    if (!isPlatformBrowser(this.platform)) return;
    this.quoteId = this.route.snapshot.paramMap.get('quoteId') || '';
    this.master = this.route.snapshot.paramMap.get('masterId') || this.route.snapshot.parent?.paramMap.get('id') || '';
    if (this.quoteId) this.token = sessionStorage.getItem('ow-order-token:' + this.quoteId) || '';
    this.load();
    this.loginService.isAutentificate$.pipe(takeUntilDestroyed(this.destroy)).subscribe(loggedIn => { if (loggedIn) this.load(); });
  }
  load(): void {
    if (this.quoteId && !this.token) { this.error = 'Откройте смету из калькулятора в этом браузере.'; return; }
    if (!this.quoteId && !this.api.loggedIn) return;
    this.busy = true; this.error = '';
    const request: Observable<OrderPreview | CalculatorOrder | CalculatorOrder[]> = this.quoteId ? this.api.preview(this.quoteId, this.token, this.useCoupon) : this.api.list(this.master || undefined);
    request.pipe(take(1), takeUntilDestroyed(this.destroy), finalize(() => this.busy = false)).subscribe({
      next: value => { if (Array.isArray(value)) this.orders = value;
        else if ('summary' in value) { this.preview = null; this.orders = [value]; }
        else this.preview = value; }, error: e => this.fail(e),
    });
  }
  login(): void {
    this.store.dispatch(setLinkAction({ linkState: { isHasLink: true, link: this.router.url } }));
    this.modal.open(ModalRegisterComponent);
  }
  request(): void {
    if (!this.preview || !this.consent || this.busy) return;
    const p = this.preview; this.busy = true; this.error = '';
    this.api.request(this.quoteId, this.token, { expectedRevision: p.revision, useCoupon: this.useCoupon && p.couponDiscountAmount > 0,
      expectedCouponDiscount: p.couponDiscountAmount, expectedTotal: p.total }, this.requestKey)
      .pipe(take(1), takeUntilDestroyed(this.destroy), finalize(() => this.busy = false))
      .subscribe({ next: order => { this.preview = null; this.orders = [order]; }, error: e => this.fail(e) });
  }
  change(order: CalculatorOrder, action: string): void {
    if (this.busy) return;
    this.busy = true; this.error = '';
    this.api.change(order, action, uuid(), !!this.finalPriceConfirmed[order.quoteId]).pipe(take(1), takeUntilDestroyed(this.destroy), finalize(() => this.busy = false))
      .subscribe({ next: updated => this.orders = this.orders.map(o => o.quoteId === updated.quoteId ? updated : o), error: e => this.fail(e) });
  }
  status(order: CalculatorOrder): string { return ({ 0: 'Ожидает принятия мастером', 1: 'Заказ принят', 2: 'Заказ отменён', 3: 'Работы выполнены' } as Record<number,string>)[order.status] || 'Заказ в работе'; }
  unit(value?: string | null): string { return ({ m2: 'м²', pcs: 'шт.', m: 'м' } as Record<string,string>)[value || ''] || value || ''; }
  private fail(e: any): void {
    const reason = e?.error?.reason;
    this.error = e?.status === 401 ? 'Войдите ещё раз, чтобы продолжить.' : reason === 'offer_changed_client_confirmation_required'
      ? 'Условия подарка изменились. Отмените заявку и согласуйте с клиентом новую смету.'
      : e?.status === 403 ? 'Этот заказ доступен только его клиенту и мастеру.'
      : e?.status === 409 ? 'Условия или состояние заказа изменились. Обновите смету перед подтверждением.'
      : 'Не удалось загрузить или сохранить заказ. Повторите попытку.';
  }
}
