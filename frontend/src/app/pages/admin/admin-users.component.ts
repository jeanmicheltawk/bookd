import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';

import { ApprovalStatus, Category, CategoryField, Country, SubscriptionInfo } from '../../core/models';
import { AdminUser, AdminUserService } from '../../core/services/admin-user.service';
import { CategoryService, sortCategoryFields } from '../../core/services/category.service';
import { CountryService } from '../../core/services/country.service';
import { ApiService } from '../../core/services/api.service';
import {
  ContactFieldErrors,
  EMAIL_FORMAT_PATTERN,
  PHONE_CHAR_PATTERN,
  emailErrorWhileTyping,
  getContactFieldErrors,
  hasContactFieldErrors,
  phoneErrorWhileTyping,
} from '../../core/utils/contact-validation';
import { LoadingScreenComponent } from '../../shared/components/loading-screen/loading-screen.component';
import { SelectComponent, SelectOption, selectOptions } from '../../shared/components/select/select.component';
import { toGenderValue } from '../../core/utils/gender';
import { subscriptionStatusLabel, membershipLabel, isComplimentaryMember } from '../../core/utils/subscription';
import { profileRouterLink } from '../../core/utils/profile-url';
import { PAYMENTS_ENABLED } from '../../core/utils/billing';
import { MIN_APPLICATION_IMAGES } from '../../core/utils/portfolio-limit';

/** Status chips on the users page. 'payment_hidden' = was public, plan ran out, now hidden. */
type UserFilter = ApprovalStatus | 'all' | 'paid_pending' | 'payment_hidden';

interface EditForm {
  email: string;
  password: string;
  confirmPassword: string;
  full_name: string;
  professional_name: string;
  categorySlugs: string[];
  membership: string;
  country: string;
  city: string;
  instagram: string;
  phone: string;
  whatsapp: string;
  website: string;
  gender: string;
  age: number | null;
  bio: string;
  custom_fields: Record<string, string>;
}

@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, LoadingScreenComponent, SelectComponent],
  templateUrl: './admin-users.component.html',
  styleUrl: './admin-users.component.scss',
})
export class AdminUsersComponent implements OnInit {
  private usersApi = inject(AdminUserService);
  private categoryService = inject(CategoryService);
  private countryService = inject(CountryService);
  api = inject(ApiService);

  users = signal<AdminUser[]>([]);
  categories = signal<Category[]>([]);
  countries = signal<Country[]>([]);
  loading = signal(true);
  search = '';
  verifiedOnly = false;
  activeStatus = signal<UserFilter>('all');
  /** Total rows for the current filter (used by the "hidden — plan ran out" section). */
  listTotal = signal(0);
  savingId = signal<string | null>(null);

  editingUser = signal<AdminUser | null>(null);
  creating = signal(false);
  editSaving = signal(false);
  editError = signal('');
  listError = signal('');
  listNotice = signal('');
  fieldErrors = signal<ContactFieldErrors>({});
  editCategorySlugs = signal<string[]>([]);
  editForm: EditForm = this.emptyEditForm();

  /** Payments are off for now (core/utils/billing.ts) — free signup, admin approval only. */
  readonly paymentsEnabled = PAYMENTS_ENABLED;
  bulkSaving = signal(false);
  exporting = signal(false);

  /** Reject dialog: the reason is optional and is emailed to the member if given. */
  rejectingUser = signal<AdminUser | null>(null);
  rejectReason = '';
  readonly rejectReasonPresets = [
    'Profile contains personal photos only, not professional creative work.',
    'Portfolio content is unrelated to the selected category.',
    'Portfolio images are low quality — please upload your best professional work.',
    'Not enough portfolio work yet — please reapply once you have more.',
  ];
  readonly minApplicationImages = MIN_APPLICATION_IMAGES;

