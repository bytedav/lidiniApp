import fs from 'node:fs';
import path from 'node:path';
import { moduleRegistry } from '../server/core';
import { registerAllPlatformModules } from '../server/modules';

const START_MARKER = '<!-- AUTO_GENERATED_MODULE_MAP_START -->';
const END_MARKER = '<!-- AUTO_GENERATED_MODULE_MAP_END -->';

function buildGeneratedSection(): string {
  registerAllPlatformModules();
  const modules = moduleRegistry.listAllModules();
  const totalTools = modules.reduce((acc, m) => acc + m.tools.length, 0);
  const mutatingTools = modules.reduce(
    (acc, m) => acc + m.tools.filter((t) => Boolean(t.isMutating)).length,
    0
  );
  const confirmTools = modules.reduce(
    (acc, m) => acc + m.tools.filter((t) => Boolean(t.requiresConfirmation)).length,
    0
  );
  const zodTools = modules.reduce(
    (acc, m) => acc + m.tools.filter((t) => Boolean(t.inputSchema)).length,
    0
  );

  const lines: string[] = [
    START_MARKER,
    `## 5. Registro Vivo Generado desde \`moduleRegistry\``,
    '',
    `> Generado automáticamente por \`scripts/generate_platform_map.ts\` (**${modules.length} módulos**, **${totalTools} tools**, **${zodTools}/${totalTools} con schema Zod**, **${mutatingTools} mutantes**, **${confirmTools} con confirmación obligatoria**). No editar manualmente entre los marcadores.`,
    '',
    '| # | Key | Nombre | Versión | Plan | Feature Flag | Tools | Emite Eventos | Suscrito a Eventos |',
    '|---|---|---|---|---|---|---|---|---|',
  ];

  modules.forEach((mod, idx) => {
    const planText = mod.requiresPlan
      ? Array.isArray(mod.requiresPlan)
        ? mod.requiresPlan.join(', ')
        : mod.requiresPlan
      : 'Todos (`gratuito`+)';
    const flagText = mod.featureFlagKey ? `\`${mod.featureFlagKey}\`` : '—';
    const toolsText =
      mod.tools.length > 0
        ? mod.tools
            .map(
              (t) =>
                `\`${t.name}\`${t.requiresConfirmation ? ' *(confirm)*' : t.isMutating ? ' *(mut)*' : ''}`
            )
            .join('<br/>')
        : '—';
    const emitsText =
      mod.emits.length > 0 ? mod.emits.map((e) => `\`${e}\``).join('<br/>') : '—';
    const subs = Object.keys(mod.subscribesTo || {});
    const subsText = subs.length > 0 ? subs.map((s) => `\`${s}\``).join('<br/>') : '—';

    lines.push(
      `| ${idx + 1} | \`${mod.key}\` | ${mod.name} | \`${mod.version}\` | ${planText} | ${flagText} | ${toolsText} | ${emitsText} | ${subsText} |`
    );
  });

  lines.push('');
  lines.push(END_MARKER);
  return lines.join('\n');
}

function main() {
  const isCheck = process.argv.includes('--check');
  const mapPath = path.resolve(process.cwd(), 'docs', 'PLATAFORMA_MAPA.md');
  const existing = fs.readFileSync(mapPath, 'utf8');
  const generatedBlock = buildGeneratedSection();

  const startIdx = existing.indexOf(START_MARKER);
  const endIdx = existing.indexOf(END_MARKER);

  let nextContent: string;
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    nextContent =
      existing.slice(0, startIdx) +
      generatedBlock +
      existing.slice(endIdx + END_MARKER.length);
  } else {
    nextContent = existing.trimEnd() + '\n\n---\n\n' + generatedBlock + '\n';
  }

  if (isCheck) {
    if (existing !== nextContent) {
      console.error('❌ docs/PLATAFORMA_MAPA.md está desactualizado respecto a moduleRegistry. Ejecuta: npm run docs:map');
      process.exit(1);
    }
    console.log('✅ docs/PLATAFORMA_MAPA.md está 100% sincronizado con moduleRegistry.');
    return;
  }

  fs.writeFileSync(mapPath, nextContent, 'utf8');
  console.log('✅ docs/PLATAFORMA_MAPA.md actualizado desde moduleRegistry.');
}

main();
