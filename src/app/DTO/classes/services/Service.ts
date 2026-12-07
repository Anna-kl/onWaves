import {Gender} from "../../enums/gender";
import {PaymentForType} from "../../enums/paymentForType";
import {ServiceStatus} from "../../enums/serviceStatus";
import {subGroup} from "../../views/services/IViewSubGroups";
import {IViewImage} from "../../views/images/IViewImage";
import { IPrice } from "../../views/services/IPrice";
import { WorkLocationType } from "../../enums/workLocationType";

export class Service implements subGroup{
  name: string;
  gender: Gender[];
  profileUserId: string;
  serviceStatus: ServiceStatus;
  dateModified: Date;
  categoryId?: number;
  price: IPrice;
  paymentForType: PaymentForType;
  prepayment?: boolean;
  about?: string;
  duration?: number | null;
  groupServiceId: string|null;
  id: string|null;
  message?: string;
  isChecked?: boolean;
  images?: IViewImage[];
  isTimeUnlimited?: boolean;
  /** Характер услуги (backend 2026-07-19): один из форматов работы профиля. */
  workLocationType?: WorkLocationType | null;
  /** Точки, где оказывается услуга «на месте». Пусто — все точки профиля, пока их одна. */
  fixedPointIds?: string[] | null;
  negotiateMobileVisit?: boolean;
  allowScheduledBooking?: boolean;
  constructor(id: string|null, name: string, gender: Gender[],profileUserId: string, price: IPrice,
              paymentForType: PaymentForType,groupServiceId: string|null,
              about?: string,  duration?: number | null, isTimeUnlimited?: boolean, categoryId?: number, isChecked?: boolean  ) {
    this.serviceStatus = ServiceStatus.Active;
    this.prepayment = false;
    this.dateModified = new Date();
    this.name = name;
    this.gender = gender;
    this.price = price;
    this.paymentForType = paymentForType;
    this.duration = duration;
    this.profileUserId = profileUserId;
    this.id = null;
    this.about = about;
    this.groupServiceId = groupServiceId;
    this.isTimeUnlimited = isTimeUnlimited;
    this.id = id;
    this.categoryId = categoryId;
    this.isChecked = isChecked;
  }

  setCheck(flag: boolean){
    this.isChecked = flag;
    return this;
  }

}
