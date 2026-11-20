import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { CookieService } from 'ngx-cookie-service';
import { VerifiedReviewsService } from './verified-reviews.service';

describe('VerifiedReviewsService fresh personal reads', () => {
  let api: VerifiedReviewsService; let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({imports:[HttpClientTestingModule],providers:[{provide:CookieService,useValue:{get:()=> 'test-session'}}]});
    api=TestBed.inject(VerifiedReviewsService); http=TestBed.inject(HttpTestingController);
  });
  afterEach(()=>http.verify());
  it('reopens a saved review and polls media with different transfer-cache keys', () => {
    let first='';
    for(let i=0;i<2;i++) {
      api.own('review').subscribe(); const request=http.expectOne(r=>r.url.endsWith('/reviews/review'));
      expect(request.request.headers.get('Authorization')).toBe('Bearer test-session');
      if(i) expect(request.request.urlWithParams).not.toBe(first); first=request.request.urlWithParams;
      request.flush({media:[]});
    }
    api.mediaState('media').subscribe(); const one=http.expectOne(r=>r.url.endsWith('/media/uploads/media')); one.flush({status:'processing'});
    api.mediaState('media').subscribe(); const two=http.expectOne(r=>r.url.endsWith('/media/uploads/media'));
    expect(two.request.urlWithParams).not.toBe(one.request.urlWithParams); two.flush({status:'ready'});
  });
  it('refreshes eligibility after creating a review', () => {
    api.eligibility('visit').subscribe(); const one=http.expectOne(r=>r.url.endsWith('/records/visit/review-eligibility')); one.flush({canReview:true});
    api.eligibility('visit').subscribe(); const two=http.expectOne(r=>r.url.endsWith('/records/visit/review-eligibility'));
    expect(two.request.urlWithParams).not.toBe(one.request.urlWithParams); two.flush({existingReviewId:'saved'});
  });
});
