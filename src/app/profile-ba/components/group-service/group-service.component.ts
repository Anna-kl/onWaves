import { isPlatformBrowser, Location } from '@angular/common';
import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Inject,
  Input,
  OnInit,
  Output,
  PLATFORM_ID,
  ViewChild
} from '@angular/core';
import { ToastService } from 'src/services/toast.service';
import {IGroupWithSubGroups} from "../../../DTO/views/services/IGroupWithSubGroup";
import {GroupService} from "../../../../services/groupservice";
import {PaymentForType} from "../../../DTO/enums/paymentForType";
import {subGroup} from "../../../DTO/views/services/IViewSubGroups";
import {ActivatedRoute, Router, Routes} from "@angular/router";
import {ProfileDataService} from "../../services/profile-data.service";
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {BehaviorSubject, catchError, forkJoin, of, switchMap, take} from "rxjs";
import {ChooseTimeModalComponent} from "../choose-time-modal/choose-time-modal.component";
import {NgbModal} from "@ng-bootstrap/ng-bootstrap";
import {IViewBusinessProfile} from "../../../DTO/views/business/IViewBussinessProfile";
import { getPrice, getPriceString } from 'src/helpers/common/price.helpers';
import { applyHourlyDuration } from 'src/helpers/common/hourly';
import { ProfileService } from 'src/services/profile.service';
import { resolveAvatarUrl } from 'src/helpers/common/avatar1';
import { IWorkLocation } from 'src/app/DTO/views/IWorkLocation';
import { WorkLocationType } from 'src/app/DTO/enums/workLocationType';
import { fixedPointLine, fixedPointsOf, serviceOfferedAtPoint, serviceWorkLocationType } from 'src/helpers/common/address';
import { BookingPrice } from '../../helpers/booking-price';
import { bookingHours, bookingServiceIds } from '../../helpers/booking-service-selection';
import { formatAmount } from '../../../../helpers/common/welcome-coupon';

@Component({
  selector: 'app-group-service',
  templateUrl: './group-service.component.html',
  styleUrls: ['./group-service.component.scss'],
  providers: []
})
export class GroupServiceComponent implements OnInit, AfterViewInit {
  groupShow: IGroupWithSubGroups[] = [];
  @ViewChild('pickBar') pickBar?: ElementRef<HTMLElement>;
  private pickBarHome: Node | null = null;
  private pickBarNext: Node | null = null;
  @Input() openGroupBlock: boolean = false;
  isEdit: boolean = false;
  textChooseService = 'Не выбрано';
  priceServices: number = 0;
  chooseServices : subGroup[] = [];
  duration = 0;
  services$ = new BehaviorSubject<subGroup|null>(null);
  address: string|null = null;
  services: subGroup[] = [];
  @Output() onChecked = new EventEmitter();
  businessProfile: IViewBusinessProfile | null = null;
  fixedPoints: IWorkLocation[] = [];
  selectedPointId: string | null = null;
  choosePoint = false;
  offerServiceIds: ReadonlySet<string> = new Set();
  readonly pointLine = fixedPointLine;
  preSelectedServiceId: string | null = null;
  preSelectedServiceIds: string[] = [];
  private restoredHours = new Map<string, number>();
  /** Не перескакивать автоматически на выбор даты (возврат с выбора дня по «Назад»). */
  suppressAutoDate = false;
  selectionQuote: BookingPrice | null = null;
  private quotedSelection = '';

  onSelectionPrice(price: BookingPrice | null): void {
    this.selectionQuote = price;
    this.quotedSelection = this.chooseServices.map(s => s.id).join(',');
  }

  constructor(private _profileData: ProfileDataService,
              private _route: Router,
              private _activateRoute: ActivatedRoute,
              private messageService: ToastService,
              private modalService: NgbModal,
              private profileService: ProfileService,
              private location: Location,
              @Inject(PLATFORM_ID) private platformId: object,
              private destroyRef: DestroyRef) {

    this._profileData.servicesProfile
      .subscribe(result => this.groupShow = result);
  }

  /** Ссылка на карточку мастера. Параметр маршрута — это slug, не GUID. */
  get masterPath(): string[] | null {
    const link = (this.businessProfile?.link || this._activateRoute.snapshot.paramMap.get('id') || '').trim();
    return link ? ['/', link] : null;
  }

  get masterAvatar(): string {
    return resolveAvatarUrl(this.businessProfile?.avatarUrl);
  }

  get promoCampaign(): string | null {
    return this._activateRoute.snapshot.queryParamMap.get('promoCampaign');
  }

