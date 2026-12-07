import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, of } from 'rxjs';
import { AuthService } from './auth.service';
import { ProfileService } from './profile.service';
import { PortfolioItem } from '../models';
import { MIN_APPLICATION_IMAGES, portfolioRequirement } from '../utils/portfolio-limit';

/**
 * Tracks whether a pending creator has completed their application:
 * a profile photo + at least 5 portfolio images or 1 PDF (video links don't count).
 */
@Injectable({ providedIn: 'root' })
export class CreatorSetupService {
  private auth = inject(AuthService);
  private profiles = inject(ProfileService);

  private readonly items = signal<ReadonlyArray<Pick<PortfolioItem, 'media_type' | 'url'>> | null>(null);

  readonly requirement = computed(() => portfolioRequirement(this.items() ?? []));
  readonly portfolioCount = computed(() => this.items()?.length ?? null);
  readonly imageCount = computed(() => this.requirement().images);
  readonly pdfCount = computed(() => this.requirement().pdfs);
  readonly minImages = MIN_APPLICATION_IMAGES;

  readonly hasPhoto = computed(() => {
    const url = this.auth.user()?.profile_photo_url;
    return typeof url === 'string' && url.trim().length > 0;
  });

  /** True once the portfolio meets the application requirement (5+ images or 1+ PDF). */
  readonly hasPortfolio = computed(() => this.requirement().met);
  readonly loaded = computed(() => this.items() !== null);

  /** Short, human progress line, e.g. "3 of 5 images — or upload 1 PDF". */
  readonly portfolioProgress = computed(() => {
    const req = this.requirement();
    if (req.met) {
      return req.pdfs >= 1 ? 'Requirement met — PDF added.' : `Requirement met — ${req.images} images added.`;
    }
    return `${req.images} of ${MIN_APPLICATION_IMAGES} images added — or upload 1 PDF instead.`;
  });

  readonly isMissing = computed(() => {
    if (!this.auth.isPending() || this.auth.isBrand() || !this.loaded()) return false;
    return !this.hasPortfolio() || !this.hasPhoto();
  });

  readonly isReady = computed(() => {
    if (!this.auth.isPending() || this.auth.isBrand() || !this.loaded()) return false;
    return this.hasPortfolio() && this.hasPhoto();
  });

  refresh(): void {
    if (!this.auth.isAuthenticated() || !this.auth.isPending() || this.auth.isBrand()) return;

    this.profiles.getMine().pipe(catchError(() => of(null))).subscribe((profile) => {
      const url = profile?.profile_photo_url;
      if (typeof url === 'string' && url.trim()) {
        this.auth.updateStoredUser({ profile_photo_url: url });
      }
    });

    this.profiles.listMyPortfolio().pipe(catchError(() => of({ data: [] as PortfolioItem[] }))).subscribe((res) => {
      this.items.set(res.data || []);
    });
  }

  setPortfolioItems(items: ReadonlyArray<Pick<PortfolioItem, 'media_type' | 'url'>>): void {
    this.items.set([...items]);
  }
}