  statusFilters: Array<{ id: UserFilter; label: string }> = PAYMENTS_ENABLED
    ? [
        { id: 'paid_pending', label: 'paid · pending review' },
        { id: 'pending', label: 'not paid · pending' },
        { id: 'approved', label: 'approved' },
        { id: 'rejected', label: 'rejected' },
        { id: 'all', label: 'all' },
      ]
    : [
        { id: 'pending', label: 'pending review' },
        { id: 'approved', label: 'approved' },
        { id: 'rejected', label: 'rejected' },
        { id: 'payment_hidden', label: 'hidden — plan ran out' },
        { id: 'all', label: 'all' },
      ];
  emailPattern = EMAIL_FORMAT_PATTERN;
  phonePattern = PHONE_CHAR_PATTERN;

  membershipOptions: SelectOption[] = PAYMENTS_ENABLED
    ? [
        { value: 'basic', label: 'Starter plan ($6.99)' },
        { value: 'premium', label: 'Premium plan ($14.99)' },
        { value: 'free', label: 'Complimentary (no payment)' },
      ]
    : [
        { value: 'basic', label: 'Starter plan' },
        { value: 'premium', label: 'Premium plan' },
        { value: 'free', label: 'Complimentary' },
      ];

  /** "Add free profile": Premium (default) or Starter. */
  createPlanOptions: SelectOption[] = [
    { value: 'premium', label: 'Premium plan' },
    { value: 'basic', label: 'Starter plan' },
  ];

  talentCategoryOptions = computed(() =>
    this.categories()
      .filter((c) => c.slug !== 'brand-client')
      .map((c) => ({ value: c.slug, label: c.name })),
  );

  countryOptions = computed<SelectOption[]>(() =>
    selectOptions(this.countries().map((c) => ({ value: c.name, label: c.name })), 'Select country'),
  );

  genderOptions: SelectOption[] = [
    { value: 'Male', label: 'Male' },
    { value: 'Female', label: 'Female' },
  ];

  fieldSelectOptions(field: CategoryField): SelectOption[] {
    return selectOptions(field.options || [], `Select ${field.label}`);
  }

  get selectedCategoryFields(): CategoryField[] {
    const slugs = this.editCategorySlugs();
    if (!slugs.length) return [];
    const byKey = new Map<string, CategoryField>();
    for (const slug of slugs) {
      const cat = this.categories().find((c) => c.slug === slug);
      for (const field of sortCategoryFields(cat?.fields)) {
        if (!byKey.has(field.field_key)) byKey.set(field.field_key, field);
      }
    }
    return [...byKey.values()];
  }

  ngOnInit(): void {
    this.categoryService.list().pipe(catchError(() => of({ data: [] }))).subscribe((res) => {
      this.categories.set(res.data);
    });
    this.countryService.list().pipe(catchError(() => of({ data: [] }))).subscribe((res) => {
      this.countries.set(res.data);
    });
    this.load();
  }

  filterByStatus(status: UserFilter): void {
    this.activeStatus.set(status);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.listError.set('');
    this.listNotice.set('');
    const status = this.activeStatus();
    const paidPending = status === 'paid_pending';
    this.usersApi
      .list({
        q: this.search || undefined,
        verified: this.verifiedOnly || undefined,
        approval_status: status === 'all' ? undefined : status,
        payment_confirmed: paidPending ? true : undefined,
        role: 'member',
        limit: 60,
      })
      .pipe(catchError(() => of({ data: [], pagination: { page: 1, limit: 60, total: 0, totalPages: 0 } })))
      .subscribe((res) => {
        const rows = paidPending
          ? res.data.filter(
              (u) =>
                u.approval_status === 'pending' &&
                !!u.payment_confirmed &&
                !u.is_complimentary,
            )
          : res.data;
        this.users.set(rows);
        this.listTotal.set(paidPending ? rows.length : res.pagination?.total ?? rows.length);
        this.loading.set(false);
      });
  }

  openCreate(): void {
    this.editError.set('');
    this.fieldErrors.set({});
    this.editingUser.set(null);
    this.creating.set(true);
    this.editCategorySlugs.set([]);
    this.editForm = this.emptyEditForm();
    this.editForm.membership = 'premium'; // admin-added free profiles default to Premium
  }

  previewLink(user: AdminUser): string[] {
    return profileRouterLink({
      id: user.profile_id,
      full_name: user.full_name,
      professional_name: user.professional_name,
      custom_url: undefined,
    }) || ['/profile', user.profile_id || ''];
  }

