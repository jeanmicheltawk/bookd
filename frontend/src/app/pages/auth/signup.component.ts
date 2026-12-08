import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { AuthService, RegisterPayload } from '../../core/services/auth.service';
import { CategoryService, sortCategoryFields } from '../../core/services/category.service';
import { MAX_PROFILE_CATEGORIES } from '../../core/utils/categories';
import { CountryService } from '../../core/services/country.service';
import { Category, CategoryField, Country, Membership, WhishPaymentInstructions } from '../../core/models';
import {
  ContactFieldErrors,
  EMAIL_FORMAT_PATTERN,
  PHONE_CHAR_PATTERN,
  emailErrorWhileTyping,
  getContactFieldErrors,
  hasContactFieldErrors,
  phoneErrorWhileTyping,
} from '../../core/utils/contact-validation';
import { AnimatedButtonComponent } from '../../shared/components/animated-button/animated-button.component';
import { SelectComponent, SelectOption, selectOptions } from '../../shared/components/select/select.component';
import { PAYMENTS_ENABLED } from '../../core/utils/billing';
import { WhishPayInstructionsComponent } from '../../shared/components/whish-pay-instructions/whish-pay-instructions.component';
import {
  PREMIUM_FILE_LIMIT,
  PREMIUM_LINK_LIMIT,
  STARTER_FILE_LIMIT,
  STARTER_LINK_LIMIT,
} from '../../core/utils/portfolio-limit';
import { TERMS_VERSION } from '../../core/content/terms';
import { TermsContentComponent } from '../../shared/components/terms-content/terms-content.component';

interface PlanCompareRow {
  label: string;
  starter: string;
  premium: string;
  differs: boolean;
}

interface MembershipOption {
  value: Membership;
  label: string;
  description: string;
}

interface ClientFormModel {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  whatsapp: string;
}

interface TalentFormModel {
  fullName: string;
  professionalName: string;
  email: string;
  password: string;
  categorySlugs: string[];
  membership: Membership;
  country: string;
  city: string;
  bio: string;
  instagram: string;
  phone: string;
  whatsapp: string;
  showNumbersPublic: boolean;
  website: string;
  gender: string;
  age: number | undefined;
}

@Component({
  selector: 'app-signup',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AnimatedButtonComponent, SelectComponent, WhishPayInstructionsComponent, TermsContentComponent],
  templateUrl: './signup.component.html',
  styleUrl: './signup.component.scss',
})
export class SignupComponent implements OnInit {
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private categoryService = inject(CategoryService);
  private countryService = inject(CountryService);
  private destroyRef = inject(DestroyRef);

  /** Payments are off for now — signup is free and everyone starts on the Starter plan. */
  readonly paymentsEnabled = PAYMENTS_ENABLED;
  categories = signal<Category[]>([]);
  countries = signal<Country[]>([]);
  submitted = signal(false);
  payment = signal<WhishPaymentInstructions | null>(null);
  customFields = signal<Record<string, string>>({});
  role = signal<'member' | 'brand'>(this.initialRole());
  categorySlugs = signal<string[]>([]);

  membershipOptions: MembershipOption[] = [
    { value: 'basic', label: 'Starter plan', description: '$6.99 / month · 7-day free trial' },
    { value: 'premium', label: 'Premium plan', description: '$14.99 / month · 7-day free trial' },
  ];

  planCompareOpen = signal(false);
  readonly planCompareRows: PlanCompareRow[] = [
    { label: 'Monthly price', starter: '$6.99', premium: '$14.99', differs: true },
    { label: 'Free trial', starter: '7 days', premium: '7 days', differs: false },
    { label: 'First billing period', starter: '1 month + 7 days', premium: '1 month + 7 days', differs: false },
    { label: 'Public profile', starter: 'Included', premium: 'Included', differs: false },
    { label: 'Portfolio uploads', starter: `Up to ${STARTER_FILE_LIMIT} images`, premium: `Up to ${PREMIUM_FILE_LIMIT} images & PDFs`, differs: true },
    { label: 'Video links', starter: `Up to ${STARTER_LINK_LIMIT}`, premium: `Up to ${PREMIUM_LINK_LIMIT}`, differs: true },
    { label: 'Direct messaging', starter: 'Included', premium: 'Included', differs: false },
    { label: 'Search visibility', starter: 'Standard', premium: 'Enhanced', differs: true },
    { label: 'Spotlight placement', starter: 'Not included', premium: 'Priority', differs: true },
    { label: 'Announcements', starter: 'Not included', premium: 'Post announcements', differs: true },
  ];

