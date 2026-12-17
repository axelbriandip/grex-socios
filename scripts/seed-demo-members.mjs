#!/usr/bin/env node
/**
 * GREX Socios — Seed idempotente de 30 socios demo realistas para `club-olimpo`.
 *
 * Uso:
 *   $env:NODE_OPTIONS="--use-system-ca"
 *   npm.cmd run seed:demo
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";

const CLUB_SLUG = "club-olimpo";
const DEMO_PASSWORD = process.env.DEMO_MEMBER_PASSWORD || "Grex2026!";

const DEMO_MEMBERS = [
  // 14 VERDES (Al día — con apto vigente, DNI cargado y cuota del mes pagada en efectivo/transferencia/MP)
  { dni: "45000001", first_name: "Mateo", last_name: "Fernández", email: "mateo.fernandez@demo.grex.ar", phone: "2964510001", birth: "2008-03-14", bucket: "green", method: "cash" },
  { dni: "45000002", first_name: "Valentina", last_name: "Gómez", email: "valentina.gomez@demo.grex.ar", phone: "2964510002", birth: "2007-07-22", bucket: "green", method: "transfer" },
  { dni: "45000003", first_name: "Bautista", last_name: "Rodríguez", email: "bautista.rodriguez@demo.grex.ar", phone: "2964510003", birth: "2010-11-05", bucket: "green", method: "mercadopago" },
  { dni: "45000004", first_name: "Sofía", last_name: "López", email: "sofia.lopez@demo.grex.ar", phone: "2964510004", birth: "2005-01-19", bucket: "green", method: "cash" },
  { dni: "45000005", first_name: "Thiago", last_name: "Martínez", email: "thiago.martinez@demo.grex.ar", phone: "2964510005", birth: "2011-05-30", bucket: "green", method: "transfer" },
  { dni: "45000006", first_name: "Camila", last_name: "Díaz", email: "camila.diaz@demo.grex.ar", phone: "2964510006", birth: "2004-09-12", bucket: "green", method: "mercadopago" },
  { dni: "45000007", first_name: "Santino", last_name: "Pérez", email: "santino.perez@demo.grex.ar", phone: "2964510007", birth: "2012-02-28", bucket: "green", method: "cash" },
  { dni: "45000008", first_name: "Martina", last_name: "Sánchez", email: "martina.sanchez@demo.grex.ar", phone: "2964510008", birth: "2006-08-17", bucket: "green", method: "transfer" },
  { dni: "45000009", first_name: "Benjamín", last_name: "Romero", email: "benjamin.romero@demo.grex.ar", phone: "2964510009", birth: "2009-12-03", bucket: "green", method: "mercadopago" },
  { dni: "45000010", first_name: "Lucía", last_name: "Álvarez", email: "lucia.alvarez@demo.grex.ar", phone: "2964510010", birth: "2003-04-25", bucket: "green", method: "cash" },
  { dni: "45000011", first_name: "Joaquín", last_name: "Torres", email: "joaquin.torres@demo.grex.ar", phone: "2964510011", birth: "2013-06-10", bucket: "green", method: "transfer" },
  { dni: "45000012", first_name: "Julieta", last_name: "Ruiz", email: "julieta.ruiz@demo.grex.ar", phone: "2964510012", birth: "2002-10-08", bucket: "green", method: "mercadopago" },
  { dni: "45000013", first_name: "Lucas", last_name: "Ramírez", email: null, phone: "2964510013", birth: "2011-09-16", bucket: "green", method: "cash" }, // Sin email (CB-06 / A-07)
  { dni: "45000014", first_name: "Mía", last_name: "Flores", email: "mia.flores@demo.grex.ar", phone: "2964510014", birth: "2007-03-29", bucket: "green", method: "transfer" },

  // 8 AMARILLOS (Atención — apto médico por vencer en 10-15 días o falta DNI)
  { dni: "45000015", first_name: "Tomás", last_name: "Benítez", email: "tomas.benitez@demo.grex.ar", phone: "2964510015", birth: "2008-11-11", bucket: "yellow_expiring" },
  { dni: "45000016", first_name: "Emma", last_name: "Acosta", email: "emma.acosta@demo.grex.ar", phone: "2964510016", birth: "2009-05-04", bucket: "yellow_expiring" },
  { dni: "45000017", first_name: "Lautaro", last_name: "Medina", email: "lautaro.medina@demo.grex.ar", phone: "2964510017", birth: "2010-08-21", bucket: "yellow_expiring" },
  { dni: "45000018", first_name: "Catalina", last_name: "Herrera", email: null, phone: "2964510018", birth: "2006-12-15", bucket: "yellow_expiring" }, // Sin email
  { dni: "45000019", first_name: "Bruno", last_name: "Aguirre", email: "bruno.aguirre@demo.grex.ar", phone: "2964510019", birth: "2005-02-09", bucket: "yellow_missing_dni" },
  { dni: "45000020", first_name: "Victoria", last_name: "Giménez", email: "victoria.gimenez@demo.grex.ar", phone: "2964510020", birth: "2012-07-07", bucket: "yellow_missing_dni" },
  { dni: "45000021", first_name: "Gael", last_name: "Gutiérrez", email: "gael.gutierrez@demo.grex.ar", phone: "2964510021", birth: "2013-01-27", bucket: "yellow_missing_dni" },
  { dni: "45000022", first_name: "Renata", last_name: "Pereyra", email: "renata.pereyra@demo.grex.ar", phone: "2964510022", birth: "2004-06-18", bucket: "yellow_missing_dni" },

  // 8 ROJOS (Inhabilitados — 2 cuotas vencidas para probar candado cronológico + apto vencido / suspendido)
  { dni: "45000023", first_name: "Nicolás", last_name: "Castro", email: "nicolas.castro@demo.grex.ar", phone: "2964510023", birth: "2007-04-13", bucket: "red_moroso", withOneTime: true },
  { dni: "45000024", first_name: "Abril", last_name: "Molina", email: "abril.molina@demo.grex.ar", phone: "2964510024", birth: "2009-10-02", bucket: "red_moroso", withOneTime: true },
  { dni: "45000025", first_name: "Franco", last_name: "Silva", email: "franco.silva@demo.grex.ar", phone: "2964510025", birth: "2003-08-30", bucket: "red_moroso" },
  { dni: "45000026", first_name: "Delfina", last_name: "Rojas", email: null, phone: "2964510026", birth: "2011-03-20", bucket: "red_moroso" }, // Sin email
  { dni: "45000027", first_name: "Ignacio", last_name: "Ortiz", email: "ignacio.ortiz@demo.grex.ar", phone: "2964510027", birth: "2006-05-12", bucket: "red_moroso_expired_med" },
  { dni: "45000028", first_name: "Lola", last_name: "Núñez", email: "lola.nunez@demo.grex.ar", phone: "2964510028", birth: "2008-09-25", bucket: "red_moroso_expired_med" },
  { dni: "45000029", first_name: "Agustín", last_name: "Morales", email: "agustin.morales@demo.grex.ar", phone: "2964510029", birth: "2001-12-01", bucket: "red_suspended" },
  { dni: "45000030", first_name: "Clara", last_name: "Vega", email: null, phone: "2964510030", birth: "2010-06-14", bucket: "red_suspended" }, // Sin email
];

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

function isoDateOffset(daysOffset) {
  const d = new Date(Date.now() + daysOffset * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function monthPeriod(monthsAgo) {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1));
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const issueDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const dueDate = `${year}-${String(month).padStart(2, "0")}-10`;
  const monthNames = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];
  return {
    year,
    month,
    issueDate,
    dueDate,
    label: `${monthNames[month - 1]} ${year}`,
  };
}

async function main() {
  loadEnvFile(".env.local");
  loadEnvFile(".env");

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Error: Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local.");
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Obtener club, categorías y conceptos de cuota
  const { data: club, error: clubErr } = await supabase
    .from("clubs")
    .select("id, slug, name")
    .eq("slug", CLUB_SLUG)
    .maybeSingle();

  if (clubErr || !club) {
    console.error(`Error: No encontramos el club "${CLUB_SLUG}". Ejecutá primero supabase/seed.sql.`);
    process.exit(1);
  }

  const [{ data: categories }, { data: feeConcepts }, { data: existingMembers }] =
    await Promise.all([
      supabase
        .from("categories")
        .select("id, discipline_id, name")
        .eq("club_id", club.id)
        .eq("is_active", true),
      supabase
        .from("fee_concepts")
        .select("id, name, base_amount, periodicity")
        .eq("club_id", club.id)
        .eq("is_active", true),
      supabase.from("members").select("dni").eq("club_id", club.id),
    ]);

  const existingDnis = new Set((existingMembers ?? []).map((m) => m.dni));
  const cats = categories ?? [];
  const monthlyConcepts = (feeConcepts ?? []).filter(
    (fc) => fc.periodicity === "monthly"
  );
  const primaryConcept =
    monthlyConcepts[0] ??
    (feeConcepts ?? [])[0] ?? {
      id: null,
      name: "Cuota Social",
      base_amount: 10000,
    };

  const curPeriod = monthPeriod(0);
  const prev1Period = monthPeriod(1);
  const prev2Period = monthPeriod(2);
  const prev3Period = monthPeriod(3);

  let createdCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < DEMO_MEMBERS.length; i++) {
    const spec = DEMO_MEMBERS[i];

    if (existingDnis.has(spec.dni)) {
      skippedCount += 1;
      continue;
    }

    // Crear / localizar usuario Auth técnico (CB-07)
    const technicalEmail = `${spec.dni}@${club.slug}.member.grex.local`;
    let authUserId = null;

    const { data: createdAuth, error: authErr } =
      await supabase.auth.admin.createUser({
        email: technicalEmail,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: {
          club_id: club.id,
          dni: spec.dni,
          full_name: `${spec.first_name} ${spec.last_name}`,
        },
      });

    if (createdAuth?.user) {
      authUserId = createdAuth.user.id;
    } else if (
      authErr &&
      /already been registered|already exists/i.test(authErr.message)
    ) {
      const { data: list } = await supabase.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      const existingAuth = list?.users?.find(
        (u) => u.email?.toLowerCase() === technicalEmail.toLowerCase()
      );
      if (existingAuth) {
        await supabase.auth.admin.updateUserById(existingAuth.id, {
          password: DEMO_PASSWORD,
        });
        authUserId = existingAuth.id;
      }
    }

    // Determinar estados iniciales coherentes con club_settings por defecto
    let financialStatus = "up_to_date";
    let semaphoreStatus = "green";
    let semaphoreReasons = [];

    if (spec.bucket === "yellow_expiring") {
      semaphoreStatus = "yellow";
      semaphoreReasons = ["Apto Médico por vencer"];
    } else if (spec.bucket === "yellow_missing_dni") {
      semaphoreStatus = "yellow";
      semaphoreReasons = ["Falta Foto DNI (Frente y Dorso)"];
    } else if (spec.bucket === "red_moroso") {
      financialStatus = "moroso";
      semaphoreStatus = "red";
      semaphoreReasons = ["2 cuotas vencidas"];
    } else if (spec.bucket === "red_moroso_expired_med") {
      financialStatus = "moroso";
      semaphoreStatus = "red";
      semaphoreReasons = ["2 cuotas vencidas", "Apto Médico vencido"];
    } else if (spec.bucket === "red_suspended") {
      financialStatus = "suspended";
      semaphoreStatus = "red";
      semaphoreReasons = [
        "Socio suspendido por mora prolongada",
        "2 cuotas vencidas",
        "Apto Médico vencido",
      ];
    }

    const { data: insertedMember, error: memberErr } = await supabase
      .from("members")
      .insert({
        club_id: club.id,
        dni: spec.dni,
        first_name: spec.first_name,
        last_name: spec.last_name,
        birth_date: spec.birth,
        nationality: "Argentina",
        email: spec.email,
        phone_whatsapp: spec.phone,
        auth_user_id: authUserId,
        must_change_password: true,
        status: "active",
        financial_status: financialStatus,
        semaphore_status: semaphoreStatus,
        semaphore_reasons: semaphoreReasons,
      })
      .select("id")
      .single();

    if (memberErr || !insertedMember) {
      console.error(`Error insertando socio DNI ${spec.dni}:`, memberErr?.message);
      continue;
    }

    const memberId = insertedMember.id;

    // Asignar 1 o 2 categorías variadas
    if (cats.length > 0) {
      const catA = cats[i % cats.length];
      const catLinks = [{ club_id: club.id, member_id: memberId, category_id: catA.id }];
      if (i % 4 === 0 && cats.length > 1) {
        const catB = cats[(i + 1) % cats.length];
        if (catB.id !== catA.id) {
          catLinks.push({ club_id: club.id, member_id: memberId, category_id: catB.id });
        }
      }
      await supabase.from("member_categories").insert(catLinks);
    }

    // Asignar cuotas recurrentes
    if (monthlyConcepts.length > 0) {
      const feesToAssign = [monthlyConcepts[0]];
      if (i % 2 === 0 && monthlyConcepts.length > 1) {
        feesToAssign.push(monthlyConcepts[1]);
      }
      await supabase.from("member_fees").insert(
        feesToAssign.map((fc) => ({
          club_id: club.id,
          member_id: memberId,
          fee_concept_id: fc.id,
          is_active: true,
        }))
      );
    }

    // Documentación (Apto Médico y DNI)
    const docsToInsert = [];
    if (spec.bucket === "green" || spec.bucket === "red_moroso") {
      docsToInsert.push(
        {
          club_id: club.id,
          member_id: memberId,
          doc_type: "apto_medico",
          file_path: `${club.id}/${memberId}/demo_apto.pdf`,
          expires_at: isoDateOffset(180),
          status: "valid",
        },
        {
          club_id: club.id,
          member_id: memberId,
          doc_type: "dni",
          file_path: `${club.id}/${memberId}/demo_dni.jpg`,
          expires_at: null,
          status: "valid",
        }
      );
    } else if (spec.bucket === "yellow_expiring") {
      docsToInsert.push(
        {
          club_id: club.id,
          member_id: memberId,
          doc_type: "apto_medico",
          file_path: `${club.id}/${memberId}/demo_apto.pdf`,
          expires_at: isoDateOffset(12),
          status: "expiring_soon",
        },
        {
          club_id: club.id,
          member_id: memberId,
          doc_type: "dni",
          file_path: `${club.id}/${memberId}/demo_dni.jpg`,
          expires_at: null,
          status: "valid",
        }
      );
    } else if (spec.bucket === "yellow_missing_dni") {
      docsToInsert.push({
        club_id: club.id,
        member_id: memberId,
        doc_type: "apto_medico",
        file_path: `${club.id}/${memberId}/demo_apto.pdf`,
        expires_at: isoDateOffset(160),
        status: "valid",
      });
    } else {
      // red_moroso_expired_med o red_suspended
      docsToInsert.push(
        {
          club_id: club.id,
          member_id: memberId,
          doc_type: "apto_medico",
          file_path: `${club.id}/${memberId}/demo_apto.pdf`,
          expires_at: isoDateOffset(-25),
          status: "expired",
        },
        {
          club_id: club.id,
          member_id: memberId,
          doc_type: "dni",
          file_path: `${club.id}/${memberId}/demo_dni.jpg`,
          expires_at: null,
          status: "valid",
        }
      );
    }

    if (docsToInsert.length > 0) {
      await supabase.from("member_documents").insert(docsToInsert);
    }

    // Obligaciones y Recibos según escenario
    const amount = Number(primaryConcept.base_amount || 10000);

    if (spec.bucket === "green") {
      // Cuota del mes actual PAGADA + Recibo confirmado para nutrir Dashboard A-03
      const { data: paidOb } = await supabase
        .from("obligations")
        .insert({
          club_id: club.id,
          member_id: memberId,
          fee_concept_id: primaryConcept.id,
          concept_name: primaryConcept.name,
          kind: "recurrent",
          period_year: curPeriod.year,
          period_month: curPeriod.month,
          issue_date: curPeriod.issueDate,
          due_date: curPeriod.dueDate,
          base_amount: amount,
          surcharge_amount: 0,
          total_amount: amount,
          status: "paid",
        })
        .select("id")
        .single();

      if (paidOb) {
        const { data: receipt } = await supabase
          .from("receipts")
          .insert({
            club_id: club.id,
            member_id: memberId,
            payment_method: spec.method || "cash",
            payment_reference:
              spec.method === "transfer"
                ? `TRF-DEMO-${spec.dni.slice(-4)}`
                : spec.method === "mercadopago"
                  ? `MP-DEMO-${spec.dni.slice(-4)}`
                  : null,
            subtotal_amount: amount,
            online_surcharge_amount: 0,
            total_amount: amount,
            status: "confirmed",
          })
          .select("id")
          .single();

        if (receipt) {
          await supabase.from("receipt_items").insert({
            club_id: club.id,
            receipt_id: receipt.id,
            obligation_id: paidOb.id,
            concept_name: primaryConcept.name,
            period_label: curPeriod.label,
            amount,
          });
        }
      }
    } else if (
      spec.bucket === "yellow_expiring" ||
      spec.bucket === "yellow_missing_dni"
    ) {
      // Cuota pendiente no vencida (vence en +10 días)
      await supabase.from("obligations").insert({
        club_id: club.id,
        member_id: memberId,
        fee_concept_id: primaryConcept.id,
        concept_name: primaryConcept.name,
        kind: "recurrent",
        period_year: curPeriod.year,
        period_month: curPeriod.month,
        issue_date: isoDateOffset(-2),
        due_date: isoDateOffset(10),
        base_amount: amount,
        surcharge_amount: 0,
        total_amount: amount,
        status: "pending",
      });
    } else {
      // ROJOS: 2 cuotas recurrentes vencidas para probar candado cronológico
      const olderPeriod =
        spec.bucket === "red_suspended" ? prev3Period : prev2Period;
      const newerPeriod = prev1Period;

      const overdueRows = [
        {
          club_id: club.id,
          member_id: memberId,
          fee_concept_id: primaryConcept.id,
          concept_name: primaryConcept.name,
          kind: "recurrent",
          period_year: olderPeriod.year,
          period_month: olderPeriod.month,
          issue_date: olderPeriod.issueDate,
          due_date: olderPeriod.dueDate,
          base_amount: amount,
          surcharge_amount: 0,
          total_amount: amount,
          status: "overdue",
        },
        {
          club_id: club.id,
          member_id: memberId,
          fee_concept_id: primaryConcept.id,
          concept_name: primaryConcept.name,
          kind: "recurrent",
          period_year: newerPeriod.year,
          period_month: newerPeriod.month,
          issue_date: newerPeriod.issueDate,
          due_date: newerPeriod.dueDate,
          base_amount: amount,
          surcharge_amount: 0,
          total_amount: amount,
          status: "overdue",
        },
      ];

      if (spec.withOneTime) {
        overdueRows.push({
          club_id: club.id,
          member_id: memberId,
          fee_concept_id: null,
          concept_name: "Indumentaria Oficial 2026",
          kind: "one_time",
          period_year: curPeriod.year,
          period_month: curPeriod.month,
          issue_date: isoDateOffset(-5),
          due_date: isoDateOffset(12),
          base_amount: 25000,
          surcharge_amount: 0,
          total_amount: 25000,
          status: "pending",
        });
      }

      await supabase.from("obligations").insert(overdueRows);
    }

    createdCount += 1;
  }

  console.log("");
  console.log(
    `Seed demo completado en ${club.name}: ${createdCount} creados, ${skippedCount} omitidos (ya existían).`
  );
  console.log("");
  console.log("Credenciales sugeridas para probar el Portal del Socio:");
  console.table([
    {
      Nombre: "Mateo Fernández",
      DNI: "45000001",
      Contraseña: DEMO_PASSWORD,
      Estado: "Verde (Al día)",
      "URL de login": `/c/${club.slug}/login`,
    },
    {
      Nombre: "Tomás Benítez",
      DNI: "45000015",
      Contraseña: DEMO_PASSWORD,
      Estado: "Amarillo (Atención · Apto por vencer)",
      "URL de login": `/c/${club.slug}/login`,
    },
    {
      Nombre: "Nicolás Castro",
      DNI: "45000023",
      Contraseña: DEMO_PASSWORD,
      Estado: "Rojo (Inhabilitado · 2 cuotas vencidas + Pago único)",
      "URL de login": `/c/${club.slug}/login`,
    },
  ]);
}

main().catch((err) => {
  console.error("Error inesperado en seed-demo-members:", err);
  process.exit(1);
});
