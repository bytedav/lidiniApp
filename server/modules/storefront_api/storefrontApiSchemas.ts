import { z } from 'zod';

export const storefrontOtpSendSchema = z.object({
  channel: z.enum(['whatsapp', 'email']),
  destination: z.string().trim().min(4, 'Ingresa un número o correo válido.').max(160),
  turnstileToken: z.string().trim().max(2048).optional(),
});

export const storefrontOtpVerifySchema = z.object({
  channel: z.enum(['whatsapp', 'email']),
  destination: z.string().trim().min(4).max(160),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'El código debe tener exactamente 6 dígitos.'),
  fullName: z.string().trim().max(120).optional(),
});

export const storefrontGoogleLoginSchema = z.object({
  idToken: z.string().trim().min(20, 'ID token de Google inválido.').max(4096),
});

export const storefrontRefreshSchema = z.object({
  refreshToken: z.string().trim().min(20, 'Refresh token requerido.').max(512),
});

export const storefrontLogoutSchema = z.object({
  refreshToken: z.string().trim().min(20).max(512).optional(),
});

export const storefrontPatchMeSchema = z.object({
  fullName: z.string().trim().max(120).optional(),
  email: z.string().trim().email('Correo electrónico inválido.').max(160).optional(),
  phone: z.union([z.string().trim().max(30), z.literal('')]).optional(),
  docType: z.string().trim().max(20).optional(),
  docNumber: z.string().trim().max(30).optional(),
  marketingEmailOptIn: z.boolean().optional(),
});

export const storefrontAddressCreateSchema = z.object({
  label: z.string().trim().min(1).max(50).default('Casa'),
  recipientName: z.string().trim().max(120).default(''),
  phone: z.string().trim().max(30).default(''),
  country: z.string().trim().max(60).default('Perú'),
  department: z.string().trim().max(80).default(''),
  province: z.string().trim().max(80).default(''),
  district: z.string().trim().max(80).default(''),
  addressLine: z.string().trim().min(3, 'Ingresa la dirección exacta.').max(240),
  reference: z.string().trim().max(240).default(''),
  postalCode: z.string().trim().max(20).default(''),
  isDefault: z.boolean().default(false),
});

export const storefrontAddressPatchSchema = storefrontAddressCreateSchema.partial();

export const storefrontOrderItemSchema = z.object({
  productId: z.string().trim().min(1, 'Cada item requiere productId.'),
  quantity: z.number().int().min(1).max(1000),
  variantOptionIds: z.array(z.string().trim().min(1)).max(30).optional(),
});

export const storefrontCreateOrderSchema = z.object({
  items: z.array(storefrontOrderItemSchema).min(1, 'El pedido debe contener al menos 1 producto.').max(100),
  customerName: z.string().trim().min(1, 'Ingresa el nombre del comprador.').max(120).optional(),
  customerPhone: z.string().trim().max(30).optional(),
  customerEmail: z.string().trim().email('Correo inválido.').max(160).optional(),
  customerDocType: z.string().trim().max(20).optional(),
  customerDocNumber: z.string().trim().max(30).optional(),
  paymentMethod: z.string().trim().max(80).optional(),
  deliveryMethod: z.string().trim().max(80).optional(),
  shippingCarrier: z.string().trim().max(80).optional(),
  shippingAddress: z.string().trim().max(240).optional(),
  shippingDistrict: z.string().trim().max(80).optional(),
  shippingCity: z.string().trim().max(80).optional(),
  shippingRegion: z.string().trim().max(80).optional(),
  deliveryInstructions: z.string().trim().max(300).optional(),
  billingType: z.string().trim().max(40).optional(),
  billingCountry: z.string().trim().max(60).optional(),
  billingName: z.string().trim().max(120).optional(),
  billingDocType: z.string().trim().max(20).optional(),
  billingDocNumber: z.string().trim().max(30).optional(),
  couponCode: z.string().trim().max(60).optional(),
  promotionId: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(500).optional(),
  marketingEmailOptIn: z.boolean().optional(),
  additionalFieldValues: z.record(z.string(), z.any()).optional(),
});

