import {RecordStatus} from "../../enums/recordStatus";
import {subGroup} from "../services/IViewSubGroups";
import {CurrencyType} from "../../enums/currencyType";
import { Comment } from "../../classes/comments/Comment";
import {IViewBusinessProfile} from "../business/IViewBussinessProfile";
import {PaymentMethodType} from "../../enums/paymentMethodType";
import {CouponSnapshot} from "../promo/welcome-coupon";
import { ReviewRewardBookingSnapshot } from '../promo/review-rewards';
import { IRecordLocation } from '../../classes/records/recordLocation';
import { IPendingReschedule } from './IPendingReschedule';
import type { SavedBookingPrice } from '../../../profile-ba/helpers/booking-price';

export interface IViewRecordUser extends INote{
  id: string;
  negotiationRequestId?: string | null;
  isToday: boolean;
  businessProfile: IViewBusinessProfile;
  // status: RecordStatus;
  // start: Date|null;
  // duration: number;
  // price: number;
  // services: subGroup[];
 // statusText?: string;
  currency?: CurrencyType;
 // comments?: Comment[];
 // isCanCancel?: boolean;
  isHasReview?: boolean;
  /** Снимок приветственного купона на записи (сервер считает; здесь только показ). */
  couponSnapshot?: CouponSnapshot | null;
  bookingPrice?: SavedBookingPrice | null;
  /** Призовая запись: отдельный снимок, не купон. */
  prizeSnapshot?: CouponSnapshot | null;
  reviewRewards?: ReviewRewardBookingSnapshot | null;
  methodsPayment: PaymentMethodType[];
  /** Точка графика визита. Нужна календарю переноса. */
  schedulePointId?: string | null;
  location?: IRecordLocation | null;
  /** Просьба ждёт мастера. null — перенос не просили. */
  pendingReschedule?: IPendingReschedule | null;
}

export interface INote {
  status: RecordStatus;
  canCancelAfterAutoCompletion?: boolean;
  start: Date|null;
  duration: number;
  services: subGroup[];
  comments?: Comment[];
}
