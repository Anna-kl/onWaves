import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, Inject, Input, OnInit, PLATFORM_ID, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { CookieService } from 'ngx-cookie-service';
import { Observable, finalize, map } from 'rxjs';
import { IViewAnswerPost } from 'src/app/DTO/views/posts/IViewAnswerPost';
import { ContestParticipationComponent } from 'src/app/common/profile/commonLenta/contest-participation.component';
import { GuestDiscussionService } from 'src/services/guest-discussion.service';
import { HomeFeedItem } from 'src/services/home-showcase.service';
import { PortfolioInteractionsService } from 'src/services/portfolio-interactions.service';
import { PostInteractions, PostService } from 'src/services/posts.service';
import { MediaCommentComposerComponent } from '../../common/modals/card-detail-modal/media-comment-composer.component';

type DiscussionComment = PostInteractions['comments'][number];

@Component({
  standalone: true,
  selector: 'app-home-feed-interactions',
  imports: [CommonModule, FormsModule, ContestParticipationComponent, MediaCommentComposerComponent],
  host: { '[class.feed-interactions--immersive]': 'immersive' },
  providers: [PostService],
  templateUrl: './home-feed-interactions.component.html',
  styleUrls: ['./home-feed-interactions.component.scss'],
})
export class HomeFeedInteractionsComponent implements OnInit {
  @Input({ required: true }) itemId!: string;
  @Input({ required: true }) source!: HomeFeedItem['source'];
  @Input() openByDefault = false;
  @Input() immersive = false;
  @Input() previewCommentCount?: number;
  @ViewChild(ContestParticipationComponent) private contestControl?: ContestParticipationComponent;

  discussion?: PostInteractions;
  commentsOpen = false;
  reading = false;
  reacting = false;
  sending = false;
  error = '';
  text = '';
  private loadedToken?: string;
  private likeAfterRead = false;
  private request?: { id: string; text: string; profileId: string };

  constructor(
    private readonly portfolio: PortfolioInteractionsService,
    private readonly posts: PostService,
    private readonly cookies: CookieService,
    private readonly guests: GuestDiscussionService,
    private readonly lifetime: DestroyRef,
    @Inject(PLATFORM_ID) private readonly platform: object,
  ) {}

  ngOnInit(): void {
    if (this.openByDefault && isPlatformBrowser(this.platform)) this.toggleComments();
  }

  get liked(): boolean {
    const contest = this.contestControl?.contest;
    return contest?.canParticipate ? contest.liked : (this.discussion?.liked ?? false);
  }

  get likes(): number | undefined {
    const contest = this.contestControl?.contest;
    return contest?.canParticipate ? contest.likes : this.discussion?.likes;
  }

  get contestLoading(): boolean {
    return !!this.discussion?.contestPostId && this.contestControl?.loaded !== true;
  }

  toggleComments(): void {
    this.commentsOpen = !this.commentsOpen;
    if (this.commentsOpen && !this.discussion) this.load();
  }

  load(skip = 0): void {
    if (this.reading) return;
    this.reading = true;
    this.error = '';
    const token = this.token;
    const read = this.source === 'album'
      ? this.portfolio.read(this.itemId, skip).pipe(
          map(state => ({ ...state, commentsAllowed: !state.contestPostId })),
        )
      : this.posts.readInteractions(this.itemId, skip, token);
    read.pipe(takeUntilDestroyed(this.lifetime)).subscribe({
      next: state => {
        this.reading = false;
        this.loadedToken = token;
        if (skip && this.discussion) {
          const existing = new Set(this.discussion.comments.map(comment => comment.id));
          state.comments = [...this.discussion.comments, ...state.comments.filter(comment => !existing.has(comment.id))];
        }
        this.discussion = state;
        this.contestResolved();
      },
      error: () => {
        this.reading = false;
        this.likeAfterRead = false;
        this.error = 'Не удалось загрузить обсуждение. Попробуйте ещё раз.';
      },
    });
  }

  toggleLike(): void {
    if (this.reacting || this.reading || this.contestControl?.pending) return;
    if (!this.discussion || this.loadedToken !== this.token) {
      this.likeAfterRead = true;
      this.load();
      return;
    }
    if (this.contestLoading) {
      this.likeAfterRead = true;
      return;
    }
    if (this.contestControl?.contest?.canParticipate) {
      void this.contestControl.begin('like');
      return;
    }
    const token = this.token;
    this.reacting = true;
    this.error = '';
    const liked = !this.discussion.liked;
    const signed = !token ? null : this.source === 'album'
      ? this.portfolio.react(this.itemId, liked)
      : this.posts.react(this.itemId, liked, token);
    this.guests.withContact(signed, () => this.guests.react(this.source, this.itemId, liked))
      .pipe(takeUntilDestroyed(this.lifetime), finalize(() => { this.reacting = false; })).subscribe({
      next: result => Object.assign(this.discussion!, result),
      error: error => this.onError(error, 'Не удалось обновить лайк. Попробуйте ещё раз.'),
    });
  }

  contestResolved(): void {
    if (this.likeAfterRead && !this.contestLoading) {
      this.likeAfterRead = false;
      this.toggleLike();
    }
  }

  sendComment(): void {
    if (!this.discussion?.commentsAllowed || this.sending || this.reading) return;
    const text = this.text.trim();
    if (!text || text.length > 150) return;
    const token = this.token;
    const profileId = this.cookies.get('profileId-ocpio');
    if (this.request?.text !== text || this.request.profileId !== profileId) {
      this.request = { id: crypto.randomUUID(), text, profileId };
    }
    this.error = '';
    this.sending = true;
    const requestId = this.request.id;
    const signed: Observable<DiscussionComment> | null = !token ? null : this.source === 'album'
      ? this.portfolio.comment(this.itemId, requestId, text)
      : this.posts.saveComment(this.itemId, text, requestId, token).pipe(map(response => {
        if (response.code !== 201 || !response.data?.id) throw new Error(response.message);
        return this.fromPostComment(response.data);
      }));
    this.guests.withContact(signed, () => this.guests.comment(this.source, this.itemId, requestId, text))
      .pipe(takeUntilDestroyed(this.lifetime), finalize(() => { this.sending = false; })).subscribe({
      next: comment => {
        this.appendComment(comment);
        this.text = '';
        this.request = undefined;
      },
      error: error => this.onError(error, 'Не удалось отправить комментарий. Попробуйте ещё раз.'),
    });
  }

  contestComment(comment: IViewAnswerPost): void {
    this.appendComment(this.fromPostComment(comment));
  }

  private fromPostComment(comment: IViewAnswerPost): DiscussionComment {
    return { id: comment.id!, name: comment.displayName || comment.profile?.name || null,
      text: comment.text, dateCreated: comment.dateCreated ?? null };
  }

  private appendComment(comment: DiscussionComment): void {
    const discussion = this.discussion;
    if (!discussion || discussion.comments.some(item => item.id === comment.id)) return;
    discussion.comments = [comment, ...discussion.comments];
    discussion.total++;
  }

  private onError(error: unknown, fallback: string): void {
    this.error = error instanceof HttpErrorResponse ? error.error?.message || fallback
      : error instanceof Error ? error.message || fallback : fallback;
  }

  get token(): string {
    return isPlatformBrowser(this.platform) ? this.cookies.get('auth-token-ocpio') : '';
  }
}