export const storefrontCheckoutQuoteSchema = z.object({
  items: z.array(storefrontOrderItemSchema).min(1, 'Agrega al menos 1 producto al carrito.').max(100),
  couponCode: z.string().trim().max(60).optional(),
  promotionId: z.string().trim().max(80).optional(),
  deliveryMethod: z.string().trim().max(80).optional(),
  shippingCarrier: z.string().trim().max(80).optional(),
  customerPhone: z.string().trim().max(30).optional(),
});

export const oauthPkceBaseSchema = z.object({
  client_id: z.string().trim().min(10).max(160),
  redirect_uri: z.string().trim().url('redirect_uri debe ser una URL válida.'),
  code_challenge: z
    .string()
    .trim()
    .min(43, 'code_challenge PKCE inválido.')
    .max(128)
    .regex(/^[A-Za-z0-9_-]+$/, 'code_challenge debe estar en formato base64url.'),
  code_challenge_method: z.literal('S256').default('S256'),
  state: z.string().trim().max(256).optional(),
  scope: z.string().trim().max(160).default('profile addresses orders'),
});

export const oauthOtpSendSchema = oauthPkceBaseSchema.extend({
  channel: z.enum(['whatsapp', 'email']),
  destination: z.string().trim().min(4).max(160),
});

export const oauthOtpVerifySchema = oauthPkceBaseSchema.extend({
  channel: z.enum(['whatsapp', 'email']),
  destination: z.string().trim().min(4).max(160),
  code: z.string().trim().regex(/^\d{6}$/, 'El código debe tener exactamente 6 dígitos.'),
  fullName: z.string().trim().max(120).optional(),
});

export const oauthGoogleAuthorizeSchema = oauthPkceBaseSchema
  .extend({
    idToken: z.string().trim().min(20).max(4096).optional(),
    supabaseAccessToken: z.string().trim().min(20).max(8192).optional(),
  })
  .refine((val) => Boolean(val.idToken || val.supabaseAccessToken), {
    message: 'Token de Google requerido.',
  });

export const oauthGoogleStartSchema = oauthPkceBaseSchema.extend({
  origin: z.string().trim().max(300).optional(),
  isPopup: z.boolean().optional(),
});

export const storefrontPasswordRegisterSchema = z.object({
  identifier: z.string().trim().min(4, 'Ingresa tu correo o teléfono.').max(160),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La contraseña es demasiado larga.'),
  fullName: z.string().trim().max(120).optional(),
});

export const storefrontPasswordLoginSchema = z.object({
  identifier: z.string().trim().min(4, 'Ingresa tu correo o teléfono.').max(160),
  password: z.string().min(1, 'Ingresa tu contraseña.').max(128),
});

export const storefrontSetPasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: z
    .string()
    .min(8, 'La nueva contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La contraseña es demasiado larga.'),
});

export const oauthPasswordRegisterSchema = oauthPkceBaseSchema.extend({
  identifier: z.string().trim().min(4, 'Ingresa tu correo o teléfono.').max(160),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La contraseña es demasiado larga.'),
  fullName: z.string().trim().max(120).optional(),
});

export const oauthPasswordLoginSchema = oauthPkceBaseSchema.extend({
  identifier: z.string().trim().min(4, 'Ingresa tu correo o teléfono.').max(160),
  password: z.string().min(1, 'Ingresa tu contraseña.').max(128),
});

export const oauthTokenExchangeSchema = z.object({
  grant_type: z.literal('authorization_code'),
  code: z.string().trim().min(16).max(256),
  code_verifier: z
    .string()
    .trim()
    .min(43, 'code_verifier PKCE inválido.')
    .max(128)
    .regex(/^[A-Za-z0-9._~-]+$/, 'code_verifier contiene caracteres inválidos.'),
  client_id: z.string().trim().min(10).max(160),
  redirect_uri: z.string().trim().url('redirect_uri debe ser una URL válida.'),
});
