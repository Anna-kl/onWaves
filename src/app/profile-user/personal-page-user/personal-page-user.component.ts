import { isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, PLATFORM_ID, QueryList, ViewChildren, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, Scroll } from '@angular/router';
import {DomSanitizer} from "@angular/platform-browser";
import {IViewAddress} from "../../DTO/views/IViewAddress";
import {select, Store} from "@ngrx/store";
import {selectProfileMainClient} from "../../ngrx-store/mainClient/store.select";
import {NgbModal} from "@ng-bootstrap/ng-bootstrap";
import {ChangeAvatarUAComponent} from "../../common/modals/change-avatar-ua/change-avatar-ua.component";
import {LoginService} from "../../auth/login.service";
import { IViewPost } from 'src/app/DTO/views/posts/IViewPost';
import { IViewBusinessProfile } from 'src/app/DTO/views/business/IViewBussinessProfile';
import { resolveAvatarUrl } from 'src/helpers/common/avatar1';
import { PostService } from 'src/services/posts.service';
import { EMPTY, combineLatest, filter, forkJoin, map, mergeMap, Observable, of, skipWhile, startWith, Subscription, switchMap, tap } from 'rxjs';
import { ProfileService } from 'src/services/profile.service';
import { WelcomeCouponMe } from 'src/app/DTO/views/promo/welcome-coupon';
import { GiveawayEntry } from 'src/services/giveaway-entries.service';
import { WelcomeCouponService } from 'src/services/welcome-coupon.service';
import { formatRub, welcomeDeadlineText, welcomeOfferLine } from 'src/helpers/common/welcome-coupon';
import { Md5 } from 'ts-md5';
import { AuthService } from 'src/services/auth.service';
import { DictionaryService } from 'src/services/dictionary.service';
import { ServiceRegisterBusinessProfile } from 'src/services/service-register-business';

@Component({
  selector: 'app-personal-page-user',
  templateUrl: './personal-page-user.component.html',
  styleUrls: ['./personal-page-user.component.scss'],
  providers: [PostService,AuthService]
})
export class PersonalPageUserComponent implements OnInit, AfterViewInit, OnDestroy {
  addCities() {
    if (this.mainProfileCleint && this.address)
      this._profile.changeCity(this.mainProfileCleint.id!, this.address).subscribe(result => {
        if (result.code === 200){
          this.savedCity = this.address;
          this.addCity = false;
        }
    });
  }
  /** Показывать кнопку «Подтвердить» — выбран город, отличный от сохранённого. */
  addCity = false;


  toStringFromInputs(): string {
  return this.inputs
    .toArray()
    .map(ref => ref.nativeElement.value ?? '')
    .join('');
  }

  sendCode() {
  throw new Error('Method not implemented.');
  }

