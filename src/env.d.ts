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

  interface Locals {
    cspNonce?: string;
    csrfToken?: string;
    locale?: 'en' | 'id';
    clientIp?: string;
    user?: AuthenticatedUser | null;
    session?: ActiveSession | null;
  }
}
