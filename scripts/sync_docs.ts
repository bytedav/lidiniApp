import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { moduleRegistry } from '../server/core';
import { registerAllPlatformModules } from '../server/modules';

const INVENTORY_START = '<!-- AUTO_GENERATED_INVENTORY_START -->';
const INVENTORY_END = '<!-- AUTO_GENERATED_INVENTORY_END -->';

function listSubdirs(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function listFilesRecursive(dirPath: string, baseDir = dirPath): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, baseDir));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return results.sort();
}

function parsePrismaSchema(schemaPath: string): { models: string[]; enums: string[] } {
  if (!fs.existsSync(schemaPath)) return { models: [], enums: [] };
  const raw = fs.readFileSync(schemaPath, 'utf8');
  const models: string[] = [];
  const enums: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*model\s+([A-Za-z0-9_]+)\s*\{/);
    if (m) models.push(m[1]);
    const e = line.match(/^\s*enum\s+([A-Za-z0-9_]+)\s*\{/);
    if (e) enums.push(e[1]);
  }
  return { models, enums };
}

function parseEnvExampleKeys(envExamplePath: string): string[] {
  if (!fs.existsSync(envExamplePath)) return [];
  const raw = fs.readFileSync(envExamplePath, 'utf8');
  const keys = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      keys.add(trimmed.slice(0, eqIdx).trim());
    }
  }
  return Array.from(keys).sort();
}

function detectHostDomains(hostConfigPath: string): string[] {
  if (!fs.existsSync(hostConfigPath)) return [];
  const raw = fs.readFileSync(hostConfigPath, 'utf8');
  const matches = raw.match(/https?:\/\/[a-z0-9.-]*lidini\.com/gi) || [];
  return Array.from(new Set(matches.map((m) => m.toLowerCase()))).sort();
}

function buildInventoryBlock(rootDir: string): string {
  registerAllPlatformModules();
  const registeredModules = moduleRegistry.listAllModules();
  const totalTools = registeredModules.reduce((acc, m) => acc + m.tools.length, 0);

  const serverModules = listSubdirs(path.join(rootDir, 'server', 'modules'));
  const views = listFilesRecursive(path.join(rootDir, 'src', 'views')).filter((f) =>
    /\.(tsx?|jsx?)$/.test(f)
  );
  const services = listFilesRecursive(path.join(rootDir, 'src', 'services')).filter((f) =>
    /\.(tsx?|jsx?)$/.test(f)
  );
  const docsFiles = listFilesRecursive(path.join(rootDir, 'docs')).filter((f) =>
    /\.md$/i.test(f)
  );
  const { models: prismaModels, enums: prismaEnums } = parsePrismaSchema(
    path.join(rootDir, 'prisma', 'schema.prisma')
  );
  const envKeys = parseEnvExampleKeys(path.join(rootDir, '.env.example'));
  const hostDomains = detectHostDomains(path.join(rootDir, 'lib', 'hostConfig.ts'));

  const lines: string[] = [
    INVENTORY_START,
    '## Resumen del Estado Actual',
    '',
    `- **Módulos registrados (\`moduleRegistry\`):** ${registeredModules.length} (${totalTools} tools IA)`,
    `- **Carpetas en \`server/modules/\`:** ${serverModules.length}`,
    `- **Modelos Prisma:** ${prismaModels.length} | **Enums Prisma:** ${prismaEnums.length}`,
    `- **Vistas Frontend (\`src/views/\`):** ${views.length} | **Servicios Frontend (\`src/services/\`):** ${services.length}`,
    `- **Dominios activos en \`lib/hostConfig.ts\`:** ${hostDomains.length > 0 ? hostDomains.map((d) => `\`${d}\``).join(', ') : 'Solo raíz / preview'}`,
    `- **Variables en \`.env.example\`:** ${envKeys.length}`,
    `- **Documentos en \`docs/\`:** ${docsFiles.length}`,
    '',
    '## Módulos Backend (`server/modules/`)',
    '',
    serverModules.map((m) => `- \`server/modules/${m}/\``).join('\n'),
    '',
    `## Modelos y Enums Prisma (\`prisma/schema.prisma\`)`,
    '',
    `**Modelos (${prismaModels.length}):** ${prismaModels.map((m) => `\`${m}\``).join(', ')}`,
    '',
    `**Enums (${prismaEnums.length}):** ${prismaEnums.map((e) => `\`${e}\``).join(', ')}`,
    '',
    '## Vistas Frontend (`src/views/`)',
    '',
    views.map((v) => `- \`src/views/${v}\``).join('\n'),
    '',
    '## Servicios Frontend (`src/services/`)',
    '',
    services.map((s) => `- \`src/services/${s}\``).join('\n'),
    '',
    '## Variables de Entorno (`.env.example`)',
    '',
    envKeys.map((k) => `\`${k}\``).join(', '),
    '',
    '## Documentos en `docs/`',
    '',
    docsFiles.map((d) => `- \`docs/${d}\``).join('\n'),
    '',
    INVENTORY_END,
  ];

  return lines.join('\n');
}

function syncInventory(rootDir: string, isCheck: boolean): boolean {
  const inventoryPath = path.join(rootDir, 'docs', 'INVENTARIO_VIVO.md');
  const existing = fs.existsSync(inventoryPath)
    ? fs.readFileSync(inventoryPath, 'utf8')
    : `# Inventario Vivo del Repositorio — LIDINI\n\n${INVENTORY_START}\n${INVENTORY_END}\n`;

  const generatedBlock = buildInventoryBlock(rootDir);
  const startIdx = existing.indexOf(INVENTORY_START);
  const endIdx = existing.indexOf(INVENTORY_END);

  let nextContent: string;
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    nextContent =
      existing.slice(0, startIdx) +
      generatedBlock +
      existing.slice(endIdx + INVENTORY_END.length);
  } else {
    nextContent = existing.trimEnd() + '\n\n' + generatedBlock + '\n';
  }

  if (isCheck) {
    if (existing !== nextContent) {
      console.error('❌ docs/INVENTARIO_VIVO.md está desactualizado. Ejecuta: npm run docs:sync');
      return false;
    }
    console.log('✅ docs/INVENTARIO_VIVO.md está sincronizado.');
    return true;
  }

  fs.writeFileSync(inventoryPath, nextContent, 'utf8');
  console.log('✅ docs/INVENTARIO_VIVO.md actualizado.');
  return true;
}

function runPlatformMapScript(rootDir: string, isCheck: boolean): boolean {
  const tsxBin = path.join(rootDir, 'node_modules', '.bin', 'tsx');
  const cmd = fs.existsSync(tsxBin) ? tsxBin : 'npx';
  const args = fs.existsSync(tsxBin)
    ? ['scripts/generate_platform_map.ts', ...(isCheck ? ['--check'] : [])]
    : ['tsx', 'scripts/generate_platform_map.ts', ...(isCheck ? ['--check'] : [])];

  try {
    execFileSync(cmd, args, { cwd: rootDir, stdio: 'inherit' });
    return true;
  } catch {
    return false;
  }
}

function main() {
  const rootDir = process.cwd();
  const isCheck = process.argv.includes('--check');

  const mapOk = runPlatformMapScript(rootDir, isCheck);
  const invOk = syncInventory(rootDir, isCheck);

  if (!mapOk || !invOk) {
    process.exit(1);
  }
}

main();
