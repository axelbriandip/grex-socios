"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { requireClubUser } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/client";
import {
  computeDocumentStatus,
  getArgentinaDateString,
  recalculateMemberSemaphore,
} from "@/lib/members/semaphore";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { buildMemberAuthEmail } from "@/types/database";

export interface RawImportRow {
  rowNumber: number;
  apellido: string;
  nombre: string;
  dni: string;
  email: string;
  telefono_whatsapp: string;
  fecha_nacimiento: string;
  disciplina: string;
  categoria: string;
  concepto_cuota: string;
  vencimiento_apto_medico: string;
  deuda_inicial: string;
  tutor_nombre: string;
  tutor_telefono: string;
  tutor_email: string;
}

export interface ValidatedImportRow {
  rowNumber: number;
  status: "valid" | "warning" | "error";
  errors: string[];
  warnings: string[];
  normalized: {
    last_name: string;
    first_name: string;
    dni: string;
    email: string | null;
    phone_whatsapp: string | null;
    birth_date: string | null;
    medical_expires_at: string | null;
    initial_debt: number;
    guardian_name: string | null;
    guardian_phone: string | null;
    guardian_email: string | null;
    matched_category_ids: string[];
    matched_fee_concept_ids: string[];
    matched_labels: string[];
  };
  raw: RawImportRow;
}

export interface ImportCredentialRow {
  apellido: string;
  nombre: string;
  dni: string;
  temporaryPassword: string;
  portalLoginUrl: string;
}

function normalizeMatchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function parseFlexibleDate(raw: string): {
  iso: string | null;
  invalid: boolean;
} {
  const s = raw.trim();
  if (!s) return { iso: null, invalid: false };

  // Formato YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const dt = Date.parse(`${s}T00:00:00Z`);
    return Number.isNaN(dt) ? { iso: null, invalid: true } : { iso: s, invalid: false };
  }

  // Formato DD/MM/AAAA o DD-MM-AAAA
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 1900 && year <= 2100) {
      const candidate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const check = new Date(`${candidate}T00:00:00Z`);
      if (
        check.getUTCFullYear() === year &&
        check.getUTCMonth() + 1 === month &&
        check.getUTCDate() === day
      ) {
        return { iso: candidate, invalid: false };
      }
    }
    return { iso: null, invalid: true };
  }

  return { iso: null, invalid: true };
}

