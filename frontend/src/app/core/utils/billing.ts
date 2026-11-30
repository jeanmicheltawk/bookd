/**
 * Billing switch for the site.
 *
 * Payments are OFF for now: every creator signs up for free and gets the Premium plan.
 * An admin still has to approve a profile before it goes public.
 *
 * To bring payments back (Whish Pay, Starter/Premium prices, 7-day trial):
 *   1. set PAYMENTS_ENABLED = true below, and
 *   2. set PAYMENTS_ENABLED=true in the backend environment (Render).
 * All the payment screens and code are kept in place behind this flag.
 */
export const PAYMENTS_ENABLED = false;