  showError() {
    this.messageService.add({severity:'error', summary: 'Ошибка',
      detail: 'Услуги не выбраны', life:5000});
  }
  selectPoint(pointId: string | null | undefined): void {
    this.selectedPointId = pointId ?? null;
    this.chooseServices = this.chooseServices.filter(service => {
      const keep = serviceOfferedAtPoint(service, pointId);
      if (!keep) service.isChecked = false;
      return keep;
    });
    [this.priceServices, this.countService, this.duration] = getPrice(this.chooseServices);
  }

  private applyPoints(workLocations: IWorkLocation[]): void {
    this.fixedPoints = fixedPointsOf(workLocations).filter(point => !!point.id);
    if (this.selectedPointId && this.fixedPoints.some(point => point.id === this.selectedPointId)) {
      return;
    }
    const query = this._activateRoute.snapshot.queryParamMap.get('point');
    if (query && this.fixedPoints.some(point => point.id === query)) {
      this.selectedPointId = query;
      return;
    }
    this.selectedPointId = this.choosePoint ? null : this.fixedPoints[0]?.id ?? null;
  }

  get availablePoints(): IWorkLocation[] {
    return this.choosePoint
      ? this.fixedPoints.filter(point => this.chooseServices.every(service => serviceOfferedAtPoint(service, point.id)))
      : this.fixedPoints;
  }

  get needsPoint(): boolean {
    return this.choosePoint && this.chooseServices.some(service => serviceWorkLocationType(service) === WorkLocationType.Fixed)
      && !this.bookingPointId();
  }

  private bookingPointId(): string | null {
    if (!this.chooseServices.some(service => serviceWorkLocationType(service) === WorkLocationType.Fixed)) return null;
    if (!this.choosePoint) return this.selectedPointId;
    const points = this.availablePoints;
    return points.find(point => point.id === this.selectedPointId)?.id ?? (points.length === 1 ? points[0].id ?? null : null);
  }

  get negotiatedServices(): subGroup[] {
    return this.chooseServices.filter(service => service.negotiateMobileVisit);
  }

  get requiredNegotiation(): subGroup[] {
    return this.negotiatedServices.filter(service => !service.allowScheduledBooking);
  }

  negotiationLabel(service: subGroup): string {
    return serviceWorkLocationType(service) === WorkLocationType.Fixed ? 'Согласовать время' : 'Согласовать выезд';
  }

  chooseDate(negotiated?: subGroup){
    if (this.businessProfile?.isPromo || this.needsPoint) {
      return;
    }
    if (this.chooseServices.length > 0) {
      const queryParams = this.bookingQuery();
      this._profileData.transferChooseService(this.chooseServices);
      if (isPlatformBrowser(this.platformId)) {
        const returnUrl = this._route.createUrlTree([], {
          relativeTo: this._activateRoute,
          queryParams: { ...queryParams, noAutoDate: 1 },
        });
        this.location.replaceState(this._route.serializeUrl(returnUrl), '', this.location.getState());
      }
      const visit = negotiated ?? (this.chooseServices.length === 1 ? this.requiredNegotiation[0] : undefined);
      if (visit?.id) {
        void this._route.navigate(['../mobile-visit', visit.id], {
          relativeTo: this._activateRoute,
          queryParams: serviceWorkLocationType(visit) === WorkLocationType.Fixed ? { point: this.bookingPointId() } : undefined,
        });
        return;
      }
      if (this.requiredNegotiation.length) return;
      const next = this.chooseServices.every(service => service.isTimeUnlimited) ? '../confirm-record' : '../choose-date';
      this._route.navigate([next], { relativeTo: this._activateRoute, queryParams });
    } else {
      this.showError();
    }
  }
  // addService($event: subGroup){
  //   if ($event.isChecked){
  //     this.countService += 1;
  //     if ($event.paymentForType === PaymentForType.ForHour){
  //       const modalRef = this.modalService.open(ChooseTimeModalComponent);
  //       modalRef.close((result: number) => {
  //         $event.price = result * $event.price;
  //         $event.duration = result;
  //       });
  //     }
  //     this.chooseServices.push($event);
  //     this.services$.next($event);
  //   }
  //   else {
  //     this.chooseServices = this.chooseServices.filter(_ => _.id !== $event.id);
  //   }
  // }
  // getPrice(){
  //   this.priceServices = 0;
  //   this.countService = 0;
  //   this.chooseServices.forEach(item => {
  //     this.priceServices += item.price;
  //     this.countService += 1;
  //     this.duration += item.duration!;
  //   });
  // }

