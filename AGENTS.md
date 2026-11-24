# OnWaves — инструкция для агентов

Рабочий скилл вёрстки/Angular/RxJS: `.cursor/skills/onwaves-front/`. Соседи: Flask `D:/Project/Flask Api/.cursor/skills/onwaves-flask/`, бэк `D:/Project/OcpioServer/.cursor/skills/onwaves-service-ocpio/`.

Это фронтенд-репозиторий [onwaves.online](https://onwaves.online): двусторонний агрегатор услуг с онлайн-записью, кабинетом мастера и маркетинговым контуром привлечения. Читай этот файл целиком перед правками в незнакомой зоне. Не «причёсывай» легаси, пока задача этого не требует.

**Стек:** Angular 16 + Universal SSR (`@nguniversal/express-engine`), NgRx 16, PrimeNG, ng-bootstrap, Yandex Maps v3, SignalR, кастомный PWA (`/sw.js`). Пакет: `main-site-ocpio`. Проект в `angular.json`: `MainSiteOcpio`. Локаль: `ru`.

**Бэкенд (не в этом репо):** `https://onwaves-server.online/v1/api/`. AI-сервис: `{UriAI}` → prod `…/flask-api/api/`. Хабы: `{hubUri}hubs/orders`.

---

## 1. Продукт (результат аудита)

OnWaves — **маркетплейс записи**, не платёжный шлюз и не классифайды.

| Сторона | Кто | Что получает |
|---------|-----|----------------|
| Спрос (UA) | Клиент | Поиск мастера/салона, свободные слоты, запись без звонка, свои записи, чат, уведомления |
| Предложение (BA) | Мастер / салон | Публичная страница по slug, прайс, график, галерея, лента, промо-офферы, CRM клиентов, запись 24/7 |
| Платформа | OnWaves | SEO-витрина, PWA, Метрика, лендинги набора, уведомления (SMS / MAX / Telegram / Web Push) |

**Позиционирование на витрине:** местные мастера (Кашира, Ступино, Озёры, Домодедово и выезд дальше), «запись онлайн без переписки», «без звонков и комиссий». Категории шире красоты: потолки, сантехника, бытовые услуги. Монетизация на витрине — **бесплатный вход**. `/oplata` — способы оплаты мастера для клиента, не эквайринг OnWaves.

Живые тексты брать из шаблонов, не из снимка сентября. Главная: h1 «Местные мастера. Запись онлайн — без переписки.» Title роута: «Мастера Каширы — онлайн-запись без переписки».

**Контуры, которые нельзя смешивать:**

1. **Саморегистрация BA** — `/landing` (гость; авторизованного уводит гард на `/`). Оффер «Принимайте записи 24/7 — бесплатно и без комиссий», CTA «Стать мастером бесплатно». ИИ-агенты на этом экране — следующий слой, не текущий продукт.
2. **Ручной набор** — `/masters`. Оффер «Страница с записью, реклама и купон — за наш счёт»: первые 10 мастеров, неделя показов в Директе на город мастера за счёт OnWaves, купон на первую электронную запись нового клиента (200 ₽ от 1 500 ₽, 300 ₽ от 2 000 ₽, 500 ₽ от 7 000 ₽; скидку платит OnWaves). Собирает Анна лично. CTA в Telegram (`t.me/ANUTTA_K`) и MAX. События: `profiles/get-landing-event` (`masters_click_telegram`, `masters_click_max`). Заход на страницу не оповещает. Блок «Личная помощь с поддержкой ИИ» — тексты, обложки и рекламные материалы, не «ИИ-агенты продвигают» и не «первым 50 страница бесплатно».
3. **Промо в кабинете BA** — `/ba-edit/:id/promo`, API `landing/`. Оффер на публичном профиле. Это не `/landing` и не `/masters`.
4. **Публикации акций** — `GET promotions/publications`. Один ответ кормит главную, карточку, услуги и окно купона. Суммы, пороги и срок — поля сервера (`welcomeOfferLine`, `welcomeDeadlineText`), не константы лендинга. Дата конца исключительная, календарь Москвы: «1 декабря 00:00» — последний день 30 ноября.
5. **Розыгрыш** — `/giveaways/:code`. Призы и правила с API. Не переписывать его текстами купона или `/masters`.

Живой рекламный профиль: `/cellings`.

**Каналы:** Яндекс.Метрика `102514111`, Яндекс.Директ (вне этого репо), VK Ads Top.Mail.Ru `3792159`, VK `vk.com/club238581537`, Telegram `t.me/onwaves`, почта `askme@onwaves.online`. Google Analytics / gtag **в рантайме не подключены** (`measurementId` в env — мёртвый хвост Firebase). Не добавляй пиксели «на всякий случай».

---

## 2. Роли, сессия, URL

### Роли (`UserType`)

- `User` (0) — UA, клиент. Кабинет: `/profile-user/:id`, `/page-user/:id`.
- `Business` (1) — BA, мастер/салон. Редактор: `/ba-edit/:guid/…`. Календарь записей: `/notes/:guid`. Хаб: `/cabinet-ba`.
- `Admin` (2).

Один аккаунт может держать несколько профилей. Активный профиль — cookie `profileId-ocpio`.

### Cookies (префикс `ocpio` — легаси-имя продукта)

| Cookie | Смысл |
|--------|--------|
| `auth-token-ocpio` | JWT (не HttpOnly; кладётся из JS) |
| `profileId-ocpio` | GUID активного профиля |
| `uuid-ocpio` | отпечаток устройства |

Сессия поднимается в `APP_INITIALIZER` → `initializeAuth` → `LoginService.checkCookie()` → `POST auths/uuid` **до** роутера (`initialNavigation: 'enabledBlocking'`). Не ломай этот порядок: `profileEditGuard` ждёт `isLoad$`.

С 03.11.2026 сессия продлевается по активности, повторный вход — после 30 дней бездействия. `RememberedSessionService` сохраняет каждый новый JWT и cookies на 30 дней; `SessionRenewalInterceptor` обновляет только уже переданный Bearer для своего API, гостям авторизацию не добавляет. `isLoad$` выставляется после загрузки выбранного профиля в NgRx. Выход отзывает серверную сессию (`POST auths/logout`). Контракт и порядок выкладки: `docs/backend/remembered-auth-session-2026-11-03.md`.

Гарды: `src/app/guards/profile-edit.guard.ts` (JWT + профиль в NgRx), `redirect-authenticated-from-landing.guard.ts` (`/landing` → `/` если есть cookie).

Гость может записаться: `POST auths/quick-register` (см. `docs/backend/guest-booking-quick-register.md`) через `booking-contact-modal`.

### Заполнение существующего профиля через локальный редактор

По указанию Анны от 03.11.2026: для разрешённого заполнения профиля использовать `http://localhost:4200`, вход по телефону мастера; в текущем локальном окружении тестовый код — `1111`. Это не код для продакшена. Порядок входа, проверки профиля и сохранения: [плейбук локального редактора](docs/guides/local-profile-editor.md). Если после принятия кода появляется «Представьтесь, пожалуйста», существующий профиль не выбран: новую регистрацию и дубликат не создавать, сначала выяснить привязку телефона к существующему аккаунту.

Доработка демо-редактора (nullable длительность, обратимый архив услуг, видимость/порядок портфолио, owner-only чтение): [контракт](docs/backend/demo-profile-drafts-2026-11-03.md). Не включать запись с неподтверждёнными длительностями и не подменять архив удалением. Локальное сохранение не подтверждает выкладку production.

### Публичный URL — slug, не GUID

Карточка мастера: `https://onwaves.online/{link}`. Параметр `:id` в `ProfileBARouting` — это **link**. Резолв: `ProfileService.translateLink` → `GET profiles/translate-link/{link}` → GUID в `ProfileDataService.transferId`.

Редактор всегда по GUID: `/ba-edit/{guid}/uslugi`.

Зарезервированные slug (нельзя как `profile.link`, не класть в sitemap): `catalog`, `landing`, `masters`, `search`, `static`, `ba-edit`, `profilebisacc`, `cabinet-ba`, `sitemap.xml`, `robots.txt`, `giveaways`, `admin`, `calculator-order`, `calculator-orders`. Демо-slug `developer`, `user-example`, `bussiness` — отдельно, в `NOINDEX_PROFILE_SLUGS`: страница открыта (200), `noindex, follow`, нет в sitemap и `/catalog`. Критерий ссылки: один сегмент без `/ ? # :` и пробелов, длина ≤ 120.

`ProfileBAModule` импортирует `ProfileBARouting` **раньше** `ProfileBANotesRouting`, иначе slug `notes` перехватит воронку записи.

---

## 3. Карта репозитория

```
src/app/
  auth/              LoginService, initializeAuth
  baedit/            кабинет BA (ленивый BaEditModule + ProfilebisaccModule)
  profile-ba/        публичный профиль + воронка записи + калькулятор + /notes
  profile-user/      кабинет UA
  pages/             главная (витрина мастеров), /landing, /masters, чат
  giveaways/         публичный розыгрыш, баннер, назначение выигрыша
  promotions/        публикации акций и страница условий
  calculator-orders/ заказ клиента и мастера по смете
  owner-operations/  реестр акций и выплат владельца
  search/            расширенный поиск и выдача
  maks/              CRM клиентов (/clients)
  static/            help, политики, о сервисе
  common/            календарь, карты, лента, альбомы, адрес, видео
  components/        модалки регистрации, OTP, уведомления
  ngrx-store/        сессия, BA на просмотре, уведомления, AI, ссылки
  DTO/               classes / views / enums / requests
  ssr/               preload, HTTP timeout, SSR interceptors
  guards/
src/services/        HTTP-клиенты API (не путать с src/app/services/)
src/helpers/
src/enviroments/     опечатка в имени папки — не переименовывать
src/sw.js            кастомный service worker (не ngsw)
server.ts            Express SSR, sitemap, robots, HTML-кеш
```

Живые маршруты BA-редактора объявлены **внутри** `ba-edit.module.ts` и `profilebisacc.module.ts` (префикс уже в `app-routing`). Файл `ba-edit-routing.ts` — легаси; не подключай его заново и не синхронизируй вслепую.

HTTP-сервисы живут в `src/services/*.ts`. URL: `environment.Uri + '{resource}/'`. Авторизацию **не** вешает глобальный interceptor: каждый метод сам клеит `Authorization: Bearer {token}` из cookie/аргумента. Не «улучшай» это перехватом, пока явно не попросили.

Конверт API: `IResponse { message, code, data }`. Смотри `code`, не только HTTP-статус.

---

## 4. Маршруты

| Путь | Что | Индекс |
|------|-----|--------|
| `/` | Главная: поиск, категории, публикации акций, баннер розыгрыша, все действующие мастера | да; HTML `no-store`, в 60-секундный кеш не класть |
| `/landing` | Лендинг саморегистрации мастера | да, гости |
| `/masters` | Ручной набор: страница, реклама и купон для первых 10 | да |
| `/giveaways/:code` | Розыгрыш (`dynamicSeo` + `dynamicHit`) | да, только если `giveawayIndexable`; иначе noindex. Не кешировать |
| `/search/extsearch` | Форма расширенного поиска | **noindex**, в sitemap нет (в первом HTML нет своего h1) |
| `/search/result`, `/search/extsearch/:search` | Выдача | **noindex** + Disallow |
| `/:slug` | Публичный профиль (`dynamicSeo` + `dynamicHit`) | да, кроме демо-slug |
| `/:slug/lenta` | Лента постов | через профиль |
| `/:slug/akcii`, `/:slug/usloviya` | Условия акции профиля | `akcii` в индексе только при заполненном организаторе; места — noindex, пока организатор не указан |
| `/:slug/choose-service\|choose-date\|confirm-record*` | Воронка записи | **noindex**, не кешировать SSR |
| `/ba-edit/:id` | Редактор: корень, contacts, rubric, uslugi, galereya, schedule (неделя/день/шаблон), oplata, promo, orders, arenda-* | noindex + Disallow |
| `/calculator-order/:quoteId`, `/calculator-orders` | Заказ по смете | noindex + Disallow, не кешировать |
| `/static/promotions/:id` | Условия публикации акции | noindex, не кешировать |
| `/admin/operations`, `/admin/giveaways` | Выплаты владельца и назначение выигрыша | noindex; SSR без сумм и без персональных данных |
| `/profilebisacc/:id` | «Как видит клиент» | noindex |
| `/notes/:id` | Календарь записей BA | noindex |
| `/cabinet-ba` | Хаб кабинета BA | noindex |
| `/clients` | CRM | noindex |
| `/chat-page` | Чат (REST; SignalR закомментирован) | noindex |
| `/notification` | Список уведомлений | noindex |
| `/catalog` | HTML-каталог ссылок (собирает `server.ts`) | да |
| `/static/oservice\|help\|pravila\|policies\|kupon` | Статьи и условия купона | открыты; в sitemap сейчас только oservice, help и `/help/grafik` |
| `/static/settings` | Настройки (нужен гард) | noindex |

Редиректы закладок: `/grafik/:id` → `ba-edit/:id/schedule`, аналогично `oplata`, `galereya`.

---

## 5. Команды

```bash
npm start                 # ng serve, 127.0.0.1:4200, API → localhost:5001
npm run dev:ssr           # Universal dev
npm run build:ssr         # браузер + server
npm run serve:ssr         # node dist/MainSiteOcpio/server/main.js
npm run prerender         # сейчас только "/"
npm test                  # Karma/Jasmine; большинство spec — пустые заготовки CLI
npm run generateMenu      # node ./node/categories/generateCategories.js
```

Окружения: `src/enviroments/environment.ts` (dev) и `environment.prod.ts`. `ng build` подменяет через `fileReplacements`.

| Ключ | Dev | Prod |
|------|-----|------|
| `Uri` / `UriFoto` | `https://localhost:5001/v1/api/` | `https://onwaves-server.online/v1/api/` |
| `hubUri` | `http://localhost:5000/` | `https://onwaves-server.online/` |
| `UriAI` | `http://127.0.0.1:8000/api/` | `https://onwaves-server.online/flask-api/api/` |
| `siteUrl` | всегда `https://onwaves.online` | то же; **не брать из Host** |
| `domain` | `localhost` | `onwaves.online` |

`server.ts` **не импортирует** `environment`: отдельный бандл подтянул бы localhost. `SITE_URL` и `SITEMAP_API_URL` дублируются константами. Меняя домен — правь оба места.

---

## 6. Жёсткие правила

### SSR и гидрация

- Любой `window` / `document` / `scrollIntoView` / localStorage / cookie-запись — только под `isPlatformBrowser`. Иначе упадёт Universal.
- `provideClientHydration()` включает HTTP transfer cache: GET с SSR не должны без нужды дублироваться на клиенте.
- HTML-кеш в `server.ts`: TTL 60 с, max 500. **Запрещено** кешировать `/choose-date`, `/confirm-record(2)`, `/giveaways`, `/calculator-order(s)`, `/static/promotions`, `/admin`, `/page-user`, `/profile-user`. Слоты и фазы розыгрыша устаревают быстрее минуты. `/` и `/giveaways` отдают `Cache-Control: no-store`. HTML, в котором есть фаза розыгрыша, `entriesCloseAt` или карточка `hs-card-offer--giveaway`, в кеш не класть — даже если это главная.
- Живые чтения (отзыв, заказ по смете, согласия) не должны оставаться в HTTP transfer cache: уникальный query `read`, как `freshRead()`. Публикации акций и розыгрыш в браузере идут через `HttpBackend`, мимо снимка SSR.
- SSR HTTP timeout 5 с (`ServerTimeoutInterceptor`, только `AppServerModule`). Рендер не должен ждать вечно; данные догрузятся в браузере.
- На SSR нет пользовательских cookie → всегда анонимный HTML. Не клади персональные данные в серверный рендер «чтобы быстрее».
- Preload (`NetworkAwarePreloadStrategy`): только `data.preload`, только браузер, только с JWT, не на медленной сети. Рекламному гостю на профиле кабинет в фон не тащить.
- Падение SSR → отдать CSR `index.html` с 200, не 5xx. **Исключение `/cellings`:** оболочка без `h1` и без «Рассчитать стоимость» в body снова покупает пустоту — см. плейбук рекламного slug.
- `www.onwaves.online` → 301 на apex. Хост `ssr.onwaves.online` — `Disallow: /` и `X-Robots-Tag: noindex`. Метрика на нём выключена.
- Публичный профиль на SSR всё ещё делает много запросов. Агрегат `GET public-profiles/{link}/bootstrap` — в `docs/public-profile-performance-backend.md`, **ещё нет в API**. Не пиши фронт под него, пока бэк не отдаёт контракт.

### SEO

Стратегия органики (что индексируем и зачем, правила разметки, карта сайта, перелинковка, измерение, красные линии) — `D:/Project/Onwaves-manage/skills/onwaves-seo/SKILL.md`. Здесь — только контракт кода витрины; не дублируй туда и оттуда.

Приёмка версии, баг витрины, воронка записи и приветственные купоны — `D:/Project/Onwaves-manage/skills/onwaves-qa/SKILL.md`. В проходе «только проверить» код не правь.

Контракт первого HTML, который нельзя откатить (проверка 22.09, города потолков с тех пор включают Домодедово):

- Обычный профиль, например `/mary`: свой title с именем и городом, один `h1` — имя, свой description, каноникал без query, один `ld-json-page`. Класс `landing-skel` остаётся в CSS, элемента каркаса нет.
- `/cellings`, в том числе с UTM: потолочный title, один `h1` «Сколько будет стоить ваш натяжной потолок?», в body «Рассчитать стоимость» и города Кашира, Ступино, Озёры, Коломна, Домодедово. Запасной title оболочки: «Натяжные потолки — Кашира, Ступино, Озёры, Коломна и Домодедово — OnWaves». Каноникал без query. Пустой фолбэк узнаётся по дефолтному title `index.html` («салоны красоты») — такой HTML в кеш не класть.
- Купоны и акции витрины не хардкодить. Суммы, пороги и срок приходят в `GET promotions/publications` и в полях welcome-кампании. Текст — `welcomeOfferLine`, срок — `welcomeDeadlineText` (календарь Москвы, дата конца исключительная). Условия одного мастера не подставлять другому. Окно «Не сейчас» и блок условий у услуг не заменяют серверный текст. Суммы с `/masters` (200 / 300 / 500) — оффер набора, не подпись чужой карточки.

Единая точка тегов: `src/services/seo.service.ts`. На каждой навигации `AppComponent.collectRouteSeo` читает `data` маршрута.

- `title` / `description` / `noindex` / `ogType` — в `data` роута.
- `dynamicSeo: true` (публичный профиль): AppComponent ставит только canonical + robots; title/OG/JSON-LD ставит компонент **после** ответа API (`page-user-ba`). Иначе общий `update()` затрёт уже правильные теги дефолтом.
- `update()` обязан перетирать **все** поля, включая откат к дефолту. SPA не перезагружает документ — description карточки иначе утечёт на `/static/help`.
- Canonical = `environment.siteUrl` + путь, **без query** (utm, `?action=register`).
- JSON-LD: один `<script id="ld-json-page">`. Профиль — `schema.org/LocalBusiness`. Главная — один граф Organization + WebSite, без SearchAction (`home-jsonld.ts`): выдача поиска закрыта. На уходе со страницы сбрасывать.
- В sitemap из статики только `SITEMAP_ROUTES`: `/`, `/landing`, `/masters`, `/catalog`, `/static/oservice`, `/static/help`, `/help/grafik`. Форма `/search/extsearch` — noindex и в карту не входит. Розыгрыш индексируется точечно (`giveawayIndexable`: есть редакция правил, для входа из VK — ссылка на пост), в статический sitemap его не добавлять пачкой. Кабинеты, выдача поиска, шаги записи, заказы по смете, `/admin` — `noindex` + Disallow.
- Если URL уже в индексе Яндекса, а нужно выкинуть: сначала снять Disallow, чтобы робот увидел noindex, потом вернуть. Комментарий в `robots.txt`.
- `Clean-param` лежит в группе `User-agent: *`. Отдельную группу `User-agent: Yandex` не заводить — Яндекс тогда проигнорирует все Disallow выше.
- Новую публичную страницу: `data.title` + `description`, запись в `SITEMAP_ROUTES` (`server.ts`), не забыть `noindex` если это кабинет.
- Дефолтный OG-image: `/assets/img/jpg/logo.jpg` (временный, не 1200×630). Не подставляй его как `og:image` карточки, если есть фото профиля.

### Аналитика

- Счётчик Метрики `102514111`, `defer:true`; Top.Mail.Ru (VK Ads) `3792159` — только загрузчик, без авто-`pageView` и без `pid`. Хиты только из `AnalyticsService.trackPage`.
- Статические страницы: хит шлёт `AppComponent` на `NavigationEnd`.
- `data.dynamicHit: true`: хит шлёт **компонент** после своего title. Иначе в Метрику уйдёт прошлый `document.title`.
- Цели: `trackEvent(category, action, …)` → `ym reachGoal` и `_tmr reachGoal` с тем же `action`. Запись: `add_record` и общее `client_contact` (`trackBooking`). Рядом `click_call` и `click_message` — тоже с `client_contact`. Калькулятор: `calculator_start` (новый расчёт, не само открытие панели; Метрика `637119448`), `calculator_complete`, `calculator_max`, `click_video` — те же имена в `GET profiles/get-reference/{id}`. «Записаться на замер» — отдельная цель `calculator_record`. **Один раз на расчёт** (`helpers/calculator-events.ts`). Розыгрыш: `giveaway_*` через `trackGiveaway`, без телефона, имени и токена; вызов сам цель в кабинете Метрики не создаёт. «Условия акции» — `promo_terms_open`. `?test=1` и визит мастера или администратора — тестовый визит, не боевая когорта. Новую цель заводи в Метрике, в кабинете VK Ads **и** в коде; не изобретай gtag. Стейджинг и localhost молчат (`isAnalyticsHost`).
- Рекламные метки `/cellings` не смешивать: `potolki_search` — живой поиск `713764394`; `potolki_epk` — остановленная РСЯ `713412394`. Допуск по отказу и `calculator_start` смотреть на новой когорте и отдельно по `potolki_search`, не средним за август и не окном 11–17.09.
- `/masters`: параллельно Kafka/Telegram через `ProfileService.sendLandingEvent`. Только в браузере. Ошибки глотать (`.subscribe({ error: () => {} })`) — лендинг не должен падать из-за учёта.
- Не считать стейджинг `ssr.onwaves.online`.

### Запись и слоты

Цепочка: `/:slug` → `choose-service` → `choose-date` (черновик в sessionStorage `choose-date-selection:…`) → `confirm-record` → `POST records/add-user/{masterId}`.

- Слоты: `schedule.service.ts` → `services/get-free-slot-detailed/{id}` (клиент). Не расходись с `days-in-month` — см. `docs/backend/booking-free-slots-consistency.md`.
- Несколько услуг и почасовые часы собирает `booking-service-selection.ts`. На шаге даты виден только приветственный купон. Купон из Telegram не подмешивает другие акции и несёт свои услуги через запись.
- Форматы работы: `WorkLocationType` Fixed=0, Mobile=1, Online=2. Mobile на записи требует адрес клиента (`IRecordLocation`). Точки приёма — `docs/backend/fixed-points-2026-10-28.md`.
- График мастера — неделя / день / шаблон. Конец интервала может быть 00:00 следующих суток; это явный конец, не баг. Перерывы — `docs/backend/schedule-break-closed-hours-2026-10-20.md`.
- В журнале запись может нести снимок акции: `giveaway_prize`, `promo_seat`, `welcome`, `legacy_coupon`, `master_discount`, `review_reward`. Не подменяй вид скидки соседним контуром.
- Не кешируй HTML/слоты агрессивно. Не показывай «окна», которых API уже не отдаёт.
- Перенос мастером — `POST records/reschedule/{profileId}`: слот меняется сразу, клиенту уходит уведомление. Перенос клиентом — `POST records/reschedule-requests/{clientProfileId}`: время визита двигается после подтверждения мастера. Контракт `docs/backend/client-reschedule-request-2026-11-23.md`. Из кабинета клиента мастерский `reschedule` не вызывать.

### Калькулятор и смета

Плеер анкеты — `profile-ba/components/calculator-player/*`, API `v1/api/calculators` (`by-profile`, `quotes`, `quotes/{id}/answers/{stepId}`, `quotes/{id}/leads`). Решение по схеме — `OcpioServer/docs/CALCULATOR-SCHEMA-V3-2026-09-15.md`.

- **Цену клиент не считает.** Текущий вопрос, активный путь, количества, строки сметы и итог приходят с сервера. Ни арифметики, ни ставок, ни «пересчитаем локально, чтобы не мигало» на фронте быть не должно.
- Проход хранит сервер: `quoteId` + токен в заголовке + `revision`. Quote создаётся при открытии плеера, ключ `ow-calc-quote:{profileCalculatorId}` в `localStorage`. F5 восстанавливает текущий шаг по quote, а не начинает заново; повтор запроса с тем же `requestId` не создаёт второй лид; расхождение ревизии — 409: показываем актуальный шаг, а не молча перезаписываем ответ.
- Идентификаторы шага и экземпляра (помещения) приходят полями. Не разбирай их из строки и не собирай на клиенте.
- Результат бывает трёх видов: цена; «от X ₽» с перечнем позиций, которые мастер оценит на замере; расчёт недоступен. Третий — поломка настройки, а не обычная заявка: не рисуй его как второй.
- Ответ на анкету — не запись. По итогу всегда CTA «Записаться на бесплатный замер»: воронка по `measurementServiceId`, иначе услуга с «замер» в имени или `/choose-service`. Правил слотов это не меняет.
- После итога нижняя зона плеера — одна закреплённая кнопка записи с суммой под ней; поле ввода скрыто. Лид без записи — запасной путь за ссылкой, не вторая кнопка того же веса.
- Расчёт едет в запись: `goRecord()` пишет снимок `helpers/calculator-handoff.ts` (`sessionStorage`, ключ `ow-calc-handoff`, привязка к `profileId` мастера, TTL 6 ч), `confirm-record` дописывает его в комментарий и чистит после создания записи. Это мост до серверной связи quote ↔ record — `Onwaves-manage/docs/calculator-to-record-2026-09-16.md`.
- «Написать мастеру» — вторая кнопка итога, контурная, под записью. Пока ведёт в MAX мастера (`getMaxUrl(профиль.max)`; нет MAX — нет кнопки). Вкладка открывается синхронно в обработчике клика; расчёт мастеру шлёт бот OnWaves (`CalculatorService.notifyMaster`, `POST quotes/{id}/master-notify`), клиенту в буфер — первое сообщение с номером расчёта. Решение — `OcpioServer/docs/CALCULATOR-MAX-HANDOFF-2026-09-16.md`.
- Плеер — фиксированный слой (`calculator-stage.ts`) между шапкой `.hmenu` и нижним меню `.mob-nav` (z-index 9999): `top` + `bottom`, не рассчитанная высота. Новый фиксированный слой поверх страницы — добавь его в расчёт, иначе он закроет поле ввода.
- Положение панели от прокрутки страницы не зависит: пересчёт только на resize, слушатель `scroll` не вешать. Пока панель открыта, страница заблокирована (`lockPageScroll`).
- Анимация выезда — только `transform`. Фокус внутри панели — только `focus({ preventScroll: true })`: обычный `focus()` прокручивает хост и гасит выезд, это видно как дрожание. Если панель встаёт на место заглушки «Загружаю вопросы…», второй раз не выезжает (`animateIn`).
- Перенос хоста в `body` и возврат в `ngOnDestroy` (`liftStageToBody` / `restoreStageHome`) держатся на том, что `BrowserAnimationsModule` снимает узлы после `ngOnDestroy`. Без модуля анимаций закрытый плеер остаётся висеть в DOM — не убирай модуль, не проверив закрытие.
- SSR: публичный `GET by-profile` допустим под общим таймаутом `ServerTimeoutInterceptor`; `quote` на сервере не создаётся; персональный проход в 60-секундный HTML-кеш `server.ts` не попадает.
- Легаси: `profile-ba/components/cellings-offer/*`, `helpers/cellings-offer.ts` и ветка `isCellingsProfile` — форма под одного мастера. Удаляются после настройки калькулятора на боевом профиле; новые правки туда не вносим. Slug `/cellings` — адрес в объявлениях Директа, его не трогаем.
- **Допуск `/cellings` при живом расходе** (18.09.2026): контракт первого HTML (title, один `h1`, кнопка, города) не переписывать заново. Города запаса — пять, с Домодедово. Незакрыто с того допуска: CTA выше сгиба на 390 (`cellingsHero`: тело → обложка при ≤767), CSR-фолбэк с оффером в body, клик калькулятора на проде, отказ < 60% / `calculator_start`. Зелёный `curl` ≠ закрытый допуск. Подробности — плейбук ниже и `D:/Project/Onwaves-manage/docs/cellings-admission-live-spend-2026-09-18.md`.

### Акции, розыгрыши, заказы по смете

- Публикации: `PromotionPublicationsService`, `GET promotions/publications`. Плейсменты включают `home_featured`, `home`, карточку мастера, услуги, `coupon_popup`. Сортировка по `priority`. Ошибка чтения гасит объявления и не возвращает снятый легаси-баннер. На главной закреплённый пост розыгрыша уступает `home_featured`.
- Условия публикации — `termsUrl` и `/static/promotions/:id` (noindex). Условия на профиле — `/:slug/akcii` и `/:slug/usloviya`. Индекс `akcii` включается только когда в коде заполнен организатор (`organizerReady`).
- Розыгрыш: `GiveawaysService`, страница `giveaways/giveaway-page`. Предпросмотр `/admin/giveaways/preview` и назначение `/admin/giveaways` — noindex; назначение за `ownerOperationsGuard`. Заголовки фаз для кампании Светланы зашиты в `phaseHeadline`; у остальных кампаний свои короткие статусы, не копировать «два приза Светланы» на чужой код.
- Заказ по смете — не анкета. Клиент: `/calculator-order/:quoteId` (токен только в браузере, `sessionStorage` `ow-order-token:{quoteId}`) и список `/calculator-orders`. Мастер: `/ba-edit/:id/orders`. Цену, купон и подарок считает сервер. `409` и смена подарка — показать актуальные условия, не перезаписывать молча. SSR эти экраны не считает.
- Выплаты: `/admin/operations`. Доступ не у роли Admin, а у аккаунта с claim владельца. SSR не запрашивает суммы. Контракт — `docs/backend/owner-operations-2026-11-04.md`.
- Отзыв клиента может содержать фото и видео; медиа заменяют целиком. Купон за отзыв остаётся в кошельке кабинета, даже если отзыв с публичной страницы удалили. Публичный `/:slug/reviews` по-прежнему noindex.

### Чаты

Решение — `OcpioServer/docs/CHATS-MASTER-THREADS-2026-09-16.md`.

- **Переписка одна на пару «клиент × профиль мастера».** Услуга, акция, расчёт и запись — карточки внутри неё, а не отдельные чаты. Любая кнопка «Написать» ведёт в тот же тред.
- Отправитель определяется сервером по JWT. Id профиля в URL как отправителя не использовать.
- Пока чата нет, «Написать» ведёт в MAX или Telegram мастера. `services/master-chat.service.ts` и `DTO/views/chat/IMasterChat.ts` — заготовка под чат, не подключать без API тредов.
- Гостевой вход — только через `QuickSessionService` (`services/quick-session.service.ts`): куки, стор, согласие — один код для записи и сообщения. Сессию для существующего номера сервер не выдаёт; фронт её не домысливает.
- Старая `/chat-page` (`pages/chat-main`) — легаси: без авторизации, без сортировки, `HH:MM` показывает месяц. Не развивать — переписывается по разделу 9.2 ТЗ.
- Времена в чатах — `HH:mm`.

### Состояние

NgRx-ключи **не переименовывать** (опечатки — часть контракта сессии):

| Ключ | Смысл |
|------|--------|
| `modeleReducerPoint` | сессия: token + `profileMainClient` |
| `baClientReducer` | открытый BA на просмотре |
| `checedIdClient` | выбранный клиент в CRM/notes |
| `updateGallery` | флаг грязной галереи |
| `notification` | инбокс |
| `link` | редирект после логина |
| `aiStore` / `aiReducer` | голосовой ассистент записи |

Рядом — `BehaviorSubject` на `LoginService`: `isAutentificate$`, `isLoad$`, `allProfiles$`. Для «залогинен ли» в гарде — cookie JWT + store, не один только Subject.

### PWA и пуш

Кастомный `/sw.js`, кэш `onwaves-cache-v5`. Регистрация в проде из `app.component.ts`. Logout **не** unregister SW (подписка переживает выход). VAPID — `environment.publicKey`. Не переключай на `@angular/service-worker` без отдельной задачи.

---

## 7. Глоссарий (не переводить в «правильный английский»)

| Термин в коде | Смысл |
|---------------|--------|
| BA | Business Account, мастер/салон |
| UA | User Account, клиент |
| uslugi | услуги / прайс |
| grafik / schedule | график работы; роут уже `schedule` |
| galereya | портфолио |
| oplata | способы оплаты BA |
| lenta | посты профиля |
| arenda | почасовая / услуга-аренда |
| notes | журнал записей BA |
| profilebisacc | превью «глазами клиента» |
| maks | модуль CRM (`/clients`) |
| ocpio | старое имя в cookies/package |
| IViewBussinessProfile | главное view профиля (опечатка в имени — не трогать) |
| workLocation | стационар / выезд / онлайн |
| promo / landing (API) | промо-офферы на карточке BA, не URL `/landing` |
| publications | витринные акции из `promotions/publications` |
| giveaway | розыгрыш `/giveaways/:code`; приз в записи — `giveaway_prize` |
| welcome | приветственный купон; текст и срок с сервера |
| quote (калькулятор) | проход посетителя по анкете и снапшот сметы |
| calculator-order | заказ по уже посчитанной смете |
| смета / breakdown | строки расчёта: позиция, количество, цена, сумма |
| `/landing`, `/masters` | маркетинговые посадочные платформы |
| `/cellings` | боевой рекламный slug потолков (Директ); не менять |
| правило допуска | оффер в первом HTML + CTA выше сгиба + отказ/цели; HTML A ≠ воронка D |

Русские имена файлов и папок — легаси, не массово переименовывать. UI-копирайт — русский, тон витрины: коротко, без канцелярита, без обещания комиссии/платежей платформы.

---

## 8. Как писать код в этом репо

- TypeScript strict, шаблоны `strictTemplates`. Кавычки в `.ts` — одинарные (`.editorconfig`).
- Модули NgModule; standalone точечно (например toast). Новый экран кабинета — в существующий ленивый модуль, не в `AppModule`.
- Стили: SCSS рядом с компонентом + токены `src/assets/styles/main/color.scss`. Бренд: `#1f8f8f` / `$green-basic:#006174` / `$green-dark:#043c48`. Не тащи произвольный Tailwind и не подмешивай новую UI-библиотеку.
- Комментарии — **зачем**, на русском, как в `seo.service.ts` / `server.ts` / гарде. Не комментируй очевидное «увеличиваем i».
- Правь минимально. Не рефактори соседние опечатки (`enviroments`, ключи стора, dual auth) в том же PR.
- Два auth-сервиса: `src/services/auth.service.ts` (email/FCM) и `src/app/components/modals/services/auth.service.ts` (`AuthServices`, SMS/MAX OTP, quick-register). Не сливай без задачи.
- Две колонки профиля: публичная `profile-ba/components/column-baprofile` и кабинет `baedit/components/column-baprofile`. Меняй ту, что на экране задачи.
- Карты: `angular-yandex-maps-v3`, ключ в `app.module.ts` (`provideYConfig`). Не подключай Google Maps к витрине.
- После UI-изменения проверь поток глазами: десктоп и узкая мобильная вёрстка. Главная ценность — мобильный заход с рекламы на slug.
- Секреты: ключи Firebase, VAPID, ключи карт уже в репо. Новые секреты в код не класть. Не коммить `.env` бэка.

Контракты, которых ещё нет на бэке, лежат в `docs/` и `BACKEND-REQUEST-*.md`. Фронт под них пиши только если в задаче сказано «бэк уже отдал». Кратко:

| Документ | Тема |
|----------|------|
| `docs/public-profile-performance-backend.md` | bootstrap публичного профиля / booking |
| `docs/backend/booking-free-slots-consistency.md` | слоты месяца = get-free-slot |
| `docs/backend/client-reschedule-request-2026-11-23.md` | клиент просит перенос, мастер подтверждает |
| `docs/backend/guest-booking-quick-register.md` | гостевая запись |
| `docs/backend/owner-operations-2026-11-04.md` | реестр акций и выплат владельца |
| `docs/backend/schedule-master-week-2026-10-19.md` | неделя графика мастера |
| `docs/backend/schedule-break-closed-hours-2026-10-20.md` | перерыв и закрытые часы |
| `docs/backend/fixed-points-2026-10-28.md` | точки приёма |
| `docs/backend/ba-calendar-client-messengers.md` | telegram/max в расписании |
| `docs/max-messenger-backend.md` | поле `max` у BA |
| `docs/work-location-geocode-api.md` | batch geocode |
| `BACKEND-REQUEST-2026-07-29-sitemap-profiles.md` | sitemap — **уже используется** `server.ts` |
| `BACKEND-REQUEST-2026-07-19-service-formats.md` | форматы услуг — в работе/история |

---

## 9. Плейбуки

### Новая публичная страница

1. Роут в `app-routing` (литерал **выше** catch-all `:id` профиля).
2. `data.title` + `description`; кабинет — `noindex: true`.
3. При живых данных с API — `dynamicSeo` + `dynamicHit`, теги и хит из компонента.
4. При необходимости — строка в `SITEMAP_ROUTES` и не в `RESERVED_PROFILE_SLUGS`.
5. Проверить SSR-title (curl / view-source), canonical без query, JSON-LD не протекает на соседний роут.

### Событие воронки / рекламы

1. Метрика и VK Ads: `AnalyticsService.trackEvent` + цель в кабинете Метрики и VK Ads (имя = `action`, сейчас `add_record`).
2. Лендинг набора: ещё `sendLandingEvent(page, option, whoIs)` только в браузере.
3. Не дублируй хит: либо AppComponent, либо `dynamicHit`-компонент.

### Правка публичного профиля

- Не ломай `translate-link` и 404: при отсутствии профиля Express должен отдать 404 + noindex (`profileba.component.ts`).
- Не добавляй N+1 запросов на SSR (альбомы, группы услуг). Сначала переиспользуй кеш `ProfileService` (TTL 30 с + `shareReplay`).
- Запись и слоты — отдельные роуты, их HTML не кешировать.

### Рекламный slug `/cellings` (допуск при живом расходе)

ТЗ Front-кода: `D:/Project/Onwaves-manage/docs/cellings-admission-live-spend-2026-09-18.md`. Контракт `<head>`/`h1`/кнопки **не дублировать** — он в `cellings-first-html-ssr-2026-09-17.md` §5 и §9.

Снимок 18.09: поиск `713764394` **ON**, 2 000 ₽/нед, UTM `potolki_search`; РСЯ `713412394` **SUSPENDED** (`potolki_epk`). Контракт без JS: потолочный title, один `h1` «Сколько будет стоить ваш натяжной потолок?», кнопка «Рассчитать стоимость», города Кашира, Ступино, Озёры, Коломна и Домодедово, нет «салоны красоты», нет `div.landing-skel`. Пятый город не выкидывать как расхождение со старым снимком из четырёх. `patchCellingsHead` по-прежнему чинит только `<head>`, не body.

**Следующий код (не этот документный заход):**

1. Только `cellings` / `cellingsHero`: на ≤767 порядок карточки — тело оффера (h1 → города → лид → цена → кнопки), затем обложка. С 768 фото сверху допустимо, если на 1280 CTA в колонке акции в первом экране. `min-height` Campaign не поднимать. Скелетон по-прежнему не сериализовать.
2. CSR-фолбэк в `server.ts`: сейчас патчится только `<title>`/`og`, в body пусто. Предпочтение: непросроченный удачный HTML `/cellings` из памяти, иначе минимальный каркас (title §5.1, один `h1` §5.2, ссылка «Рассчитать стоимость» на `/cellings` без query). Не подменять глобальный `index.html`. Не маскировать фолбэк кешем каталога.
3. Приёмка клика гостем на проде, не `ng serve`: «Рассчитать стоимость» → граф этого профиля, не `/choose-service` и не `tel:`; «Бесплатный замер» → услуга замера этого мастера; один `h1` на 390 и 1280; `/mary` без регресса (`h1` — имя, акция — `h2`); нет второго JSON-LD и хита Метрики в серверном HTML. Сломанный клик с каркаса `failed`/`absent` — чинить обработчик, не легаси-форму.

**Операционный контур (не код Front, не Директ из этого репо):** пакет поиска не поднимать; РСЯ и VK не включать; пауза поиска — только если повторный `curl` без JS снова без «Натяжные потолки» / `h1` / «Рассчитать стоимость». Расхождение объявления «за 2 минуты» с запретом §5.4 посадкой не лечить.

**Приёмка разведена.** A (первый HTML) уже зелёный — после кода только регресс. B — 390/1280 без скролла видны h1 и кнопка. C — фолбэк Universal всё равно с потолочным title, h1 и кнопкой. D — новая когорта Метрики: отказ `/cellings` < 60% на 50+ визитах, отдельно `potolki_search`, есть `calculator_start`. Пока D красный — допуск закрывать нельзя, даже при зелёном A. CAC/ROAS из этих цифр не считать.

### Правка кабинета BA

- Экран уже в `BaEditModule`. Новый child path — в `ba-edit.module.ts` (не в мёртвом `ba-edit-routing.ts`).
- Нужен гард — он уже на родителе `/ba-edit` в `app-routing`.
- Превью клиента — `profilebisacc`, не подменяй публичный `/:slug`.

---

## 10. Аудит: что сломано / не доделано (не чинить без задачи)

Карта мин, не бэклог «сделай всё». Состав витрины сверен с кодом 22.11.2026; дыры допуска `/cellings` ниже — снимок 18.09, их статус с тех пор в этом файле не перепроверялся.

**Продукт и маркетинг**

- В коде уже есть `add_record`, `client_contact`, `click_call`, `click_message`, цели калькулятора, `promo_terms_open` и `giveaway_*`. Нет отдельных целей на регистрацию BA, CTA `/landing`, поиск, установку PWA и отказ на слотах. `giveaway_*` в кабинете Метрики этим вызовом не создаются.
- **`/cellings` при живом поиске (18.09):** HTML-контракт 17.09 на проде выполняется; допуск воронки не закрыт (отказ 72–84% в старых окнах, клик расчёта не доказан, дыры 390 и CSR-фолбэка). Не чинить ключами Директа и не открывать РСЯ «на статистику».
- GA/gtag не используются; реклама завязана на Директ + Метрику + VK Ads (Top.Mail.Ru). UTM с каноникала снимаются — это правильно для SEO, атрибуция в Метрике и пикселе.
- `/masters` продаёт страницу, неделю Директа и купон для первых 10. `/landing` — бесплатную саморегистрацию. Публикации акций и розыгрыш — ещё два контура. Тексты между ними не переносить. Не возвращать оффер «первым 50» и «ИИ-агенты продвигают».
- Чат без живого SignalR: сообщения через HTTP. Не обещай realtime в UI.
- `oplata` ≠ приём денег платформой.

**Техдолг (трогать только в задаче на это)**

- Папка `enviroments`, ключи стора с опечатками, `IViewBussinessProfile`.
- Два auth-сервиса, две column-baprofile, мёртвый `ba-edit-routing.ts`, модуль `search-page`, статические HTML в `src/static-landing/`.
- SignalR чата закомментирован; AI-навигация в `app.component` частично выключена.
- `SsrHttpLoggerInterceptor` помечен как временный — не размазывай логи на прод без нужды.
- ~130 spec-файлов, почти все пустые. Имеет смысл `booking-date.spec.ts`. Не генерируй новые пустые spec.
- JWT в JS-cookie: XSS читает сессию. HttpOnly — отдельное решение с бэком, не «поправь заодно».
- Кастомный SW вместо ngsw; кэш HTML/навигации чувствителен к выкладке.

**Производительность витрины**

- Холодный SSR профиля исторически был секундами; HTML-кеш 60 с лечит повтор, не первый хит уникального slug (рекламный хвост). Лечится бэкенд-bootstrap, не ещё одним фронтовым waterfall.
- Главный бандл разгружали ленивыми `ba-edit` / `profilebisacc` / chat / clients — не возвращай кабинет в `AppModule`.

**Безопасность / данные**

- API-ключи карт и Firebase в клиенте. Не копируй их в новые места «для удобства».
- Sitemap и `/catalog` отдают публичные `link`+`name`, не GUID и не ПДн.

---

## 11. Definition of done

- Поведение совпадает с задачей на UA **и** BA, если затронут общий стейт.
- Публичные роуты: title/description/canonical/robots проверены, JSON-LD не дублируется.
- Запись: слоты и confirm не регрессировали; гость и авторизованный путь живы.
- SSR не обращается к `window` в новом коде. В HTML-кеш не попали шаги записи, розыгрыш, заказы по смете, условия акций и `/admin`.
- Текст акции, купона и розыгрыша совпадает с ответом API. Суммы `/masters` не подставляются на карточку мастера.
- Метрика: нет двойного хита, title актуальный.
- UI проверен в браузере (не только скриншотом сборки), в том числе узкая ширина.
- Рекламный slug: `curl` без JS содержит оффер; на 390 CTA выше сгиба. Зелёный HTML не подменяет приёмку отказа и `calculator_start`.
- Нет попутного рефакторинга имён, стора и «приведения к английскому».
)
</content>
