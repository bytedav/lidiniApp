# Inventario Vivo del Repositorio — LIDINI

> Este archivo es mantenido automáticamente por `scripts/sync_docs.ts`. No edites manualmente el bloque autogenerado; ejecuta `npm run docs:sync` después de cualquier cambio en el código.

<!-- AUTO_GENERATED_INVENTORY_START -->
## Resumen del Estado Actual

- **Módulos registrados (`moduleRegistry`):** 16 (41 tools IA)
- **Carpetas en `server/modules/`:** 20
- **Modelos Prisma:** 88 | **Enums Prisma:** 36
- **Vistas Frontend (`src/views/`):** 76 | **Servicios Frontend (`src/services/`):** 13
- **Dominios activos en `lib/hostConfig.ts`:** `https://api.lidini.com`, `https://lidini.com`
- **Variables en `.env.example`:** 95
- **Documentos en `docs/`:** 15

## Módulos Backend (`server/modules/`)

- `server/modules/admin_saas/`
- `server/modules/auth/`
- `server/modules/caja/`
- `server/modules/catalog/`
- `server/modules/chatbot/`
- `server/modules/crm/`
- `server/modules/domains/`
- `server/modules/internal/`
- `server/modules/mcp/`
- `server/modules/media_r2/`
- `server/modules/mi_web/`
- `server/modules/oidc/`
- `server/modules/orders/`
- `server/modules/plans_billing/`
- `server/modules/promotions/`
- `server/modules/public_storefront/`
- `server/modules/reports/`
- `server/modules/shipping_payments/`
- `server/modules/store_settings/`
- `server/modules/storefront_api/`

## Modelos y Enums Prisma (`prisma/schema.prisma`)

**Modelos (88):** `User`, `Store`, `Subscription`, `DaySchedule`, `TimeRange`, `Category`, `Product`, `ProductWholesaleTier`, `ProductVariant`, `ProductVariantOption`, `BalanceTransaction`, `Order`, `StoreCustomer`, `StoreCustomerTag`, `StoreCustomerEvent`, `ContactCustomField`, `StoreCustomerFieldValue`, `ContactSegment`, `ContactSegmentGroup`, `ContactSegmentCondition`, `OrderItem`, `OrderHistory`, `StoreVisit`, `Feedback`, `NewsItem`, `PlanConfig`, `BusinessCategory`, `SaasSetting`, `AdminAuditLog`, `ChatbotConfig`, `ChatbotChannelConfig`, `ChatbotPauseRule`, `ChatbotTag`, `ChatbotConversationTag`, `ChatbotConversation`, `Promotion`, `PromotionProduct`, `PromotionCategory`, `PromotionHistory`, `ChatbotMessage`, `ShippingZone`, `ShippingDeliveryType`, `ShippingSchedulePromise`, `ShippingPickupDaySchedule`, `ShippingPickupTimeSlot`, `StorePaymentConfig`, `StoreManualPaymentMethod`, `StoreMercadoPagoCredential`, `MercadoPagoOAuthState`, `OrderOnlinePayment`, `ChatbotAgentConfig`, `ChatbotAgentConfigVersion`, `ProductPriceHistory`, `StockMovement`, `AiActionLog`, `PushSubscription`, `PushVapidConfig`, `StoreMember`, `StoreMayaNumber`, `StoreBillingCard`, `StoreApiKey`, `StoreIntegration`, `AgentFlowNode`, `AgentFlowEdge`, `AgentFlowDataSlot`, `AgentFlowAutoRule`, `AgentFlowMediaItem`, `AgentCheckoutVariation`, `AgentCheckoutVariationDelivery`, `AgentCopilotSession`, `AgentCopilotMessage`, `UserOnboardingProfile`, `StoreDomain`, `CustomerAccount`, `CustomerPasskey`, `CustomerAddress`, `CustomerOtpChallenge`, `CustomerSession`, `CustomerOAuthCode`, `OAuthClient`, `IdpSession`, `OAuthAuthorizationCode`, `OAuthToken`, `OAuthConsent`, `OidcSigningKey`, `OAuthAuditLog`, `OutboxEvent`, `ProcessedEvent`

**Enums (36):** `Role`, `StoreSuspensionReason`, `NewsBadge`, `AdminAuditAction`, `AdminAuditTargetEntity`, `DayOfWeek`, `DayScheduleMode`, `GroupingMode`, `LayoutBlock`, `VariantSelectionType`, `BalanceTransactionType`, `BalanceTransactionStatus`, `OrderStatus`, `OrderWorkflowStage`, `OrderPaymentCondition`, `BillingCycle`, `ContactOptInStatus`, `ChatbotPlanStatus`, `ChatbotConnectionStatus`, `ChatbotConversationMode`, `ChatbotChannel`, `ChatbotLeadTemperature`, `ChatbotPauseRuleKey`, `ChatbotMessageSender`, `ChatbotDeliveryStatus`, `ShippingDeliveryTemplate`, `ShippingCostMode`, `OnlinePaymentTiming`, `MercadoPagoCredentialStatus`, `OnlinePaymentStatus`, `StoreApiKeyType`, `StoreDomainType`, `StoreDomainStatus`, `StoreDomainSslStatus`, `CustomerOtpChannel`, `AccountRole`

