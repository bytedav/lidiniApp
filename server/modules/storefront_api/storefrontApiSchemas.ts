import { z } from 'zod';

const phoneField = z
  .string()
  .trim()
  .min(7, 'Ingresa un número de WhatsApp válido.')
  .max(25, 'Número de WhatsApp demasiado largo.');

const passwordField = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .max(128, 'La contraseña es demasiado larga.');

const otp5Field = z
  .string()
  .trim()
  .regex(/^\d{5}$/, 'El código debe tener exactamente 5 dígitos.');

export const storefrontCustomerLoginSchema = z.object({
  phone: phoneField,
  password: z.string().min(1, 'Ingresa tu contraseña.').max(128),
});

export const storefrontRegisterSendOtpSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Ingresa tu nombre completo.')
    .max(120, 'El nombre es demasiado largo.'),
  phone: phoneField,
  password: passwordField,
});

export const storefrontRegisterVerifySchema = z.object({
  phone: phoneField,
  code: otp5Field,
});

export const storefrontPasswordResetSendOtpSchema = z.object({
  phone: phoneField,
});

export const storefrontPasswordResetVerifySchema = z.object({
  phone: phoneField,
  code: otp5Field,
  newPassword: passwordField,
});

export const storefrontRefreshSchema = z.object({
  refreshToken: z.string().trim().min(20, 'Refresh token requerido.').max(512),
});

export const storefrontLogoutSchema = z.object({
  refreshToken: z.string().trim().min(20).max(512).optional(),
});

export const storefrontPatchMeSchema = z.object({
  fullName: z.string().trim().min(1, 'El nombre no puede estar vacío.').max(120).optional(),
  email: z.string().trim().email('Correo electrónico inválido.').max(160).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  docType: z.string().trim().max(20).optional(),
  docNumber: z.string().trim().max(30).optional(),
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
  items: z
    .array(storefrontOrderItemSchema)
    .min(1, 'El pedido debe contener al menos 1 producto.')
    .max(100),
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
  additionalFieldValues: z.record(z.string(), z.any()).optional(),
});

export const storefrontCheckoutPreviewSchema = z.object({
  items: z
    .array(storefrontOrderItemSchema)
    .min(1, 'El carrito debe contener al menos 1 producto.')
    .max(100),
  deliveryMethod: z.string().trim().max(80).optional(),
  shippingCarrier: z.string().trim().max(80).optional(),
  couponCode: z.string().trim().max(60).optional(),
  promotionId: z.string().trim().max(80).optional(),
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

export const oauthCustomerLoginSchema = oauthPkceBaseSchema.merge(storefrontCustomerLoginSchema);
export const oauthRegisterSendOtpSchema = oauthPkceBaseSchema.merge(storefrontRegisterSendOtpSchema);
export const oauthRegisterVerifySchema = oauthPkceBaseSchema.merge(storefrontRegisterVerifySchema);
export const oauthPasswordResetSendOtpSchema = oauthPkceBaseSchema.merge(
  storefrontPasswordResetSendOtpSchema
);
export const oauthPasswordResetVerifySchema = oauthPkceBaseSchema.merge(
  storefrontPasswordResetVerifySchema
);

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

export const storefrontVisitSchema = z.object({
  sessionKey: z.string().trim().min(4).max(128).optional(),
  publishableKey: z.string().trim().max(160).optional(),
  pk: z.string().trim().max(160).optional(),
  key: z.string().trim().max(160).optional(),
});

