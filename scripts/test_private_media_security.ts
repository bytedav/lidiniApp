import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  SlidingWindowRateLimiter,
  StorageValidationError,
  decryptPrivatePayload,
  deriveLegacySha256Key,
  encryptPrivatePayload,
  inspectPrivateEnvelope,
  isValidPrivateMediaUrl,
  parseHttpByteRange,
  redactStorageKeyForLog,
  resetDevFallbackWarningForTests,
  resolvePrivateMediaSecretConfig,
  validateUploadAsset,
} from '../server/privateMediaCrypto';

async function runTests() {
  const secretA = 'A'.repeat(40);
  const secretB = 'B'.repeat(48);

  // 1. Strict key configuration (zero fallbacks to R2/DB/Webhook secrets)
  resetDevFallbackWarningForTests();
  assert.throws(
    () =>
      resolvePrivateMediaSecretConfig({
        NODE_ENV: 'production',
        PRIVATE_MEDIA_SECRET: '',
        R2_SECRET_ACCESS_KEY: 'r2-should-never-be-used-as-fallback-secret',
        EVOLUTION_GO_WEBHOOK_SECRET: 'evo-should-never-be-used',
        DATABASE_URL: 'postgresql://never-used',
      }),
    /obligatorio en producción/
  );
  assert.throws(
    () =>
      resolvePrivateMediaSecretConfig({
        NODE_ENV: 'production',
        PRIVATE_MEDIA_SECRET: 'too-short-secret-123',
      }),
    /al menos 32 caracteres/
  );

  // 2. HKDF-SHA256 + LDNP2 key versioning + rotation with PRIVATE_MEDIA_SECRET_PREVIOUS
  const envA: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    PRIVATE_MEDIA_SECRET: secretA,
    PRIVATE_MEDIA_KEY_VERSION: '2',
  };
  const oggPayload = Buffer.concat([Buffer.from('OggS'), crypto.randomBytes(60)]);
  const encV2 = encryptPrivatePayload(
    oggPayload,
    { mimeType: 'audio/ogg', ownerUserId: 'user-owner-1', fileName: 'voice.ogg' },
    { env: envA }
  );

  assert.equal(encV2.subarray(0, 5).toString('ascii'), 'LDNP2');
  assert.equal(encV2.readUInt8(5), 2, 'Key version byte must equal 2');
  assert.equal(encV2.includes(oggPayload), false, 'Encrypted payload must conceal plaintext');

  // Version byte tampering must fail GCM AAD authentication
  const tamperedVersion = Buffer.from(encV2);
  tamperedVersion[5] = 3;
  assert.throws(() => decryptPrivatePayload(tamperedVersion, { env: envA }));

  // Rotate to secretB (v3) while keeping secretA in PRIVATE_MEDIA_SECRET_PREVIOUS
  const envRotated: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    PRIVATE_MEDIA_SECRET: secretB,
    PRIVATE_MEDIA_SECRET_PREVIOUS: secretA,
    PRIVATE_MEDIA_KEY_VERSION: '3',
  };
  const decFromPrevious = decryptPrivatePayload(encV2, { env: envRotated });
  assert.deepEqual(decFromPrevious.data, oggPayload);
  assert.equal(decFromPrevious.meta.ownerUserId, 'user-owner-1');
  assert.equal(decFromPrevious.usedPreviousOrLegacyKey, true);

  // Without PRIVATE_MEDIA_SECRET_PREVIOUS, secretB alone cannot decrypt v2 secretA blob
  assert.throws(() =>
    decryptPrivatePayload(encV2, {
      env: { NODE_ENV: 'production', PRIVATE_MEDIA_SECRET: secretB, PRIVATE_MEDIA_KEY_VERSION: '3' },
    })
  );

  // 3. Backward compatibility with legacy LDNP1 format
  const legacyKey = deriveLegacySha256Key(secretA);
  const metaBuf = Buffer.from(
    JSON.stringify({ mimeType: 'image/jpeg', ownerUserId: 'user-legacy', fileName: 'old.jpg' }),
    'utf8'
  );
  const metaLen = Buffer.allocUnsafe(4);
  metaLen.writeUInt32BE(metaBuf.length, 0);
  const jpegBytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(24)]);
  const legacyPlaintext = Buffer.concat([metaLen, metaBuf, jpegBytes]);
  const legacyIv = crypto.randomBytes(12);
  const legacyCipher = crypto.createCipheriv('aes-256-gcm', legacyKey, legacyIv);
  const legacyEnc = Buffer.concat([legacyCipher.update(legacyPlaintext), legacyCipher.final()]);
  const legacyEnvelope = Buffer.concat([
    Buffer.from('LDNP1'),
    legacyIv,
    legacyCipher.getAuthTag(),
    legacyEnc,
  ]);
  assert.equal(inspectPrivateEnvelope(legacyEnvelope).format, 'ldnp1');
  const decLegacy = decryptPrivatePayload(legacyEnvelope, { env: envRotated });
  assert.deepEqual(decLegacy.data, jpegBytes);
  assert.equal(decLegacy.meta.ownerUserId, 'user-legacy');

  // 4. Upload validation: allowlist, magic bytes, forced extension, size limits
  assert.throws(
    () => validateUploadAsset(jpegBytes, 'avatars', 'image/jpeg', 'pic.jpg'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 400
  );
  assert.throws(
    () => validateUploadAsset(jpegBytes, '../etc', 'image/jpeg', 'pic.jpg'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 400
  );
  // .exe renamed as .jpg MUST be rejected by magic bytes
  const fakeExe = Buffer.concat([Buffer.from('MZ'), Buffer.from('\x90\x00\x03\x00executable-payload')]);
  assert.throws(
    () => validateUploadAsset(fakeExe, 'products', 'image/jpeg', 'photo.jpg'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 400
  );
  // .bin & unknown bytes rejected
  assert.throws(
    () => validateUploadAsset(Buffer.from('random-unknown-binary-blob'), 'chatbot-media', 'application/octet-stream', 'payload.bin'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 400
  );
  // SVG rejected in public folders (prevent stored XSS)
  assert.throws(
    () => validateUploadAsset(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'design', 'image/svg+xml', 'logo.svg'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 400
  );
  // PNG buffer uploaded as .jpg in products forces real extension .png and MIME image/png
  const pngHeader = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(32),
  ]);
  const validatedPng = validateUploadAsset(pngHeader, 'products', 'image/jpeg', 'mislabeled.jpg');
  assert.equal(validatedPng.ext, '.png');
  assert.equal(validatedPng.mimeType, 'image/png');
  assert.equal(validatedPng.isPublic, true);

  // AVIF (ftypavif and ftypmif1 with avif compatible brand) accepted in public & private image folders
  const avifHeader = Buffer.from([
    0x00, 0x00, 0x00, 0x1c, // box size 28
    0x66, 0x74, 0x79, 0x70, // ftyp
    0x61, 0x76, 0x69, 0x66, // avif
    0x00, 0x00, 0x00, 0x00, // minor_version
    0x61, 0x76, 0x69, 0x66, // avif
    0x6d, 0x69, 0x66, 0x31, // mif1
    0x6d, 0x69, 0x61, 0x66, // miaf
  ]);
  const validatedAvif = validateUploadAsset(avifHeader, 'products', 'image/avif', 'hero.avif');
  assert.equal(validatedAvif.ext, '.avif');
  assert.equal(validatedAvif.mimeType, 'image/avif');
  assert.equal(validatedAvif.category, 'image');
  assert.equal(validatedAvif.isPublic, true);

  const avifMif1Header = Buffer.from([
    0x00, 0x00, 0x00, 0x18, // box size 24
    0x66, 0x74, 0x79, 0x70, // ftyp
    0x6d, 0x69, 0x66, 0x31, // mif1
    0x00, 0x00, 0x00, 0x00, // minor_version
    0x6d, 0x69, 0x66, 0x31, // mif1
    0x61, 0x76, 0x69, 0x66, // avif
  ]);
  const validatedAvifMif1 = validateUploadAsset(avifMif1Header, 'receipts', '', 'voucher.avif');
  assert.equal(validatedAvifMif1.ext, '.avif');
  assert.equal(validatedAvifMif1.mimeType, 'image/avif');
  assert.equal(validatedAvifMif1.isPublic, false);

  // PDF disallowed in products, allowed in receipts & chatbot-media
  const pdfBuf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
  assert.throws(
    () => validateUploadAsset(pdfBuf, 'products', 'application/pdf', 'doc.pdf'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 400
  );
  const validatedReceiptPdf = validateUploadAsset(pdfBuf, 'receipts', 'application/pdf', 'voucher.pdf');
  assert.equal(validatedReceiptPdf.ext, '.pdf');
  assert.equal(validatedReceiptPdf.isPublic, false);

  // Size limits: >10 MB image -> 413, >16 MB MP4 -> 413
  const bigJpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(10 * 1024 * 1024 + 1)]);
  assert.throws(
    () => validateUploadAsset(bigJpg, 'products', 'image/jpeg', 'huge.jpg'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 413
  );
  const mp4Header = Buffer.from([
    0x00, 0x00, 0x00, 0x18,
    0x66, 0x74, 0x79, 0x70, // ftyp
    0x69, 0x73, 0x6f, 0x6d, // isom
    0x00, 0x00, 0x02, 0x00,
  ]);
  const okMp4 = validateUploadAsset(mp4Header, 'chatbot-media', 'video/mp4', 'clip.mp4');
  assert.equal(okMp4.ext, '.mp4');
  const bigMp4 = Buffer.concat([mp4Header, Buffer.alloc(16 * 1024 * 1024)]);
  assert.throws(
    () => validateUploadAsset(bigMp4, 'chatbot-media', 'video/mp4', 'huge.mp4'),
    (e: any) => e instanceof StorageValidationError && e.statusCode === 413
  );

  // 5. HTTP Range parser & redaction checks
  assert.deepEqual(parseHttpByteRange(undefined, 100), { kind: 'full' });
  assert.deepEqual(parseHttpByteRange('bytes=0-3', 100), { kind: 'partial', start: 0, end: 3 });
  assert.deepEqual(parseHttpByteRange('bytes=90-', 100), { kind: 'partial', start: 90, end: 99 });
  assert.deepEqual(parseHttpByteRange('bytes=-10', 100), { kind: 'partial', start: 90, end: 99 });
  assert.deepEqual(parseHttpByteRange('bytes=100-120', 100), { kind: 'unsatisfiable' });
  assert.deepEqual(parseHttpByteRange('bytes=20-10', 100), { kind: 'unsatisfiable' });
  assert.deepEqual(parseHttpByteRange('bytes=NaN-10', 100), { kind: 'unsatisfiable' });
  assert.deepEqual(parseHttpByteRange('bytes=0-1,2-3', 100), { kind: 'unsatisfiable' });
  assert.deepEqual(parseHttpByteRange('bytes=0-0', 0), { kind: 'unsatisfiable' });

  const redacted = redactStorageKeyForLog('/api/media/private?key=private%2Freceipts%2F8f9b2c1d-dead-beef.jpg');
  assert.ok(redacted.includes('***') && !redacted.includes('8f9b2c1d'));

  assert.equal(isValidPrivateMediaUrl('/api/media/private?key=private%2Freceipts%2Fabc.jpg'), true);
  assert.equal(isValidPrivateMediaUrl('https://cdn.lidini.com/receipts/abc.jpg'), false);

  // 6. Rate limiter check
  const rl = new SlidingWindowRateLimiter({ windowMs: 60_000, maxHits: 3 });
  assert.equal(rl.check('u1', 1000).allowed, true);
  assert.equal(rl.check('u1', 1001).allowed, true);
  assert.equal(rl.check('u1', 1002).allowed, true);
  const blocked = rl.check('u1', 1003);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // 7. Production startup refusal test (spawns real server.ts with NODE_ENV=production and short secret)
  const spawnRes = spawnSync('npx', ['tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PRIVATE_MEDIA_SECRET: 'too-short',
      PORT: '3999',
    },
    encoding: 'utf8',
    timeout: 15_000,
  });
  assert.notEqual(spawnRes.status, 0, 'Production server must refuse to start with invalid PRIVATE_MEDIA_SECRET');
  assert.ok(
    (spawnRes.stderr + spawnRes.stdout).includes('PRIVATE_MEDIA_SECRET'),
    'Fatal startup message must mention PRIVATE_MEDIA_SECRET'
  );

  // 8. Live Express endpoint security check (401, 403, 200, 206, 416, 404, 429)
  const testApp = express();
  const mockIpLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxHits: 20 });
  const mockUserLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxHits: 4 });
  const storedObjects = new Map<string, Buffer>([
    ['private/chatbot-media/test-audio.ogg', encV2],
  ]);

  testApp.get('/api/media/private', (req, res) => {
    const ipRes = mockIpLimiter.check('ip:test');
    if (!ipRes.allowed) return res.status(429).json({ success: false });

    const roleHeader = String(req.headers['x-test-user'] || '');
    if (!roleHeader) return res.status(401).json({ success: false, error: 'No autenticado' });

    const uRes = mockUserLimiter.check(`user:${roleHeader}`);
    if (!uRes.allowed) return res.status(429).json({ success: false, error: 'Rate limit' });

    const key = String(req.query.key || '');
    const raw = storedObjects.get(key);
    if (!raw) return res.status(404).json({ success: false, error: 'No encontrado' });

    const { meta, data } = decryptPrivatePayload(raw, { env: envRotated });
    if (meta.ownerUserId !== roleHeader) {
      return res.status(403).json({ success: false, error: 'Acceso denegado' });
    }

    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');

    const total = data.length;
    const range = parseHttpByteRange(req.headers.range, total);
    if (range.kind === 'unsatisfiable') {
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.status(416).json({ success: false });
    }
    if (range.kind === 'partial') {
      const chunk = data.subarray(range.start, range.end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
      res.setHeader('Content-Length', String(chunk.length));
      return res.end(chunk);
    }
    res.setHeader('Content-Length', String(total));
    return res.status(200).end(data);
  });

  const srv = http.createServer(testApp);
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const k = encodeURIComponent('private/chatbot-media/test-audio.ogg');

    const r401 = await fetch(`${baseUrl}/api/media/private?key=${k}`);
    assert.equal(r401.status, 401);

    const r403 = await fetch(`${baseUrl}/api/media/private?key=${k}`, {
      headers: { 'x-test-user': 'other-user-99' },
    });
    assert.equal(r403.status, 403);

    const r200 = await fetch(`${baseUrl}/api/media/private?key=${k}`, {
      headers: { 'x-test-user': 'user-owner-1' },
    });
    assert.equal(r200.status, 200);
    assert.equal(r200.headers.get('cache-control'), 'private, no-store, max-age=0');
    const body200 = Buffer.from(await r200.arrayBuffer());
    assert.deepEqual(body200, oggPayload);

    const r206 = await fetch(`${baseUrl}/api/media/private?key=${k}`, {
      headers: { 'x-test-user': 'user-owner-1', Range: 'bytes=0-7' },
    });
    assert.equal(r206.status, 206);
    assert.equal(r206.headers.get('content-range'), `bytes 0-7/${oggPayload.length}`);
    const body206 = Buffer.from(await r206.arrayBuffer());
    assert.deepEqual(body206, oggPayload.subarray(0, 8));

    const r416 = await fetch(`${baseUrl}/api/media/private?key=${k}`, {
      headers: { 'x-test-user': 'user-owner-1', Range: 'bytes=9999-10000' },
    });
    assert.equal(r416.status, 416);

    const r404 = await fetch(`${baseUrl}/api/media/private?key=${encodeURIComponent('private/chatbot-media/missing.ogg')}`, {
      headers: { 'x-test-user': 'user-owner-1' },
    });
    assert.equal(r404.status, 404);

    // 5th call for user-owner-1 triggers 429 rate limit
    const r429 = await fetch(`${baseUrl}/api/media/private?key=${k}`, {
      headers: { 'x-test-user': 'user-owner-1' },
    });
    assert.equal(r429.status, 429);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  // 9. Source code invariants across server.ts and modularized media/billing/chatbot services
  const serverSource = fs.readFileSync(path.resolve('server.ts'), 'utf8');
  const cryptoSource = fs.readFileSync(path.resolve('server/privateMediaCrypto.ts'), 'utf8');
  const mediaServiceSource = fs.readFileSync(path.resolve('server/modules/media_r2/mediaR2Service.ts'), 'utf8');
  const billingServiceSource = fs.readFileSync(path.resolve('server/modules/plans_billing/plansBillingService.ts'), 'utf8');
  const routerSource = fs.readFileSync(path.resolve('server/chatbot/chatbotRouter.ts'), 'utf8');
  const webhookSource = fs.readFileSync(path.resolve('server/modules/chatbot/webhookHandler.ts'), 'utf8');

  assert.ok(cryptoSource.includes("crypto.hkdfSync("), 'Must derive encryption keys using HKDF-SHA256');
  assert.ok(mediaServiceSource.includes("crypto.randomUUID()"), 'Uploads must use crypto.randomUUID()');
  assert.ok(serverSource.includes("validatePrivateMediaSecretConfig();"), 'Server must validate PRIVATE_MEDIA_SECRET on startup');
  assert.ok(billingServiceSource.includes("isValidPrivateMediaUrl(rawReceiptUrl)"), 'Balance transactions must validate private receiptUrl');
  assert.equal(
    routerSource.includes("mediaUrl = inlineMediaUrl") || webhookSource.includes("mediaUrl = inlineMediaUrl"),
    false,
    'chatbotRouter/webhookHandler must never persist raw external inlineMediaUrl into DB'
  );

  console.log('ALL PRIVATE MEDIA HARDENING & ROTATION TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
