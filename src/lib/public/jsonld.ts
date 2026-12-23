import type { SupportedLocale } from '../../i18n/config.ts';
import type { CompanyProfileSetting } from '../operations/schemas.ts';

/**
 * Serializes structured data safely for embedding inside `<script type="application/ld+json">`.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 to prevent `</script>` breakout XSS.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export type OrganizationJsonLdCompany = Pick<
  CompanyProfileSetting,
  'brandName' | 'legalName' | 'headquarters' | 'supportEmail' | 'salesEmail' | 'phone'
> &
  Partial<
    Pick<
      CompanyProfileSetting,
      'salesContactName' | 'salesPhone' | 'supportContactName' | 'supportPhone'
    >
  >;

export function buildOrganizationJsonLd(siteOrigin: string, company: OrganizationJsonLdCompany) {
  const salesPhone = company.salesPhone || company.phone || '';
  const supportPhone = company.supportPhone || '';
  const contactPoints: Record<string, string>[] = [];
  if (company.salesEmail || salesPhone) {
    contactPoints.push({
      '@type': 'ContactPoint',
      contactType: 'sales',
      ...(company.salesContactName ? { name: company.salesContactName } : {}),
      ...(company.salesEmail ? { email: company.salesEmail } : {}),
      ...(salesPhone ? { telephone: salesPhone } : {}),
    });
  }
  if (company.supportEmail || supportPhone) {
    contactPoints.push({
      '@type': 'ContactPoint',
      contactType: 'technical support',
      ...(company.supportContactName ? { name: company.supportContactName } : {}),
      ...(company.supportEmail ? { email: company.supportEmail } : {}),
      ...(supportPhone ? { telephone: supportPhone } : {}),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: company.brandName,
    legalName: company.legalName,
    url: siteOrigin,
    email: company.salesEmail,
    ...(salesPhone ? { telephone: salesPhone } : {}),
    ...(contactPoints.length > 0 ? { contactPoint: contactPoints } : {}),
  };
}

export function buildBreadcrumbJsonLd(
  siteOrigin: string,
  items: readonly { readonly name: string; readonly path: string }[],
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${siteOrigin}${item.path}`,
    })),
  };
}

export function buildProductJsonLd(
  siteOrigin: string,
  path: string,
  product: {
    readonly name: string;
    readonly skuCode: string;
    readonly description: string;
    readonly heroMediaId: string | null;
    readonly categoryName: string;
  },
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.skuCode,
    category: product.categoryName,
    description: product.description,
    url: `${siteOrigin}${path}`,
    ...(product.heroMediaId ? { image: `${siteOrigin}/api/media/${product.heroMediaId}` } : {}),
    brand: { '@type': 'Brand', name: 'DMOS Engineering' },
  };
}

export function buildTechArticleJsonLd(
  siteOrigin: string,
  path: string,
  locale: SupportedLocale,
  article: {
    readonly title: string;
    readonly description: string;
    readonly coverMediaId: string | null;
    readonly publishedAt: Date | null;
    readonly updatedAt: Date;
  },
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: article.title,
    description: article.description,
    inLanguage: locale,
    url: `${siteOrigin}${path}`,
    ...(article.coverMediaId ? { image: `${siteOrigin}/api/media/${article.coverMediaId}` } : {}),
    ...(article.publishedAt ? { datePublished: article.publishedAt.toISOString() } : {}),
    dateModified: article.updatedAt.toISOString(),
    publisher: { '@type': 'Organization', name: 'DMOS Engineering' },
  };
}
