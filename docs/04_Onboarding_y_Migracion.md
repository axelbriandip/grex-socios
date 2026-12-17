# 04_Onboarding_y_Migracion.md — GREX Socios

**Versión:** 1.0 (Especificación Operativa de Onboarding y Migración MVP)  
**Autor:** Customer Success & Onboarding Specialist — GREX Socios  
**Stakeholder / Fundador:** Brian (Presidente Club Olimpo)  
**Documentos Base:** `01_Vision_y_MVP.md`, `02_Reglas_de_Negocio.md`, `03_Pantallas_y_Flujos.md`  
**Estado:** Aprobado para Implementación, Operaciones y Ventas

---

## 1. Filosofía de Onboarding: "Cero Fricción para el Club"

El mayor enemigo de un SaaS para clubes es que el administrador abandone antes de empezar porque *"pasar 400 socios del Excel al sistema es un trabajo imposible"*.

Para evitarlo, el onboarding de **GREX Socios** se rige por tres pilares:
1. **Servicio Asistido ("Llave en Mano" en 2 a 3 Zooms):** Ningún club entra solo a pelearse con configuraciones técnicas. El club nos envía sus planillas actuales en bruto (Excel/CSV) y en un máximo de **2 a 3 reuniones por Zoom** dejamos el padrón migrado, las reglas configuradas y al equipo capacitado.
2. **Separación de Carga (Personas primero, Disciplinas después):** No obligamos al club a armar planillas complejas con múltiples filas por persona. Primero se importa el **padrón único de personas** y luego el administrador selecciona grupos de socios para asignarles sus disciplinas, categorías y cuotas **por lote** en 3 clics.
3. **Migración Limpia de Saldos (Sin arrastrar historia contable):** No se importan historiales de pagos viejos mes por mes. Si un socio trae deuda previa del Excel anterior, se carga como una única obligación de **"Saldo Inicial / Deuda Anterior"** con su propio vencimiento y observación aclaratoria.

---

## 2. Plan de Puesta en Marcha (Onboarding en 3 Encuentros)

Tiempo estimado total de puesta en marcha desde que el club confirma su ingreso hasta su primer cobro real: **48 a 72 horas hábiles**.

### Etapa 0: Pre-Onboarding (Asincrónico — Día 0)
* El club envía por WhatsApp o Email:
  1. Sus planillas actuales de socios/jugadores (sin importar el formato o si están divididas en varias pestañas).
  2. El escudo del club en buena calidad (PNG/JPG) y su color institucional.
  3. El listado de disciplinas, categorías y valores vigentes de cuotas (Social, Deportivas, Inscripciones).
* El equipo de Onboarding de GREX unifica y limpia los archivos hacia la **Plantilla Estándar de Importación** y crea el espacio (`Tenant`) del club.

### Reunión Zoom 1: Configuración del Club e Importación del Padrón (45 min)
* **Objetivo:** Dejar la estructura del club armada y todos los socios cargados.
* **Agenda:**
  1. **Ajuste de reglas institucionales:** Día de emisión de cuotas (ej. día 1), día de vencimiento (ej. día 10), política de recargos por mora, umbrales de `Moroso` / `Suspendido` y reglas del Semáforo del Carnet.
  2. **Creación de Disciplinas, Categorías y Conceptos de Cuota:** Carga del catálogo de valores vigentes.
  3. **Importación asistida del padrón:** Subida del archivo CSV/Excel normalizado con vista previa de validación y corrección de eventuales alertas.
  4. **Asignación por lote:** Selección masiva de socios para asignarles su disciplina, categoría y cuota correspondiente.

### Reunión Zoom 2: Pasarela de Pago, Legajos y Capacitación por Rol (45 min)
* **Objetivo:** Dejar lista la cobranza y capacitar a quienes operan el día a día.
* **Agenda:**
  1. **Vinculación de Mercado Pago:** Conexión de la cuenta oficial del club y definición de recargo por pago online (si aplica).
  2. **Simulacro de caja real:** Registro de un cobro en efectivo, una transferencia, descarga de recibo PDF y prueba de anulación por error.
  3. **Carga documental y Semáforo:** Cómo subir fotos de DNI y renovar Aptos Médicos (mostrando cómo impacta en la vista móvil de los Delegados).
  4. **Creación de usuarios internos:** Alta de Tesorero, Secretario y Delegados por categoría.

### Reunión Zoom 3: Lanzamiento y Primer Ciclo de Cobro (30 min — Opcional / Seguimiento)
* **Objetivo:** Acompañar el envío masivo de bienvenida y la primera emisión real de cuotas.
* **Agenda:**
  1. Envío masivo de credenciales de acceso (DNI + clave temporal) a todos los socios con email registrado.
  2. Revisión de primeros pagos ingresados y dudas operativas de la primera semana.

---

## 3. Plantilla Estándar de Importación de Socios (CSV / Excel)

