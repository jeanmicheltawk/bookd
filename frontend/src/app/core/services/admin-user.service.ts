import { Injectable, inject } from '@angular/core';
import { ApprovalStatus, SubscriptionInfo } from '../models';
import { ApiService, QueryParams } from './api.service';

export interface AdminUser {
  id: string;
  email: string;
  role: string;
  membership: string;
  is_complimentary?: boolean;
  /** Approved member who was public, plan ran out, profile hidden by the expiry job. */
  hidden_for_payment?: boolean;
  effective_membership?: string;
  membership_started_at?: string | null;
  membership_trial_ends_at?: string | null;
  membership_ends_at?: string | null;
  subscription?: SubscriptionInfo;
  is_verified: boolean;
  is_active: boolean;
  approval_status: ApprovalStatus;
  approval_note?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  last_login_at?: string | null;
  profile_id?: string;
  full_name?: string;
  professional_name?: string;
  country?: string;
  city?: string;
  bio?: string;
  instagram?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  gender?: string;
  age?: number | null;
  profile_photo_url?: string;
  is_public?: boolean;
  availability?: string;
  category_slug?: string;
  category_name?: string;
  category_slugs?: string[];
  category_names?: string[];
  categories?: { slug: string; name: string }[];
  payment_confirmed?: boolean;
  payment_status?: string | null;
  payment_reference?: string | null;
  portfolio_count?: number;
  portfolio_image_count?: number;
  portfolio_pdf_count?: number;
  custom_fields?: Record<string, string>;
}

export type AdminUserUpdatePayload = Partial<{
  role: string;
  membership: string;
  is_verified: boolean;
  is_active: boolean;
  approval_status: ApprovalStatus;
  approval_note: string | null;
  email: string;
  full_name: string;
  professional_name: string;
  country: string | null;
  city: string | null;
  bio: string | null;
  instagram: string | null;
  phone: string | null;
  whatsapp: string | null;
  website: string | null;
  gender: string | null;
  age: number | null;
  categorySlug: string | null;
  categorySlugs: string[];
  custom_fields: Record<string, string>;
  availability: string | null;
}>;

export type AdminUserCreatePayload = {
  email: string;
  password: string;
  full_name: string;
  professional_name?: string;
  country?: string | null;
  city?: string | null;
  bio?: string | null;
  instagram?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  website?: string | null;
  gender?: string | null;
  age?: number | null;
  categorySlug?: string | null;
  categorySlugs?: string[];
  membership: 'basic' | 'premium';
  custom_fields?: Record<string, string>;
};

@Injectable({ providedIn: 'root' })
export class AdminUserService {
  private api = inject(ApiService);

  list(params?: QueryParams) {
    return this.api.get<{ data: AdminUser[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      '/admin/users',
      params,
    );
  }

  get(id: string) {
    return this.api.get<AdminUser>(`/admin/users/${id}`);
  }

  update(id: string, payload: AdminUserUpdatePayload) {
    return this.api.patch<AdminUser>(`/admin/users/${id}`, payload);
  }

  createComplimentary(payload: AdminUserCreatePayload) {
    return this.api.post<AdminUser>('/admin/users', payload);
  }

  delete(id: string) {
    return this.api.delete<{ deleted: boolean; id: string; email: string }>(`/admin/users/${id}`);
  }

  remindSubscription(id: string) {
    return this.api.post<AdminUser>(`/admin/users/${id}/subscription/remind`);
  }

  /** Show a profile that was hidden because the plan ran out (free mode only). */
  republish(id: string) {
    return this.api.post<AdminUser>(`/admin/users/${id}/republish`);
  }

  /** Show every profile that was hidden because the plan ran out (free mode only). */
  republishAllHidden() {
    return this.api.post<{ republished: number }>('/admin/users/republish-hidden');
  }

  endSubscription(id: string) {
    return this.api.post<AdminUser>(`/admin/users/${id}/subscription/end`);
  }

  listClients(params?: QueryParams) {
    return this.list({ ...params, role: 'brand' });
  }

  exportClientsExcel() {
    return this.api.getBlob('/admin/clients/export');
  }

  /** Every creator with full profile data as an Excel sheet. Optional approval_status filter. */
  exportUsersExcel(params?: { approval_status?: string; role?: 'member' | 'brand' | 'all' }) {
    return this.api.getBlob('/admin/users/export', params);
  }
}