  openEdit(user: AdminUser): void {
    this.creating.set(false);
    this.editError.set('');
    this.fieldErrors.set({});
    this.editingUser.set(user);
    const slugs =
      user.category_slugs?.length
        ? [...user.category_slugs]
        : user.category_slug
          ? [user.category_slug]
          : [];
    this.editCategorySlugs.set(slugs);
    this.editForm = {
      email: user.email || '',
      password: '',
      confirmPassword: '',
      full_name: user.full_name || '',
      professional_name: user.professional_name || '',
      categorySlugs: slugs,
      membership: user.membership || 'basic',
      country: user.country || '',
      city: user.city || '',
      instagram: user.instagram || '',
      phone: user.phone || '',
      whatsapp: user.whatsapp || '',
      website: user.website || '',
      gender: toGenderValue(user.gender),
      age: user.age ?? null,
      bio: user.bio || '',
      custom_fields: { ...(user.custom_fields || {}) },
    };
  }

  closeEdit(): void {
    this.editingUser.set(null);
    this.creating.set(false);
    this.editCategorySlugs.set([]);
    this.editError.set('');
    this.fieldErrors.set({});
    this.editSaving.set(false);
  }

  onEmailChange(value: string): void {
    this.editForm.email = value;
    this.fieldErrors.update((current) => ({
      ...current,
      email: emailErrorWhileTyping(value),
    }));
  }

  onPhoneChange(value: string): void {
    this.editForm.phone = value;
    this.fieldErrors.update((current) => ({
      ...current,
      phone: phoneErrorWhileTyping(value),
    }));
  }

  onWhatsappChange(value: string): void {
    this.editForm.whatsapp = value;
    this.fieldErrors.update((current) => ({
      ...current,
      whatsapp: phoneErrorWhileTyping(value),
    }));
  }

  isCategorySelected(slug: string): boolean {
    return (this.editForm.categorySlugs || []).includes(slug);
  }

  toggleCategory(slug: string, checked: boolean): void {
    const current = new Set(this.editForm.categorySlugs || []);
    if (checked) current.add(slug);
    else current.delete(slug);
    this.editForm.categorySlugs = [...current];
    this.onEditCategoryChange();
  }

  onEditCategoryChange(): void {
    this.editCategorySlugs.set([...(this.editForm.categorySlugs || [])]);
    const next: Record<string, string> = {};
    for (const field of this.selectedCategoryFields) {
      next[field.field_key] = this.editForm.custom_fields[field.field_key] || '';
    }
    this.editForm.custom_fields = next;
  }

  setCustomField(key: string, value: string): void {
    this.editForm.custom_fields = { ...this.editForm.custom_fields, [key]: value };
  }