## Vistas Frontend (`src/views/`)

- `src/views/AddProductDrawer.tsx`
- `src/views/BusinessesView.tsx`
- `src/views/CajaView.tsx`
- `src/views/ChatbotView.tsx`
- `src/views/ContactsView.tsx`
- `src/views/CustomerOAuthAuthorizeView.tsx`
- `src/views/ExtraChannelsAndCatalogView.tsx`
- `src/views/HomePortalView.tsx`
- `src/views/HomeView.tsx`
- `src/views/IntegrationsView.tsx`
- `src/views/InviteView.tsx`
- `src/views/MiWebView.tsx`
- `src/views/OrderTrackingView.tsx`
- `src/views/PlansView.tsx`
- `src/views/ProductsView.tsx`
- `src/views/PromoteView.tsx`
- `src/views/PromotionsView.tsx`
- `src/views/ReportsView.tsx`
- `src/views/SettingsView.tsx`
- `src/views/WelcomeView.tsx`
- `src/views/admin/AdminAuditoria.tsx`
- `src/views/admin/AdminChatbot.tsx`
- `src/views/admin/AdminConfiguracion.tsx`
- `src/views/admin/AdminFeedbacks.tsx`
- `src/views/admin/AdminNovedades.tsx`
- `src/views/admin/AdminPlanes.tsx`
- `src/views/admin/AdminPortalView.tsx`
- `src/views/admin/AdminRecargas.tsx`
- `src/views/admin/AdminResumen.tsx`
- `src/views/admin/AdminTiendas.tsx`
- `src/views/chatbot/AudioWaveformPlayer.tsx`
- `src/views/chatbot/ContactDetailsDrawer.tsx`
- `src/views/chatbot/ConversationOrderDrawer.tsx`
- `src/views/chatbot/EmojiPickerPopover.tsx`
- `src/views/chatbot/InboxFiltersBar.tsx`
- `src/views/chatbot/SellerAdvisorSvg.tsx`
- `src/views/chatbot/SellerConfigModal.tsx`
- `src/views/chatbot/ThreadActionMenus.tsx`
- `src/views/chatbot/WhatsAppChannelView.tsx`
- `src/views/contacts/ContactDetailView.tsx`
- `src/views/contacts/CrmModals.tsx`
- `src/views/contacts/segmentEngine.ts`
- `src/views/miweb/StoreLinkPanel.tsx`
- `src/views/miweb/miWebUtils.ts`
- `src/views/onboarding/CapturePhoneView.tsx`
- `src/views/onboarding/CreateOrganizationView.tsx`
- `src/views/onboarding/OnboardingCleanStage.tsx`
- `src/views/onboarding/WelcomeSurveyView.tsx`
- `src/views/orders/ManualOrderModal.tsx`
- `src/views/orders/OrderDetailModal.tsx`
- `src/views/orders/OrdersExportPdfModal.tsx`
- `src/views/orders/PedidosModule.tsx`
- `src/views/orders/RejectOrderModal.tsx`
- `src/views/orders/ReviewOrdersModal.tsx`
- `src/views/orders/StageStatusMenu.tsx`
- `src/views/orders/orderHelpers.ts`
- `src/views/settings/BusinessConfigView.tsx`
- `src/views/settings/EnviosYPlazosView.tsx`
- `src/views/settings/FlowCanvasNodes.tsx`
- `src/views/settings/FlowInspectors.tsx`
- `src/views/settings/FlowModalsAndAnalysis.tsx`
- `src/views/settings/MetodosDePagoView.tsx`
- `src/views/settings/SellerAgentSubViews.tsx`
- `src/views/settings/SellerFaqTemplatesView.tsx`
- `src/views/settings/SellerOverviewView.tsx`
- `src/views/settings/SellerPageHeader.tsx`
- `src/views/settings/SellerRecordatoriosView.tsx`
- `src/views/settings/TuNegocioView.tsx`
- `src/views/settings/flowHelpers.ts`
- `src/views/settings/flowLayoutElk.ts`
- `src/views/storefront/StorefrontAccountView.tsx`
- `src/views/storefront/StorefrontCheckoutView.tsx`
- `src/views/storefront/StorefrontShellView.tsx`
- `src/views/storefront/StorefrontTermsModal.tsx`
- `src/views/storefront/index.ts`
- `src/views/storefront/storefrontHelpers.ts`

