import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

/**
 * Script de Administración Segura: Invitar / Enviar enlace de acceso a usuarios legados
 * Ejecución: npx tsx scripts/invite_legacy_users.ts
 * Requiere: SUPABASE_SERVICE_ROLE_KEY y VITE_SUPABASE_URL en variables de entorno.
 */

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
  console.error('❌ Error: Se requieren VITE_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.');
  console.error('Uso: SUPABASE_SERVICE_ROLE_KEY="tu_clave_secreta" npx tsx scripts/invite_legacy_users.ts');
  process.exit(1);
}

const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  console.log('🔍 Consultando usuarios en public.users sin cuenta en auth.users...');

  // 1. Obtener usuarios en public.users
  const { data: publicUsers, error: pubErr } = await supabaseAdmin
    .from('users')
    .select('id, email, role');

  if (pubErr || !publicUsers) {
    console.error('Error al leer public.users:', pubErr?.message);
    return;
  }

  // 2. Obtener usuarios en auth.users
  const { data: authUsersData, error: authErr } = await supabaseAdmin.auth.admin.listUsers();
  if (authErr) {
    console.error('Error al consultar auth.users:', authErr.message);
    return;
  }

  const existingAuthEmails = new Set(
    authUsersData.users.map((u) => u.email?.toLowerCase()).filter(Boolean)
  );

  const missingUsers = publicUsers.filter(
    (pu) => !existingAuthEmails.has(pu.email?.toLowerCase())
  );

  console.log(`📋 Total en public.users: ${publicUsers.length}`);
  console.log(`👥 Total en auth.users: ${authUsersData.users.length}`);
  console.log(`⚠️ Usuarios que necesitan enlace de invitación/recuperación: ${missingUsers.length}`);

  if (missingUsers.length === 0) {
    console.log('✅ Todos los usuarios de public.users ya cuentan con usuario en auth.users.');
    return;
  }

  for (const user of missingUsers) {
    const cleanEmail = user.email.toLowerCase().trim();
    console.log(`\n📨 Generando invitación segura para: ${cleanEmail} (ID: ${user.id})...`);

    // Crear cuenta con invitación de Supabase Auth
    const { data: inviteData, error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      cleanEmail,
      {
        data: { role: user.role || 'user' },
        redirectTo: `${process.env.APP_URL || 'http://localhost:3000'}/auth/invite`,
      }
    );

    if (inviteErr) {
      console.warn(`  ⚠️ Error al invitar usuario ${cleanEmail}: ${inviteErr.message}`);
      // Alternativa: generar enlace de recuperación
      const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
        type: 'recovery',
        email: cleanEmail,
      });

      if (!linkErr && linkData?.properties?.action_link) {
        console.log(`  🔗 Enlace de acceso manual generado: ${linkData.properties.action_link}`);
      }
    } else {
      console.log(`  ✅ Invitación enviada exitosamente a ${cleanEmail} (Auth ID: ${inviteData.user?.id})`);
    }
  }

  console.log('\n🎉 Proceso completado.');
}

main().catch(console.error);
