import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { CookieService } from 'ngx-cookie-service';
import { environment } from 'src/enviroments/environment';
import { GuestDiscussionService } from './guest-discussion.service';

export interface PortfolioComment {
  id: string;
  name: string;
  text: string;
  dateCreated: string | Date;
}

export interface PortfolioInteractions {
  serviceIds: string[];
  contestPostId: string | null;
  liked: boolean;
  likes: number;
  total: number;
  comments: PortfolioComment[];
}

@Injectable({ providedIn: 'root' })
export class PortfolioInteractionsService {
  constructor(private readonly http: HttpClient, private readonly cookies: CookieService,
              private readonly guests: GuestDiscussionService) {}

  read(imageId: string, skip = 0) {
    return this.http.get<PortfolioInteractions>(this.url(imageId), {
      headers: this.guests.readHeaders(this.headers), params: new HttpParams().set('skip', skip),
    });
  }

  comment(imageId: string, requestId: string, text: string) {
    return this.http.post<PortfolioComment>(this.url(imageId) + '/comments', { requestId, text }, { headers: this.headers });
  }

  react(imageId: string, liked: boolean) {
    return this.http.put<{ likes: number; liked: boolean }>(this.url(imageId) + '/reaction', { liked }, { headers: this.headers });
  }

  get token(): string { return this.cookies.get('auth-token-ocpio'); }

  private get headers(): HttpHeaders {
    return this.token ? new HttpHeaders({ Authorization: `Bearer ${this.token}` }) : new HttpHeaders();
  }

  private url(imageId: string): string {
    return environment.Uri + 'albums/media/' + imageId + '/interactions';
  }
}
