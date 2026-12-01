import {subGroup} from "../../views/services/IViewSubGroups";
import {IOptionsRecord} from "./optionsRecord";
import {IRecordLocation} from "./recordLocation";
import type { VisitSource } from '../../../profile-ba/helpers/visit-source';

export interface Record {
  id?: string;
  daysOfScheduleId: string;
  services: subGroup[];
  durationOverrideMinutes?: number;
  comment?: string;
  visitSource?: VisitSource;
  start: string;
  clientId?: string;
  options?: IOptionsRecord;
  serverTime?: string;
  /** Только для старых купонов. Приветственный купон выбирается флагом ниже. */
  couponId?: string;
  /**
   * Просим применить приветственный купон Onwaves. Сумму и право сервер считает сам:
   * ожидаемая скидка нужна лишь чтобы сервер не списал молча другую сумму, чем видел клиент.
   */
  useWelcomeCoupon?: boolean;
  expectedCouponDiscount?: number | null;
  expectedWelcomePolicyVersion?: number;
  /** Занять место акции мастера. Место, право и сумму проверяет сервер. */
  usePromoSeat?: boolean;
  promoCampaignCode?: string;
  expectedPromoDiscount?: number | null;
  /** Запись на назначенный приз. Сервер проверяет право, фронт сумму не считает. */
  prizeAwardId?: string | null;
  expectedPrizeVersion?: number | null;
  expectedPrizeQuoteVersion?: string | null;
  expectedPayableAmount?: number | null;
  confirmedPayableAmount?: number;
  reviewRewardCouponIds?: string[];
  reviewRewardQuoteVersion?: string;
  /**
   * Локация брони (backend 2026-07-19, `Location`). Для выездной услуги — адрес клиента;
   * для «на месте»/«онлайн» шлём `null` (бэк заполняет сам).
   */
  location?: IRecordLocation | null;
}
