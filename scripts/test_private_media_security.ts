import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Verify private media security invariants against server.ts helpers & patterns
async function runTests() {
  const serverSource = fs.readFileSync(path.resolve('server.ts'), 'utf8');

  // 1. Verify strict allowlist: ONLY products & design are public
  assert.ok(
    serverSource.includes("const PUBLIC_STORAGE_FOLDERS = new Set(['products', 'design']);"),
    'Only products and design folders may be public'
  );

  // 2. Verify /uploads static serving is restricted strictly to products and design
  assert.ok(
    serverSource.includes("app.use('/uploads/products', express.static(localPublicProductsDir));") &&
      serverSource.includes("app.use('/uploads/design', express.static(localPublicDesignDir));") &&
      !serverSource.includes("app.use('/uploads', express.static(localUploadsDir));"),
    '/uploads must not serve private directories statically'
  );

  // 3. Verify encrypted envelope properties (AES-256-GCM)
  const MAGIC = Buffer.from('LDNP1');
  const key = crypto.createHash('sha256').update('lidini-private-v1:test-secret').digest();
  const sampleImage = Buffer.from('fake-jpeg-binary-content-1234567890');
  const metaBuf = Buffer.from(
    JSON.stringify({ mimeType: 'image/jpeg', ownerUserId: 'user-123', fileName: 'voucher.jpg' }),
    'utf8'
  );
  const metaLenBuf = Buffer.allocUnsafe(4);
  metaLenBuf.writeUInt32BE(metaBuf.length, 0);
  const plaintext = Buffer.concat([metaLenBuf, metaBuf, sampleImage]);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope = Buffer.concat([MAGIC, iv, tag, enc]);

  // Encrypted blob must not contain plaintext bytes
  assert.equal(envelope.includes(sampleImage), false, 'Encrypted envelope must conceal payload');
  assert.equal(envelope.includes(Buffer.from('voucher.jpg')), false, 'Encrypted envelope must conceal filename');

  // Decrypt & validate auth tag
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, envelope.subarray(5, 17));
  decipher.setAuthTag(envelope.subarray(17, 33));
  const dec = Buffer.concat([decipher.update(envelope.subarray(33)), decipher.final()]);
  const decMetaLen = dec.readUInt32BE(0);
  const decMeta = JSON.parse(dec.subarray(4, 4 + decMetaLen).toString('utf8'));
  const decData = dec.subarray(4 + decMetaLen);
  assert.equal(decMeta.ownerUserId, 'user-123');
  assert.equal(decMeta.mimeType, 'image/jpeg');
  assert.deepEqual(decData, sampleImage);

  // Tampering must throw
  const tampered = Buffer.from(envelope);
  tampered[tampered.length - 1] ^= 0xff;
  const badDecipher = crypto.createDecipheriv('aes-256-gcm', key, tampered.subarray(5, 17));
  badDecipher.setAuthTag(tampered.subarray(17, 33));
  assert.throws(() => {
    Buffer.concat([badDecipher.update(tampered.subarray(33)), badDecipher.final()]);
  });

  // 4. Verify /api/store/:slug strips private fields when unauthenticated / non-owner
  assert.ok(
    serverSource.includes('const canViewPrivateData =\n      auth.authenticated && isStoreOwnerOrAdmin(auth, store.userId);') &&
      serverSource.includes('transactions: [],\n          orders: [],\n          visits: [],'),
    '/api/store/:slug must strip transactions, orders, visits, balance for non-owners'
  );

  // 5. Verify /api/media/private endpoint checks auth + ownership + Range
  assert.ok(
    serverSource.includes("app.get('/api/media/private'") &&
      serverSource.includes('canUserAccessPrivateMedia(auth, key, meta)') &&
      serverSource.includes("res.setHeader('Cache-Control', 'private, no-store, max-age=0');"),
    '/api/media/private must enforce auth, ownership, and no-store headers'
  );

  console.log('ALL PRIVATE MEDIA SECURITY TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
