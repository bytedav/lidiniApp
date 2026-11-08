// Cloudflare Pages Function: GET /api/r2/status

export async function onRequestGet(): Promise<Response> {
  return new Response(
    JSON.stringify({
      configured: true,
      bucket: 'lidini',
      publicUrl: 'https://cdn.lidini.com',
      storageType: 'cloudflare-r2',
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
}
