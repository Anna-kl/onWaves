import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MediaCommentComposerComponent } from './media-comment-composer.component';

describe('MediaCommentComposerComponent', () => {
  let fixture: ComponentFixture<MediaCommentComposerComponent>;
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [MediaCommentComposerComponent] }).compileComponents();
    fixture = TestBed.createComponent(MediaCommentComposerComponent);
    fixture.detectChanges();
  });

  it('does not submit an empty or whitespace-only comment', () => {
    const send = spyOn(fixture.componentInstance.submitted, 'emit');
    fixture.componentRef.setInput('value', '   ');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').disabled).toBeTrue();
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps the caller draft and emits one submit without changing its text', () => {
    const value = spyOn(fixture.componentInstance.valueChange, 'emit');
    const send = spyOn(fixture.componentInstance.submitted, 'emit');
    const input: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea');
    input.value = 'Подскажите, сколько времени занимает работа?';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(value).toHaveBeenCalledOnceWith(input.value);
    fixture.nativeElement.querySelector('button').click();
    expect(send).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('Подскажите, сколько времени занимает работа?');
  });

  it('prevents another submit while the parent is sending', () => {
    fixture.componentRef.setInput('value', 'Красиво');
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    const send = spyOn(fixture.componentInstance.submitted, 'emit');
    expect(fixture.nativeElement.querySelector('textarea').readOnly).toBeTrue();
    expect(fixture.nativeElement.querySelector('button').getAttribute('aria-label')).toBe('Отправляем комментарий');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(send).not.toHaveBeenCalled();
  });

  it('restores a draft supplied by the parent and exposes the field label and limit', () => {
    fixture.componentRef.setInput('inputId', 'another-work-comment');
    fixture.componentRef.setInput('value', 'Мой черновик');
    fixture.detectChanges();
    const input: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea');
    expect(input.value).toBe('Мой черновик');
    expect(input.maxLength).toBe(150);
    expect(fixture.nativeElement.querySelector('label').htmlFor).toBe(input.id);
    expect(fixture.nativeElement.textContent).toContain('12 / 150');
  });
});
