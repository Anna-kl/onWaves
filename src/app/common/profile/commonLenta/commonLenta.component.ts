import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, Inject, Input, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { CookieService } from 'ngx-cookie-service';
import { finalize } from 'rxjs';
import { TypeImage } from 'src/app/DTO/enums/typeImage';
import { IViewAnswerPost } from 'src/app/DTO/views/posts/IViewAnswerPost';
import { IViewPost } from 'src/app/DTO/views/posts/IViewPost';
import { ModalRegisterComponent } from 'src/app/components/modals/register-profile/modal-register/modal-register.component';
import { getAddressProfile } from 'src/helpers/common/address';
import { resolveAvatarUrl } from 'src/helpers/common/avatar1';
import { PostService } from 'src/services/posts.service';

interface CommentDraft {
  text: string;
  error: string;
  pending: boolean;
  request?: { id: string; text: string; profileId: string };
  rejectedToken?: string;
}

@Component({
  selector: 'app-commonLenta',
  templateUrl: './commonLenta.component.html',
  styleUrls: ['./commonLenta.component.css'],
  providers: [PostService]
})
export class CommonLentaComponent {
  @Input() posts: IViewPost[] = [];
  @Input() slug?: string;
  @Input() linkPosts = false;

  readonly limit = 150;
  readonly TypeImage = TypeImage;
  protected readonly getAddress = getAddressProfile;
  protected readonly getAvatar = resolveAvatarUrl;
  private readonly drafts = new Map<string, CommentDraft>();

  constructor(
    private api: PostService,
    private cookies: CookieService,
    private modal: NgbModal,
    private destroyRef: DestroyRef,
    @Inject(PLATFORM_ID) private platformId: object,
  ) {}

  draft(id: string): CommentDraft {
    let draft = this.drafts.get(id);
    if (!draft) {
      draft = { text: '', error: '', pending: false };
      this.drafts.set(id, draft);
    }
    return draft;
  }

  needsLogin(draft: CommentDraft): boolean {
    const token = this.token;
    return !token || token === draft.rejectedToken;
  }

  login(): void {
    this.modal.open(ModalRegisterComponent, { centered: true });
  }

  submit(post: IViewPost, id: string, draft: CommentDraft): void {
    const token = this.token;
    if (!token || token === draft.rejectedToken || !post.isLeaveComment || draft.pending) return;
    const text = draft.text.trim();
    if (!text || text.length > this.limit) {
      draft.error = 'Введите комментарий длиной от 1 до 150 символов.';
      return;
    }

    const profileId = this.cookies.get('profileId-ocpio');
    if (draft.request?.text !== text || draft.request.profileId !== profileId) {
      draft.request = { id: crypto.randomUUID(), text, profileId };
    }
    draft.pending = true;
    draft.error = '';
    this.api.saveComment(id, text, draft.request.id, token).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { draft.pending = false; }),
    ).subscribe({
      next: result => {
        if (result.code !== 201 || !result.data?.id) {
          draft.error = result.message || 'Не удалось отправить комментарий. Попробуйте ещё раз.';
          return;
        }
        const comment = result.data as IViewAnswerPost;
        this.appendComment(post, comment);
        draft.text = '';
        draft.request = undefined;
      },
      error: (error: HttpErrorResponse) => {
        if (error.status === 401) {
          draft.rejectedToken = token;
          draft.error = 'Сессия завершилась. Войдите снова, чтобы отправить комментарий.';
          return;
        }
        draft.error = error.error?.message || 'Не удалось отправить комментарий. Попробуйте ещё раз.';
      },
    });
  }

  appendComment(post: IViewPost, comment: IViewAnswerPost): void {
    post.answers = [comment, ...(post.answers ?? []).filter(answer => answer.id !== comment.id)];
  }

  private get token(): string {
    return isPlatformBrowser(this.platformId) ? this.cookies.get('auth-token-ocpio') : '';
  }
}
