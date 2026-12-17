# AJUSTES_PULIDO.md — GREX Socios (Ejecutar en Sprint 5)
Ajustes menores de UX y textos detectados durante pruebas, que no bloquean el lanzamiento del 27 de diciembre.

## Sprint 1 (Configuración del Club `A-08`)
- [ ] **Exigibilidad de cuota ante baja a mitad de mes:** Quitar el código técnico `(CB-03)` del texto visible y agregar una línea de ayuda clara explicando qué pasa con la cuota del mes en curso ante una baja.
- [ ] **Modal "Agregar integrante al equipo":** Debajo del desplegable de **Rol en el club**, mostrar un resumen dinámico de 1–2 líneas con los alcances y permisos del rol elegido (`Administrador`, `Tesorero`, `Secretario`, `Delegado`).

## Sprint 2 y 3 (Cobranzas, Recibos y Legajo Digital)
- [ ] **M-01 (Cobro Rápido):** Agregar campo opcional para adjuntar comprobante (foto/PDF) tanto en efectivo como transferencia.
- [ ] **Recibo X PDF:** Verificar que dibuje el escudo del club una vez cargado en `A-08`.
- [ ] **Recibos en A-05 / A-06:** Agregar botón `Enviar por Email` directo junto a `Descargar Recibo PDF`.
- [ ] **Carga de archivos (`FileDropzone`):** Permitir arrastrar y soltar archivos (*drag & drop*) en todos los modales de subida. En documentos sin vencer, vencimiento opcional y archivo obligatorio.
- [ ] **Foto DNI (Frente y Dorso):** Separar en 2 slots independientes (`Frente` y `Dorso`) con descarga individual y descarga junta en 1 solo PDF/imagen.
- [ ] **Revisión documental:** Agregar estados/botones `Aceptar`, `Rechazar / Solicitar Revisión` con motivo obligatorio que envíe correo al socio pidiendo reenviar la foto.
- [ ] **Ficha 360° (Tab 4):** Cambiar etiqueta `"Nombre Padre / Tutor"` por `"Nombre del Tutor / Responsable"` y destacar/requerir el bloque cuando la fecha de nacimiento indique menor de 18 años.
