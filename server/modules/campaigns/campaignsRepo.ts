import {
  CampaignStatus,
  CampaignTemplateCategory,
  CampaignTemplateStatus,
  CampaignType,
  PrismaClient,
} from '@prisma/client';

export interface CampaignTemplateButtonInput {
  buttonType: string;
  text: string;
  url: string | null;
  phoneNumber: string | null;
  exampleValue: string | null;
  sortOrder: number;
}

export interface CampaignTemplateVariableInput {
  varKey: string;
  source: string;
  fallbackAction: string;
  fallbackValue: string;
  sampleValue: string;
  sortOrder: number;
}

export async function findShalomCampaign(prisma: PrismaClient, storeId: string) {
  return prisma.campaign.findFirst({
    where: { storeId, triggerKey: 'shalom_tracking' },
  });
}

export async function createDefaultShalomCampaign(prisma: PrismaClient, storeId: string) {
  return prisma.campaign.create({
    data: {
      storeId,
      name: 'Seguimiento de envíos Shalom',
      type: 'automatizacion',
      triggerKey: 'shalom_tracking',
      status: 'apagado',
      whenLabel: 'Al entregar el paquete a Shalom y al llegar a la agencia',
      configJson: {
        notifyOnDispatch: true,
        notifyOnArrival: true,
        dispatchMessage:
          'Hola {{name}}, tu pedido #{{order_number}} ya fue entregado a Shalom. Código de seguimiento: {{tracking_code}}.',
        arrivalMessage:
          'Hola {{name}}, tu pedido #{{order_number}} ya llegó a la agencia Shalom de destino. Recuerda llevar tu DNI para recogerlo.',
      },
    },
  });
}

export async function countCampaignTemplates(prisma: PrismaClient, storeId: string) {
  return prisma.campaignTemplate.count({ where: { storeId } });
}

export async function createDefaultOrderConfirmTemplate(
  prisma: PrismaClient,
  storeId: string,
  statusReason: string
) {
  return prisma.campaignTemplate.create({
    data: {
      storeId,
      presetKey: 'order_confirm',
      name: 'Confirmación de pedido',
      metaName: 'confirmacion_de_pedido',
      status: 'no_enviada',
      statusReason,
      category: 'utilidad',
      language: 'es',
      headerType: 'none',
      headerText: '',
      bodyText:
        'Hola, {{name}}. Recibimos tu pedido {{order_name}}: {{products}} Total: {{total_price}} Te avisamos apenas salga el envío 📦',
      footerText: '',
      variables: {
        create: [
          {
            varKey: 'name',
            source: 'contact_name',
            fallbackAction: 'use_fallback',
            fallbackValue: 'cliente',
            sampleValue: 'María',
            sortOrder: 0,
          },
          {
            varKey: 'order_name',
            source: 'external_api',
            fallbackAction: 'use_fallback',
            fallbackValue: '#1001',
            sampleValue: '#1042',
            sortOrder: 1,
          },
          {
            varKey: 'products',
            source: 'external_api',
            fallbackAction: 'use_fallback',
            fallbackValue: 'tus productos',
            sampleValue: '2x Camiseta básica',
            sortOrder: 2,
          },
          {
            varKey: 'total_price',
            source: 'external_api',
            fallbackAction: 'use_fallback',
            fallbackValue: 'S/ 0.00',
            sampleValue: 'S/ 120.00',
            sortOrder: 3,
          },
        ],
      },
    },
  });
}

