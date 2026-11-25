import dotenv from 'dotenv';
dotenv.config();

import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function splitPostgresStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let i = 0;
  let inSingleQuote = false;
  let dollarTag: string | null = null;

  while (i < sql.length) {
    if (!inSingleQuote && !dollarTag && sql[i] === '-' && sql[i + 1] === '-') {
      const nl = sql.indexOf('\n', i);
      if (nl === -1) break;
      i = nl + 1;
      continue;
    }

    if (!inSingleQuote && sql[i] === '$') {
      const match = sql.slice(i).match(/^\$[A-Za-z0-9_]*\$/);
      if (match) {
        const tag = match[0];
        if (!dollarTag) {
          dollarTag = tag;
        } else if (dollarTag === tag) {
          dollarTag = null;
        }
        current += tag;
        i += tag.length;
        continue;
      }
    }

    if (!dollarTag && sql[i] === "'") {
      current += "'";
      if (inSingleQuote && sql[i + 1] === "'") {
        current += "'";
        i += 2;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      i += 1;
      continue;
    }

    if (!inSingleQuote && !dollarTag && sql[i] === ';') {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
      i += 1;
      continue;
    }

    current += sql[i];
    i += 1;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

async function run() {
  const sqlPath = path.resolve(
    'prisma/migrations/20261125010000_perf_indexes_and_normalized_email/migration.sql'
  );
  const rawSql = fs.readFileSync(sqlPath, 'utf8');
  const statements = splitPostgresStatements(rawSql);

  console.log(`--- Applying Perf Indexes & Normalized Email Migration (${statements.length} statements) ---`);
  await prisma.$transaction(async (tx) => {
    for (let idx = 0; idx < statements.length; idx++) {
      const stmt = statements[idx];
      if (/^\s*SELECT\s+/i.test(stmt)) {
        await tx.$queryRawUnsafe(stmt);
      } else {
        await tx.$executeRawUnsafe(stmt);
      }
    }
  });
  console.log('✅ Perf indexes & normalized email migration applied successfully.');
}

run()
  .catch((err) => {
    console.error('❌ Failed to apply perf indexes migration:', err?.message || err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