Para que un club nuevo (o el equipo de Onboarding) suba el padrón sin errores, el sistema acepta un archivo `.xlsx` o `.csv` con una sola fila por persona.

### 3.1. Definición de Columnas de la Plantilla

| Columna (Encabezado exacto) | Obligatorio | Formato / Ejemplo | Descripción y Regla de Negocio |
| :--- | :---: | :--- | :--- |
| `nombre` | **Sí** | `Juan Ignacio` | Nombre(s) de pila del socio/jugador. |
| `apellido` | **Sí** | `Pérez` | Apellido(s) del socio/jugador. |
| `dni` | **Sí** | `42589123` | Número de documento sin puntos ni espacios. Identificador único dentro del club. |
| `fecha_nacimiento` | **Sí** | `15/04/2010` | Formato `DD/MM/AAAA`. Permite calcular edad y facilitar asignación a categorías. |
| `ciudad_nacimiento` | No | `Río Grande` | Localidad o ciudad de nacimiento. |
| `nacionalidad` | No | `Argentina` | Por defecto asume `Argentina` si se deja vacío. |
| `telefono_whatsapp` | No | `2964551234` | Código de área + número sin 0 ni 15. Habilita el botón directo de WhatsApp. |
| `email` | No | `juan.perez@mail.com` | Correo del socio o del padre/tutor (para menores). Necesario para envío automático de clave y recibos. |
| `vencimiento_apto_medico` | No | `30/11/2026` | Formato `DD/MM/AAAA`. Si se informa fecha futura, el apto inicia como `Vigente` (o `Por vencer`) sin requerir archivo inmediato; si es pasada, inicia `Vencido`. |
| `deuda_inicial_monto` | No | `25000` | Monto numérico sin signo `$` ni separador de miles. Si es `> 0`, crea automáticamente una obligación de tipo *Saldo Inicial / Deuda Anterior*. |
| `deuda_inicial_vencimiento` | Condicional | `10/12/2026` | Obligatorio si `deuda_inicial_monto > 0`. Formato `DD/MM/AAAA`. Si la fecha ya pasó, la deuda nace directamente en estado `Vencida`. |
| `deuda_inicial_observaciones` | No | `Adeuda cuotas Oct y Nov 2026` | Texto libre visible en la cuenta corriente del socio y del tesorero explicando el origen del saldo. |

---

## 4. Validaciones de Importación y Manejo de Errores (UX Amigable)

Antes de confirmar la importación, el sistema ejecuta una **Vista Previa de Validación** dividida en tres niveles claros para el usuario no técnico:

### 4.1. Errores Bloqueantes (Impiden importar esa fila hasta corregir)
* **Campos obligatorios vacíos:** Falta `nombre`, `apellido`, `dni` o `fecha_nacimiento`.
* **DNI duplicado dentro del mismo archivo:** El mismo DNI aparece dos veces en la planilla (ej. porque el club anotó al jugador en dos disciplinas). *Mensaje sugerido:* `"El DNI [XXXXXXXX] está repetido en las filas 14 y 89. Unificá ambas filas en una sola persona; luego podrás asignarle ambas disciplinas juntas."`
* **DNI ya existente en el club:** El socio ya había sido cargado previamente en el sistema.
* **Deuda sin vencimiento:** Se ingresó un `deuda_inicial_monto > 0` pero se dejó vacío `deuda_inicial_vencimiento`.
* **Formato de fecha inválido:** Fechas escritas como texto (ej. `"abril 2010"`) en lugar de `DD/MM/AAAA`.

### 4.2. Advertencias No Bloqueantes (Se importa el socio, pero se marca alerta)
* **Fila sin `email`:** Se importa al socio normalmente, pero se avisa: *"Este socio no tiene email cargado. No recibirá su contraseña temporal por correo; deberás entregársela manualmente o cargar el correo de un tutor."*
* **Fila sin `telefono_whatsapp`:** Se importa normalmente; el botón de WhatsApp aparecerá deshabilitado hasta que se cargue un número.
* **Apto médico vencido en origen:** Si `vencimiento_apto_medico` es anterior a la fecha de hoy, se importa con estado `Vencido` para que figure inmediatamente en las alertas del club.

### 4.3. Flujo Post-Importación Inmediato: Asignación por Lote
Apenas finaliza la importación del padrón:
1. El sistema muestra un resumen: *"¡Listo! Se importaron **248 socios** correctamente."*
2. Ofrece el botón de acción directa: **`[Asignar Disciplinas y Cuotas por Lote]`**.
3. En esa pantalla, el administrador puede filtrar rápidamente (ej. por año de nacimiento `2011` o buscando nombres), tildar 25 jugadores de una vez y elegir: *"Asignar Disciplina: Fútbol -> Categoría: Sub-15 -> Concepto: Cuota Deportiva Fútbol ($15.000)"*.

---

## 5. Guías Rápidas de Uso (Quick-Start Guides)