export async function fetchCampaignsDashboardRecords(prisma: PrismaClient, storeId: string) {
  return Promise.all([
    prisma.campaign.findMany({
      where: { storeId },
      include: {
        segment: { select: { id: true, name: true } },
        template: { select: { id: true, name: true, status: true } },
      },
      orderBy: [{ triggerKey: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.campaignTemplate.findMany({
      where: { storeId },
      include: {
        buttons: { orderBy: { sortOrder: 'asc' } },
        variables: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.campaignCustomColumn.findMany({
      where: { storeId },
      orderBy: { sortOrder: 'asc' },
    }),
    prisma.contactSegment.findMany({
      where: { storeId },
      select: { id: true, name: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.storeShippingIntegration.findUnique({
      where: { storeId_provider: { storeId, provider: 'shalom' } },
      select: { isConnected: true, accountUser: true, originAgency: true },
    }),
    prisma.storeCustomer.count({
      where: { storeId, optInStatus: { not: 'de_baja' } },
    }),
    prisma.storeCustomer.count({
      where: { storeId },
    }),
  ]);
}

export async function createCampaignTemplateRecord(
  prisma: PrismaClient,
  params: {
    storeId: string;
    presetKey: string | null;
    name: string;
    metaName: string;
    category: CampaignTemplateCategory;
    language: string;
    headerType: string;
    headerText: string;
    bodyText: string;
    footerText: string;
    buttons: CampaignTemplateButtonInput[];
    variables: CampaignTemplateVariableInput[];
  }
) {
  return prisma.campaignTemplate.create({
    data: {
      storeId: params.storeId,
      presetKey: params.presetKey,
      name: params.name,
      metaName: params.metaName,
      status: 'borrador',
      statusReason: null,
      category: params.category,
      language: params.language,
      headerType: params.headerType,
      headerText: params.headerText,
      bodyText: params.bodyText,
      footerText: params.footerText,
      buttons: {
        create: params.buttons,
      },
      variables: {
        create: params.variables,
      },
    },
    include: {
      buttons: { orderBy: { sortOrder: 'asc' } },
      variables: { orderBy: { sortOrder: 'asc' } },
    },
  });
}

export async function findCampaignTemplateById(
  prisma: PrismaClient,
  storeId: string,
  templateId: string
) {
  return prisma.campaignTemplate.findFirst({
    where: { id: templateId, storeId },
  });
}

export async function findCampaignTemplateWithRelationsById(
  prisma: PrismaClient,
  storeId: string,
  templateId: string
) {
  return prisma.campaignTemplate.findFirst({
    where: { id: templateId, storeId },
    include: {
      buttons: { orderBy: { sortOrder: 'asc' } },
      variables: { orderBy: { sortOrder: 'asc' } },
    },
  });
}

export async function updateCampaignTemplateWithRelations(
  prisma: PrismaClient,
  params: {
    templateId: string;
    buttons?: CampaignTemplateButtonInput[];
    variables?: CampaignTemplateVariableInput[];
    patchData: Record<string, any>;
  }
) {
  return prisma.$transaction(async (tx) => {
    if (params.buttons) {
      await tx.campaignTemplateButton.deleteMany({ where: { templateId: params.templateId } });
      if (params.buttons.length > 0) {
        await tx.campaignTemplateButton.createMany({
          data: params.buttons.map((b) => ({
            templateId: params.templateId,
            ...b,
          })),
        });
      }
    }

    if (params.variables) {
      await tx.campaignTemplateVariable.deleteMany({ where: { templateId: params.templateId } });
      if (params.variables.length > 0) {
        await tx.campaignTemplateVariable.createMany({
          data: params.variables.map((v) => ({
            templateId: params.templateId,
            ...v,
          })),
        });
      }
    }

    return tx.campaignTemplate.update({
      where: { id: params.templateId },
      data: params.patchData,
      include: {
        buttons: { orderBy: { sortOrder: 'asc' } },
        variables: { orderBy: { sortOrder: 'asc' } },
      },
    });
  });
}

export async function deleteCampaignTemplateById(prisma: PrismaClient, templateId: string) {
  return prisma.campaignTemplate.delete({ where: { id: templateId } });
}

export async function updateCampaignTemplateStatusById(
  prisma: PrismaClient,
  templateId: string,
  data: {
    status: CampaignTemplateStatus;
    statusReason: string | null;
  }
) {
  return prisma.campaignTemplate.update({
    where: { id: templateId },
    data,
    include: {
      buttons: { orderBy: { sortOrder: 'asc' } },
      variables: { orderBy: { sortOrder: 'asc' } },
    },
  });
}

export async function findCampaignTemplateByMetaName(
  prisma: PrismaClient,
  storeId: string,
  metaName: string
) {
  return prisma.campaignTemplate.findFirst({
    where: { storeId, metaName },
  });
}

export async function updateCampaignTemplateMetaSyncById(
  prisma: PrismaClient,
  templateId: string,
  data: {
    status: CampaignTemplateStatus;
    statusReason: string | null;
    quality: string | null;
  }
) {
  return prisma.campaignTemplate.update({
    where: { id: templateId },
    data,
  });
}

export async function createCampaignRow(
  prisma: PrismaClient,
  data: {
    storeId: string;
    name: string;
    type: CampaignType;
    triggerKey: string | null;
    status: CampaignStatus;
    whenLabel: string;
    segmentId: string | null;
    builtinSegmentKey: string | null;
    templateId: string | null;
    customMessage: string | null;
    configJson: any;
    scheduledAt: Date | null;
  }
) {
  return prisma.campaign.create({
    data,
    include: {
      segment: { select: { id: true, name: true } },
      template: { select: { id: true, name: true, status: true } },
    },
  });
}

export async function findCampaignById(
  prisma: PrismaClient,
  storeId: string,
  campaignId: string
) {
  return prisma.campaign.findFirst({
    where: { id: campaignId, storeId },
  });
}

export async function findCampaignWithTemplateVarsById(
  prisma: PrismaClient,
  storeId: string,
  campaignId: string
) {
  return prisma.campaign.findFirst({
    where: { id: campaignId, storeId },
    include: {
      template: {
        include: { variables: true },
      },
    },
  });
}

export async function updateCampaignRow(
  prisma: PrismaClient,
  campaignId: string,
  data: Record<string, any>
) {
  return prisma.campaign.update({
    where: { id: campaignId },
    data,
    include: {
      segment: { select: { id: true, name: true } },
      template: { select: { id: true, name: true, status: true } },
    },
  });
}

export async function deleteCampaignRow(prisma: PrismaClient, campaignId: string) {
  return prisma.campaign.delete({ where: { id: campaignId } });
}

export async function findCampaignByIdentifier(
  prisma: PrismaClient,
  storeId: string,
  identifier: string
) {
  return (
    (await prisma.campaign.findFirst({
      where: { id: identifier, storeId },
    })) ||
    (await prisma.campaign.findFirst({
      where: {
        storeId,
        name: { equals: identifier, mode: 'insensitive' },
      },
    }))
  );
}

export async function findContactSegmentWithConditionsById(
  prisma: PrismaClient,
  storeId: string,
  segmentId: string
) {
  return prisma.contactSegment.findFirst({
    where: { id: segmentId, storeId },
    include: {
      groups: {
        orderBy: { sortOrder: 'asc' },
        include: {
          conditions: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
    },
  });
}

export async function findReachableCustomersForSend(prisma: PrismaClient, storeId: string) {
  return prisma.storeCustomer.findMany({
    where: {
      storeId,
      optInStatus: { not: 'de_baja' },
    },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      country: true,
      language: true,
      optInStatus: true,
      optInSource: true,
      ordersCount: true,
      totalSpent: true,
      lastOrderAt: true,
      lastActivityAt: true,
      nextRepurchaseAt: true,
      createdAt: true,
      tags: {
        include: {
          tag: { select: { id: true, name: true } },
        },
      },
      fieldValues: {
        select: { fieldId: true, value: true },
      },
    },
    take: 500,
  });
}

export async function createCampaignRecipientLogs(prisma: PrismaClient, recipientLogs: any[]) {
  if (recipientLogs.length === 0) return;
  await prisma.campaignRecipient.createMany({ data: recipientLogs });
}

export async function markCampaignSent(
  prisma: PrismaClient,
  params: {
    campaignId: string;
    recipientCount: number;
    sentCount: number;
    failedCount: number;
  }
) {
  return prisma.campaign.update({
    where: { id: params.campaignId },
    data: {
      status: 'enviado',
      recipientCount: params.recipientCount,
      sentCount: params.sentCount,
      failedCount: params.failedCount,
      sentAt: new Date(),
    },
    include: {
      segment: { select: { id: true, name: true } },
      template: { select: { id: true, name: true, status: true } },
    },
  });
}

export async function countCampaignCustomColumnsByScope(
  prisma: PrismaClient,
  storeId: string,
  tableScope: 'campaigns' | 'templates'
) {
  return prisma.campaignCustomColumn.count({
    where: { storeId, tableScope },
  });
}

export async function upsertCampaignCustomColumnRecord(
  prisma: PrismaClient,
  params: {
    storeId: string;
    tableScope: 'campaigns' | 'templates';
    key: string;
    label: string;
    sortOrder: number;
  }
) {
  return prisma.campaignCustomColumn.upsert({
    where: {
      storeId_tableScope_key: {
        storeId: params.storeId,
        tableScope: params.tableScope,
        key: params.key,
      },
    },
    create: {
      storeId: params.storeId,
      tableScope: params.tableScope,
      key: params.key,
      label: params.label,
      isVisible: true,
      sortOrder: params.sortOrder,
    },
    update: { label: params.label, isVisible: true },
  });
}

export async function deleteCampaignCustomColumnRecord(
  prisma: PrismaClient,
  storeId: string,
  colId: string
) {
  return prisma.campaignCustomColumn.deleteMany({
    where: { id: colId, storeId },
  });
}
