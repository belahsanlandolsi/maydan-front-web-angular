// src/app/services/payment.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface CreateCheckoutSessionRequest {
  plan?: 'PRO' | 'BUSINESS' | string;
  successUrl: string;
  cancelUrl: string;
  // optional extra fields that you might want to forward:
  draft?: any;
  draftId?: string | number | null;
  // any other metadata may be included and will be forwarded as-is
  [key: string]: any;
}

@Injectable({
  providedIn: 'root',
})
export class PaymentServiceClient {
  private readonly baseApi = 'http://localhost:4001/api/payments';

  constructor(private http: HttpClient) {}

  /**
   * Create a Stripe Checkout Session.
   *
   * The backend controller expects at minimum:
   *   { plan, successUrl, cancelUrl }
   *
   * You can pass the full draft object (draft) and optional draftId;
   * this method will include any extra fields in the body (backend will ignore unknown fields).
   */
  createCheckoutSession(request: CreateCheckoutSessionRequest): Observable<any> {
    if (!request || !request.successUrl || !request.cancelUrl) {
      // We still let the backend validate; but helpful to warn in dev
      console.warn('createCheckoutSession called without successUrl or cancelUrl', request);
    }

    // Build the body the backend controller expects.
    // Keep plan, successUrl, cancelUrl top-level so controller validation works.
    const body: any = {
      plan: request.plan || 'PRO',
      successUrl: request.successUrl,
      cancelUrl: request.cancelUrl,
    };

    // Forward optional draft/draftId or any other metadata if provided
    if (request.draft !== undefined) body.draft = request.draft;
    if (request.draftId !== undefined) body.draftId = request.draftId;

    // Forward any other keys the caller provided (except the above which are already set)
    Object.keys(request).forEach((k) => {
      if (!['plan', 'successUrl', 'cancelUrl', 'draft', 'draftId'].includes(k)) {
        body[k] = (request as any)[k];
      }
    });

    return this.http.post(`${this.baseApi}/checkout-session`, body);
  }

  /**
   * (Test helper) Send a fake webhook payload to the backend webhook endpoint.
   * Use only for local testing with signed payloads (signature must match STRIPE_WEBHOOK_SECRET).
   */
  sendFakeWebhook(body: any, signature: string): Observable<any> {
    const headers = new HttpHeaders({
      'stripe-signature': signature,
      'Content-Type': 'application/json',
    });

    return this.http.post(`${this.baseApi}/webhook`, body, {
      headers,
      // the webhook endpoint expects the raw body in production; in test we send JSON
    });
  }

  /**
   * Verify a Stripe checkout session by session id.
   * The backend will call Stripe, and (if paid) will also run handleCheckoutSuccess()
   * so the user can be marked as paymentVerified etc.
   */
  verifyPayment(sessionId: string): Observable<any> {
    const params = new HttpParams().set('session_id', sessionId);
    return this.http.get(`${this.baseApi}/verify`, { params });
  }
}
