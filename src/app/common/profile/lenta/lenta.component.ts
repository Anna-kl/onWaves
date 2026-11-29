import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, Inject, OnInit, Optional } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { RESPONSE } from '@nguniversal/express-engine/tokens';
import type { Response } from 'express';
import { catchError, combineLatest, exhaustMap, finalize, forkJoin, map, of, startWith, Subject, switchMap } from 'rxjs';
import { IViewPost } from 'src/app/DTO/views/posts/IViewPost';
import { noindexFollowMeta } from 'src/app/profile-ba/helpers/noindex-profiles';
import type { PublicProfileResolved } from 'src/app/profile-ba/public-profile.resolver';
import { PostService } from 'src/services/posts.service';
import { SeoService } from 'src/services/seo.service';

@Component({
  selector: 'app-Lenta',
  templateUrl: './lenta.component.html',
  styleUrls: ['./lenta.component.scss'],
  providers: [PostService]
})
export class LentaComponent implements OnInit {
  private readonly pageSize = 10;
  private readonly loadPage = new Subject<number>();

  profileId?: string;
  slug?: string;
  postId: string | null = null;
  posts: IViewPost[] = [];
  loading = true;
  hasMore = false;
  error = '';
  previewFeed = false;

  constructor(
    private route: ActivatedRoute,
    private api: PostService,
    private seo: SeoService,
    private destroyRef: DestroyRef,
    @Optional() @Inject(RESPONSE) private response: Response | null,
  ) {}

  ngOnInit(): void {
    const parent = this.route.parent!;
    this.previewFeed = this.route.snapshot.data['previewFeed'] === true;

    combineLatest([parent.data, parent.paramMap, this.route.paramMap]).pipe(
      switchMap(([data, parentParams, params]) => {
        const resolved = data['publicProfile'] as PublicProfileResolved | undefined;
        this.profileId = this.previewFeed ? parentParams.get('id') ?? undefined : resolved?.id;
        this.slug = this.previewFeed ? undefined : parentParams.get('id') ?? undefined;
        this.postId = params.get('postId');
        this.posts = [];
        this.hasMore = false;
        const profileId = this.profileId;
        const postId = this.postId;
        if (!profileId) {
          this.loading = false;
          this.error = 'Не удалось загрузить публикации';
          return of([]);
        }

        return this.loadPage.pipe(
          startWith(0),
          exhaustMap(offset => {
            this.loading = true;
            this.error = '';
            const read = postId
              ? this.api.getPost(profileId, postId).pipe(map(post => [post]))
              : this.api.getPosts(profileId, offset, this.pageSize);
            return read.pipe(
              switchMap(posts => posts.length ? forkJoin(posts.map(post => this.withComments(post))) : of([])),
              map(posts => {
                this.hasMore = !postId && posts.length === this.pageSize;
                if (offset === 0) this.applySeo(posts[0]);
                return [...this.posts, ...posts];
              }),
              catchError((error: HttpErrorResponse) => {
                if (postId && error.status === 404) {
                  this.response?.status(404);
                  this.error = 'Публикация не найдена';
                  this.applySeo(undefined, true);
                } else {
                  this.error = 'Не удалось загрузить публикации';
                  this.applySeo();
                }
                return of(this.posts);
              }),
              finalize(() => { this.loading = false; }),
            );
          }),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(posts => { this.posts = posts; });
  }

  nextPage(): void {
    this.loadPage.next(this.posts.length);
  }

  private applySeo(post?: IViewPost, notFound = false): void {
    if (!this.slug) return;
    const path = `/${this.slug}/lenta${this.postId ? `/${this.postId}` : ''}`;
    const title = notFound ? 'Публикация не найдена' : this.postId ? post?.title || 'Публикация' : 'Публикации';
    this.seo.update(path, {
      title: `${title} | OnWaves`,
      description: this.postId ? post?.text : 'Публикации мастера на OnWaves.',
      ...noindexFollowMeta(this.slug),
      ...(notFound ? { noindex: true } : {}),
    });
  }

  private withComments(post: IViewPost) {
    if (!post.id) return of(post);
    return this.api.getComments(post.id).pipe(
      map(answers => ({ ...post, answers })),
      catchError(() => of({ ...post, commentsUnavailable: true })),
    );
  }
}