function parseNumericAmount(raw: string): {
  value: number;
  invalid: boolean;
} {
  const s = raw.trim();
  if (!s) return { value: 0, invalid: false };

  // Limpiar símbolo $, espacios y normalizar separador decimal
  const cleaned = s.replace(/[$\s]/g, "").replace(/\./g, "").replace(",", ".");
  const num = Number(cleaned);
  if (Number.isNaN(num) || num < 0) {
    return { value: 0, invalid: true };
  }
  return { value: Math.round(num * 100) / 100, invalid: false };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(8);
  let out = "Gx";
  for (let i = 0; i < bytes.length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function getYesterdayArIso(): string {
  const yesterday = new Date(Date.now() - 86_400_000);
  return getArgentinaDateString(yesterday);
}

/**
 * Paso 2 del Importador: valida todas las filas contra los datos del club actual.
 */
export async function validateImportRowsAction(rawRows: RawImportRow[]): Promise<{
  ok: boolean;
  message?: string;
  rows: ValidatedImportRow[];
  summary: { validCount: number; warningCount: number; errorCount: number };
}> {
  const { club } = await requireClubUser(["admin", "secretary"]);

  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return {
      ok: false,
      message: "El archivo no contiene filas para validar.",
      rows: [],
      summary: { validCount: 0, warningCount: 0, errorCount: 0 },
    };
  }

  if (rawRows.length > 1000) {
    return {
      ok: false,
      message: "El límite por lote de importación es de 1.000 filas.",
      rows: [],
      summary: { validCount: 0, warningCount: 0, errorCount: 0 },
    };
  }

  const admin = createAdminSupabaseClient();
  const [
    { data: existingMembers },
    { data: disciplines },
    { data: categories },
    { data: feeConcepts },
  ] = await Promise.all([
    admin.from("members").select("dni").eq("club_id", club.id),
    admin
      .from("disciplines")
      .select("id, name")
      .eq("club_id", club.id)
      .eq("is_active", true),
    admin
      .from("categories")
      .select("id, discipline_id, name")
      .eq("club_id", club.id)
      .eq("is_active", true),
    admin
      .from("fee_concepts")
      .select("id, name, periodicity")
      .eq("club_id", club.id)
      .eq("is_active", true),
  ]);

  const existingDnis = new Set((existingMembers ?? []).map((m) => m.dni));
  const discByNorm = new Map(
    (disciplines ?? []).map((d) => [normalizeMatchText(d.name), d])
  );
  const discById = new Map((disciplines ?? []).map((d) => [d.id, d.name]));
  const catsList = categories ?? [];
  const conceptByNorm = new Map(
    (feeConcepts ?? [])
      .filter((fc) => fc.periodicity !== "one_time")
      .map((fc) => [normalizeMatchText(fc.name), fc])
  );

  // Detectar DNIs duplicados dentro del mismo archivo
  const dniFirstRow = new Map<string, number>();
  const duplicatedInFile = new Map<string, number[]>();
  for (const row of rawRows) {
    const cleanDni = row.dni.replace(/\D/g, "");
    if (!cleanDni) continue;
    const prev = dniFirstRow.get(cleanDni);
    if (prev !== undefined) {
      const list = duplicatedInFile.get(cleanDni) ?? [prev];
      list.push(row.rowNumber);
      duplicatedInFile.set(cleanDni, list);
    } else {
      dniFirstRow.set(cleanDni, row.rowNumber);
    }
  }

  const validated: ValidatedImportRow[] = [];
  let validCount = 0;
  let warningCount = 0;
  let errorCount = 0;

  for (const row of rawRows) {
    const errors: string[] = [];
    const warnings: string[] = [];

    const lastName = row.apellido.trim();
    const firstName = row.nombre.trim();
    const cleanDni = row.dni.replace(/\D/g, "");
    const rawEmail = row.email.trim().toLowerCase();
    const rawGuardianEmail = row.tutor_email.trim().toLowerCase();
    const cleanPhone = row.telefono_whatsapp.replace(/\D/g, "") || null;
    const cleanGuardianPhone = row.tutor_telefono.replace(/\D/g, "") || null;

    if (!lastName) errors.push("Falta apellido.");
    if (!firstName) errors.push("Falta nombre.");
    if (!cleanDni || cleanDni.length < 6 || cleanDni.length > 12) {
      errors.push("DNI obligatorio (6 a 12 dígitos sin puntos).");
    } else {
      const dupRows = duplicatedInFile.get(cleanDni);
      if (dupRows) {
        errors.push(
          `El DNI ${cleanDni} está repetido en las filas ${dupRows.join(", ")}. Unificá ambas filas en una sola persona.`
        );
      } else if (existingDnis.has(cleanDni)) {
        errors.push(`El DNI ${cleanDni} ya existe en el padrón del club.`);
      }
    }

    if (rawEmail && !isValidEmail(rawEmail)) {
      errors.push(`Formato de email inválido (${rawEmail}).`);
    }
    if (rawGuardianEmail && !isValidEmail(rawGuardianEmail)) {
      errors.push(`Formato de email de tutor inválido (${rawGuardianEmail}).`);
    }

    if (!rawEmail && !rawGuardianEmail) {
      warnings.push("Sin email cargado (no recibirá clave por correo — CB-06).");
    }
    if (!cleanPhone) {
      warnings.push("Sin teléfono WhatsApp.");
    }

    const birthParsed = parseFlexibleDate(row.fecha_nacimiento);
    if (birthParsed.invalid) {
      errors.push(
        `Fecha de nacimiento inválida ("${row.fecha_nacimiento}"). Usá DD/MM/AAAA.`
      );
    }

    const medParsed = parseFlexibleDate(row.vencimiento_apto_medico);
    if (medParsed.invalid) {
      errors.push(
        `Fecha de vencimiento de apto médico inválida ("${row.vencimiento_apto_medico}"). Usá DD/MM/AAAA.`
      );
    } else if (medParsed.iso && medParsed.iso < getArgentinaDateString()) {
      warnings.push("Apto médico ya vencido en origen (se cargará como Vencido).");
    }

    const debtParsed = parseNumericAmount(row.deuda_inicial);
    if (debtParsed.invalid) {
      errors.push(
        `Deuda inicial inválida ("${row.deuda_inicial}"). Ingresá un número >= 0.`
      );
    }

    // Matching de disciplina(s) y categoría(s)
    const matchedCatIds: string[] = [];
    const matchedLabels: string[] = [];
    const discNames = row.disciplina
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const catNames = row.categoria
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (catNames.length > 0) {
      const matchedDiscIds = new Set<string>();
      for (const dn of discNames) {
        const found = discByNorm.get(normalizeMatchText(dn));
        if (found) matchedDiscIds.add(found.id);
        else warnings.push(`Disciplina no encontrada: "${dn}".`);
      }

      for (const cn of catNames) {
        const normCn = normalizeMatchText(cn);
        const foundCat =
          catsList.find(
            (c) =>
              normalizeMatchText(c.name) === normCn &&
              (matchedDiscIds.size === 0 || matchedDiscIds.has(c.discipline_id))
          ) ?? catsList.find((c) => normalizeMatchText(c.name) === normCn);

        if (foundCat) {
          if (!matchedCatIds.includes(foundCat.id)) {
            matchedCatIds.push(foundCat.id);
            const dLabel = discById.get(foundCat.discipline_id);
            matchedLabels.push(
              dLabel ? `${dLabel} · ${foundCat.name}` : foundCat.name
            );
          }
        } else {
          warnings.push(`Categoría no encontrada: "${cn}".`);
        }
      }
    } else if (discNames.length > 0) {
      for (const dn of discNames) {
        if (!discByNorm.has(normalizeMatchText(dn))) {
          warnings.push(`Disciplina no encontrada: "${dn}".`);
        }
      }
    }

    // Matching de concepto(s) de cuota recurrente
    const matchedFeeIds: string[] = [];
    const feeNames = row.concepto_cuota
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const fn of feeNames) {
      const foundConcept = conceptByNorm.get(normalizeMatchText(fn));
      if (foundConcept) {
        if (!matchedFeeIds.includes(foundConcept.id)) {
          matchedFeeIds.push(foundConcept.id);
        }
      } else {
        warnings.push(`Concepto de cuota no encontrado: "${fn}".`);
      }
    }

    const rowStatus: ValidatedImportRow["status"] =
      errors.length > 0
        ? "error"
        : warnings.length > 0
          ? "warning"
          : "valid";

    if (rowStatus === "error") errorCount += 1;
    else if (rowStatus === "warning") warningCount += 1;
    else validCount += 1;

    validated.push({
      rowNumber: row.rowNumber,
      status: rowStatus,
      errors,
      warnings,
      normalized: {
        last_name: lastName,
        first_name: firstName,
        dni: cleanDni,
        email: rawEmail || null,
        phone_whatsapp: cleanPhone,
        birth_date: birthParsed.iso,
        medical_expires_at: medParsed.iso,
        initial_debt: debtParsed.value,
        guardian_name: row.tutor_nombre.trim() || null,
        guardian_phone: cleanGuardianPhone,
        guardian_email: rawGuardianEmail || null,
        matched_category_ids: matchedCatIds,
        matched_fee_concept_ids: matchedFeeIds,
        matched_labels: matchedLabels,
      },
      raw: row,
    });
  }

  return {
    ok: true,
    rows: validated,
    summary: { validCount, warningCount, errorCount },
  };
}

