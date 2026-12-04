import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, ElementRef, EventEmitter, Inject, Input, OnChanges, Output, PLATFORM_ID, ViewChild } from '@angular/core';

@Component({
  selector: 'app-media-comment-composer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './media-comment-composer.component.html',
  styleUrls: ['./media-comment-composer.component.scss'],
})
export class MediaCommentComposerComponent implements AfterViewInit, OnChanges {
  @Input() value = '';
  @Input() pending = false;
  @Input() disabled = false;
  @Input() inputId = 'portfolio-comment-text';
  @Output() valueChange = new EventEmitter<string>();
  @Output() submitted = new EventEmitter<void>();
  @ViewChild('field') private field?: ElementRef<HTMLTextAreaElement>;

  constructor(@Inject(PLATFORM_ID) private platform: object) {}

  ngAfterViewInit(): void { this.resize(); }
  ngOnChanges(): void {
    if (isPlatformBrowser(this.platform)) queueMicrotask(() => this.resize());
  }

  input(event: Event): void {
    this.value = (event.target as HTMLTextAreaElement).value;
    this.valueChange.emit(this.value);
    this.resize();
  }

  submit(event: Event): void {
    event.preventDefault();
    if (this.value.trim() && !this.pending && !this.disabled) this.submitted.emit();
  }

  private resize(): void {
    if (!isPlatformBrowser(this.platform) || !this.field) return;
    const field = this.field.nativeElement;
    field.style.height = 'auto';
    field.style.height = `${Math.min(112, Math.max(44, field.scrollHeight))}px`;
  }
}
