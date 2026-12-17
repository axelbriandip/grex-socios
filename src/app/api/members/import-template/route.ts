import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { getCurrentSessionContext } from "@/lib/auth/session";

const TEMPLATE_HEADERS = [
  "apellido",
  "nombre",
  "dni",
  "email",
  "telefono_whatsapp",
  "fecha_nacimiento",
  "disciplina",
  "categoria",
  "concepto_cuota",
  "vencimiento_apto_medico",
  "deuda_inicial",
  "tutor_nombre",
  "tutor_telefono",
  "tutor_email",
];

const EXAMPLE_ROWS = [
  {
    apellido: "Pérez",
    nombre: "Juan Ignacio",
    dni: "42589123",
    email: "juan.perez@ejemplo.com",
    telefono_whatsapp: "2964551234",
    fecha_nacimiento: "15/04/2010",
    disciplina: "Fútbol",
    categoria: "Sub-15",
    concepto_cuota: "Cuota Social, Cuota Deportiva Fútbol",
    vencimiento_apto_medico: "30/11/2027",
    deuda_inicial: 0,
    tutor_nombre: "Carlos Pérez",
    tutor_telefono: "2964559876",
    tutor_email: "carlos.perez@ejemplo.com",
  },
  {
    apellido: "Gómez",
    nombre: "Lucía Belén",
    dni: "38912456",
    email: "lucia.gomez@ejemplo.com",
    telefono_whatsapp: "2964443210",
    fecha_nacimiento: "22/08/1998",
    disciplina: "Básquet",
    categoria: "Primera",
    concepto_cuota: "Cuota Social",
    vencimiento_apto_medico: "15/06/2027",
    deuda_inicial: 15000,
    tutor_nombre: "",
    tutor_telefono: "",
    tutor_email: "",
  },
];

export async function GET() {
  const ctx = await getCurrentSessionContext();
  if (
    ctx.kind !== "club_user" ||
    (ctx.clubUser.role !== "admin" && ctx.clubUser.role !== "secretary")
  ) {
    return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
  }

  const worksheet = XLSX.utils.json_to_sheet(EXAMPLE_ROWS, {
    header: TEMPLATE_HEADERS,
  });

  // Ajustar ancho de columnas para lectura cómoda en Excel
  worksheet["!cols"] = TEMPLATE_HEADERS.map((h) => ({
    wch: Math.max(h.length + 4, 18),
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Socios");

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":
        'attachment; filename="GREX_Socios_Plantilla_Importacion.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