  ngOnInit(): void {
    const query = this._activateRoute.snapshot.queryParamMap;
    this.offerServiceIds = new Set((query.get('offerServices') ?? '').split(',').filter(
      id => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id),
    ));
    this.preSelectedServiceId = query.get('serviceId');
    this.preSelectedServiceIds = bookingServiceIds(this.preSelectedServiceId, query.get('services'));
    this.restoredHours = bookingHours(query.get('hours'));
    this.choosePoint = query.get('choosePoint') === '1';
    this.suppressAutoDate = this.choosePoint || query.get('noAutoDate') === '1' || this.preSelectedServiceIds.length > 1;
    this._profileData.sendProfileBA.pipe(take(1)).subscribe(result => {
      this.businessProfile = result;
      if (!result) {
        this.loadProfileForDirectOpen();
      }
    });
    this._profileData.sendWorkLocation.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(locations => {
      this.applyPoints(locations ?? []);
    });
    // this._profileData.sendChooseServices.subscribe(
    //     result => this.chooseServices = result
    // );
    this.services$.subscribe(result => {
      [this.priceServices, this.countService, this.duration] = getPrice(this.chooseServices);

      if (this.chooseServices.length === 0){
        this.textChooseService = 'Услуги не выбрано';
      } else {
        this.textChooseService = 'услуги выбрано:';
      }
    });
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId) || !this.pickBar) {
      return;
    }
    const el = this.pickBar.nativeElement;
    const home = el.parentElement;
    this.pickBarHome = home;
    this.pickBarNext = el.nextSibling;
    const media = window.matchMedia('(max-width: 640px)');
    const sync = () => this.syncPickBarDock(media.matches);
    sync();
    media.addEventListener('change', sync);
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      home?.style.setProperty('--pick-bar-height', `${el.offsetHeight}px`);
    });
    resize?.observe(el);
    this.destroyRef.onDestroy(() => {
      resize?.disconnect();
      media.removeEventListener('change', sync);
      if (el.parentElement === document.body && this.pickBarHome) {
        this.pickBarHome.insertBefore(el, this.pickBarNext);
      }
    });
  }

  /** Только телефон: фиксируем снизу экрана через body, иначе overflow оболочки ломает fixed. */
  private syncPickBarDock(isMobile: boolean): void {
    const el = this.pickBar?.nativeElement;
    if (!el || !this.pickBarHome) {
      return;
    }
    if (isMobile) {
      if (el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
      return;
    }
    if (el.parentElement === document.body) {
      this.pickBarHome.insertBefore(el, this.pickBarNext);
    }
  }

  /** Makes /:profileLink/choose-service independent from the previously opened profile page. */
  private loadProfileForDirectOpen(): void {
    const link = this._activateRoute.snapshot.paramMap.get('id');
    if (!link) return;

    this.profileService.translateLink(link).pipe(
      take(1),
      switchMap(result => {
        const profileId = `${result?.data ?? ''}`.trim();
        if (!profileId) return of(null);
        this._profileData.transferId(profileId);
        return forkJoin({
          profile: this.profileService.getBusinessProfileById(profileId),
          workLocations: this.profileService.getWorkLocation(profileId).pipe(
            catchError(() => of(null))
          )
        });
      })
    ).subscribe({
      next: result => {
        if (!result || result.profile.code !== 200) return;
        this.businessProfile = result.profile.data as IViewBusinessProfile;
        this._profileData.transferProfileBA(this.businessProfile);
        this._profileData.transferCanBook(!!this.businessProfile.isGetOrder && !this.businessProfile.isPromo);

        const locationData = result.workLocations?.code === 200
          ? result.workLocations.data
          : null;
        const workLocations = Array.isArray(locationData)
          ? locationData as IWorkLocation[]
          : (locationData ? [locationData as IWorkLocation] : []);
        this.applyPoints(workLocations);
        this._profileData.transferWorkLocation(workLocations);
      },
      error: () => {
        this.businessProfile = null;
      }
    });
  }

  checkedService(subGroup: subGroup){
      if (this.offerServiceIds?.size && (!subGroup.id || !this.offerServiceIds.has(subGroup.id))) return;
      if (subGroup.paymentForType === PaymentForType.ForHour) {
        const id = subGroup.id;
        const restoredDuration = id ? this.restoredHours.get(id) : undefined;
        if (id) this.restoredHours.delete(id);
        if (applyHourlyDuration(subGroup, restoredDuration)) {
          this.chooseServices = [...this.chooseServices, subGroup];
          this.services$.next(subGroup);
          return;
        }
        const modalRef = this.modalService.open(ChooseTimeModalComponent);
        // Модал закрывается через close(null) при отмене — это resolve, а не reject.
        // Без проверки услуга попадала в заказ с duration = null и ценой 0,
        // а последующая отмена выбора делила на этот null и давала «NaN рублей».
        modalRef.result.then((result: number | null) => {
          if (!applyHourlyDuration(subGroup, result)) {
            subGroup.isChecked = false;
            this.chooseServices = this.chooseServices.filter(_ => _ !== subGroup);
            this.services$.next(null);
            return;
          }
          this.chooseServices = [...this.chooseServices, subGroup];
          this.services$.next(subGroup);
          if (subGroup.id === this.preSelectedServiceId && !this.suppressAutoDate) {
            this.chooseDate();
          }
        }).catch(() => {
          // Закрытие по Esc/клику вне окна — тоже отмена выбора.
          subGroup.isChecked = false;
          this.chooseServices = this.chooseServices.filter(_ => _ !== subGroup);
          this.services$.next(null);
        });
      }else {
        this.chooseServices = [...this.chooseServices, subGroup];
        this.services$.next(subGroup);
        // this.getPrice();
      }

  }

  getCountService(){
    let count = 0;
    this.groupShow.forEach(item => {
      item.subGroups.forEach(subItem => {
        if (subItem.isChecked){
          count += 1;
        }
      });
    });
    return count;
  }
  protected readonly PaymentForType = PaymentForType;
  countService: number = 0;

  get servicesWord(): string {
    const n = this.countService;
    const n10 = n % 10;
    const n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return 'услуга';
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return 'услуги';
    return 'услуг';
  }

  get selectionPrice(): string {
    if (this.selectionQuote && this.quotedSelection === this.chooseServices.map(s => s.id).join(',')) {
      return formatAmount(this.selectionQuote.payable, this.selectionQuote.isFrom);
    }
    const raw = (getPriceString(this.chooseServices) || '').trim();
    return raw ? `${raw} ₽` : '';
  }

  /** Иначе на плашке остаётся только сумма, и неясно, за какую услугу она. */
  get selectionNames(): string {
    return this.chooseServices
      .map(item => (item.name || '').trim())
      .filter(Boolean)
      .join(' · ');
  }

  get durationLabel(): string {
    if (!this.chooseServices.length) return '';
    const unlimited = this.chooseServices.filter(item => item.isTimeUnlimited);
    const timed = this.chooseServices.filter(item => !item.isTimeUnlimited);
    const minutes = timed.reduce((sum, item) => sum + (Number(item.duration) || 0), 0);
    const timeText = this.formatDuration(minutes);
    if (!timed.length) return 'без ограничения по времени';
    if (!unlimited.length) return timeText || 'без ограничения по времени';
    return timeText
      ? `${timeText} · без ограничения по времени`
      : 'без ограничения по времени';
  }

  private formatDuration(minutes: number): string {
    if (!minutes || minutes <= 0) return '';
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours && rest) return `${hours} ч ${rest} мин`;
    if (hours) return `${hours} ч`;
    return `${rest} мин`;
  }

  get hasTimedServices(): boolean {
    return this.chooseServices.some(service => !service.isTimeUnlimited);
  }

  get bookingActionLabel(): string {
    if (this.needsPoint) return 'Выберите адрес';
    if (!this.chooseServices.length) return 'Выберите услуги';
    return this.hasTimedServices ? 'Записаться по расписанию' : 'Перейти к оформлению';
  }

  private bookingQuery(): Record<string, string> {
    const query: Record<string, string> = {};
    const selectedIds = this.chooseServices.map(service => service.id).filter((id): id is string => !!id);
    const ids = [...new Set([...this.preSelectedServiceIds.filter(id => selectedIds.includes(id)), ...selectedIds])];
    if (ids.length) query['serviceId'] = ids[0];
    if (ids.length > 1) query['services'] = ids.join(',');
    const hours = this.chooseServices
      .filter(service => service.id && service.paymentForType === PaymentForType.ForHour && service.duration)
      .map(service => `${service.id}:${service.duration}`);
    if (hours.length) query['hours'] = hours.join(',');
    const point = this.bookingPointId();
    if (point) query['point'] = point;
    if (this.choosePoint) query['choosePoint'] = '1';
    const campaign = this.promoCampaign;
    if (campaign) query['promoCampaign'] = campaign;
    if (this.offerServiceIds?.size) query['offerServices'] = [...this.offerServiceIds].join(',');
    return query;
  }

  setService($event: subGroup[]) {
      $event.forEach(_ => {
        if (!this.chooseServices.includes(_)){
          this.checkedService(_);
        }
      });
      this.chooseServices.forEach(_ => {
        if (_) {
          if (!$event.includes(_)) {
            this.chooseServices = this.chooseServices.filter(item => item !== _);
            [this.priceServices, this.countService, this.duration] = getPrice(this.chooseServices);
          }
        }
      });

      // Пришли из карточки акции — автоматически переходим на календарь,
      // если услуга не почасовая (ForHour требует выбора длительности через модал).
      // При возврате «Назад» с выбора дня (noAutoDate) авто-переход отключён,
      // чтобы пользователь остался на странице выбора услуги и не было петли.
      if (this.preSelectedServiceId && !this.suppressAutoDate) {
        const preSelected = this.chooseServices.find(s => s.id === this.preSelectedServiceId);
        if (preSelected && preSelected.paymentForType !== PaymentForType.ForHour) {
          this.chooseDate();
        }
      }
  }


}