  talent: TalentFormModel = {
    fullName: '',
    professionalName: '',
    email: '',
    password: '',
    categorySlugs: [],
    membership: 'basic',
    country: '',
    city: '',
    bio: '',
    instagram: '',
    phone: '',
    whatsapp: '',
    showNumbersPublic: false,
    website: '',
    gender: '',
    age: undefined,
  };

  client: ClientFormModel = {
    fullName: '',
    email: '',
    password: '',
    phone: '',
    whatsapp: '',
  };

  /** Creative must tick the "Important: Profile Approval" notice before submitting. */
  approvalAck = false;
  approvalAckError = signal(false);

  /** Both signup forms require ticking "I agree to the Terms & Conditions". */
  clientTermsAccepted = false;
  talentTermsAccepted = false;
  termsError = signal(false);

  talentConfirm = '';
  clientConfirm = '';
  loading = signal(false);
  error = signal('');
  fieldErrors = signal<ContactFieldErrors>({});
  passwordError = signal('');
  emailPattern = EMAIL_FORMAT_PATTERN;
  phonePattern = PHONE_CHAR_PATTERN;

  talentCategoryOptions = computed(() =>
    this.categories()
      .filter((c) => c.slug !== 'brand-client')
      .map((c) => ({ value: c.slug, label: c.name })),
  );

  countryOptions = computed<SelectOption[]>(() =>
    selectOptions(this.countries().map((c) => ({ value: c.name, label: c.name })), 'Select country'),
  );

  membershipSelectOptions: SelectOption[] = this.membershipOptions.map((opt) => ({
    value: opt.value,
    label: `${opt.label} — ${opt.description}`,
  }));

  genderOptions: SelectOption[] = [
    { value: 'Male', label: 'Male' },
    { value: 'Female', label: 'Female' },
  ];

  selectedCategoryFields = computed<CategoryField[]>(() => {
    if (this.role() !== 'member') return [];
    const slugs = this.categorySlugs();
    if (!slugs.length) return [];
    const byKey = new Map<string, CategoryField>();
    for (const slug of slugs) {
      const cat = this.categories().find((c) => c.slug === slug);
      for (const field of sortCategoryFields(cat?.fields)) {
        if (!byKey.has(field.field_key)) byKey.set(field.field_key, field);
      }
    }
    return [...byKey.values()];
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      document.body.style.overflow = '';
    });

    this.categoryService.list().pipe(catchError(() => of({ data: [] }))).subscribe((res) => {
      this.categories.set(res.data);
    });
    this.countryService.list().pipe(catchError(() => of({ data: [] }))).subscribe((res) => {
      this.countries.set(res.data);
    });

