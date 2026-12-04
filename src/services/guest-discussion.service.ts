import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { EMPTY, Observable, catchError, defer, finalize, from, tap, throwError } from 'rxjs';
import { DiscussionContact, GuestDiscussionModalComponent } from 'src/app/common/modals/guest-discussion-modal.component';
import { environment } from 'src/enviroments/environment';

interface GuestComment { id: string; name: string; text: string; dateCreated: string; }
type DiscussionSource = 'album' | 'post';

@Injectable({ providedIn: 'root' })
export class GuestDiscussionService {
  private guestId = '';
  private readonly sessionKey = 'ow-guest-discussion';

  constructor(private readonly http: HttpClient, private readonly modals: NgbModal,
              @Inject(PLATFORM_ID) private readonly platform: object) {}

  readHeaders(headers = new HttpHeaders()): HttpHeaders {
    const id = this.browserId();
    return id ? headers.set('X-Guest-Discussion', id) : headers;
  }

  comment(source: DiscussionSource, id: string, requestId: string, text: string): Observable<GuestComment> {
    return this.open('Оставить комментарий', contact =>
      this.http.post<GuestComment>(`${this.url(source, id)}/guest-comments`, { requestId, text, contact }));
  }

  react(source: DiscussionSource, id: string, liked: boolean): Observable<{ liked: boolean; likes: number }> {
    return this.open(liked ? 'Поставить лайк' : 'Снять лайк', contact =>
      this.http.put<{ liked: boolean; likes: number }>(`${this.url(source, id)}/guest-reaction`, { liked, contact }));
  }

  withContact<T>(signed: Observable<T> | null, guest: () => Observable<T>): Observable<T> {
    return signed?.pipe(catchError(error => error instanceof HttpErrorResponse && error.status === 401
      ? guest() : throwError(() => error))) ?? defer(guest);
  }

  private open<T>(title: string, send: (contact: DiscussionContact & { guestId: string }) => Observable<T>): Observable<T> {
    return defer(() => {
      const dialog = this.modals.open(GuestDiscussionModalComponent, {
        centered: true, scrollable: true, keyboard: false, backdrop: 'static', ariaLabelledBy: 'guest-discussion-title',
      });
      const component: GuestDiscussionModalComponent = dialog.componentInstance;
      component.title = title;
      component.submit = contact => send({ ...contact, guestId: this.browserId(true) });
      let settled = false;
      return from(dialog.result as Promise<T>).pipe(
        tap({ next: () => { settled = true; }, error: () => { settled = true; } }),
        catchError(() => EMPTY), finalize(() => { if (!settled) dialog.dismiss(); }),
      );
    });
  }

  private browserId(create = false): string {
    if (!isPlatformBrowser(this.platform)) return '';
    if (!this.guestId) {
      try { this.guestId = sessionStorage.getItem(this.sessionKey) ?? ''; } catch { /* Session storage is optional. */ }
    }
    if (!this.guestId && create) {
      this.guestId = crypto.randomUUID();
      try { sessionStorage.setItem(this.sessionKey, this.guestId); } catch { /* Keep the ID for this page. */ }
    }
    return this.guestId;
  }

  private url(source: DiscussionSource, id: string): string {
    const target = source === 'album' ? 'albums/media/' : 'posts/';
    return environment.Uri + target + id + '/interactions';
  }
}
