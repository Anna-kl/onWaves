import { Location } from '@angular/common';
import { convertToParamMap, Router } from '@angular/router';
import { AccordionComponent } from '../../../common/accordion/accordion.component';
import { PaymentForType } from '../../../DTO/enums/paymentForType';
import { WorkLocationType } from '../../../DTO/enums/workLocationType';
import { subGroup } from '../../../DTO/views/services/IViewSubGroups';
import { ProfileDataService } from '../../services/profile-data.service';
import { GroupServiceComponent } from './group-service.component';

const bookingService = {
  id: 'manicure', name: 'Маникюр', workLocationType: WorkLocationType.Fixed,
  paymentForType: PaymentForType.ForService, duration: 120, price: { price: 1800 },
} as subGroup;

const points = ['studio-a', 'studio-b', 'studio-c'].map(id => ({
  id, locationType: WorkLocationType.Fixed, cities: [],
}));
const queryParamMap = convertToParamMap({ promoCampaign: 'manicure-offer' });

describe('Запись из карточки услуги с адресом', () => {
  let router: jasmine.SpyObj<Router>;
  let accordion: AccordionComponent;

  beforeEach(() => {
    router = jasmine.createSpyObj('Router', ['navigate', 'createUrlTree', 'serializeUrl']);
    accordion = Object.assign(Object.create(AccordionComponent.prototype), {
      canBook: true, isUpdate: false, pointId: null, workLocations: points,
      _route: router, _activateRoute: { snapshot: { paramMap: convertToParamMap({ id: 'master' }), queryParamMap } },
    });
  });

  it('предлагает выбрать адрес до календаря, сохраняя услугу и промокампанию', () => {
    accordion.bookService({ ...bookingService, fixedPointIds: ['studio-a', 'studio-b'] });

    expect(router.navigate).toHaveBeenCalledOnceWith(['/', 'master', 'choose-service'], {
      queryParams: jasmine.objectContaining({ serviceId: 'manicure', promoCampaign: 'manicure-offer', choosePoint: 1 }),
    });
  });

  it('передаёт единственный подходящий адрес без промежуточного экрана', () => {
    accordion.bookService({ ...bookingService, fixedPointIds: ['studio-b'] });

    expect(router.navigate).toHaveBeenCalledOnceWith(['/', 'master', 'choose-date'], {
      queryParams: jasmine.objectContaining({ serviceId: 'manicure', point: 'studio-b' }),
    });
  });

  it('сохраняет маршрут и адрес для почасовой и безлимитной услуг, выезд не привязывает к студии', () => {
    const singlePoint = { ...bookingService, fixedPointIds: ['studio-a'] };
    accordion.bookService({ ...singlePoint, paymentForType: PaymentForType.ForHour });
    accordion.bookService({ ...singlePoint, isTimeUnlimited: true });
    accordion.bookService({ ...bookingService, workLocationType: WorkLocationType.Mobile });

    expect(router.navigate.calls.allArgs().map(([path, nav]) => [path, nav?.queryParams?.['point']])).toEqual([
      [['/', 'master', 'choose-service'], 'studio-a'],
      [['/', 'master', 'confirm-record'], 'studio-a'],
      [['/', 'master', 'choose-date'], undefined],
    ]);
  });

  it('блокирует продолжение до выбора и передаёт только выбранный допустимый адрес', () => {
    const service = { ...bookingService, fixedPointIds: ['studio-a', 'studio-b'] };
    const picker = Object.assign(Object.create(GroupServiceComponent.prototype), {
      choosePoint: true, chooseServices: [service], preSelectedServiceIds: [service.id],
      fixedPoints: points, selectedPointId: null, businessProfile: {},
      _activateRoute: { snapshot: { queryParamMap } }, _profileData: new ProfileDataService(),
      _route: router, location: jasmine.createSpyObj<Location>('Location', ['replaceState', 'getState']),
      platformId: 'browser',
    }) as GroupServiceComponent;
    expect(picker.availablePoints.map(point => point.id)).toEqual(['studio-a', 'studio-b']);
    expect(picker.needsPoint).toBeTrue();
    picker.chooseDate();
    expect(router.navigate).not.toHaveBeenCalled();

    picker.selectPoint('studio-b');
    expect(picker.needsPoint).toBeFalse();
    picker.chooseDate();
    expect(router.navigate).toHaveBeenCalledOnceWith(['../choose-date'], jasmine.objectContaining({
      queryParams: { serviceId: 'manicure', point: 'studio-b', choosePoint: '1', promoCampaign: 'manicure-offer' },
    }));
  });
});
