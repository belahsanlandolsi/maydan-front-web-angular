// src/app/components/organisationlist/organisationlist.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ToastService } from '../../shared/toast.service';
import { finalize } from 'rxjs/operators';
import {
  Organization,
  OrganisationServiceService,
  CreateOrganizationPayload,
  User
} from '../../services/organisation-service.service';
import { HttpClient } from '@angular/common/http';
import { Router, ActivatedRoute } from '@angular/router';
import { PaymentServiceClient } from '../../services/payment.service';

@Component({
  selector: 'app-organisationlist',
  templateUrl: './organisationlist.component.html',
  styleUrls: ['./organisationlist.component.css']
})
export class OrganisationlistComponent implements OnInit, OnDestroy {
  org: Organization | null = null;
  loading = false;

  createForm: FormGroup;
  creating = false;
  createError: string | null = null;
  selectedPlan: 'FREE' | 'PRO' | 'BUSINESS' = 'FREE';
  allUsers: User[] = [];
  assignedUsers: User[] = [];
  searchedUsers: User[] = [];
  searchQuery = '';
  searchLoading = false;
  assigningUserId: string | null = null;
  modalLoading = false;

  currentUser: User | null = null;
  isManager = false;

  offcanvasOpen = false;
  modalOpen = false;

  // Payment UI state
  paymentLoading = false;
  paymentError: string | null = null;

  sessionDraftExists = false; // flag if a draft is present in sessionStorage
  pollingForOrg = false; // UI flag while polling for server-created org
  private pollHandle: any = null;
  private pollAttempts = 0;
  private readonly maxPollAttempts = 14; // ~14 * 2.5s = 35s
  private readonly pollIntervalMs = 2500; // 2.5s

  private readonly defaultAvatarColor = '#6d45d0';