## Servicios Frontend (`src/services/`)

- `src/services/adminService.ts`
- `src/services/authRedirect.ts`
- `src/services/chatbotService.ts`
- `src/services/contactService.ts`
- `src/services/domainService.ts`
- `src/services/miWebService.ts`
- `src/services/promotionService.ts`
- `src/services/pushNotificationService.ts`
- `src/services/r2Service.ts`
- `src/services/saasPublicService.ts`
- `src/services/storeService.ts`
- `src/services/storefrontCustomerService.ts`
- `src/services/workspaceConfigService.ts`

## Variables de Entorno (`.env.example`)

`ACCOUNTS_URL`, `ADMIN_URL`, `AI_API_KEY`, `AI_AUDIO_API_KEY`, `AI_AUDIO_BASE_URL`, `AI_AUDIO_MODEL`, `AI_AUDIO_PROVIDER`, `AI_BASE_URL`, `AI_FALLBACK_API_KEY`, `AI_FALLBACK_BASE_URL`, `AI_FALLBACK_MODEL`, `AI_FALLBACK_PROVIDER`, `AI_MAX_RETRIES`, `AI_MEDIA_API_KEY`, `AI_MEDIA_BASE_URL`, `AI_MEDIA_MODEL`, `AI_MEDIA_PROVIDER`, `AI_MODEL`, `AI_PROVIDER`, `AI_TEMPERATURE`, `AI_TIMEOUT_MS`, `ALLOWED_CORS_ORIGINS`, `API_URL`, `APP_URL`, `BUILD_ID`, `CHATBOT_INCOMING_DEBOUNCE_MS`, `CHATBOT_WORKER_PORT`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_CNAME_TARGET`, `CLOUDFLARE_FALLBACK_ORIGIN`, `CLOUDFLARE_ZONE_ID`, `CUSTOMER_JWT_SECRET`, `DATABASE_URL`, `DB_CONNECTION_LIMIT`, `DB_POOL_TIMEOUT`, `DEFAULT_APP_PORT`, `DIRECT_URL`, `DISABLE_HMR`, `ENABLE_CHATBOT_WORKER`, `EVOLUTION_GO_API_KEY`, `EVOLUTION_GO_URL`, `EVOLUTION_GO_WEBHOOK_SECRET`, `EVOLUTION_SYSTEM_INSTANCE`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OAUTH_ALLOW_PREVIEW_DIRECT`, `GOOGLE_REDIRECT_URI`, `INTERNAL_API_BASE_URL`, `INTERNAL_SERVICE_SECRET`, `INVITE_TOKEN_SECRET`, `MCP_OAUTH_SECRET`, `MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `MP_REDIRECT_URI`, `MP_TOKEN_ENCRYPTION_KEY_VERSION`, `MP_TOKEN_ENCRYPTION_SECRET`, `MP_TOKEN_ENCRYPTION_SECRET_PREVIOUS`, `MP_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL`, `NIXPACKS_NODE_VERSION`, `OAUTH_ISSUER`, `OIDC_ENCRYPTION_SECRET`, `PORT`, `PRIVATE_MEDIA_KEY_VERSION`, `PRIVATE_MEDIA_SECRET`, `PRIVATE_MEDIA_SECRET_PREVIOUS`, `PUBLIC_APP_URL`, `PUBLIC_ORDERS_URL`, `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_PRIVATE_BUCKET_NAME`, `R2_PUBLIC_URL`, `R2_SECRET_ACCESS_KEY`, `REDIS_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SERVICE_NAME`, `SLOW_TIMING_THRESHOLD_MS`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `VITE_API_BASE_URL`, `VITE_API_URL`, `VITE_R2_PUBLIC_URL`, `VITE_ROOT_REDIRECT_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, `WEBHOOK_BASE_URL`

## Documentos en `docs/`

- `docs/ARQUITECTURA_MODULAR_ESTADO.md`
- `docs/ARQUITECTURA_MODULOS.md`
- `docs/AUDITORIA_DB.md`
- `docs/CHATBOT_WORKER_SPLIT.md`
- `docs/HEADLESS_CUSTOMER_AUTH_Y_MCP_ROADMAP.md`
- `docs/HISTORIAL_Y_HOJA_DE_RUTA.md`
- `docs/INDEX.md`
- `docs/INVENTARIO_VIVO.md`
- `docs/MERCADOPAGO_HANDOFF.md`
- `docs/PLATAFORMA_MAPA.md`
- `docs/SUBDOMAIN_OIDC_MIGRATION.md`
- `docs/SYNC_PRISMA.md`
- `docs/db/auditoria.md`
- `docs/db/objetos-sql.md`
- `docs/db/uso-por-campo.md`

<!-- AUTO_GENERATED_INVENTORY_END -->
