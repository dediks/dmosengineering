/// <reference path="../.astro/types.d.ts" />

declare namespace App {
  interface Locals {
    /**
     * Per-request CSP cryptographic nonce injected by src/middleware.ts (M1.2).
     * Optional during M1.1 standalone previews before M1.2 middleware lands.
     */
    cspNonce?: string;
    locale?: 'en' | 'id';
  }
}