  constructor(
    private orgService: OrganisationServiceService,
    private fb: FormBuilder,
    private toast: ToastService,
    private http: HttpClient,
    private router: Router,
    private route: ActivatedRoute,
    private paymentService: PaymentServiceClient
  ) {
    this.createForm = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(2)]],
      notificationsEnabled: [false],
      notifications: [''],
      retention: ['30', [Validators.required, Validators.min(1)]],
      plan: [this.selectedPlan, Validators.required]
    });
  }

  ngOnInit(): void {
    this.loadCurrentUser();
    this.loadOrg();

    // mark whether we have a draft in sessionStorage (UI hint)
    this.sessionDraftExists = !!sessionStorage.getItem('org_draft_after_payment');

    // If user returned from Stripe with session_id in query params, attempt to finalize.
    try {
      const sessionId = this.route.snapshot.queryParamMap.get('session_id');
      if (sessionId) {
        // Received session id: verify & finalize
        this.finalizeAfterPayment(sessionId);
        return;
      }

      // No session id - but maybe we saved a draft and webhook will create the org.
      // Start polling the server briefly to detect the new org (helpful when webhook creates it).
      const draft = sessionStorage.getItem('org_draft_after_payment');
      const draftId = sessionStorage.getItem('org_draft_id');
      if (draft || draftId) {
        // Start brief poll to detect server-created org
        this.startPollingForOrg(draftId, draft ? JSON.parse(draft) : null);
      }
    } catch (e) {
      console.warn('Error checking payment return', e);
    }
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  // Verify session with backend then create org using draft if paid
  private finalizeAfterPayment(sessionId: string): void {
    this.paymentLoading = true;
    this.paymentError = null;
    this.pollingForOrg = true;

    this.paymentService.verifyPayment(sessionId).pipe(finalize(() => {
      this.paymentLoading = false;
    })).subscribe({
      next: (res: any) => {
        const paid = !!(res?.paid || res?.status === 'PAID' || res?.status === 'paid' || res?.payment_status === 'paid' || res?.status === 'complete');
        if (!paid) {
          this.paymentError = 'Payment is not completed yet. If you completed payment, please wait a moment or contact support.';
          this.safeToastError(this.paymentError);
          this.clearQueryParams();
          // still try polling for webhook
          this.startPollingForOrg(sessionStorage.getItem('org_draft_id'), this._tryReadDraftFromStorage());
          return;
        }

        const draftRaw = sessionStorage.getItem('org_draft_after_payment');
        if (!draftRaw) {
          // no local draft; backend webhook may have created the org — reload and poll
          this.toast.info('Payment verified. Loading organization...', 'Info', 4000);
          this.clearQueryParams();
          this.loadOrg();
          return;
        }

        let payload: any;
        try {
          payload = JSON.parse(draftRaw);
        } catch (e) {
          payload = null;
        }
        if (!payload) {
          this.toast.error('Could not read saved organization draft after payment.', 'Error', 5000);
          this.clearQueryParams();
          return;
        }
        payload.paymentConfirmed = true;
        // create org now sending sessionId so backend can re-verify / attach
        this.createOrgAfterPayment(payload, sessionId);
      },
      error: (err) => {
        console.error('Failed to verify payment session', err);
        this.paymentError = err?.error?.message || err?.message || 'Failed to verify payment session';
        this.safeToastError(this.paymentError);
        this.clearQueryParams();
        // fallback to polling in case webhook will create org instead
        this.startPollingForOrg(sessionStorage.getItem('org_draft_id'), this._tryReadDraftFromStorage());
      }
    });
  }

  /**
   * Try to create organization with sessionId.
   * If server responds 403 (payment not yet confirmed) we will re-check verify endpoint
   * and retry a few times quickly to minimize waiting for the user.
   */
  private createOrgAfterPayment(payload: any, sessionId?: string, attemptsLeft = 3): void {
    if (!payload) {
      console.warn('createOrgAfterPayment called with empty payload');
      return;
    }

    this.creating = true;
    this.pollingForOrg = true;

    const body: any = {
      name: payload.name,
      plan: payload.plan,
      notifications: payload.notifications || [],
      retention: String(payload.retention),
      sessionId: sessionId,
      paymentConfirmed: !!payload.paymentConfirmed  
    };

    const attemptCreate = () => {
      this.orgService.create(body).pipe(finalize(() => (this.creating = false))).subscribe({
        next: (created: any) => {
          // Success: clear draft markers and load org immediately
          this.toast.success('Organization created after payment', 'Success', 3000);
          try { sessionStorage.removeItem('org_draft_after_payment'); sessionStorage.removeItem('org_draft_id'); } catch(e) {}
          this.clearQueryParams();
          this.resetForm();
          this.loadOrg();
          this.closeOffcanvas();
          this.stopPolling();
        },
        error: (err) => {
          console.error('Failed to create org after payment', err);
          // If backend already created org via webhook, reload and inform user
          if (err?.status === 409) {
            this.loadOrg();
            this.toast.info('Organization already exists (created by webhook).', 'Info', 4000);
            this.clearQueryParams();
            this.stopPolling();
            return;
          }

          // If backend rejected because payment is not yet seen: try verify and retry a few times quickly
          if (err?.status === 403 && sessionId && attemptsLeft > 0) {
            // re-check payment status server-side
            this.paymentService.verifyPayment(sessionId).subscribe({
              next: (vRes: any) => {
                const paid = !!(vRes?.paid || vRes?.status === 'PAID' || vRes?.status === 'paid' || vRes?.payment_status === 'paid' || vRes?.status === 'complete');
                if (paid) {
                  // server now reports paid — retry create immediately
                  setTimeout(() => {
                    this.createOrgAfterPayment(payload, sessionId, attemptsLeft - 1);
                  }, 800); // small backoff (800ms)
                  return;
                } else {
                  // not yet paid, keep polling for webhook
                  this.toast.info('Payment validated but server not ready yet — finalizing...', 'Info', 4000);
                  this.startPollingForOrg(sessionStorage.getItem('org_draft_id'), this._tryReadDraftFromStorage());
                }
              },
              error: (vErr) => {
                console.error('verifyPayment failed during create retry', vErr);
                // fallback to poll / inform user
                this.startPollingForOrg(sessionStorage.getItem('org_draft_id'), this._tryReadDraftFromStorage());
              }
            });
            return;
          }

          // Other errors — show message and start polling fallback
          this.clearQueryParams();
          if (err?.status === 400 || err?.status === 403) {
            // show helpful user message and start poll
            this.toast.info('Payment succeeded. If the organization is not visible yet, it is being provisioned. Trying to detect it now...', 'Info', 6000);
            this.startPollingForOrg(sessionStorage.getItem('org_draft_id'), this._tryReadDraftFromStorage());
            return;
          }

          // Unknown server error -> show error
          this.toast.error('Failed to finalize organization after payment', 'Error', 6000);
          // start short polling as fallback
          this.startPollingForOrg(sessionStorage.getItem('org_draft_id'), this._tryReadDraftFromStorage());
        }
      });
    };

    // initial attempt
    attemptCreate();
  }

  private clearQueryParams(): void {
    try {
      // Remove query params after processing to avoid duplicate attempts
      this.router.navigate([], { queryParams: {}, replaceUrl: true });
    } catch (e) { /* ignore */ }
    this.sessionDraftExists = !!sessionStorage.getItem('org_draft_after_payment');
  }

  private loadCurrentUser(): void {
    try {
      const svc: any = this.orgService as any;
      if (typeof svc.getCurrentUser === 'function') {
        svc.getCurrentUser().subscribe((u: any) => {
          this.currentUser = this._normalizeUser(u);
          const roleStr = (u?.role || u?.roles || u?.data?.role || this.currentUser?.role || '').toString();
          const rolesArr = Array.isArray(u?.roles) ? u.roles : (Array.isArray(u?.data?.roles) ? u.data.roles : []);
          this.isManager = (
            roleStr.toUpperCase().includes('MANAGER') ||
            rolesArr.map((r:any)=>String(r).toUpperCase()).includes('MANAGER') ||
            String(this.currentUser?.role || '').toUpperCase() === 'MANAGER'
          );
        }, (err:any) => {
          this.tryLoadRoleOnly();
        });
      } else {
        this.tryLoadRoleOnly();
      }
    } catch (e) {
      this.tryLoadRoleOnly();
    }
  }

  private tryLoadRoleOnly(): void {
    try {
      const svc: any = this.orgService as any;
      if (typeof svc.getCurrentUserRole === 'function') {
        svc.getCurrentUserRole().subscribe((r: any) => {
          this.isManager = (String(r).toUpperCase() === 'MANAGER');
        }, () => {
          this.isManager = false;
        });
      } else {
        this.isManager = false;
      }
    } catch (e) {
      this.isManager = false;
    }
  }

  openEditForm(): void {
    this.populateFormWithOrgData();
    this.offcanvasOpen = true;
    try { document.body.style.overflow = 'hidden'; } catch (e) {}
  }

  closeOffcanvas(): void {
    this.offcanvasOpen = false;
    try { document.body.style.overflow = ''; } catch (e) {}
    this.paymentLoading = false;
    this.paymentError = null;
  }

  openAssignUserModal(): void {
    this.searchQuery = '';
    this.searchedUsers = [];
    this.modalOpen = true;
    this.onOpenAssignModal();
    try { document.body.style.overflow = 'hidden'; } catch (e) {}
  }

  closeAssignUserModal(): void {
    this.modalOpen = false;
    try { document.body.style.overflow = ''; } catch (e) {}
  }

  closeBothPanels(): void {
    if (this.modalOpen) this.closeAssignUserModal();
    if (this.offcanvasOpen) this.closeOffcanvas();
  }

  private onOpenAssignModal(): void {
    this.loadAssignedUsers();
    this.loadAllUsersForAssign();
  }

  loadOrg(): void {
    this.loading = true;
    this.orgService.getMyOrganization().pipe(finalize(() => (this.loading = false))).subscribe({
      next: (userOrg: any) => {
        if (!userOrg) {
          this.org = null;
          return;
        }
        this.org = {
          membersCount: userOrg.membersCount ?? (Array.isArray(userOrg.members) ? userOrg.members.length : 0),
          projectsCount: userOrg.projectsCount ?? (Array.isArray(userOrg.projects) ? userOrg.projects.length : 0),
          templatesCount: userOrg.templatesCount ?? (Array.isArray(userOrg.templates) ? userOrg.templates.length : 0),
          ...userOrg
        } as Organization;
        this.populateFormWithOrgData();
        this.loadAssignedUsers();
        // clear any draft markers on success
        try {
          sessionStorage.removeItem('org_draft_after_payment');
          sessionStorage.removeItem('org_draft_id');
        } catch (e) {}
        this.sessionDraftExists = false;
        this.stopPolling();
      },
      error: (err) => {
        if (err?.status === 404) {
          this.org = null;
          return;
        }
        console.error('Failed to load organization', err);
        this.toast.error('Failed to load organization', 'Error', 4000);
        this.org = null;
      }
    });
  }

  private populateFormWithOrgData(): void {
    if (!this.org) {
      this.resetForm();
      return;
    }
    this.createForm.patchValue({
      name: this.org.name ?? '',
      retention: this.org['retention'] ?? '30',
      plan: (this.org.plan as any) ?? 'FREE'
    });
    this.selectedPlan = (this.org.plan as 'FREE' | 'PRO' | 'BUSINESS') ?? 'FREE';
  }

  selectPlan(plan: 'FREE' | 'PRO' | 'BUSINESS'): void {
    this.selectedPlan = plan;
    this.createForm.patchValue({ plan });
    this.paymentError = null;
    this.paymentLoading = false;
  }

  onNotificationsToggle(): void {
    if (!this.createForm.value.notificationsEnabled) {
      this.createForm.patchValue({ notifications: '' });
    }
  }

  submitCreate(): void {
    this.createError = null;
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    if (this.selectedPlan === 'PRO' && this.isManager) {
      // Start payment flow instead of immediate create
      this.confirmPaymentIntent();
      return;
    }

    if (this.org) this.updateOrg();
    else this.createNewOrg();
  }

  private createNewOrg(): void {
    this.creating = true;
    this.orgService.listForUser().subscribe({
      next: (userOrgs: any) => {
        if (Array.isArray(userOrgs) && userOrgs.length > 0) {
          this.creating = false;
          this.createError = 'You already belong to an organization and cannot create another.';
          this.toast.error(this.createError ?? 'Create failed', 'Create failed', 4000);
          return;
        }

        const payload: CreateOrganizationPayload = {
          name: this.createForm.value.name,
          plan: this.createForm.value.plan || this.selectedPlan,
          notifications: this.createForm.value.notificationsEnabled
            ? this.parseNotifications(this.createForm.value.notifications)
            : [],
          retention: String(this.createForm.value.retention)
        };

        if (payload.plan === 'PRO' && this.isManager) {
          this.toast.info('Proceed to payment to complete Pro subscription', 'Info', 3000);
          this.creating = false;
          try { sessionStorage.setItem('org_draft_after_payment', JSON.stringify(payload)); } catch (e) {}
          this.offcanvasOpen = true;
          return;
        }

        this.orgService.create(payload).pipe(finalize(() => (this.creating = false))).subscribe({
          next: () => {
            this.toast.success('Organization created', 'Success', 2000);
            this.resetForm();
            this.loadOrg();
            this.closeOffcanvas();
          },
          error: (err) => {
            console.error('Create org failed', err);
            this.createError = err?.error?.details || err?.error?.message || err?.message || 'Create failed';
            this.toast.error(this.createError ?? 'Create failed', 'Create failed', 4000);
          }
        });
      },
      error: (err) => {
        this.creating = false;
        console.error('Failed to check existing organizations for user', err);
        this.createError = err?.error?.details || 'Failed to check existing organizations. Please try again.';
        this.toast.error(this.createError ?? 'Create failed', 'Create failed', 4000);
      }
    });
  }

  private updateOrg(): void {
    if (!this.org) return;
    this.creating = true;
    const payload: Partial<CreateOrganizationPayload> = {
      name: this.createForm.value.name,
      plan: this.createForm.value.plan || this.selectedPlan,
      retention: String(this.createForm.value.retention)
    };

    if (payload.plan === 'PRO' && this.isManager) {
      this.creating = false;
      try { sessionStorage.setItem('org_draft_after_payment', JSON.stringify(payload)); } catch (e) {}
      this.confirmPaymentIntent();
      return;
    }

    this.orgService.update(this.org.id, payload).pipe(finalize(() => (this.creating = false))).subscribe({
      next: () => {
        this.toast.success('Organization updated', 'Success', 2000);
        this.loadOrg();
        this.closeOffcanvas();
      },
      error: (err) => {
        console.error('Update org failed', err);
        this.createError = err?.error?.details || err?.error?.message || err?.message || 'Update failed';
        this.toast.error(this.createError ?? 'Update failed', 'Update failed', 4000);
      }
    });
  }

  /**
   * Confirm / create a Stripe Checkout Session and redirect user to Stripe Checkout.
   * This function attempts preferred flow: create provisional draft org on server first if supported.
   */
  confirmPaymentIntent(): void {
    this.paymentError = null;

    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.paymentError = 'Please fill required fields before proceeding to payment.';
      this.safeToastError(this.paymentError);
      return;
    }

    this.paymentLoading = true;

    const draft = {
      name: this.createForm.value.name,
      plan: this.createForm.value.plan || this.selectedPlan,
      retention: String(this.createForm.value.retention),
      notifications: this.createForm.value.notificationsEnabled
        ? this.parseNotifications(this.createForm.value.notifications)
        : []
    };

    // Save the draft locally so we can finalize creation after Stripe returns.
    try { sessionStorage.setItem('org_draft_after_payment', JSON.stringify(draft)); } catch (e) {}
    this.sessionDraftExists = true;

    // Prepare a Stripe-friendly success URL that includes the special placeholder.
    // Stripe will replace {CHECKOUT_SESSION_ID} with the actual session id.
    const successUrl = `${window.location.origin}${window.location.pathname}`;
    const cancelUrl = `${window.location.origin}${window.location.pathname}`;

    // Preferred: if backend supports creating a provisional/draft org resource, create it now
    const svcAny: any = this.orgService as any;
    if (typeof svcAny.createDraft === 'function') {
      // create a provisional org on server (status 'PENDING') and use its id in the checkout session
      svcAny.createDraft(draft).pipe(finalize(() => {
        // continue to create checkout session after draft creation is finished (handled below)
      })).subscribe({
        next: (createdDraft: any) => {
          const draftId = createdDraft?.id || createdDraft?.orgId || String(createdDraft);
          if (draftId) {
            try { sessionStorage.setItem('org_draft_id', String(draftId)); } catch (e) {}
          }
          // Now ask payment service to create checkout session with draftId
          this.paymentService.createCheckoutSession({ draft, successUrl, cancelUrl, draftId }).pipe(finalize(() => (this.paymentLoading = false))).subscribe({
            next: (res: any) => {
              const url = res?.url || res?.checkoutUrl || res?.sessionUrl || res?.redirectUrl;
              if (url) {
                window.location.href = url;
                return;
              }
              if (res?.sessionId && res?.publishableKey) {
                window.location.href = `https://checkout.stripe.com/pay/${res.sessionId}`;
                return;
              }
              if (res?.sessionId) {
                window.location.href = `https://checkout.stripe.com/pay/${res.sessionId}`;
                return;
              }
              this.paymentError = 'Payment session could not be created. Try again later.';
              this.safeToastError(this.paymentError);
            },
            error: (err) => {
              console.error('Failed to create checkout session (after draft)', err);
              this.paymentError = err?.error?.message || err?.message || 'Failed to create checkout session';
              this.safeToastError(this.paymentError);
            }
          });
        },
        error: (err: any) => {
          console.error('Failed to create provisional draft org', err);
          // If draft creation fails, fallback to starting checkout without draft
          try { sessionStorage.removeItem('org_draft_id'); } catch(e) {}
          this.paymentService.createCheckoutSession({ draft, successUrl, cancelUrl }).pipe(finalize(() => (this.paymentLoading = false))).subscribe({
            next: (res: any) => {
              const url = res?.url || res?.checkoutUrl || res?.sessionUrl || res?.redirectUrl;
              if (url) {
                window.location.href = url;
                return;
              }
              if (res?.sessionId) {
                window.location.href = `https://checkout.stripe.com/pay/${res.sessionId}`;
                return;
              }
              this.paymentError = 'Payment session could not be created. Try again later.';
              this.safeToastError(this.paymentError);
            },
            error: (err2) => {
              console.error('Failed to create checkout session (fallback)', err2);
              this.paymentError = err2?.error?.message || err2?.message || 'Failed to create checkout session';
              this.safeToastError(this.paymentError);
            }
          });
        }
      });
      return; // we will continue in callbacks above
    }

    // If no createDraft on backend, fallback to previous approach: just create checkout session with successUrl
    this.paymentService.createCheckoutSession({ draft, successUrl, cancelUrl }).pipe(finalize(() => (this.paymentLoading = false))).subscribe({
      next: (res: any) => {
        const url = res?.url || res?.checkoutUrl || res?.sessionUrl || res?.redirectUrl;
        if (url) {
          window.location.href = url;
          return;
        }
        if (res?.sessionId && res?.publishableKey) {
          window.location.href = `https://checkout.stripe.com/pay/${res.sessionId}`;
          return;
        }
        if (res?.sessionId) {
          window.location.href = `https://checkout.stripe.com/pay/${res.sessionId}`;
          return;
        }
        this.paymentError = 'Payment session could not be created. Try again later.';
        this.safeToastError(this.paymentError);
      },
      error: (err) => {
        console.error('Failed to create checkout session', err);
        this.paymentError = err?.error?.message || err?.message || 'Failed to create checkout session';
        this.safeToastError(this.paymentError);
        // start polling in case webhook will create org anyway
        this.startPollingForOrg(sessionStorage.getItem('org_draft_id'), draft);
      }
    });
  }

  cancelPaymentIntent(): void {
    this.paymentError = null;
    this.paymentLoading = false;
  }

  private resetForm(): void {
    this.createForm.reset({
      name: '',
      notificationsEnabled: false,
      notifications: '',
      retention: '30',
      plan: 'FREE'
    });
    this.selectedPlan = 'FREE';
    this.createError = null;
    this.creating = false;
    this.paymentError = null;
    this.paymentLoading = false;
    this.sessionDraftExists = !!sessionStorage.getItem('org_draft_after_payment');
  }

  private safeToastError(msg: string | null) {
    this.toast.error(msg ?? 'An error occurred', 'Error', 4000);
  }

  showCount(n?: number): number {
    return typeof n === 'number' ? n : 0;
  }

  loadAssignedUsers(): void {
    if (!this.org) {
      this.assignedUsers = [];
      return;
    }
    const orgId = this.org.id;
    this.orgService.listMembers(orgId).subscribe({
      next: (membersRaw: any) => {
        try {
          const parsed = this.parseMembersResponse(membersRaw);

          const membersExcludingManagerAndOwner = parsed.filter(u => {
            if ((u.role || '').toUpperCase() === 'MANAGER') return false;
            if (this.org && (this.org as any).ownerId && String((this.org as any).ownerId) === String(u.id)) return false;
            return true;
          });

          this.assignedUsers = membersExcludingManagerAndOwner;

          if (this.org) {
            if (membersRaw && typeof membersRaw === 'object' && typeof membersRaw.total === 'number') {
              const ownerIncluded = parsed.some(u =>
                (u.role || '').toUpperCase() === 'MANAGER' ||
                ((this.org as any).ownerId && String((this.org as any).ownerId) === String(u.id))
              );
              this.org.membersCount = ownerIncluded ? Math.max(0, membersRaw.total - 1) : membersRaw.total;
            } else {
              this.org.membersCount = membersExcludingManagerAndOwner.length;
            }
          }
        } catch (e) {
          console.error('Failed to parse members response', e);
          this.assignedUsers = [];
        }
      },
      error: (err) => {
        console.error('Failed to load assigned users', err);
        this.assignedUsers = [];
      }
    });
  }

  loadAllUsersForAssign(): void {
    this.modalLoading = true;
    this.orgService.listAvailableUsers().pipe(finalize(() => (this.modalLoading = false))).subscribe({
      next: (users: any[]) => {
        this.allUsers = (users || []).map(u => this._normalizeUser(u));
        this.filterSearchResults();
      },
      error: (err) => {
        console.error('Failed to load users for assignment', err);
        this.toast.error('Failed to load users', 'Error', 3000);
        this.allUsers = [];
        this.searchedUsers = [];
      }
    });
  }

  filterSearchResults(): void {
    const q = (this.searchQuery || '').toLowerCase().trim();
    if (!q) {
      this.searchedUsers = [...this.allUsers];
      return;
    }
    this.searchedUsers = this.allUsers.filter(u =>
      (u.email || '').toLowerCase().includes(q) ||
      (u.name || '').toLowerCase().includes(q)
    );
  }

  searchUsers(): void {
    const q = (this.searchQuery || '').trim();
    if (!q) {
      this.searchLoading = false;
      this.filterSearchResults();
      return;
    }
    this.searchLoading = true;
    this.filterSearchResults();
    this.searchLoading = false;
  }

  isUserAssigned(user: User): boolean {
    return this.assignedUsers.some(a => a.id === user.id);
  }

  toggleAssign(user: User): void {
    if (!this.org) return;
    const assigned = this.isUserAssigned(user);
    this.assigningUserId = user.id;
    if (assigned) {
      this.orgService.removeMember(this.org.id, user.id).pipe(finalize(() => (this.assigningUserId = null))).subscribe({
        next: () => {
          this.assignedUsers = this.assignedUsers.filter(u => u.id !== user.id);
          this.toast.success(`${user.name || user.email} removed from organization`, 'Success', 2000);
          const isManagerRole = (user.role || '').toUpperCase() === 'MANAGER';
          const isOwnerId = this.org && (this.org as any).ownerId && String((this.org as any).ownerId) === String(user.id);
          if (this.org && !isManagerRole && !isOwnerId) {
            this.org.membersCount = Math.max(0, (this.org.membersCount || 1) - 1);
          } else {
            this.loadAssignedUsers();
          }
        },
        error: (err) => {
          console.error('Failed to unassign user', err);
          this.toast.error(err?.error?.message || 'Failed to remove user from organization', 'Error', 4000);
        }
      });
    } else {
      this.orgService.inviteUser(this.org.id, user.email, 'USER').pipe(finalize(() => (this.assigningUserId = null))).subscribe({
        next: () => {
          const isManagerRole = (user.role || '').toUpperCase() === 'MANAGER';
          const isOwnerId = this.org && (this.org as any).ownerId && String((this.org as any).ownerId) === String(user.id);
          if (!isManagerRole && !isOwnerId) {
            this.assignedUsers.push(user);
          } else {
            this.loadAssignedUsers();
          }

          this.toast.success(`${user.name || user.email} assigned to organization`, 'Success', 2000);
          if (this.org && !isManagerRole && !isOwnerId) {
            this.org.membersCount = (this.org.membersCount || 0) + 1;
          } else {
            this.loadAssignedUsers();
          }
        },
        error: (err) => {
          console.error('Failed to assign user', err);
          this.toast.error(err?.error?.message || 'Failed to assign user to organization', 'Error', 4000);
        }
      });
    }
  }

  assignUserToOrganization(user: User): void {
    this.toggleAssign(user);
  }

  private parseNotifications(input: string): string[] {
    if (!input) return [];
    return input.split(/[\r\n,;]+/).map(s => s.trim()).filter(Boolean);
  }

  private _normalizeUser(u: any): User {
    return {
      id: String(u?.id ?? u?.userId ?? u?.user?.id ?? ''),
      name: (u?.name ?? u?.firstName ?? u?.fullName ?? u?.username) || '',
      email: u?.email ?? '',
      role: u?.role ?? 'USER',
      status: u?.status ?? 'ACTIVE'
    };
  }

  private parseMembersResponse(raw: any): User[] {
    if (!raw) return [];
    let arr: any = raw;
    if (Array.isArray(raw.items)) arr = raw.items;
    if (!Array.isArray(arr)) {
      if (Array.isArray(raw.members)) arr = raw.members;
      else return [];
    }
    const users: User[] = arr.map((m: any) => {
      if (m && typeof m === 'object' && m.user && typeof m.user === 'object') return this._normalizeUser(m.user);
      if (m && typeof m === 'object' && m.member && typeof m.member === 'object') return this._normalizeUser(m.member);
      if (m && typeof m === 'object' && (m.id || m.email)) return this._normalizeUser(m);
      if (typeof m === 'string') return m.includes('@') ? { id: m, name: '', email: m, role: 'USER', status: 'ACTIVE' } : { id: m, name: '', email: '', role: 'USER', status: 'ACTIVE' };
      return { id: '', name: '', email: '', role: 'USER', status: 'ACTIVE' };
    });
    const unique: { [k: string]: User } = {};
    users.forEach(u => {
      const key = u.id || u.email || JSON.stringify(u);
      unique[key] = u;
    });
    return Object.values(unique);
  }

  getAvatarColor(id: string, index: number): string {
    const str = id ?? String(index ?? 0);
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
      hash = hash & hash;
    }
    const hex = (hash >>> 0).toString(16).slice(-6).padStart(6, '0');
    return `#${hex}`;
  }

  getSafeAvatarColor(id: string | number, i: number): string {
    try {
      const color = this.getAvatarColor(String(id ?? i), i);
      const normalized = (color || '').trim().toLowerCase();
      if (!normalized) return this.defaultAvatarColor;
      if (['white', '#fff', '#ffffff', 'rgba(255,255,255,1)'].includes(normalized)) return this.defaultAvatarColor;
      return color;
    } catch (e) {
      return this.defaultAvatarColor;
    }
  }

  goToOrgProjects(orgId?: string | null, orgName?: string | null): void {
    if (!orgId) {
      console.warn('goToOrgProjects called without orgId');
      return;
    }

    this.router.navigate(['/home/projectlist'], {
      queryParams: { orgId },
      state: { orgName }
    }).catch(err => {
      console.error('Failed navigating to org projects', err);
    });
  }

  // -----------------------
  // Polling utilities
  // -----------------------
  private startPollingForOrg(draftId?: string | null, draftedPayload?: any): void {
    if (this.pollHandle) return; // already polling
    this.pollingForOrg = true;
    this.pollAttempts = 0;
    this.pollHandle = setInterval(() => {
      this.pollAttempts++;
      // Primary check: getMyOrganization() - if the organization exists, stop.
      this.orgService.getMyOrganization().subscribe({
        next: (currentOrg: any) => {
          if (currentOrg) {
            // organization created by webhook or finalized - stop polling and load it
            this.stopPolling();
            this.loadOrg();
            return;
          } else {
            // continue polling until attempts exhausted
            if (this.pollAttempts >= this.maxPollAttempts) {
              this.stopPolling();
              // if we created a draftId and service can check it, try that (optional)
              this.tryCheckDraftStatus(draftId, draftedPayload);
            }
          }
        },
        error: (err) => {
          // If server returns 404 or similar, continue polling until max attempts
          if (this.pollAttempts >= this.maxPollAttempts) {
            this.stopPolling();
            this.tryCheckDraftStatus(draftId, draftedPayload);
          }
        }
      });
    }, this.pollIntervalMs);
  }

  private stopPolling(): void {
    if (this.pollHandle) {
      clearInterval(this.pollHandle);
      this.pollHandle = null;
    }
    this.pollingForOrg = false;
    this.pollAttempts = 0;
  }

  private tryCheckDraftStatus(draftId?: string | null, draftedPayload?: any): void {
    // If backend supports checking the draft status (e.g., orgService.getDraftStatus or getDraft),
    // try to query it and then call loadOrg when it's active. Otherwise, stop and show a message.
    const svcAny: any = this.orgService as any;
    if (draftId && typeof svcAny.getDraftStatus === 'function') {
      svcAny.getDraftStatus(draftId).subscribe({
        next: (statusRes: any) => {
          const status = statusRes?.status || statusRes?.state || null;
          if (status && (status.toUpperCase() === 'ACTIVE' || status.toUpperCase() === 'COMPLETED')) {
            this.loadOrg();
            try { sessionStorage.removeItem('org_draft_after_payment'); sessionStorage.removeItem('org_draft_id'); } catch(e) {}
            return;
          }
          // otherwise inform user to refresh later
          this.toast.info('Payment completed — the organization is being provisioned. If it does not appear soon, contact support.', 'Info', 7000);
        }
      });
      return;
    }

    // Last fallback: if we have a draftedPayload (name), try to create the org now (server should verify payment)
    if (draftedPayload && typeof draftedPayload === 'object') {
      // try calling create with no sessionId — backend should verify using webhooks or other verification.
      this.createOrgAfterPayment(draftedPayload);
      return;
    }

    // nothing else we can do — instruct user to refresh later
    this.toast.info('Payment completed — the organization is being provisioned. If it does not appear soon, refresh the page or contact support.', 'Info', 7000);
  }

  private _tryReadDraftFromStorage(): any | null {
    try {
      const raw = sessionStorage.getItem('org_draft_after_payment');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }
}
