// Cloudflare Pages Function: POST /api/r2/delete
// Permite eliminar imágenes en Cloudflare R2 desde app.lidini.com

interface Env {
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_URL?: string;
}

const DEFAULT_CONFIG = {
  accountId: '24783a16536619e2776f01e6acad1b52',
  accessKeyId: '9e4af1f010b7000674ac3fcd6a64c1b2',
  secretAccessKey: '93913925936021cf5eae343ca089529237ae071cd01bdb4325d9dca0e55ab5e7',
  bucketName: 'lidini',
  publicUrl: 'https://cdn.lidini.com',
};

async function sha256Hex(data: ArrayBuffer | Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', bytes as any);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, message: string | Uint8Array): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as any,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const data = typeof message === 'string' ? new TextEncoder().encode(message) : message;
  return await crypto.subtle.sign('HMAC', cryptoKey, data as any);
}

function extractStorageKey(urlOrKey: string, bucketName: string): string | null {
  if (!urlOrKey || typeof urlOrKey !== 'string') return null;
  const clean = urlOrKey.trim();
  if (clean.startsWith('data:') || clean.startsWith('blob:')) return null;

  try {
    if (clean.startsWith('http://') || clean.startsWith('https://')) {
      const parsed = new URL(clean);
      const pathname = parsed.pathname.replace(/^\/+/, '');
      if (bucketName && pathname.startsWith(bucketName + '/')) {
        return pathname.substring(bucketName.length + 1);
      }
      return pathname;
    }
    return clean.replace(/^\/+/, '');
  } catch {
    return clean;
  }
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
  };

  try {
    const config = {
      accountId: context.env.R2_ACCOUNT_ID || DEFAULT_CONFIG.accountId,
      accessKeyId: context.env.R2_ACCESS_KEY_ID || DEFAULT_CONFIG.accessKeyId,
      secretAccessKey: context.env.R2_SECRET_ACCESS_KEY || DEFAULT_CONFIG.secretAccessKey,
      bucketName: context.env.R2_BUCKET_NAME || DEFAULT_CONFIG.bucketName,
      publicUrl: (context.env.R2_PUBLIC_URL || DEFAULT_CONFIG.publicUrl).replace(/\/+$/, ''),
    };

    const body = await context.request.json().catch(() => ({})) as any;
    const target = body.url || body.key;
    const key = extractStorageKey(target, config.bucketName);

    if (!key) {
      return new Response(JSON.stringify({ success: true, deleted: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = 'auto';
    const service = 's3';

    const host = `${config.accountId}.r2.cloudflarestorage.com`;
    const url = `https://${host}/${config.bucketName}/${key}`;

    const emptyPayloadHash = await sha256Hex('');

    const canonicalHeaders =
      `host:${host}\n` +
      `x-amz-content-sha256:${emptyPayloadHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

    const canonicalRequest = [
      'DELETE',
      `/${config.bucketName}/${key}`,
      '',
      canonicalHeaders,
      signedHeaders,
      emptyPayloadHash,
    ].join('\n');

    const algorithm = 'AWS4-HMAC-SHA256';
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
      algorithm,
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join('\n');

    const kSecret = new TextEncoder().encode('AWS4' + config.secretAccessKey);
    const kDate = await hmacSha256(kSecret, dateStamp);
    const kRegion = await hmacSha256(kDate, region);
    const kService = await hmacSha256(kRegion, service);
    const kSigning = await hmacSha256(kService, 'aws4_request');
    const signatureBuffer = await hmacSha256(kSigning, stringToSign);
    const signature = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const authHeader = `${algorithm} Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    await fetch(url, {
      method: 'DELETE',
      headers: {
        Host: host,
        'x-amz-date': amzDate,
        'x-amz-content-sha256': emptyPayloadHash,
        Authorization: authHeader,
      },
    });

    return new Response(JSON.stringify({ success: true, deleted: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Error al eliminar' }),
      { status: 500, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    );
  }
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept',
    },
  });
}
