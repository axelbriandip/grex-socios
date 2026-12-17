#!/usr/bin/env node
/**
 * GREX Socios — Script de Bootstrap para crear/vincular el primer Administrador de un club.
 *
 * Uso recomendado:
 *   npm.cmd run seed:admin -- --email=admin@clubolimpo.org.ar --password=TuClaveSegura123 --name="Brian Presidente" --club=club-olimpo
 *
 * También acepta variables de entorno: ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, CLUB_SLUG.
 * Lee automáticamente NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY desde .env.local.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filename) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;

  const content = fs.readFileSync(fullPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function parseCliArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith("--")) continue;
    const eqIdx = token.indexOf("=");
    if (eqIdx === -1) {
      args[token.slice(2)] = "true";
    } else {
      args[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
    }
  }
  return args;
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const cli = parseCliArgs(process.argv.slice(2));
  const clubSlug = (cli.club || process.env.CLUB_SLUG || "club-olimpo")
    .trim()
    .toLowerCase();
  const email = (cli.email || process.env.ADMIN_EMAIL || "")
    .trim()
    .toLowerCase();
  const password = cli.password || process.env.ADMIN_PASSWORD || "";
  const fullName = (
    cli.name ||
    process.env.ADMIN_NAME ||
    "Administrador Principal"
  ).trim();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "Error: Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local."
    );
    process.exit(1);
  }

  if (!email || !email.includes("@")) {
    console.error(
      'Error: Debés indicar un email válido con --email="admin@tuclub.org.ar" (o env ADMIN_EMAIL).'
    );
    process.exit(1);
  }

  if (!password || password.length < 8) {
    console.error(
      'Error: Debés indicar una contraseña de al menos 8 caracteres con --password="..." (o env ADMIN_PASSWORD).'
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Buscar el club por slug
  const { data: club, error: clubError } = await supabase
    .from("clubs")
    .select("id, slug, name")
    .eq("slug", clubSlug)
    .maybeSingle();

  if (clubError || !club) {
    console.error(
      `Error: No encontramos el club con slug "${clubSlug}". Ejecutá primero supabase/seed.sql en tu proyecto Supabase.`
    );
    process.exit(1);
  }

  // 2. Crear o localizar usuario en Supabase Auth
  let authUserId = null;
  const { data: created, error: createError } =
    await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

  if (created?.user) {
    authUserId = created.user.id;
    console.log(`Usuario creado en Supabase Auth: ${email}`);
  } else if (
    createError &&
    /already been registered|already exists/i.test(createError.message)
  ) {
    const { data: listData, error: listError } =
      await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (listError) {
      console.error("Error listando usuarios de Auth:", listError.message);
      process.exit(1);
    }

    const existing = listData.users.find(
      (u) => u.email?.toLowerCase() === email
    );
    if (!existing) {
      console.error("No se pudo localizar el usuario existente en Auth.");
      process.exit(1);
    }

    const { error: updatePwdErr } = await supabase.auth.admin.updateUserById(
      existing.id,
      {
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      }
    );

    if (updatePwdErr) {
      console.error(
        "Error actualizando contraseña en Auth:",
        updatePwdErr.message
      );
      process.exit(1);
    }

    authUserId = existing.id;
    console.log(
      `Usuario existente en Supabase Auth actualizado y vinculado: ${email}`
    );
  } else {
    console.error(
      "Error creando usuario en Supabase Auth:",
      createError?.message
    );
    process.exit(1);
  }

  // 3. Vincular como Administrador activo en public.users_club
  const { error: upsertError } = await supabase.from("users_club").upsert(
    {
      club_id: club.id,
      auth_user_id: authUserId,
      full_name: fullName,
      email,
      role: "admin",
      assigned_category_ids: [],
      is_active: true,
    },
    { onConflict: "club_id,auth_user_id" }
  );

  if (upsertError) {
    console.error("Error vinculando en users_club:", upsertError.message);
    process.exit(1);
  }

  console.log("");
  console.log("Listo! Administrador vinculado correctamente:");
  console.log(`  Club:  ${club.name} (${club.slug})`);
  console.log(`  Email: ${email}`);
  console.log(`  Rol:   admin (activo)`);
  console.log("  Ingresá en: http://localhost:3000/login");
}

main().catch((err) => {
  console.error("Error inesperado:", err);
  process.exit(1);
});