    const plan = (this.route.snapshot.queryParamMap.get('plan') || '').toLowerCase();
    if (!PAYMENTS_ENABLED) {
      this.talent.membership = 'basic';
    } else if (plan === 'premium' || plan === 'basic') {
      this.talent.membership = plan as Membership;
    } else if (plan === 'free' || plan === 'normal') {
      this.talent.membership = 'basic';
    }

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const nextRole = this.roleFromParams(params);
      if (nextRole !== this.role()) {
        this.applyRole(nextRole, false);
      }
    });
  }

  private initialRole(): 'member' | 'brand' {
    return this.roleFromParams(this.route.snapshot.queryParamMap);
  }

  private roleFromParams(params: ParamMap): 'member' | 'brand' {
    const role = (params.get('role') || '').toLowerCase();
    const plan = (params.get('plan') || '').toLowerCase();
    if (role === 'brand' || role === 'client' || plan === 'brand' || plan === 'client') {
      return 'brand';
    }
    return 'member';
  }

  onRoleChange(role: 'member' | 'brand'): void {
    this.applyRole(role, true);
  }

  private applyRole(role: 'member' | 'brand', syncUrl: boolean): void {
    this.role.set(role);
    this.error.set('');
    this.fieldErrors.set({});
    this.passwordError.set('');
    if (role === 'brand') this.closePlanCompare();
    if (role === 'member') {
      this.categorySlugs.set([...(this.talent.categorySlugs || [])]);
      this.onCategoryChange();
    }
    if (syncUrl) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { role },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  isCategorySelected(slug: string): boolean {
    return this.talent.categorySlugs.includes(slug);
  }

  readonly maxCategories = MAX_PROFILE_CATEGORIES;

  /** True once the member has picked the maximum number of categories. */
  atCategoryLimit(): boolean {
    return this.talent.categorySlugs.length >= MAX_PROFILE_CATEGORIES;
  }

  toggleCategory(slug: string, checked: boolean, input?: HTMLInputElement): void {
    const current = new Set(this.talent.categorySlugs);
    if (checked && !current.has(slug) && current.size >= MAX_PROFILE_CATEGORIES) {
      if (input) input.checked = false;
      return;
    }
    if (checked) current.add(slug);
    else current.delete(slug);
    this.talent.categorySlugs = [...current];
    this.onCategoryChange();
  }

  onCategoryChange(): void {
    this.categorySlugs.set([...(this.talent.categorySlugs || [])]);
    const next: Record<string, string> = {};
    for (const field of this.selectedCategoryFields()) {
      next[field.field_key] = this.customFields()[field.field_key] || '';
    }
    this.customFields.set(next);
  }

  fieldSelectOptions(field: CategoryField): SelectOption[] {
    return selectOptions(field.options || [], `Select ${field.label}`);
  }

  setCustomField(key: string, value: string): void {
    this.customFields.update((current) => ({ ...current, [key]: value }));
  }

  onTalentPasswordChange(value: string): void {
    this.talent.password = value;
    this.syncPasswordError(this.talent.password, this.talentConfirm);
  }

  onTalentConfirmChange(value: string): void {
    this.talentConfirm = value;
    this.syncPasswordError(this.talent.password, this.talentConfirm);
  }

  onClientPasswordChange(value: string): void {
    this.client.password = value;
    this.syncPasswordError(this.client.password, this.clientConfirm);
  }

  onClientConfirmChange(value: string): void {
    this.clientConfirm = value;
    this.syncPasswordError(this.client.password, this.clientConfirm);
  }

  private syncPasswordError(password: string, confirm: string): void {
    if (!confirm) {
      this.passwordError.set('');
      return;
    }
    this.passwordError.set(password === confirm ? '' : 'Passwords do not match.');
  }

  onTalentEmailChange(value: string): void {
    this.talent.email = value;
    this.setEmailError(value);
  }

  onClientEmailChange(value: string): void {
    this.client.email = value;
    this.setEmailError(value);
  }

  onTalentPhoneChange(value: string): void {
    this.talent.phone = value;
    this.fieldErrors.update((current) => ({ ...current, phone: phoneErrorWhileTyping(value) }));
  }

  onTalentWhatsappChange(value: string): void {
    this.talent.whatsapp = value;
    this.fieldErrors.update((current) => ({ ...current, whatsapp: phoneErrorWhileTyping(value) }));
  }

  onClientPhoneChange(value: string): void {
    this.client.phone = value;
    this.fieldErrors.update((current) => ({ ...current, phone: phoneErrorWhileTyping(value) }));
  }

  onClientWhatsappChange(value: string): void {
    this.client.whatsapp = value;
    this.fieldErrors.update((current) => ({ ...current, whatsapp: phoneErrorWhileTyping(value) }));
  }

  private setEmailError(value: string): void {
    this.fieldErrors.update((current) => ({
      ...current,
      email: emailErrorWhileTyping(value),
    }));
  }

  private validateCustomFields(): string | null {
    for (const field of this.selectedCategoryFields()) {
      const value = (this.customFields()[field.field_key] || '').trim();
      if (!value) {
        return `${field.label} is required.`;
      }
    }
    return null;
  }

  submitClient(ngForm: NgForm): void {
    const contactErrors = getContactFieldErrors(this.client.email, this.client.phone, this.client.whatsapp);
    this.fieldErrors.set(contactErrors);
    if (hasContactFieldErrors(contactErrors)) {
      this.error.set('');
      return;
    }

    this.syncPasswordError(this.client.password, this.clientConfirm);
    if (!this.clientConfirm || this.client.password !== this.clientConfirm) {
      this.passwordError.set('Passwords do not match.');
      this.error.set('');
      return;
    }

    if (!this.client.fullName.trim() || this.client.fullName.trim().length < 2) {
      this.error.set('Please enter your full name.');
      return;
    }
    if (!this.client.password || this.client.password.length < 6) {
      this.error.set('Password must be at least 6 characters.');
      return;
    }
    if (!this.client.phone.trim() || !this.client.whatsapp.trim()) {
      this.error.set('Phone and WhatsApp are required.');
      return;
    }
    if (ngForm.invalid) {
      this.error.set('Please fill in all required fields.');
      return;
    }
    if (!this.clientTermsAccepted) {
      this.termsError.set(true);
      this.error.set('Please read and accept the Terms & Conditions to create your account.');
      return;
    }

    this.register({
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
      fullName: this.client.fullName.trim(),
      professionalName: this.client.fullName.trim(),
      email: this.client.email.trim(),
      password: this.client.password,
      role: 'brand',
      categorySlug: 'brand-client',
      phone: this.client.phone.trim(),
      whatsapp: this.client.whatsapp.trim(),
    });
  }

  submitTalent(ngForm: NgForm): void {
    const contactErrors = getContactFieldErrors(this.talent.email, this.talent.phone, this.talent.whatsapp);
    this.fieldErrors.set(contactErrors);
    if (hasContactFieldErrors(contactErrors)) {
      this.error.set('');
      return;
    }

    this.syncPasswordError(this.talent.password, this.talentConfirm);
    if (!this.talentConfirm || this.talent.password !== this.talentConfirm) {
      this.passwordError.set('Passwords do not match.');
      this.error.set('');
      return;
    }

    if (!this.talent.fullName.trim() || this.talent.fullName.trim().length < 2) {
      this.error.set('Please enter your full name.');
      return;
    }
    if (!this.talent.professionalName.trim() || this.talent.professionalName.trim().length < 2) {
      this.error.set('Please enter your professional name.');
      return;
    }
    if (!this.talent.password || this.talent.password.length < 6) {
      this.error.set('Password must be at least 6 characters.');
      return;
    }
    if (!this.talent.categorySlugs.length) {
      this.error.set('Please choose at least one category.');
      return;
    }
    if (this.talent.categorySlugs.length > MAX_PROFILE_CATEGORIES) {
      this.error.set(`You can choose up to ${MAX_PROFILE_CATEGORIES} categories.`);
      return;
    }
    if (!this.talent.country.trim()) {
      this.error.set('Please select a country.');
      return;
    }
    if (!this.talent.city.trim()) {
      this.error.set('Please enter your city.');
      return;
    }
    if (!this.talent.instagram.trim()) {
      this.error.set('Please enter your Instagram handle.');
      return;
    }
    if (!this.talent.phone.trim() || !this.talent.whatsapp.trim()) {
      this.error.set('Phone and WhatsApp are required.');
      return;
    }
    if (!this.talent.gender.trim()) {
      this.error.set('Please select your gender.');
      return;
    }
    if (!this.talent.bio.trim()) {
      this.error.set('Please write a short bio.');
      return;
    }

    if (ngForm.invalid) {
      this.error.set('Please fill in all required fields.');
      return;
    }

    const customError = this.validateCustomFields();
    if (customError) {
      this.error.set(customError);
      return;
    }

    if (!this.talentTermsAccepted) {
      this.termsError.set(true);
      this.error.set('Please read and accept the Terms & Conditions before submitting.');
      return;
    }

    if (!this.approvalAck) {
      this.approvalAckError.set(true);
      this.error.set('Please read and accept the Profile Approval notice before submitting.');
      return;
    }

    const ageValue = this.talent.age;
    const ageNumber =
      ageValue === undefined || ageValue === null || String(ageValue).trim() === ''
        ? undefined
        : Number(ageValue);

    this.register({
      acceptTerms: true,
      termsVersion: TERMS_VERSION,
      fullName: this.talent.fullName,
      professionalName: this.talent.professionalName || this.talent.fullName,
      email: this.talent.email,
      password: this.talent.password,
      role: 'member',
      categorySlugs: this.talent.categorySlugs,
      categorySlug: this.talent.categorySlugs[0],
      membership: this.talent.membership,
      country: this.talent.country,
      city: this.talent.city,
      bio: this.talent.bio,
      instagram: this.talent.instagram,
      phone: this.talent.phone,
      whatsapp: this.talent.whatsapp,
      showNumbersPublic: this.talent.showNumbersPublic,
      website: this.talent.website,
      gender: this.talent.gender,
      age: ageNumber != null && !Number.isNaN(ageNumber) ? ageNumber : undefined,
      customFields: this.selectedCategoryFields().length ? this.customFields() : undefined,
    });
  }

  private register(payload: RegisterPayload): void {
    this.loading.set(true);
    this.error.set('');
    this.fieldErrors.set({});

    this.auth.register(payload).subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.accessToken) {
          const redirect = this.route.snapshot.queryParamMap.get('redirect');
          this.router.navigateByUrl(redirect || '/dashboard');
          return;
        }
        this.payment.set(res.payment || null);
        this.submitted.set(true);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.error || 'Could not submit your application. Try again.');
      },
    });
  }

  openPlanCompare(): void {
    this.planCompareOpen.set(true);
    document.body.style.overflow = 'hidden';
  }

  closePlanCompare(): void {
    if (!this.planCompareOpen()) return;
    this.planCompareOpen.set(false);
    document.body.style.overflow = '';
  }

  choosePlan(plan: 'basic' | 'premium'): void {
    this.talent.membership = plan;
    this.closePlanCompare();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closePlanCompare();
  }

  selectedPlanAmount(): number {
    return this.talent.membership === 'premium' ? 14.99 : 6.99;
  }

  selectedPlanLabel(): string {
    return this.talent.membership === 'premium' ? 'Premium plan' : 'Starter plan';
  }
}