### 5.1. Guía Rápida para el Administrador / Secretario (5 Pasos Diarios)
1. **Buscar a cualquier socio al instante:** Presioná `Ctrl + K` (o usá la barra superior) y escribí apellido o DNI.
2. **Dar de alta un socio nuevo:** Padrón -> `[+ Nuevo Socio]` -> Completá datos + Email -> Elegí su disciplina/cuota -> Guardar (el sistema le manda su clave por mail solo).
3. **Cargar o renovar un Apto Médico:** Entrá a la ficha del socio -> Pestaña **Legajo Digital** -> Subí la foto/PDF y poné la fecha de vencimiento. El semáforo del carnet se actualiza al instante.
4. **Mandar aviso de deuda por WhatsApp:** En el Padrón, hacé clic en el ícono verde de WhatsApp al lado del socio moroso. Se abre WhatsApp con el mensaje y el link de pago listos para enviar.
5. **Enviar un comunicado general:** Menú **Comunicaciones** -> Elegí a quiénes (ej. *Todos* o *Solo Fútbol*) -> Escribí el mensaje -> Enviar.

### 5.2. Guía Rápida para el Tesorero / Cobrador
1. **Cobrar en ventanilla (Efectivo o Transferencia):** Hacé clic en `[+ Registrar Cobro]` -> Buscá al socio -> Tildá las cuotas a pagar (el sistema ordena automáticamente de la más vieja a la más nueva) -> Elegí Efectivo o Transferencia -> Confirmar.
2. **Entregar el comprobante:** Apenas confirmás el cobro, tocá `[Enviar Recibo por WhatsApp]` o `[Descargar PDF]`.
3. **¿Te equivocaste al cargar un pago?** Andá a **Caja y Cobranzas** -> Buscá el recibo -> Tocá `[Anular]` -> Escribí el motivo (ej. *"Cobro duplicado"*). La deuda vuelve a figurar pendiente sin borrar el historial.

### 5.3. Guía Rápida para el Socio / Padre (Para compartir por WhatsApp al lanzar)
> *"¡Hola! Ya podés acceder a tu Carnet Digital y estado de cuenta de **[Nombre del Club]** desde tu celular, sin descargar ninguna aplicación:*
> *1. Entrá a: **[Link del Portal del Club]***
> *2. Ingresá tu **DNI (sin puntos)** y la contraseña temporal que te enviamos por correo.*
> *3. Desde ahí podés mostrar tu **Carnet Digital** en la entrada, ver si tu apto médico está al día, descargar tus recibos y pagar tus cuotas con Mercado Pago."*

---

## 6. Preguntas Frecuentes (FAQ) y Protocolo de Soporte

### 6.1. Preguntas Frecuentes de Administradores
* **¿Qué pasa si un jugador hace dos deportes en el club (ej. Fútbol y Básquet)?**
  * Se carga una sola vez como socio (un único DNI y un único carnet), y dentro de su ficha en la pestaña *Disciplinas y Cuotas* se le asignan ambas actividades. Al cobrarle, verás las dos cuotas separadas.
* **¿Qué hago si un socio menor de edad no tiene correo electrónico propio?**
  * Cargá el correo electrónico de la madre, padre o tutor responsable. Allí le llegarán las credenciales de acceso, los avisos de vencimiento y los recibos.
* **¿Cómo cargo una deuda vieja que el socio ya traía antes de usar GREX Socios?**
  * Durante la migración inicial se carga en la columna de deuda inicial. Si ya empezaste a operar y necesitás cargarle un saldo pendiente puntual, entrá a su ficha -> `[+ Asignar Pago Único]` -> Concepto: *"Saldo anterior"* -> Monto y fecha de vencimiento.
* **Un socio dice que no le llegó el mail con la contraseña o la perdió, ¿cómo lo ayudo?**
  * Entrá a su ficha -> `[Más acciones]` -> **`Blanquear contraseña`**. El sistema genera una clave nueva al instante y te la muestra en pantalla para que se la pases por WhatsApp en el momento.

### 6.2. Protocolo de Soporte Operativo GREX (Nivel 1 y Nivel 2)
* **Canal Directo para Clubes:** Grupo/Chat directo de WhatsApp de Soporte GREX con horario de atención de Lunes a Viernes de 9:00 a 20:00 hs y Sábados de 9:00 a 13:00 hs (horarios pico de actividad deportiva).
* **Clasificación de Incidentes:**
  * **Urgencia Alta (Respuesta < 2 hs):** Problemas con acreditación de links de Mercado Pago, bloqueo de acceso al panel o suspensión de cuenta tras pago de liquidación.
  * **Urgencia Media (Respuesta < 12 hs):** Dudas sobre configuración de recargos, importación de nuevos lotes de socios o blanqueo extremo de usuarios.
  * **Mejoras / Sugerencias:** Se registran en el backlog de producto para evaluar en futuras versiones (V2/V3).