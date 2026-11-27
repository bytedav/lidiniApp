import assert from 'node:assert/strict';
import {
  classifyHost,
  isReservedName,
  normalizeHost,
  RESERVED,
  resolvePrimaryStoreLinkFromDomainRows,
  sanitizeSlugCandidate,
  validarDominioPersonalizado,
  validarNombre,
} from '../lib/reserved';
import {
  isPreviewOrLocalHost,
  resolveRequestHost,
} from '../server/modules/domains/hostResolution';
import { mapCloudflareHostnameToSnapshot } from '../server/modules/domains/cloudflareClient';

function runTests() {
  // 1. Reserved names completeness
  const expectedReserved = [
    'app',
    'web',
    'www',
    'api',
    'admin',
    'panel',
    'dashboard',
    'proxy',
    'origin',
    'connect',
    'orders',
    'wa',
    'rsend',
    'send',
    'cdn',
    'static',
    'assets',
    'mail',
    'smtp',
    'ns1',
    'ns2',
    'ftp',
    'dev',
    'test',
    'staging',
    'beta',
    'demo',
    'sandbox',
    'lidini',
    'soporte',
    'support',
    'help',
    'ayuda',
    'status',
    'blog',
    'docs',
    'login',
    'signup',
    'register',
    'logout',
    'auth',
    'oauth',
    'callback',
    'settings',
    'billing',
    'checkout',
    'webhook',
    'webhooks',
    '_next',
    'favicon.ico',
    'robots.txt',
    'sitemap.xml',
    'terminos',
    'privacidad',
    'precios',
    'planes',
  ];

  for (const name of expectedReserved) {
    assert.equal(RESERVED.has(name), true, `Expected "${name}" in RESERVED`);
    assert.equal(isReservedName(name), true, `isReservedName("${name}") should be true`);
    const res = validarNombre(name);
    assert.equal(res.valid, false, `validarNombre("${name}") must reject reserved name`);
  }

  // 2. validarNombre() rules
  assert.equal(validarNombre('mi-tienda-01').valid, true);
  assert.equal(validarNombre('  MI-TIENDA  ').normalized, 'mi-tienda');
  assert.equal(validarNombre('  MI-TIENDA  ').valid, true);
  assert.equal(validarNombre('ab').valid, false, 'Must reject < 3 chars');
  assert.equal(validarNombre('a'.repeat(31)).valid, false, 'Must reject > 30 chars');
  assert.equal(validarNombre('a'.repeat(30)).valid, true, 'Must accept 30 chars');
  assert.equal(validarNombre('-tienda').valid, false, 'Must reject leading hyphen');
  assert.equal(validarNombre('tienda-').valid, false, 'Must reject trailing hyphen');
  assert.equal(validarNombre('mi--tienda').valid, false, 'Must reject double hyphen');
  assert.equal(validarNombre('mi_tienda').valid, false, 'Must reject underscore');
  assert.equal(validarNombre('tienda.com').valid, false, 'Must reject dot');

  // 3. sanitizeSlugCandidate()
  assert.equal(sanitizeSlugCandidate('Café & Pan!'), 'cafe-pan');
  assert.equal(sanitizeSlugCandidate('---Mi__Tienda---'), 'mi-tienda');

  // 4. validarDominioPersonalizado()
  assert.equal(validarDominioPersonalizado('pedidos.mirestaurante.com').valid, true);
  assert.equal(validarDominioPersonalizado('HTTPS://Pedidos.MiRestaurante.com/').normalized, 'pedidos.mirestaurante.com');
  assert.equal(validarDominioPersonalizado('mirestaurante.pe').valid, true);
  assert.equal(validarDominioPersonalizado('sub.lidini.com').valid, false, 'Must reject *.lidini.com');
  assert.equal(validarDominioPersonalizado('lidini.com').valid, false, 'Must reject lidini.com');
  assert.equal(validarDominioPersonalizado('192.168.1.1').valid, false, 'Must reject IPv4');
  assert.equal(validarDominioPersonalizado('localhost').valid, false, 'Must reject localhost');
  assert.equal(validarDominioPersonalizado('*.mitienda.com').valid, false, 'Must reject wildcard');
  assert.equal(validarDominioPersonalizado('sinpuntotld').valid, false, 'Must reject single-label host');
  assert.equal(validarDominioPersonalizado('pedidos.mirestaurante.com/tienda').valid, false, 'Must reject path');

  // 5. normalizeHost() + classifyHost()
  assert.equal(normalizeHost('App.Lidini.COM:3000.'), 'app.lidini.com');
  assert.equal(normalizeHost('App.Lidini.COM.:3000'), 'app.lidini.com');
  assert.deepEqual(classifyHost('lidini.com'), { kind: 'root', host: 'lidini.com' });
  assert.deepEqual(classifyHost('localhost:3000'), { kind: 'root', host: 'localhost' });
  assert.deepEqual(classifyHost('app.lidini.com'), {
    kind: 'reserved_subdomain',
    host: 'app.lidini.com',
    subdomain: 'app',
  });
  assert.deepEqual(classifyHost('origin.lidini.com'), {
    kind: 'reserved_subdomain',
    host: 'origin.lidini.com',
    subdomain: 'origin',
  });
  assert.deepEqual(classifyHost('connect.lidini.com'), {
    kind: 'reserved_subdomain',
    host: 'connect.lidini.com',
    subdomain: 'connect',
  });
  assert.deepEqual(classifyHost('mi-restaurante.lidini.com'), {
    kind: 'store_subdomain',
    host: 'mi-restaurante.lidini.com',
    subdomain: 'mi-restaurante',
  });
  assert.deepEqual(classifyHost('a.b.lidini.com'), {
    kind: 'invalid_subdomain',
    host: 'a.b.lidini.com',
    subdomain: 'a.b',
  });
  assert.deepEqual(classifyHost('pedidos.mirestaurante.com'), {
    kind: 'custom_domain',
    host: 'pedidos.mirestaurante.com',
  });

  // 6. Preview & local hosts safety
  assert.equal(isPreviewOrLocalHost('ais-dev-abc123.us-west2.run.app'), true);
  assert.equal(resolveRequestHost('ais-dev-abc123.us-west2.run.app:443').classification.kind, 'root');
  assert.equal(resolveRequestHost('a.b.lidini.com').classification.kind, 'invalid_subdomain');

  // 7. Cloudflare Custom Hostname snapshot mapping
  const pendingSnap = mapCloudflareHostnameToSnapshot(
    {
      id: 'cf-host-1',
      hostname: 'Pedidos.MiRestaurante.com',
      status: 'pending',
      ownership_verification: {
        type: 'txt',
        name: '_cf-custom-hostname.pedidos.mirestaurante.com',
        value: 'token-owner-123',
      },
      ssl: {
        status: 'pending_validation',
        validation_records: [
          {
            txt_name: '_acme-challenge.pedidos.mirestaurante.com',
            txt_value: 'token-ssl-456',
          },
        ],
      },
    },
    'connect.lidini.com'
  );
  assert.equal(pendingSnap.hostname, 'pedidos.mirestaurante.com');
  assert.equal(pendingSnap.estado, 'pendiente');
  assert.equal(pendingSnap.sslEstado, 'pendiente');
  assert.equal(pendingSnap.verificacionDetalle[0]?.type, 'CNAME');
  assert.equal(pendingSnap.verificacionDetalle[0]?.host, 'pedidos');
  assert.equal(pendingSnap.verificacionDetalle[0]?.value, 'connect.lidini.com');
  assert.equal(pendingSnap.verificacionDetalle.length, 3);

  const activeSnap = mapCloudflareHostnameToSnapshot(
    {
      id: 'cf-host-2',
      hostname: 'mirestaurante.com',
      status: 'active',
      ssl: { status: 'active' },
    },
    'connect.lidini.com'
  );
  assert.equal(activeSnap.estado, 'activo');
  assert.equal(activeSnap.sslEstado, 'activo');
  assert.equal(activeSnap.verificacionDetalle[0]?.host, '@');
  assert.equal(activeSnap.verificacionDetalle[0]?.value, 'connect.lidini.com');
  assert.ok(activeSnap.verificadoEn instanceof Date);

  const activeHostPendingSslSnap = mapCloudflareHostnameToSnapshot(
    {
      id: 'cf-host-3',
      hostname: 'test.bytedav.com',
      status: 'active',
      ssl: { status: 'pending_validation' },
    },
    'connect.lidini.com'
  );
  assert.equal(activeHostPendingSslSnap.estado, 'activo');
  assert.equal(activeHostPendingSslSnap.sslEstado, 'pendiente');

  // 8. Primary store URL priority & always-active subdomain
  const defaultSubLink = resolvePrimaryStoreLinkFromDomainRows('mi-tienda', [], 'lidini.com');
  assert.equal(defaultSubLink.kind, 'store_subdomain');
  assert.equal(defaultSubLink.url, 'https://mi-tienda.lidini.com');

  const legacyPendingSubLink = resolvePrimaryStoreLinkFromDomainRows(
    'mi-tienda',
    [{ tipo: 'subdominio', hostname: 'mi-tienda.lidini.com', estado: 'pendiente' }],
    'lidini.com'
  );
  assert.equal(legacyPendingSubLink.kind, 'store_subdomain');
  assert.equal(legacyPendingSubLink.url, 'https://mi-tienda.lidini.com');

  const customOverSubLink = resolvePrimaryStoreLinkFromDomainRows(
    'mi-tienda',
    [
      { tipo: 'subdominio', hostname: 'mi-tienda.lidini.com', estado: 'activo' },
      { tipo: 'personalizado', hostname: 'test.bytedav.com', estado: 'activo' },
    ],
    'lidini.com'
  );
  assert.equal(customOverSubLink.kind, 'custom_domain');
  assert.equal(customOverSubLink.url, 'https://test.bytedav.com');

  console.log('PASS: All domain, reserved name, Cloudflare snapshot, and host resolution unit tests succeeded.');
}

runTests();
