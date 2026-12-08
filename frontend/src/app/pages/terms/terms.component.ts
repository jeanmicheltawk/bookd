import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TermsContentComponent } from '../../shared/components/terms-content/terms-content.component';

@Component({
  selector: 'app-terms',
  standalone: true,
  imports: [RouterLink, TermsContentComponent],
  templateUrl: './terms.component.html',
  styleUrl: './terms.component.scss',
})
export class TermsComponent {}