  isEmailValid(): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((this.emailInput ?? '').trim());
  }

    @ViewChildren('codeInput')
    inputs!: QueryList<ElementRef>;

  changeEmail() {
    if (this.mainProfileCleint)
      if (this.mainProfileCleint.email !== this.emailInput && this.isEmailValid())
       
          this.emailVerified = true;
        

  }
  changePhone(event:Event) {
    if (this.phoneInput)
        if (this.phoneInput.length > 10)
          if (this.phoneInput !== this.mainProfileCleint?.phone)
            this.phoneVerified = true;
        
  }
   moveNext(event: any, index: number) {

    const value = event.target.value;

    if (value && index < 3) {

      const next = this.inputs.toArray()[index + 1];
      next.nativeElement.focus();

    }

  }

  movePrev(event: any, index: number) {

    if (event.key === 'Backspace' && !event.target.value && index > 0) {

      const prev = this.inputs.toArray()[index - 1];
      prev.nativeElement.focus();

    }
  }

  errorCode = false;
  errorMessage: string|null = null;
  confirmEmail() {

  }
  showEmailCode: any;
  emailCode: any;
  uuid: { id: string; uuid: string } | null = null;
  sendEmailCode() {

  }
  md5 = new Md5();
  emailVerified = false;
  phoneVerified = false;
  confirmPhone() {
    if (this.inputs.length !== 4 || !this.uuid) return;
    this.errorMessage = null;
    this._auth.confirmCode(this.uuid.uuid, this.uuid.id, this.toStringFromInputs()).subscribe({
      next: result => {
        if (result.code !== 200) {
          this.errorMessage = result.message || 'Не удалось подтвердить номер.';
          return;
        }
        this.uuid = null;
        this.showPhoneCode = false;
        this.phoneVerified = false;
        this.phoneInput = result.data?.phone ?? this.phoneInput;
        this.phoneProofTick += 1;
        this._loginService.updateProfileUA();
      },
      error: () => { this.errorMessage = 'Не удалось подтвердить номер. Проверьте, что вы вошли в аккаунт.'; }
    });
  }
  showPhoneCode = false;
  phoneCode = false;
    sendPhoneCode() {
    if (!this.mainProfileCleint?.id || !this.phoneInput) return;
    const id = this.md5.appendStr(`${new Date().toLocaleDateString()}${this.phoneInput}`).end()!.toString().substring(20);
    this.errorMessage = null;
    this.showPhoneCode = false;
    this.uuid = null;
    this._auth.confirmContacts(this.mainProfileCleint.id, this.phoneInput, id, 0).subscribe({
      next: result => {
        if (result.code !== 200) {
          this.errorMessage = result.message || 'Не удалось отправить код.';
          return;
        }
        this.uuid = {id: result.data, uuid: id};
        this.showPhoneCode = true;
      },
      error: () => { this.errorMessage = 'Не удалось отправить код. Проверьте, что вы вошли в аккаунт.'; }
    });
  }
  // user: IViewBusinessProfile | null = null;
  mainProfileCleint: IViewBusinessProfile|null = null;
  posts: IViewPost[] = [];
  private unsubscribe$: Subscription|null = null;
  private welcomeRequest?: Subscription;
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  @ViewChildren('benefitAnchor', { read: ElementRef }) private benefitAnchors!: QueryList<ElementRef<HTMLElement>>;
  slice: number = 1;
  activeWelcomeCoupons: WelcomeCouponMe[] = [];
  welcomeState: 'loading' | 'ready' | 'failed' = 'ready';
  winningEntries: GiveawayEntry[] = [];
  phoneProofTick = 0;
  routeProfileId: string | null = null;
  protected readonly formatRub = formatRub;
  protected readonly welcomeDeadlineText = welcomeDeadlineText;
  protected readonly welcomeOfferLine = welcomeOfferLine;
  phoneInput: string|undefined = undefined;
  emailInput: string|undefined = undefined;
  
  constructor(private _storeService: Store,
              private sanitizer: DomSanitizer,
              private _loginService: LoginService,
              private _post: PostService,
              private _auth: AuthService,
              private _serviceRegisterBusinessProfile: ServiceRegisterBusinessProfile,
              private _profile: ProfileService,
              private _welcomeCoupon: WelcomeCouponService,
              private modalService: NgbModal,
              private route: ActivatedRoute) {
    //получаем данные профиля из store
    

    // this._events.choosedProfile.subscribe(result => {this.user = result;});
  }

  get showPrizes(): boolean {
    return !!this.mainProfileCleint?.id && this.mainProfileCleint.id === this.routeProfileId;
  }

  beginPhoneProof(): void {
    this.sendPhoneCode();
    if (typeof document !== 'undefined') {
      document.getElementById('cabinet-phone')?.focus();
    }
  }

  ngAfterViewInit(): void {
    if (!this.browser) return;
    const fragment = this.router.events.pipe(
      filter((event): event is Scroll => event instanceof Scroll),
      map(event => event.position ? null : event.anchor),
      startWith(this.route.snapshot.fragment),
    );
    // Цели появляются после загрузки профиля, а роутер сначала сбрасывает прокрутку.
    combineLatest([fragment, this.benefitAnchors.changes.pipe(startWith(null))]).pipe(
      switchMap(([id]) => {
        const anchor = this.benefitAnchors.find(ref => ref.nativeElement.id === id)?.nativeElement;
        return anchor ? this.followBenefitAnchor(anchor) : EMPTY;
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(anchor => {
      requestAnimationFrame(() => {
        if (anchor.isConnected) anchor.scrollIntoView();
      });
    });
  }

  private followBenefitAnchor(anchor: HTMLElement): Observable<HTMLElement> {
    return new Observable(subscriber => {
      subscriber.next(anchor);
      const container = anchor.parentElement;
      const loading = '.benefit-anchor [data-loading]';
      if (!container?.querySelector(loading)) {
        subscriber.complete();
        return;
      }
      // Карточки загружаются независимо и могут сдвинуть цель ниже экрана.
      const observer = new MutationObserver(() => {
        if (container.querySelector(loading)) return;
        subscriber.next(anchor);
        subscriber.complete();
      });
      observer.observe(container, { childList: true, subtree: true });
      return () => observer.disconnect();
    });
  }

  reloadWelcomeCoupons(): void {
    this.welcomeRequest?.unsubscribe();
    this.activeWelcomeCoupons = [];
    this.welcomeState = 'ready';
    const id = this.mainProfileCleint?.id;
    if (!id || !this.showPrizes || !this.browser || !this._welcomeCoupon.isLoggedIn) return;
    this.welcomeState = 'loading';
    this.welcomeRequest = this._welcomeCoupon.getMine(id).subscribe(wallet => {
      this.welcomeState = wallet ? 'ready' : 'failed';
      this.activeWelcomeCoupons = wallet
        ? (wallet.masterOffers ?? [wallet]).filter(coupon => coupon.status === 'available' || coupon.status === 'reserved')
        : [];
    });
  }

  ngOnDestroy(): void {
    this.unsubscribe$?.unsubscribe();
    this.welcomeRequest?.unsubscribe();
  }

  @HostListener('window:scroll', ['$event'])
  onWindowScroll($event: any) {
    let scrollOffset = $event.srcElement.children[0].scrollTop;

    if (scrollOffset > this.slice*1000 && this.slice !== -1){
      this.unsubscribe$ = this._post
      .getRecommends(this.mainProfileCleint?.id!, this.slice + 1, 1)
      .subscribe(result => {
        if (result.length > 0){
          this.posts?.push(...result);
          this.posts?.forEach(item => {
          if (!item.answers){
            this._post.getComments(item.id!).subscribe(res => {
              item.answers = res;
            });
          }});
        }else {
          this.slice = -1;
        }
      });
      if (this.slice !== -1)
        this.slice += 1;
    }
  //  this.unsubscribe$?.unsubscribe();
    // var iframes = document.querySelectorAll('iframe');
    // Array.prototype.forEach.call(iframes, iframe => { 
    //   iframe.postMessage('{"event":"command","func":"stopVideo","args":""}', '*');
    // });
      // let scrollOffset = $event.srcElement.children[0].scrollTop;
      // this.slice += 1;
      // this.posts.push(...this.all.slice(this.slice, this.slice + 1));
      // this.all$.subscribe(result => {
      //   this.posts.push(...result.slice(this.slice, this.slice + 1));
      // }).unsubscribe();
  }
  address: string|null = null;
  /** Город, уже сохранённый в профиле — с ним сравниваем выбор, чтобы не предлагать сохранять то же самое. */
  private savedCity: string|null = null;

  /** Справочник городов целиком; фильтрацию и рендер подсказок делает app-city-autocomplete. */
  cities: string[] = [];

  /** Город выбран (или очищен) в комбобоксе. */
  onCityChange(city: string|null) {
    this.address = city;
    this.addCity = !!city && city !== this.savedCity;
  }

  public async getListCities(){
    (await this._serviceRegisterBusinessProfile.getCities())
      .subscribe(list => {
        this.cities = list ?? [];
      });
  }

  async ngOnInit() {
    this.routeProfileId = this.route.snapshot.paramMap.get('id');

    await this.getListCities();
    this._storeService.pipe(
  select(selectProfileMainClient),
  switchMap(user => {
    if (!user?.id || (this.mainProfileCleint && this.mainProfileCleint.id !== user.id)) {
      this.mainProfileCleint = null;
      this.winningEntries = [];
      this.reloadWelcomeCoupons();
    }
    if (!user?.id) return EMPTY;
    return this._post.getRecommends(user.id, 0, 2).pipe(
      // 3) В tap сохраняем посты и инициируем загрузку комментариев
      tap(posts => this.posts = posts),
      // 4) Затем с помощью mergeMap + forkJoin ждём ответы для каждого поста без comments
      mergeMap(posts => {
        const requests = posts
          .filter(item => !item.answers)
          .map(item =>
            this._post.getComments(item.id!).pipe(
              tap(comments => item.answers = comments)
            )
          );
          this.mainProfileCleint = user;
          if (this.mainProfileCleint){
            this.phoneInput = this.mainProfileCleint.phone;
            this.emailInput = this.mainProfileCleint.email;
            if (this.mainProfileCleint.address){
              this.address = this.mainProfileCleint.address.city ?? null;
              this.savedCity = this.address;
              this.addCity = false;
            }
          }
          this.reloadWelcomeCoupons();
        // Если нет ни одного запроса — возвращаем пустой поток
        return requests.length ? forkJoin(requests) : of([]);
      })
    );
  }),
  takeUntilDestroyed(this.destroyRef),
)
// 5) Подписываемся, чтобы всё запустилось
.subscribe({
  next: () => {
    // тут можно отрисовать обновлённый this.posts, но чаще
    // достаточно, что в tap мы уже мутировали this.posts
    console.log('Рекомендации и комментарии загружены', this.posts);
  },
  error: err => console.error(err)
});

    // this._storeService.pipe(select(selectProfileMainClient)).pipe(
    //   tap(user => {
    //     console.log(user);
    //     this.mainProfileCleint = user;
    //     this._post.getRecommends(this.mainProfileCleint?.id!, 0, 2).subscribe(result => {
    //     this.posts = [];
    //     this.posts = result;
    //     this.posts.forEach(item => {
    //       if (!item.answers){
    //         this._post.getComments(item.id!).subscribe(res => {
    //           item.answers = res;
    //         });
    //       }
    //     });
    //   })})
    // )
    // .subscribe(
    //     mainProfile => {
    //       this.mainProfileCleint = mainProfile;
    //     }
    // );


    // if (this.mainProfileCleint){
    //   this.unsubscribe$ = this._post.getRecommends
    //   (this.mainProfileCleint.id!, 0, 2).subscribe(result => {
    //     this.posts = [];
    //     this.posts = result;
    //     this.posts.forEach(item => {
    //       if (!item.answers){
    //         this._post.getComments(item.id!).subscribe(res => {
    //           item.answers = res;
    //         });
    //       }
    //     });
    //   });
    // }
  }

  getAvatar(avatar: any) {
    return resolveAvatarUrl(avatar);
  }


  // getAddress(){
  //   if (this.profileStoreMainProfileClient$) {
  //     return this.profileStoreMainProfileClient$?.address?.city;
  //   } else {
  //     return 'Не указан';
  //   }
  // }
  getCity(address: IViewAddress) {
    if (address) {
      return address.city;
    } else {
      return '';
    }
  }

  getStreet(address: IViewAddress) {
    if (address) {
    return `${address.street}, ${address.home}, ${address.apartment}`;
    } else {
      return '';
    }
  }

  changeAvatar() {
    if (this.mainProfileCleint){
    const modalRef = this.modalService.open(ChangeAvatarUAComponent);
    modalRef.componentInstance.id = this.mainProfileCleint.id;
    modalRef.componentInstance.avatar = this.mainProfileCleint.avatarUrl;
    modalRef.result.then(result => {
      if (result){
        this._loginService.updateProfile(this.mainProfileCleint?.id!);
      }
    });
  }
  }
}
