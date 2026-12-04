import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, Input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { NgxMaskDirective } from 'ngx-mask';
import { Observable, finalize } from 'rxjs';
import { ruPhoneMaskInput, ruPhoneOrNull } from 'src/helpers/common/phone';

export interface DiscussionContact { name: string; phone: string; }

@Component({
  standalone: true,
  selector: 'app-guest-discussion-modal',
  imports: [CommonModule, FormsModule, NgxMaskDirective],
  template: `
    <header class="modal-header">
      <h2 id="guest-discussion-title" class="modal-title fs-5">{{ title }}</h2>
      <button class="close-dialog" type="button" aria-label="Закрыть" [disabled]="pending" (click)="dialog.dismiss()">×</button>
    </header>
    <form class="modal-body" (ngSubmit)="send()">
      <p>Укажите имя и номер телефона. Код подтверждения не нужен.</p>
      <div class="field">
        <label for="guest-discussion-name">Имя</label>
        <input id="guest-discussion-name" type="text" name="name" autocomplete="given-name" maxlength="80"
               [(ngModel)]="name" [readOnly]="pending" required ngbAutofocus>
      </div>
      <div class="field">
        <label for="guest-discussion-phone">Номер телефона</label>
        <input id="guest-discussion-phone" type="tel" name="phone" autocomplete="tel" inputmode="numeric"
               placeholder="+7 (___) ___-__-__" prefix="+7 " mask="(000) 000-00-00" [inputTransformFn]="phoneMaskInput"
               [(ngModel)]="phone" [readOnly]="pending" required>
      </div>
      <small>Номер телефона скрыт от других пользователей.</small>
      <small *ngIf="title === 'Оставить комментарий'">Если у вас ещё нет аккаунта, создадим его по вашему имени и номеру.</small>
      <small>Продолжая, вы принимаете <a href="/static/policies" target="_blank" rel="noopener">политику конфиденциальности</a>.</small>
      <p *ngIf="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" class="btn-green" [disabled]="pending || !name.trim() || !phone.trim()">
        {{ pending ? 'Отправляем…' : title }}
      </button>
    </form>
  `,
  styles: [`
    .modal-header, form { color: #073c48; }
    form, .field { display: grid; gap: 8px; }
    form { gap: 12px; }
    label { background: transparent; }
    p { margin: 0; }
    input { min-width: 0; width: 100%; min-height: 44px; border: 1px solid #8494a0; border-radius: 10px;
      background: #fff; padding: 8px 12px; font: inherit; }
    button { min-height: 44px; }
    .close-dialog { min-width: 44px; border: 0; background: transparent; color: inherit; font-size: 26px; }
    .error { color: #a12636; }
  `],
})
export class GuestDiscussionModalComponent {
  @Input() title = 'Оставить комментарий';
  @Input() submit!: (contact: DiscussionContact) => Observable<unknown>;
  readonly phoneMaskInput = ruPhoneMaskInput;
  name = '';
  phone = '';
  pending = false;
  error = '';

  constructor(readonly dialog: NgbActiveModal, private readonly lifetime: DestroyRef) {}

  send(): void {
    if (this.pending) return;
    const name = this.name.trim();
    const phone = ruPhoneOrNull(this.phone);
    if ((name.match(/\p{L}/gu)?.length ?? 0) < 2 || !/^[\p{L} '’\-]+$/u.test(name) ||
        !phone || !/^7[3-9]\d{9}$/.test(phone)) {
      this.error = 'Укажите имя и действительный номер телефона.';
      return;
    }
    this.error = '';
    this.pending = true;
    this.submit({ name, phone: `+${phone}` }).pipe(
      takeUntilDestroyed(this.lifetime), finalize(() => { this.pending = false; }),
    ).subscribe({
      next: result => this.dialog.close(result),
      error: (error: HttpErrorResponse) => {
        this.error = error.status > 0 && error.status < 500 && error.error?.message
          ? error.error.message : 'Не удалось сохранить действие. Попробуйте ещё раз.';
      },
    });
  }
}