  saveEdit(): void {
    if (this.creating()) {
      this.saveCreate();
      return;
    }

    const user = this.editingUser();
    if (!user) return;

    if (!this.editForm.full_name.trim()) {
      this.editError.set('Full name is required.');
      return;
    }

    const contactErrors = getContactFieldErrors(
      this.editForm.email,
      this.editForm.phone,
      this.editForm.whatsapp,
    );
    this.fieldErrors.set(contactErrors);
    if (hasContactFieldErrors(contactErrors)) {
      this.editError.set('');
      return;
    }

    for (const field of this.selectedCategoryFields) {
      const value = (this.editForm.custom_fields[field.field_key] || '').trim();
      if (field.is_required && !value) {
        this.editError.set(`${field.label} is required.`);
        return;
      }
    }

    const ageValue = this.editForm.age;
    const ageNumber =
      ageValue === undefined || ageValue === null || String(ageValue).trim() === ''
        ? null
        : Number(ageValue);

    if (ageNumber != null && (Number.isNaN(ageNumber) || ageNumber < 16 || ageNumber > 100)) {
      this.editError.set('Age must be between 16 and 100.');
      return;
    }

    this.editSaving.set(true);
    this.editError.set('');
    this.fieldErrors.set({});

    this.usersApi
      .update(user.id, {
        email: this.editForm.email.trim(),
        full_name: this.editForm.full_name.trim(),
        professional_name: this.editForm.professional_name.trim() || this.editForm.full_name.trim(),
        categorySlugs: this.editForm.categorySlugs,
        categorySlug: this.editForm.categorySlugs[0] || null,
        membership: this.editForm.membership,
        country: this.editForm.country || null,
        city: this.editForm.city || null,
        instagram: this.editForm.instagram || null,
        phone: this.editForm.phone || null,
        whatsapp: this.editForm.whatsapp || null,
        website: this.editForm.website || null,
        gender: this.editForm.gender || null,
        age: ageNumber,
        bio: this.editForm.bio || null,
        custom_fields: this.editForm.custom_fields,
      })
      .subscribe({
        next: (updated) => {
          this.editSaving.set(false);
          this.users.update((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
          this.closeEdit();
        },
        error: (err) => {
          this.editSaving.set(false);
          this.editError.set(err?.error?.error || 'Could not save changes.');
        },
      });
  }

  private saveCreate(): void {
    if (!this.editForm.full_name.trim()) {
      this.editError.set('Full name is required.');
      return;
    }
    if (!this.editForm.password || this.editForm.password.length < 6) {
      this.editError.set('Password must be at least 6 characters.');
      return;
    }
    if (this.editForm.password !== this.editForm.confirmPassword) {
      this.editError.set('Passwords do not match.');
      return;
    }
    if (this.editForm.membership !== 'basic' && this.editForm.membership !== 'premium') {
      this.editError.set('Choose Starter or Premium plan.');
      return;
    }

    const contactErrors = getContactFieldErrors(
      this.editForm.email,
      this.editForm.phone,
      this.editForm.whatsapp,
    );
    this.fieldErrors.set(contactErrors);
    if (hasContactFieldErrors(contactErrors)) {
      this.editError.set('');
      return;
    }

    for (const field of this.selectedCategoryFields) {
      const value = (this.editForm.custom_fields[field.field_key] || '').trim();
      if (field.is_required && !value) {
        this.editError.set(`${field.label} is required.`);
        return;
      }
    }

    const ageValue = this.editForm.age;
    const ageNumber =
      ageValue === undefined || ageValue === null || String(ageValue).trim() === ''
        ? null
        : Number(ageValue);

    if (ageNumber != null && (Number.isNaN(ageNumber) || ageNumber < 16 || ageNumber > 100)) {
      this.editError.set('Age must be between 16 and 100.');
      return;
    }

    this.editSaving.set(true);
    this.editError.set('');
    this.fieldErrors.set({});
    this.listError.set('');
    this.listNotice.set('');

    this.usersApi
      .createComplimentary({
        email: this.editForm.email.trim(),
        password: this.editForm.password,
        full_name: this.editForm.full_name.trim(),
        professional_name: this.editForm.professional_name.trim() || this.editForm.full_name.trim(),
        membership: this.editForm.membership as 'basic' | 'premium',
        categorySlugs: this.editForm.categorySlugs,
        categorySlug: this.editForm.categorySlugs[0] || null,
        country: this.editForm.country || null,
        city: this.editForm.city || null,
        instagram: this.editForm.instagram || null,
        phone: this.editForm.phone || null,
        whatsapp: this.editForm.whatsapp || null,
        website: this.editForm.website || null,
        gender: this.editForm.gender || null,
        age: ageNumber,
        bio: this.editForm.bio || null,
        custom_fields: this.editForm.custom_fields,
      })
      .subscribe({
        next: (created) => {
          this.editSaving.set(false);
          this.users.update((list) => [created, ...list.filter((u) => u.id !== created.id)]);
          this.listNotice.set(
            `${created.professional_name || created.full_name} is live on ${this.planName(created.membership)} with no payment. Share the login email and password.`,
          );
          this.closeEdit();
        },
        error: (err) => {
          this.editSaving.set(false);
          this.editError.set(err?.error?.error || 'Could not create the free profile.');
        },
      });
  }

  /** Self-signup applicants need a profile photo + 5 images or 1 PDF before they can be approved. */
  applicationComplete(user: AdminUser): boolean {
    if (user.role !== 'member') return true;
    const photo = !!(user.profile_photo_url || '').trim();
    const images = user.portfolio_image_count ?? 0;
    const pdfs = user.portfolio_pdf_count ?? 0;
    return photo && (images >= MIN_APPLICATION_IMAGES || pdfs >= 1);
  }

  canApprove(user: AdminUser): boolean {
    if (user.role !== 'member') return true;
    if (!this.applicationComplete(user)) return false;
    if (this.isComplimentary(user)) return true;
    if (user.membership !== 'basic' && user.membership !== 'premium') return true;
    return !!user.payment_confirmed;
  }

  isComplimentary(user: AdminUser): boolean {
    return isComplimentaryMember(user);
  }

  planName(membership?: string | null): string {
    return membershipLabel(membership);
  }

  showSubscriptionActions(user: AdminUser): boolean {
    const status = user.subscription?.status;
    return !!status && status !== 'none' && status !== 'complimentary';
  }

  setApproval(user: AdminUser, approval_status: ApprovalStatus, approval_note?: string | null): void {
    if (approval_status === 'approved' && !this.applicationComplete(user)) {
      this.listError.set(
        `This application is incomplete — it needs a profile photo and at least ${MIN_APPLICATION_IMAGES} images or 1 PDF.`,
      );
      return;
    }
    if (approval_status === 'approved' && !this.canApprove(user)) {
      this.listError.set("Confirm this member's card payment before approving their profile.");
      return;
    }
    this.savingId.set(user.id);
    this.listError.set('');
    // Approving clears any old rejection reason; rejecting stores the (optional) reason.
    const note = approval_status === 'rejected' ? (approval_note?.trim() || null) : null;
    this.usersApi.update(user.id, { approval_status, approval_note: note }).subscribe({
      next: (updated) => {
        this.savingId.set(null);
        if (this.activeStatus() === 'all') {
          this.users.update((list) => list.map((u) => (u.id === user.id ? { ...u, ...updated } : u)));
        } else {
          this.users.update((list) => list.filter((u) => u.id !== user.id));
        }
      },
      error: (err) => {
        this.savingId.set(null);
        this.listError.set(err?.error?.error || 'Could not update approval.');
      },
    });
  }

  openReject(user: AdminUser): void {
    this.rejectReason = '';
    this.rejectingUser.set(user);
  }

  closeReject(): void {
    this.rejectingUser.set(null);
    this.rejectReason = '';
  }

  useRejectPreset(text: string): void {
    this.rejectReason = this.rejectReason.trim() ? `${this.rejectReason.trim()}\n${text}` : text;
  }

  confirmReject(): void {
    const user = this.rejectingUser();
    if (!user) return;
    const reason = this.rejectReason;
    this.closeReject();
    this.setApproval(user, 'rejected', reason);
  }

  /** Downloads every creator (respecting the current status chip) with full profile data. */
  exportExcel(): void {
    if (this.exporting()) return;
    const status = this.activeStatus();
    const approval_status = status === 'pending' || status === 'approved' || status === 'rejected' ? status : undefined;
    this.exporting.set(true);
    this.listError.set('');
    this.usersApi.exportUsersExcel({ approval_status }).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `bookd-users${approval_status ? '-' + approval_status : ''}-${new Date().toISOString().slice(0, 10)}.xls`;
        a.click();
        window.URL.revokeObjectURL(url);
        this.exporting.set(false);
      },
      error: () => {
        this.exporting.set(false);
        this.listError.set('Could not export users. Try again.');
      },
    });
  }

  toggleVerified(user: AdminUser): void {
    this.savingId.set(user.id);
    this.usersApi.update(user.id, { is_verified: !user.is_verified }).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        this.savingId.set(null);
      },
      error: () => this.savingId.set(null),
    });
  }

  setMembership(user: AdminUser, membership: string): void {
    this.savingId.set(user.id);
    this.usersApi.update(user.id, { membership }).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        this.savingId.set(null);
      },
      error: () => this.savingId.set(null),
    });
  }

  subStatus(sub?: SubscriptionInfo): string {
    return subscriptionStatusLabel(sub?.status);
  }

  /** Put one payment-hidden profile back on the site. */
  republish(user: AdminUser): void {
    this.savingId.set(user.id);
    this.listError.set('');
    this.listNotice.set('');
    this.usersApi.republish(user.id).subscribe({
      next: (updated) => {
        this.savingId.set(null);
        const name = updated.professional_name || updated.full_name || updated.email;
        this.listNotice.set(`${name} is public again.`);
        if (this.activeStatus() === 'payment_hidden') {
          this.users.update((list) => list.filter((u) => u.id !== user.id));
          this.listTotal.update((n) => Math.max(0, n - 1));
        } else {
          this.users.update((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        }
      },
      error: (err) => {
        this.savingId.set(null);
        this.listError.set(err?.error?.error || 'Could not show this profile again.');
      },
    });
  }

  /** Put every payment-hidden profile back on the site. */
  republishAll(): void {
    const total = this.listTotal();
    if (!total || !confirm(`Show all ${total} hidden profile(s) on the site again? Each member gets a notification.`)) return;
    this.bulkSaving.set(true);
    this.listError.set('');
    this.listNotice.set('');
    this.usersApi.republishAllHidden().subscribe({
      next: (res) => {
        this.bulkSaving.set(false);
        this.load(); // load() clears notices, so set the message after it
        this.listNotice.set(`${res.republished} profile(s) are public again.`);
      },
      error: (err) => {
        this.bulkSaving.set(false);
        this.listError.set(err?.error?.error || 'Could not show the profiles again.');
      },
    });
  }

  remindSubscription(user: AdminUser): void {
    this.savingId.set(user.id);
    this.listError.set('');
    this.listNotice.set('');
    this.usersApi.remindSubscription(user.id).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        this.savingId.set(null);
        this.listNotice.set(`Reminder sent to ${updated.professional_name || updated.full_name || updated.email}.`);
      },
      error: (err) => {
        this.savingId.set(null);
        this.listError.set(err?.error?.error || 'Could not send reminder.');
      },
    });
  }

  endSubscription(user: AdminUser): void {
    const label = user.professional_name || user.full_name || user.email;
    if (!confirm(`End ${label}'s 7-day free trial? Their profile will be taken off the public directory.`)) return;

    this.savingId.set(user.id);
    this.listError.set('');
    this.listNotice.set('');
    this.usersApi.endSubscription(user.id).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        this.savingId.set(null);
        this.listNotice.set(`${label}'s free trial ended.`);
      },
      error: (err) => {
        this.savingId.set(null);
        this.listError.set(err?.error?.error || 'Could not end subscription.');
      },
    });
  }

  toggleActive(user: AdminUser): void {
    this.savingId.set(user.id);
    this.usersApi.update(user.id, { is_active: !user.is_active }).subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
        this.savingId.set(null);
      },
      error: () => this.savingId.set(null),
    });
  }

  deleteUser(user: AdminUser): void {
    if (user.role === 'admin') return;
    const label = user.professional_name || user.full_name || user.email;
    if (!confirm(`Delete ${label} and all related data? This cannot be undone.`)) return;

    this.savingId.set(user.id);
    this.listError.set('');
    this.usersApi.delete(user.id).subscribe({
      next: () => {
        this.users.update((list) => list.filter((u) => u.id !== user.id));
        if (this.editingUser()?.id === user.id) this.closeEdit();
        this.savingId.set(null);
      },
      error: (err) => {
        this.savingId.set(null);
        this.listError.set(err?.error?.error || 'Could not delete user.');
      },
    });
  }

  private emptyEditForm(): EditForm {
    return {
      email: '',
      password: '',
      confirmPassword: '',
      full_name: '',
      professional_name: '',
      categorySlugs: [],
      membership: 'basic',
      country: '',
      city: '',
      instagram: '',
      phone: '',
      whatsapp: '',
      website: '',
      gender: '',
      age: null,
      bio: '',
      custom_fields: {},
    };
  }
}
