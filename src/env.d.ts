/// <reference path="../.astro/types.d.ts" />

declare namespace App {
  type AdminRole = 'super_admin' | 'editor' | 'sales';

  interface AuthenticatedUser {
    readonly id: string;
    readonly email: string;
    readonly fullName: string;
    readonly role: AdminRole;
  }

  interface ActiveSession {
    readonly id: string;
    readonly csrfSecret: string;
    readonly expiresAt: Date;
  }

  interface SessionCookieSpec {
    readonly name: string;
    readonly options: import('./lib/security/csrf').HardenedCookieSpec['options'];
  }

  interface MaintenancePreviewState {
    readonly active: true;
    readonly reason: 'admin' | 'key';
  }

  interface Locals {
    sessionCookie?: SessionCookieSpec;
    maintenanceBypassCookie?: SessionCookieSpec;
    maintenanceState?: import('./lib/operations/schemas').MaintenanceModeSetting | null;
    maintenanceNext?: string;
    maintenancePreview?: MaintenancePreviewState | null;
    requestId?: string;
    cspNonce?: string;
    csrfToken?: string;
    locale?: 'en' | 'id';
    clientIp?: string;
    user?: AuthenticatedUser | null;
    session?: ActiveSession | null;
  }
}
