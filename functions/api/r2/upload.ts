// Cloudflare Pages Function: POST /api/r2/upload
// Ejecuta de forma nativa en el Edge de Cloudflare para https://app.lidini.com/api/r2/upload
// Permite subir imágenes directamente a Cloudflare R2 sin requerir un servidor Node.js independiente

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

async function uploadToR2ViaSigV4(
  bodyBytes: Uint8Array,
  key: string,
  contentType: string,
  config: typeof DEFAULT_CONFIG
): Promise<boolean> {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const url = `https://${host}/${config.bucketName}/${key}`;

  const payloadHash = await sha256Hex(bodyBytes);

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    'PUT',
    `/${config.bucketName}/${key}`,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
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

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Host: host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: authHeader,
      'Content-Type': contentType,
    },
    body: bodyBytes as any,
  });

  return res.ok;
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

    const contentType = context.request.headers.get('content-type') || '';
    let bufferBytes: Uint8Array | null = null;
    let mimeType = 'image/png';
    let originalName = 'image.png';
    let folder = 'products';

    if (contentType.includes('multipart/form-data')) {
      const formData = await context.request.formData();
      const file = formData.get('file');
      folder = (formData.get('folder') as string) || 'products';

      if (file && typeof file === 'object' && 'arrayBuffer' in file) {
        const ab = await (file as File).arrayBuffer();
        bufferBytes = new Uint8Array(ab);
        mimeType = (file as File).type || 'image/png';
        originalName = (file as File).name || 'image.png';
      }
    } else {
      const body = await context.request.json().catch(() => ({})) as any;
      folder = body.folder || 'products';
      if (body.base64) {
        const b64Data = body.base64;
        const matches = b64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        let rawB64 = b64Data;
        if (matches && matches.length === 3) {
          mimeType = matches[1];
          rawB64 = matches[2];
        }
        const binaryString = atob(rawB64);
        bufferBytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bufferBytes[i] = binaryString.charCodeAt(i);
        }
        originalName = body.name || `image-${Date.now()}.png`;
      }
    }

    if (!bufferBytes || bufferBytes.length === 0) {
      return new Response(
        JSON.stringify({ success: false, error: 'No se envió archivo de imagen válido' }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      );
    }

    // Determinar extensión y key limpia
    const ext = originalName.includes('.')
      ? originalName.substring(originalName.lastIndexOf('.'))
      : mimeType.includes('jpeg')
      ? '.jpg'
      : mimeType.includes('webp')
      ? '.webp'
      : '.png';

    const cleanFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '') || 'products';
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}${ext}`;
    const key = `${cleanFolder}/${fileName}`;

    const ok = await uploadToR2ViaSigV4(bufferBytes, key, mimeType, config);
    if (!ok) {
      return new Response(
        JSON.stringify({ success: false, error: 'Fallo al subir a Cloudflare R2 vía SigV4' }),
        { status: 502, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
      );
    }

    const publicUrl = `${config.publicUrl}/${key}`;

    return new Response(
      JSON.stringify({
        success: true,
        url: publicUrl,
        key,
        storage: 'cloudflare-r2',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Error en Edge Function R2' }),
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
