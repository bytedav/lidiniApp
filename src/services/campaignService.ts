import {
  CampaignCustomColumnDTO,
  CampaignDTO,
  CampaignsBootstrapPayload,
  CampaignTemplateDTO,
  TeamModulesConfig,
} from '../types';
import { fetchWithAuthRetry } from './storeService';

export async function fetchCampaignsBootstrap(
  storeSlug: string
): Promise<{ success: boolean; data?: CampaignsBootstrapPayload; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/campaigns?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'GET' }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudieron cargar las campañas.' };
    }
    return { success: true, data: json as CampaignsBootstrapPayload };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red al cargar campañas.' };
  }
}

export async function fetchTeamModulesApi(
  storeSlug: string
): Promise<{ success: boolean; teamModules?: TeamModulesConfig; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/campaigns/team-modules?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'GET' }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo cargar Tu equipo.' };
    }
    return { success: true, teamModules: json.teamModules };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}

export async function updateTeamModulesApi(
  storeSlug: string,
  patch: Partial<TeamModulesConfig>
): Promise<{ success: boolean; teamModules?: TeamModulesConfig; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry('/api/campaigns/team-modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, ...patch }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo actualizar Tu equipo.' };
    }
    return { success: true, teamModules: json.teamModules };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de red' };
  }
}

export async function createCampaignTemplateApi(
  storeSlug: string,
  payload: Partial<CampaignTemplateDTO>
): Promise<{ success: boolean; template?: CampaignTemplateDTO; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry('/api/campaigns/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, ...payload }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo crear la plantilla.' };
    }
    return { success: true, template: json.template };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al crear la plantilla.' };
  }
}

export async function updateCampaignTemplateApi(
  storeSlug: string,
  templateId: string,
  payload: Partial<CampaignTemplateDTO>
): Promise<{ success: boolean; template?: CampaignTemplateDTO; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(`/api/campaigns/templates/${encodeURIComponent(templateId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, ...payload }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo guardar el borrador.' };
    }
    return { success: true, template: json.template };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar plantilla.' };
  }
}

export async function deleteCampaignTemplateApi(
  storeSlug: string,
  templateId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/campaigns/templates/${encodeURIComponent(templateId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE' }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo eliminar la plantilla.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar la plantilla.' };
  }
}

export async function submitTemplateToMetaApi(
  storeSlug: string,
  templateId: string
): Promise<{
  success: boolean;
  metaSubmitted?: boolean;
  hasMetaCredentials?: boolean;
  message?: string;
  template?: CampaignTemplateDTO;
  error?: string;
}> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/campaigns/templates/${encodeURIComponent(templateId)}/submit-meta`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug }),
      }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo enviar a revisión de Meta.' };
    }
    return {
      success: true,
      metaSubmitted: Boolean(json.metaSubmitted),
      hasMetaCredentials: Boolean(json.hasMetaCredentials),
      message: json.message,
      template: json.template,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error enviando a Meta.' };
  }
}

export async function syncTemplatesWithMetaApi(
  storeSlug: string
): Promise<{
  success: boolean;
  synced?: number;
  hasMetaCredentials?: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const resp = await fetchWithAuthRetry('/api/campaigns/templates/sync-meta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo sincronizar con Meta.' };
    }
    return {
      success: true,
      synced: Number(json.synced || 0),
      hasMetaCredentials: Boolean(json.hasMetaCredentials),
      message: json.message,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error de sincronización.' };
  }
}

export async function createCampaignApi(
  storeSlug: string,
  payload: Partial<CampaignDTO>
): Promise<{ success: boolean; campaign?: CampaignDTO; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry('/api/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, ...payload }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo crear la campaña.' };
    }
    return { success: true, campaign: json.campaign };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al crear la campaña.' };
  }
}

export async function updateCampaignApi(
  storeSlug: string,
  campaignId: string,
  payload: Partial<CampaignDTO>
): Promise<{ success: boolean; campaign?: CampaignDTO; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(`/api/campaigns/${encodeURIComponent(campaignId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, ...payload }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo actualizar la campaña.' };
    }
    return { success: true, campaign: json.campaign };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar campaña.' };
  }
}

export async function deleteCampaignApi(
  storeSlug: string,
  campaignId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/campaigns/${encodeURIComponent(campaignId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE' }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo eliminar la campaña.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar la campaña.' };
  }
}

export async function sendCampaignNowApi(
  storeSlug: string,
  campaignId: string
): Promise<{ success: boolean; campaign?: CampaignDTO; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/campaigns/${encodeURIComponent(campaignId)}/send`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeSlug }),
      }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo enviar la campaña.' };
    }
    return { success: true, campaign: json.campaign };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al enviar campaña.' };
  }
}

export async function addCampaignCustomColumnApi(
  storeSlug: string,
  tableScope: 'campaigns' | 'templates',
  label: string
): Promise<{ success: boolean; column?: CampaignCustomColumnDTO; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry('/api/campaigns/columns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeSlug, tableScope, label }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo agregar la columna.' };
    }
    return { success: true, column: json.column };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al agregar columna.' };
  }
}

export async function deleteCampaignCustomColumnApi(
  storeSlug: string,
  colId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const resp = await fetchWithAuthRetry(
      `/api/campaigns/columns/${encodeURIComponent(colId)}?storeSlug=${encodeURIComponent(storeSlug)}`,
      { method: 'DELETE' }
    );
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.success) {
      return { success: false, error: json?.error || 'No se pudo eliminar la columna.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar columna.' };
  }
}
