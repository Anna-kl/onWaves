
import {Injectable} from "@angular/core";

import { HttpClient, HttpHeaders } from "@angular/common/http";
import { environment } from "src/enviroments/environment";
import { IResponse } from "src/app/DTO/classes/IResponse";
import { IPost } from "src/app/DTO/classes/posts/IPost";
import { IViewPost } from "src/app/DTO/views/posts/IViewPost";
import { IViewAnswerPost } from "src/app/DTO/views/posts/IViewAnswerPost";
import { CookieService } from 'ngx-cookie-service';
import { GuestDiscussionService } from './guest-discussion.service';

export interface PostInteractions {
  liked: boolean;
  likes: number;
  commentsAllowed: boolean;
  contestPostId: string | null;
  total: number;
  comments: Array<{ id: string; name: string | null; text: string; dateCreated: string | Date | null }>;
}

export interface ContestView {
  code: string;
  phase: string;
  canParticipate: boolean;
  rulesVersion: number;
  rulesUrl: string | null;
  services: Array<{ id: string; name: string; masterId?: string | null; masterName?: string | null }>;
  likes: number;
  liked: boolean;
}

export interface ContestAction {
  requestId: string;
  rulesVersion: number;
  serviceId: string | null;
  name: string | null;
  contact: string | null;
  text: string | null;
  allowFollowup: boolean;
  source: 'vk' | 'telegram' | null;
  like: boolean | null;
  imageId?: string;
}

interface ContestActionResult {
  comment: { id: string; name: string; text: string; dateCreated: string } | null;
  likes: number;
  liked: boolean;
}
@Injectable()
export class PostService {

  constructor(private http: HttpClient, private cookies: CookieService, private guests: GuestDiscussionService) {
  }
  private url = environment.Uri + 'posts/';

  uploadVideo(formData: any, id: string){
    let  headers: HttpHeaders = new HttpHeaders();
    return this.http.post<IResponse>(`${this.url}load-video/${id}`,
     formData, {headers});

  }

  uploadImage(formData: any, id: string){
    let  headers: HttpHeaders = new HttpHeaders();
    return this.http.post<IResponse>(`${this.url}load-image/${id}`,
     formData, {headers});

  }

  getPosts(id: string, start: number, slice: number){
    return this.http.get<IViewPost[]>(`${this.url}posts-profile/${id}?start=${start}&slice=${slice}`);
  }

  getPost(profileId: string, postId: string) {
    return this.http.get<IViewPost>(`${this.url}${profileId}/${postId}`);
  }

  
  getComments(id: string){
    return this.http.get<IViewAnswerPost[]>(`${this.url}get-comments/${id}`);
  }

  getRecommends(id: string, start: number, slice: number){
    return this.http.get<IViewPost[]>
    (`${this.url}posts-profile-recommendation/${id}?start=${start}&slice=${slice}`);
  }

  savePost(id: string, post: IPost){
    const token = this.cookies.get('auth-token-ocpio');
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this.http.post<IResponse>(`${this.url}${id}`, post, { headers });
  }

  saveComment(postId: string, text: string, requestId: string, token: string) {
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this.http.post<IResponse>(`${this.url}${postId}/comments`, { text, requestId }, { headers });
  }

  readInteractions(postId: string, skip: number, token: string) {
    const headers = token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
    return this.http.get<PostInteractions>(`${this.url}${postId}/interactions`, { headers: this.guests.readHeaders(headers), params: { skip } });
  }

  react(postId: string, liked: boolean, token: string) {
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this.http.put<{ liked: boolean; likes: number }>(`${this.url}${postId}/interactions/reaction`, { liked }, { headers });
  }

  readContest(postId: string, contestToken: string, imageId?: string) {
    const headers = contestToken ? new HttpHeaders({ 'X-Contest-Session': contestToken }) : undefined;
    const params = imageId ? { imageId } : undefined;
    return this.http.get<ContestView | null>(`${this.url}${postId}/contest`, { headers, params });
  }

  startContest(postId: string) {
    return this.http.post<{ token: string; expiresAt: string }>(`${this.url}${postId}/contest/session`, {});
  }

  sendContest(postId: string, contestToken: string, action: ContestAction) {
    let headers = new HttpHeaders({ 'X-Contest-Session': contestToken });
    const accountToken = this.cookies.get('auth-token-ocpio');
    if (accountToken) headers = headers.set('Authorization', `Bearer ${accountToken}`);
    return this.http.post<ContestActionResult>(`${this.url}${postId}/contest/actions`, action, { headers });
  }
}
