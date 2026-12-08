import { Component, input } from '@angular/core';
import { TERMS_EFFECTIVE_DATE, TERMS_SECTIONS } from '../../../core/content/terms';

/** Renders the full BOOK'D Terms & Conditions. Used on /terms and inside the signup form. */
@Component({
  selector: 'app-terms-content',
  standalone: true,
  templateUrl: './terms-content.component.html',
  styleUrl: './terms-content.component.scss',
})
export class TermsContentComponent {
  /** Compact = smaller type for the scroll box on the signup form. */
  compact = input(false);
  /** Show a clickable table of contents (full page only). */
  showToc = input(false);

  readonly sections = TERMS_SECTIONS;
  readonly effectiveDate = TERMS_EFFECTIVE_DATE;

  anchor(n: number): string {
    return `terms-${n}`;
  }

  scrollTo(event: Event, n: number): void {
    event.preventDefault();
    document.getElementById(this.anchor(n))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
