import { describe, expect, it } from 'vitest';
import { IdentityService } from '@assurapay/identity';
import { applyMigrations, PostgresTrustStore } from '@assurapay/database';
import {
  createTestDatabaseInstance,
  migrationsDirectory,
} from '@assurapay/database-testing';

describe('managed verified identities on PostgreSQL', () => {
  it('durably binds distinct buyer and seller identities, audits authentication, and refuses substitution', async () => {
    const database = await createTestDatabaseInstance();
    try {
      await applyMigrations(database.sql, migrationsDirectory());
      const identity = new IdentityService(
        new PostgresTrustStore(database.sql),
      );
      const buyer = {
        email: 'buyer@example.test',
        displayName: 'Buyer',
        providerSubjectReference: 'staging#buyer',
        rawSessionToken: 'synthetic-buyer-session',
        correlationId: 'buyer-test',
      };
      const seller = {
        email: 'seller@example.test',
        displayName: 'Seller',
        providerSubjectReference: 'staging#seller',
        rawSessionToken: 'synthetic-seller-session',
        correlationId: 'seller-test',
      };
      const first = await identity.loginVerifiedProvider(buyer);
      const second = await identity.loginVerifiedProvider(seller);
      expect(first.session.userId).not.toEqual(second.session.userId);
      expect(
        (await identity.resolveSession(buyer.rawSessionToken)).userId,
      ).toBe(first.session.userId);
      expect(
        (await identity.resolveSession(seller.rawSessionToken)).userId,
      ).toBe(second.session.userId);
      const returning = new IdentityService(
        new PostgresTrustStore(database.sql),
      );
      expect(
        (
          await returning.loginVerifiedProvider({
            ...buyer,
            rawSessionToken: 'returning-buyer',
          })
        ).session.userId,
      ).toBe(first.session.userId);
      await expect(
        returning.loginVerifiedProvider({
          ...buyer,
          providerSubjectReference: seller.providerSubjectReference,
        }),
      ).rejects.toThrow();
      await expect(
        returning.loginVerifiedProvider({ ...buyer, email: seller.email }),
      ).rejects.toThrow();
      const counts = await database.sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM trust_records WHERE collection = 'identities'`;
      expect(counts[0].count).toBe(2);
      const methods = await database.sql<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM trust_records WHERE collection = 'authenticationMethods' AND payload->>'provider'='neon-auth-email-otp'`;
      expect(methods[0].count).toBe(2);
    } finally {
      await database.dispose();
    }
  }, 120000);
});