/**
 * Paso 3 del Importador: crea en lote los socios válidos (Auth CB-07, members,
 * categorías, cuotas, apto médico y saldo inicial de migración).
 */
export async function executeMembersImportAction(params: {
  rows: ValidatedImportRow[];
  sendWelcomeEmails: boolean;
}): Promise<{
  ok: boolean;
  message?: string;
  importedCount: number;
  skippedCount: number;
  credentials: ImportCredentialRow[];
}> {
  const { user, club, settings } = await requireClubUser([
    "admin",
    "secretary",
  ]);

  const importable = params.rows.filter((r) => r.status !== "error");
  if (importable.length === 0) {
    return {
      ok: false,
      message: "No hay filas válidas para importar.",
      importedCount: 0,
      skippedCount: params.rows.length,
      credentials: [],
    };
  }

  const admin = createAdminSupabaseClient();
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ||
    "http://localhost:3000";
  const portalLoginUrl = `${appUrl}/c/${club.slug}/login`;
  const todayAr = getArgentinaDateString();
  const yesterdayAr = getYesterdayArIso();

  let importedCount = 0;
  let skippedCount = params.rows.length - importable.length;
  const credentials: ImportCredentialRow[] = [];

  for (const row of importable) {
    const n = row.normalized;

    // Verificación defensiva de unicidad antes de insertar
    const { data: exists } = await admin
      .from("members")
      .select("id")
      .eq("club_id", club.id)
      .eq("dni", n.dni)
      .maybeSingle();

    if (exists) {
      skippedCount += 1;
      continue;
    }

    const tempPassword = generateTempPassword();
    const technicalEmail = buildMemberAuthEmail(n.dni, club.slug);

    let authUserId: string | null = null;
    const { data: createdAuth, error: authErr } =
      await admin.auth.admin.createUser({
        email: technicalEmail,
        password: tempPassword,
        email_confirm: true,
        user_metadata: {
          club_id: club.id,
          dni: n.dni,
          full_name: `${n.first_name} ${n.last_name}`,
        },
      });

    if (createdAuth?.user) {
      authUserId = createdAuth.user.id;
    } else if (
      authErr &&
      /already been registered|already exists/i.test(authErr.message)
    ) {
      const { data: list } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      const matched = list?.users?.find(
        (u) => u.email?.toLowerCase() === technicalEmail.toLowerCase()
      );
      if (matched) {
        await admin.auth.admin.updateUserById(matched.id, {
          password: tempPassword,
        });
        authUserId = matched.id;
      }
    }

    const { data: insertedMember, error: memberErr } = await admin
      .from("members")
      .insert({
        club_id: club.id,
        dni: n.dni,
        first_name: n.first_name,
        last_name: n.last_name,
        birth_date: n.birth_date,
        email: n.email,
        phone_whatsapp: n.phone_whatsapp,
        guardian_name: n.guardian_name,
        guardian_phone: n.guardian_phone,
        guardian_email: n.guardian_email,
        auth_user_id: authUserId,
        must_change_password: true,
        status: "active",
      })
      .select("id, member_number")
      .single();

    if (memberErr || !insertedMember) {
      skippedCount += 1;
      continue;
    }

    // Categorías matcheadas
    if (n.matched_category_ids.length > 0) {
      await admin.from("member_categories").insert(
        n.matched_category_ids.map((category_id) => ({
          club_id: club.id,
          member_id: insertedMember.id,
          category_id,
        }))
      );
    }

    // Cuotas recurrentes matcheadas
    if (n.matched_fee_concept_ids.length > 0) {
      await admin.from("member_fees").insert(
        n.matched_fee_concept_ids.map((fee_concept_id) => ({
          club_id: club.id,
          member_id: insertedMember.id,
          fee_concept_id,
          is_active: true,
          starts_at: todayAr,
        }))
      );
    }

    // Apto Médico con fecha de vencimiento (si vino informado)
    if (n.medical_expires_at) {
      const { status } = computeDocumentStatus({
        hasFile: false,
        expiresAt: n.medical_expires_at,
        hasExpiration: true,
        alertDays: settings.medical_alert_days,
      });
      await admin.from("member_documents").upsert(
        {
          club_id: club.id,
          member_id: insertedMember.id,
          doc_type: "apto_medico",
          file_path: null,
          expires_at: n.medical_expires_at,
          status,
          uploaded_by: user.id,
        },
        { onConflict: "club_id,member_id,doc_type" }
      );
    }

    // Saldo Inicial Migración (`deuda_inicial > 0`)
    if (n.initial_debt > 0) {
      const [y, m] = yesterdayAr.split("-").map(Number);
      await admin.from("obligations").insert({
        club_id: club.id,
        member_id: insertedMember.id,
        fee_concept_id: null,
        concept_name: "Saldo Inicial Migración",
        kind: "one_time",
        period_year: y,
        period_month: m,
        issue_date: yesterdayAr,
        due_date: yesterdayAr,
        base_amount: n.initial_debt,
        surcharge_amount: 0,
        total_amount: n.initial_debt,
        status: "overdue",
        notes: "Saldo anterior importado durante la migración inicial.",
      });
    }

    await recalculateMemberSemaphore(club.id, insertedMember.id);

    // Envío opcional de email de bienvenida
    const targetEmail = n.email || n.guardian_email;
    if (params.sendWelcomeEmails && targetEmail) {
      await sendEmail({
        to: targetEmail,
        subject: `¡Bienvenido a ${club.name}! Acceso a tu Carnet Digital`,
        html: `
          <div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
            <h2>¡Hola ${n.first_name}!</h2>
            <p>Ya podés acceder a tu Carnet Digital y estado de cuenta de <strong>${club.name}</strong>:</p>
            <p><strong>DNI:</strong> ${n.dni}<br/><strong>Contraseña temporal:</strong> <code>${tempPassword}</code></p>
            <p><a href="${portalLoginUrl}" style="color: #0f766e; font-weight: 600;">Ingresar a mi Portal del Socio</a></p>
          </div>
        `,
      });
    }

    importedCount += 1;
    credentials.push({
      apellido: n.last_name,
      nombre: n.first_name,
      dni: n.dni,
      temporaryPassword: tempPassword,
      portalLoginUrl,
    });
  }

  revalidatePath("/admin");
  revalidatePath("/admin/socios");
  revalidatePath("/admin/delegado");

  return {
    ok: true,
    message: `¡Listo! Se importaron ${importedCount} socio(s) correctamente.`,
    importedCount,
    skippedCount,
    credentials,
  };
}
