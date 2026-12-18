import fs from 'node:fs/promises';
import path from 'node:path';
import { closeDb, getPrisma } from '../src/db/prisma.js';
import { archiveObsoleteDemoTemplates } from './seed.js';

const DEMO_CUSTOMER_CODES = ['CUST-101', 'CUST-102'];
const DEMO_PRODUCT_SKUS = ['ERP-ENT-01', 'SVC-IMPL-02', 'TOUR-PKG-998552'];
const TEST_INVOICE_NUMBERS = ['INV/2026-27/0001'];

async function main() {
  const apply = process.argv.includes('--apply');
  const prisma = await getPrisma();

  try {
    const [
      obsoleteTemplates,
      demoCustomers,
      demoProducts,
      testInvoices,
      oldDrafts,
      staleNotifications,
    ] = await Promise.all([
      prisma.template.findMany({
        where: {
          deletedAt: null,
          status: { not: 'ARCHIVED' },
          code: { not: 'TOUR_OPERATOR_GST_V1' },
        },
        include: { _count: { select: { invoices: true } } },
      }),
      prisma.customer.findMany({
        where: {
          deletedAt: null,
          OR: [
            { customerCode: { in: DEMO_CUSTOMER_CODES } },
            { name: { in: ['Sample B2B Enterprise Pvt. Ltd.', 'Local Karnataka Client LLP'] } },
          ],
        },
        include: { _count: { select: { invoices: true, notesRel: true } } },
      }),
      prisma.product.findMany({
        where: {
          deletedAt: null,
          OR: [
            { sku: { in: DEMO_PRODUCT_SKUS } },
            {
              name: {
                in: [
                  'Enterprise Software License (Annual)',
                  'Implementation & Consulting',
                  'Holiday Tour Package (SAC 998552)',
                ],
              },
            },
          ],
        },
        include: { _count: { select: { invoiceItems: true } } },
      }),
      prisma.invoice.findMany({
        where: { invoiceNumber: { in: TEST_INVOICE_NUMBERS } },
        include: { _count: { select: { payments: true, creditDebitNotes: true } } },
      }),
      prisma.invoice.findMany({
        where: { documentStatus: 'DRAFT', invoiceNumber: null },
        select: { id: true, createdAt: true, updatedAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.notification.findMany({
        where: {
          eventType: { in: ['TEMPLATE_PUBLISHED', 'SYSTEM_WELCOME'] },
          readAt: { not: null },
        },
        select: { id: true, title: true, eventType: true },
      }),
    ]);

    const safeUnusedCustomers = demoCustomers.filter((c) => c._count.invoices === 0 && c._count.notesRel === 0);
    const referencedCustomers = demoCustomers.filter((c) => c._count.invoices > 0 || c._count.notesRel > 0);
    const safeUnusedProducts = demoProducts.filter((p) => p._count.invoiceItems === 0);
    const referencedProducts = demoProducts.filter((p) => p._count.invoiceItems > 0);
    const safeUnpaidSeedInvoices = testInvoices.filter(
      (i) => i._count.payments === 0 && i._count.creditDebitNotes === 0 && i.paymentStatus === 'UNPAID'
    );

    const summary = {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      templatesToArchive: obsoleteTemplates.map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        referencedInvoices: t._count.invoices,
      })),
      unusedDemoCustomersToSoftDelete: safeUnusedCustomers.map((c) => ({
        id: c.id,
        customerCode: c.customerCode,
        name: c.name,
      })),
      referencedCustomersPreserved: referencedCustomers.map((c) => ({
        id: c.id,
        customerCode: c.customerCode,
        name: c.name,
        invoices: c._count.invoices,
      })),
      unusedDemoProductsToDeactivate: safeUnusedProducts.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
      })),
      referencedProductsPreserved: referencedProducts.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        invoiceItems: p._count.invoiceItems,
      })),
      unpaidSeedInvoicesCandidateCount: safeUnpaidSeedInvoices.length,
      draftCountPreserved: oldDrafts.length,
      readSeedNotificationsToDeleteCount: staleNotifications.length,
    };

    console.log(JSON.stringify(summary, null, 2));

    if (!apply) {
      console.log('\nDry run complete. Re-run with --apply after reviewing to take backup and apply safe cleanup.');
      return;
    }

    const backupDir = path.resolve(process.cwd(), '.cleanup-backups');
    await fs.mkdir(backupDir, { recursive: true });
    const backupFile = path.join(backupDir, `cleanup-backup-${Date.now()}.json`);
    await fs.writeFile(
      backupFile,
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          obsoleteTemplates,
          demoCustomers,
          demoProducts,
          staleNotifications,
        },
        null,
        2
      ),
      'utf8'
    );
    console.log(`Backup written to ${backupFile}`);

    const archivedTemplates = await archiveObsoleteDemoTemplates(prisma);
    for (const t of obsoleteTemplates) {
      if (t.status !== 'ARCHIVED') {
        await prisma.template.update({ where: { id: t.id }, data: { status: 'ARCHIVED' } });
      }
    }

    if (safeUnusedCustomers.length > 0) {
      await prisma.customer.updateMany({
        where: { id: { in: safeUnusedCustomers.map((c) => c.id) } },
        data: { isArchived: true, deletedAt: new Date() },
      });
    }

    if (safeUnusedProducts.length > 0) {
      await prisma.product.updateMany({
        where: { id: { in: safeUnusedProducts.map((p) => p.id) } },
        data: { isActive: false, deletedAt: new Date() },
      });
    }

    if (staleNotifications.length > 0) {
      await prisma.notification.deleteMany({
        where: { id: { in: staleNotifications.map((n) => n.id) } },
      });
    }

    console.log(
      `Cleanup applied: archived ${Math.max(archivedTemplates, obsoleteTemplates.length)} templates, archived/removed ${safeUnusedCustomers.length} unused demo customers, ${safeUnusedProducts.length} unused sample products, ${staleNotifications.length} read demo notifications. Finalized invoices, payments, audit logs, and referenced entities were 100% preserved.`
    );
  } finally {
    await closeDb();
  }
}

main().catch((err) => {
  console.error('Cleanup failed:', err);
  process.exit(1);
});
