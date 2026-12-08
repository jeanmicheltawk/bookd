import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { AuthResponse, Membership, User, WhishPaymentInstructions } from '../models';
import { ApiService } from './api.service';
import { PAYMENTS_ENABLED } from '../utils/billing';

const ACCESS_TOKEN_KEY = 'bkd_access_token';
const REFRESH_TOKEN_KEY = 'bkd_refresh_token';
const USER_KEY = 'bkd_user';
const STEPPER_KEY = 'bkd_first_login_stepper';

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  professionalName?: string;
  categorySlug?: string;
  categorySlugs?: string[];
  role?: 'member' | 'brand';
  membership?: Membership;
  country?: string;
  city?: string;
  bio?: string;
  instagram?: string;
  phone?: string;
  whatsapp?: string;
  showNumbersPublic?: boolean;
  website?: string;
  gender?: string;
  age?: number;
  customFields?: Record<string, string>;
  /** Must be true — the user ticked "I agree to the Terms & Conditions". */
  acceptTerms?: boolean;
  termsVersion?: string;
}

export interface RegisterResponse {
  message: string;
  user: Pick<User, 'id' | 'email' | 'role' | 'membership'> & { approval_status: string };
  accessToken?: string;
  refreshToken?: string;
  payment?: WhishPaymentInstructions | null;
}

export interface LoginPayload {
  email: string;
  password: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private api = inject(ApiService);
  private router = inject(Router);

  private readonly userSignal = signal<User | null>(this.readUserFromStorage());
  private readonly stepperUserId = signal<string | null>(this.readStepperUserId());

  readonly user = computed(() => this.userSignal());
  readonly isAuthenticated = computed(() => !!this.userSignal());
  readonly isAdmin = computed(() => this.userSignal()?.role === 'admin');
  readonly isBrand = computed(() => this.userSignal()?.role === 'brand');
  readonly isPremium = computed(() => {
    const user = this.userSignal();
    if (!user || user.role !== 'member') return false;
    return (user.effective_membership || user.membership) === 'premium';
  });
  readonly isPending = computed(() => {
    const user = this.userSignal();
    return !!user && user.role !== 'admin' && user.role !== 'brand' && user.approval_status === 'pending';
  });
  readonly showStepper = computed(() => {
    const user = this.userSignal();
    return !!user
      && user.role === 'member'
      && user.approval_status === 'pending'
      && this.stepperUserId() === user.id;
  });
  readonly isComplimentary = computed(() => {
    const user = this.userSignal();
    // Free mode (payments off): every member is complimentary — no Pay step, no Pay tab.
    if (!!user && user.role === 'member' && !PAYMENTS_ENABLED) return true;
    return !!user && user.role === 'member' && (!!user.is_complimentary || user.membership === 'free');
  });

  private readStepperUserId(): string | null {
    try {
      return localStorage.getItem(STEPPER_KEY);
    } catch {
      return null;
    }
  }

  private readUserFromStorage(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  }

  get accessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  get refreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  login(payload: LoginPayload): Observable<AuthResponse> {
    return this.api.post<AuthResponse>('/auth/login', payload).pipe(
      tap((res) => this.setSession(res)),
    );
  }

  requestPasswordReset(email: string): Observable<{ message: string }> {
    return this.api.post<{ message: string }>('/auth/forgot-password', { email });
  }

  confirmPasswordReset(token: string, password: string): Observable<{ message: string }> {
    return this.api.post<{ message: string }>('/auth/reset-password', { token, password });
  }

  register(payload: RegisterPayload): Observable<RegisterResponse> {
    return this.api.post<RegisterResponse>('/auth/register', payload).pipe(
      tap((res) => {
        if (res.accessToken && res.refreshToken) {
          this.setSession({
            user: res.user as User,
            accessToken: res.accessToken,
            refreshToken: res.refreshToken,
          });
        }
      }),
    );
  }

  refresh(): Observable<{ accessToken: string; refreshToken: string }> {
    return this.api.post<{ accessToken: string; refreshToken: string }>('/auth/refresh', {
      refreshToken: this.refreshToken,
    }).pipe(
      tap((res) => {
        localStorage.setItem(ACCESS_TOKEN_KEY, res.accessToken);
        localStorage.setItem(REFRESH_TOKEN_KEY, res.refreshToken);
      }),
    );
  }

  me(): Observable<User> {
    return this.api.get<User>('/auth/me').pipe(
      tap((user) => {
        this.userSignal.set(user);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      }),
    );
  }

  setSession(res: AuthResponse): void {
    localStorage.setItem(ACCESS_TOKEN_KEY, res.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, res.refreshToken);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this.userSignal.set(res.user);
    if (typeof res.first_login === 'boolean') {
      this.rememberStepper(res.first_login, res.user);
    }
  }

  finishStepper(): void {
    localStorage.removeItem(STEPPER_KEY);
    this.stepperUserId.set(null);
  }

  private rememberStepper(firstLogin: boolean, user: User): void {
    const show = firstLogin && user.role === 'member' && user.approval_status === 'pending';
    if (show) {
      localStorage.setItem(STEPPER_KEY, user.id);
      this.stepperUserId.set(user.id);
      return;
    }
    localStorage.removeItem(STEPPER_KEY);
    this.stepperUserId.set(null);
  }

  updateStoredUser(patch: Partial<User>): void {
    const merged = { ...this.userSignal(), ...patch } as User;
    this.userSignal.set(merged);
    localStorage.setItem(USER_KEY, JSON.stringify(merged));
  }

  logout(redirect = true): void {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(STEPPER_KEY);
    this.stepperUserId.set(null);
    this.userSignal.set(null);
    if (redirect) this.router.navigate(['/auth/login']);
  }
}
