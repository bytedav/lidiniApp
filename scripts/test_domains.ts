import assert from 'node:assert/strict';
import {
  classifyHost,
  isReservedName,
  normalizeHost,
  RESERVED,
  sanitizeSlugCandidate,
  validarDominioPersonalizado,
  validarNombre,
} from '../lib/reserved';
import {
  isPreviewOrLocalHost,
  resolveRequestHost,
} from '../server/modules/domains/hostResolution';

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

  console.log('PASS: All domain, reserved name, and host resolution unit tests succeeded.');
}

runTests();
