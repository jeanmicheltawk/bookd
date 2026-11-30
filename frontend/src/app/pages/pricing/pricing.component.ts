import { Component, inject } from '@angular/core';

import { AuthService } from '../../core/services/auth.service';
import { PAYMENTS_ENABLED } from '../../core/utils/billing';
import { AnimatedButtonComponent } from '../../shared/components/animated-button/animated-button.component';

interface Plan {
  name: string;
  price: string;
  period: string;
  tagline: string;
  features: string[];
  cta: string;
  planKey: string;
  highlighted?: boolean;
}

const PLANS: Plan[] = [
  {
    name: 'Starter plan',
    price: '$6.99',
    period: '/ month',
    tagline: 'Get discovered and start getting BOOK\'D.',
    features: [
      '7-day free trial (1 month + 7 days)',
      'Public profile & portfolio',
      'Up to 10 portfolio images',
      'Up to 10 video links',
      'Direct messaging',
      'Search visibility',
      'Apply to join the directory',
    ],
    cta: 'Apply Starter Plan',
    planKey: 'basic',
  },
  {
    name: 'Premium plan',
    price: '$14.99',
    period: '/ month',
    tagline: 'Priority placement and more visibility.',
    features: [
      '7-day free trial (1 month + 7 days)',
      'Everything in Starter plan',
      'Up to 35 portfolio images/PDFs',
      'Up to 15 video links',
      'Priority spotlight placement',
      'Enhanced search visibility',
      'Post announcements',
    ],
    cta: 'Apply Premium Plan',
    planKey: 'premium',
    highlighted: true,
  },
  // FUTURE: Brand / agency plan
  // {
  //   name: 'BRAND',
  //   price: 'Custom',
  //   period: 'contact us',
  //   tagline: 'For agencies & brands booking at scale.',
  //   features: [
  //     'Post unlimited announcements',
  //     'Bulk booking management',
  //     'Dedicated account support',
  //     'Custom integrations',
  //   ],
  //   cta: 'Apply as Brand',
  //   planKey: 'brand',
  // },
];

/** Shown while payments are off: one free plan with everything in Premium. */
const FREE_PLANS: Plan[] = [
  {
    name: 'Premium plan',
    price: 'Free',
    period: 'for now',
    tagline: 'Sign up free. Your profile goes live once our team approves it.',
    features: [
      'No payment needed',
      'Public profile & portfolio (after approval)',
      'Up to 35 portfolio images/PDFs',
      'Up to 15 video links',
      'Direct messaging',
      'Search visibility',
      'Post announcements',
    ],
    cta: 'Apply for free',
    planKey: 'premium',
    highlighted: true,
  },
];

@Component({
  selector: 'app-pricing',
  standalone: true,
  imports: [AnimatedButtonComponent],
  templateUrl: './pricing.component.html',
  styleUrl: './pricing.component.scss',
})
export class PricingComponent {
  auth = inject(AuthService);

  readonly paymentsEnabled = PAYMENTS_ENABLED;
  plans = PAYMENTS_ENABLED ? PLANS : FREE_PLANS;

  canPayNow(): boolean {
    if (!PAYMENTS_ENABLED) return false;
    const user = this.auth.user();
    return !!user && user.role === 'member';
  }

  planCta(plan: Plan): string {
    if (!this.canPayNow()) return plan.cta;
    if (this.auth.user()?.membership === 'basic' && plan.planKey === 'premium') return 'Upgrade to Premium';
    return `Pay ${plan.name} by card`;
  }

  planLink(plan: Plan): string[] {
    return this.canPayNow() ? ['/dashboard/pay'] : ['/auth/signup'];
  }

  planQuery(plan: Plan): Record<string, string> {
    if (this.canPayNow()) {
      return plan.planKey === 'premium' ? { upgrade: '1' } : {};
    }
    return { plan: plan.planKey };
  }
}
