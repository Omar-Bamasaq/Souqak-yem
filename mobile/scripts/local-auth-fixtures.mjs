import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

export function localSecrets(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const secrets = { access: randomBytes(32).toString('hex'), refresh: randomBytes(32).toString('hex'),
      password: `Nat-${randomBytes(18).toString('hex')}` };
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600, flag: 'wx' });
    return secrets;
  }
}

export async function seedAuthFixtures(db, { bcrypt, ObjectId, password }) {
  if (db.databaseName !== 'souqak_nat_004b') throw new Error('Fixtures require the isolated development database.');
  const hash = await bcrypt.hash(password, 10);
  const accounts = ['Member', 'Owner', 'Family', 'Blocked', 'Deleted', 'Reset', 'Locked'];
  const admin = new ObjectId();
  for (const [index, name] of accounts.entries()) {
    const email = `nat004a-${name.toLowerCase()}@example.invalid`;
    const allowed = name === 'Owner';
    const user = await db.collection('users').findOneAndUpdate({ email }, { $setOnInsert: {
      email, name: `Nat-${name}`, phone: `7700040${String(index + 1).padStart(2, '0')}`, password: hash,
      authVersion: 0, loginAttempts: 0, role: 'user',
      isEmailVerified: allowed, managedAccount: allowed ? { createdByAdmin: admin } : undefined,
      isDisabled: name === 'Blocked', isDeleted: name === 'Deleted', mustResetPassword: name === 'Reset',
    } }, { upsert: true, returnDocument: 'after', ignoreUndefined: true });
    const types = name === 'Owner' ? ['store', 'family-production'] : name === 'Family' ? ['family-production'] : [];
    for (const type of types) {
      const slug = `nat004a-${name.toLowerCase()}-${type}`;
      const store = await db.collection('storeprofiles').findOneAndUpdate({ slug }, { $setOnInsert: {
        slug, userId: user._id, storeName: slug, storeType: type, status: 'active', businessActivity: 'Synthetic',
      } }, { upsert: true, returnDocument: 'after' });
      await db.collection('storesubscriptions').updateOne({ storeId: store._id }, { $setOnInsert: {
        storeId: store._id, userId: user._id, planId: new ObjectId(), status: 'active', createdAt: new Date(),
      } }, { upsert: true });
    }
  }
}
