import fs from 'fs';
import path from 'path';
import type { PrismaClient } from '@prisma/client';
import { moduleRegistry } from '../core';

export interface PlatformHelpSection {
  title: string;
  moduleKey: string | null;
  content: string;
}

export interface PlatformHelpSearchResult {
  query: string;
  matchedSections: PlatformHelpSection[];
  activeModulesForStore: Array<{
    key: string;
    name: string;
    description: string;
    tools: string[];
  }>;
  inactiveModulesForStore: Array<{
    key: string;
    name: string;
    reason: string;
  }>;
  answerSummary: string;
}

let cachedSections: { mtimeMs: number; sections: PlatformHelpSection[] } | null = null;

function parseMapaSections(markdown: string): PlatformHelpSection[] {
  const lines = markdown.split(/\r?\n/);
  const sections: PlatformHelpSection[] = [];
  let currentTitle = 'Resumen General de la Plataforma';
  let currentModuleKey: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join('\n').trim();
    if (content) {
      sections.push({
        title: currentTitle,
        moduleKey: currentModuleKey,
        content: content.slice(0, 1800),
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const modHeading = line.match(/^###\s+Módulo\s+\d+:\s*(.+)$/);
    const h2Heading = line.match(/^##\s+(.+)$/);
    if (modHeading) {
      flush();
      currentTitle = modHeading[1].trim();
      const keyMatch = currentTitle.match(/\(`([a-z0-9_]+)`\)/i);
      currentModuleKey = keyMatch ? keyMatch[1].toLowerCase() : null;
      continue;
    }
    if (h2Heading) {
      flush();
      currentTitle = h2Heading[1].trim();
      currentModuleKey = null;
      continue;
    }
    buffer.push(line);
  }
  flush();
  return sections;
}

export function loadPlatformMapSections(): PlatformHelpSection[] {
  const mapPath = path.resolve(process.cwd(), 'docs', 'PLATAFORMA_MAPA.md');
  try {
    const stat = fs.statSync(mapPath);
    if (cachedSections && cachedSections.mtimeMs === stat.mtimeMs) {
      return cachedSections.sections;
    }
    const raw = fs.readFileSync(mapPath, 'utf8');
    const sections = parseMapaSections(raw);
    cachedSections = { mtimeMs: stat.mtimeMs, sections };
    return sections;
  } catch {
    return [];
  }
}

function normalizeTokenText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Herramienta interna de ayuda de la plataforma (Fase 6):
 * responde dudas del dueño combinando docs/PLATAFORMA_MAPA.md con los módulos
 * activos/inactivos reales de su tienda en moduleRegistry.
 */
export async function searchPlatformHelp(params: {
  prisma: PrismaClient;
  storeId: string;
  query: string;
  moduleKey?: string;
}): Promise<PlatformHelpSearchResult> {
  const sections = loadPlatformMapSections();
  const storeModules = await moduleRegistry.listModulesForStore(params.prisma, params.storeId);

  const qNorm = normalizeTokenText(params.query);
  const targetKey = params.moduleKey ? normalizeTokenText(params.moduleKey) : '';
  const queryTokens = qNorm
    .replace(/[^\p{L}\p{N}\s_]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  const scored = sections
    .map((sec) => {
      const titleNorm = normalizeTokenText(sec.title);
      const bodyNorm = normalizeTokenText(sec.content);
      let score = 0;
      if (targetKey && sec.moduleKey === targetKey) score += 50;
      if (qNorm && titleNorm.includes(qNorm)) score += 30;
      for (const tok of queryTokens) {
        if (sec.moduleKey && sec.moduleKey.includes(tok)) score += 18;
        if (titleNorm.includes(tok)) score += 12;
        if (bodyNorm.includes(tok)) score += 4;
      }
      return { sec, score };
    })
    .filter((x) => x.score > 0 || (sections.length > 0 && queryTokens.length === 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.sec);

  const matchedModuleDescs = storeModules.activeModules.filter((m) => {
    if (targetKey && m.key === targetKey) return true;
    const hay = normalizeTokenText(`${m.key} ${m.name} ${m.description} ${m.toolNames.join(' ')}`);
    return queryTokens.some((t) => hay.includes(t));
  });

  const activeList = (
    matchedModuleDescs.length > 0 ? matchedModuleDescs : storeModules.activeModules.slice(0, 8)
  ).map((m) => ({
    key: m.key,
    name: m.name,
    description: m.description,
    tools: m.toolNames,
  }));

  const inactiveList = storeModules.inactiveModules.map((m) => ({
    key: m.key,
    name: m.name,
    reason: m.activationReason,
  }));

  const summaryParts: string[] = [];
  if (activeList.length > 0) {
    summaryParts.push(
      `Módulos activos relevantes: ${activeList.map((m) => `${m.name} (${m.key})`).join(', ')}.`
    );
  }
  if (scored.length > 0) {
    summaryParts.push(`Documentación encontrada: ${scored.map((s) => s.title).join(' | ')}.`);
  } else {
    summaryParts.push(
      `Plan actual de la tienda: ${storeModules.planSnapshot.planKey} (${storeModules.activeModules.length} módulos activos).`
    );
  }

  return {
    query: params.query,
    matchedSections: scored,
    activeModulesForStore: activeList,
    inactiveModulesForStore: inactiveList,
    answerSummary: summaryParts.join(' '),
  };
}
