# 02_Reglas_de_Negocio.md — GREX Socios

**Versión:** 1.0 (Especificación Funcional MVP)  
**Autor:** Business Analyst — GREX Socios  
**Stakeholder / Fundador:** Brian (Presidente Club Olimpo)  
**Documento Base:** `01_Vision_y_MVP.md`  
**Estado:** Aprobado para Diseño (Product Designer) y Arquitectura (Tech Lead)

---

## 1. Principios Rectores del Sistema

1. **Aislamiento Multi-Tenant Estricto:** Toda entidad (socios, cuotas, pagos, recibos, configuraciones, usuarios administrativos y documentos) pertenece exclusivamente a un `Club (Tenant)`. Ningún usuario de un club puede visualizar, consultar ni modificar registros de otro club.
2. **Máxima Parametrización por Club (Con Valores por Defecto Inteligentes):** El sistema NO impone reglas rígidas de fechas, recargos, plazos de mora ni requisitos de carnet. Cada club configura sus propias reglas en su panel de ajustes; al crearse un club nuevo, el sistema inicializa valores estándar listos para operar sin fricción.
3. **Inmutabilidad Contable y Auditoría:** Ningún pago registrado o recibo emitido puede ser eliminado físicamente ni editado en su monto/fecha. Toda corrección de un cobro erróneo se realiza mediante una **Anulación auditable** que revierte el estado de la deuda asociada y conserva el historial completo.
4. **Prohibición de Prorrateos y Pagos Parciales en el MVP:** Para garantizar exactitud financiera y simplicidad operativa en V1, toda cuota generada se abona al 100% de su valor vigente (sin entregas a cuenta) y los cambios de categoría/plan impactan en el siguiente ciclo de emisión.

---

## 2. Matriz de Parametrización por Club (Configuración Tenant)

Al dar de alta un nuevo club, se inicializan los siguientes parámetros configurables por el rol **Administrador**:

| Parámetro | Valor por Defecto | Opciones / Rango Configurable |
| :--- | :--- | :--- |
| **Día de emisión mensual de cuotas** | Día `1` de cada mes | Día `1` al `28` del mes |
| **Día de vencimiento estándar** | Día `10` del mes de emisión | Día `1` al `28` (debe ser posterior o igual al día de emisión) |
| **Exigibilidad de cuota ante baja a mitad de mes** | `Exigible` (se mantiene la deuda emitida) | `Exigible` vs. `Anulación automática` de cuota del mes en curso |
| **Recargo por mora (post-vencimiento)** | `Sin recargo` (0%) | `Sin recargo` / `Porcentaje fijo (%)` / `Monto fijo ($ ARS)` |
| **Aplicación del recargo por mora** | Único (una sola vez al vencer) | Se aplica automáticamente al día siguiente del vencimiento |
| **Días de mora para pasar a estado `Moroso`** | `1` día post-vencimiento | Número entero configurable (`1` a `90` días) |
| **Días de mora para pasar a estado `Suspendido`** | `60` días post-vencimiento | Número entero configurable (`15` a `365` días, o `Desactivado`) |
| **Días de aviso previo Apto Médico `Por vencer`** | `30` días antes del vencimiento | Número entero configurable (`5` a `90` días) |
| **Recargo por pago online (Link Mercado Pago)** | `0%` (absorbido por el club) | `Porcentaje (%)` configurable trasladable al socio |
| **Permiso de cobro para rol `Secretario`** | `Desactivado` (solo legajos y datos) | `Activado` / `Desactivado` por club |
| **Reglas Semáforo Carnet Digital (`Verde/Amarillo/Rojo`)** | Ver Sección 3.4 | Configurable por el club (ítems documentales + umbral de cuotas vencidas) |

---

## 3. Ciclos de Vida y Máquinas de Estado

### 3.1. Ciclo de Vida del Socio (Estado Institucional)
Define la pertenencia administrativa del socio/jugador al club.

* **Estados posibles:**
  1. `Activo`: Socio habilitado en el club. Participa en procesos de generación automática de cuotas recurrentes y tiene acceso a su Portal/Carnet Digital.
  2. `Inactivo / Baja`: Socio dado de baja voluntaria o administrativa. No se le generan nuevas cuotas recurrentes a futuro.
* **Transiciones y Reglas:**
  * **Alta -> `Activo`:** Al crear el socio, inicia como `Activo`.
  * **`Activo` -> `Inactivo / Baja`:** Ejecutado manualmente por un usuario con permisos. El sistema registra fecha de baja y motivo opcional.
    * *Regla de deuda vigente al momento de la baja:* Si el socio ya tiene generada la cuota del período en curso, se aplica la regla configurada por el club (por defecto: **la cuota permanece exigible** en su cuenta corriente; si el club configuró anulación por baja, las cuotas pendientes no vencidas del mes en curso pasan a `Anulada`). Las cuotas vencidas de meses anteriores **siempre** permanecen exigibles.
  * **`Inactivo / Baja` -> `Activo` (Reincorporación):** Un socio dado de baja puede ser reactivado conservando su historial previo de pagos, deudas y documentación. No se generan cuotas retroactivas por los meses en que estuvo inactivo.

---

### 3.2. Ciclo de Vida de la Cuota / Obligación de Pago
Aplica tanto a **Cuotas Recurrentes** (mensuales, semestrales, anuales) como a **Pagos Únicos** (inscripción, seguro, rifa, indumentaria).

* **Estados posibles:**
  1. `Pendiente`: Cuota emitida, dentro del plazo de pago (fecha actual <= fecha de vencimiento).
  2. `Vencida`: Fecha actual > fecha de vencimiento y la cuota aún no fue abonada. Si el club configuró recargo por mora, el monto total exigible pasa a ser `Monto Base + Recargo por Mora`.
  3. `Pagada`: Cuota abonada al 100% mediante cualquier medio de pago válido. Genera un recibo interno correlativo.
  4. `Anulada`: Cuota cancelada administrativamente (por error de emisión o regla de baja). No suma deuda ni se puede cobrar.

* **Reglas de Emisión según Periodicidad:**
  * **Cuotas Mensuales:** Se generan automáticamente el día configurado por el club (ej. día `1`) para todo socio `Activo` que tenga el concepto asignado. Vencen el día configurado (ej. día `10`).
  * **Cuotas Semestrales / Anuales:** El club define manualmente la **fecha de inicio/emisión** y la **fecha de vencimiento** específica al configurar el concepto o asignarlo. No generan recobros mensuales intermedios hasta cumplir su próximo ciclo (6 o 12 meses).
  * **Pagos Únicos:** Se generan bajo demanda (individualmente o por lote a una disciplina/categoría) indicando concepto, monto y fecha de vencimiento puntual.

---

### 3.3. Ciclo de Vida del Estado Financiero del Socio (Solvencia)
Calculado dinámicamente en función de las cuotas del socio y los umbrales de días configurados por cada club:

1. `Al día`: El socio no posee cuotas en estado `Vencida` (puede tener cuotas `Pendiente` dentro de término).
2. `Moroso`: El socio posee al menos una cuota `Vencida` cuya antigüedad de vencimiento es mayor o igual al umbral `Días para Moroso` (por defecto: `1` día) y menor al umbral `Días para Suspendido`.
3. `Suspendido` *(Opcional según configuración del club)*: El socio posee al menos una cuota `Vencida` cuya antigüedad supera el umbral `Días para Suspendido` (por defecto: `60` días).
   * *Nota operativa:* El estado `Suspendido` es una alerta administrativa y deportiva (reflejada en el semáforo rojo del carnet y en los listados de delegados), pero **no** detiene la emisión de cuotas ni impide que el socio regularice su deuda pagando. Al regularizar las cuotas que superaban el umbral, vuelve automáticamente a `Moroso` o `Al día`.

---

### 3.4. Ciclo de Vida de la Documentación (Apto Médico y Legajo)
Cada ítem documental configurable por el club (ej. *Apto Médico*, *Foto DNI*, *Autorización Menores*, *Ficha Liga*) posee estado individual:

* **Ítems sin fecha de vencimiento (ej. Foto DNI, Autorización):**
  * `Faltante`: No se ha cargado ningún archivo.
  * `Completo / Cargado`: El archivo fue adjuntado correctamente.
* **Ítems con fecha de vencimiento (ej. Apto Médico):**
  * `Faltante`: Nunca se cargó el documento.
  * `Vigente`: Documento cargado y `Fecha de Vencimiento - Fecha Actual > Días de aviso previo`.
  * `Por vencer`: Documento cargado y `0 <= (Fecha de Vencimiento - Fecha Actual) <= Días de aviso previo` (por defecto: `30` días).
  * `Vencido`: `Fecha Actual > Fecha de Vencimiento`.
  * *Regla de impacto:* El vencimiento del Apto Médico genera alerta visual inmediata en la ficha del socio, en el panel del delegado y en el Carnet Digital, **sin bloquear** procesos administrativos ni de cobranza.

---

### 3.5. Lógica del Semáforo del Carnet Digital (`Verde / Amarillo / Rojo`)
El Carnet Digital exhibe un indicador visual de estado compuesto evaluado en tiempo real según las reglas parametrizadas por cada club:

* **Prioridad de evaluación (de mayor criticidad a menor):** `Rojo` > `Amarillo` > `Verde`.
* **Estado `ROJO` (Inhabilitado / Alerta Crítica):** Se activa si se cumple **al menos una** de las condiciones configuradas por el club como críticas, por ejemplo:
  * El socio tiene `>= X` cuotas vencidas (configurable por el club; por defecto: `>= 1` cuota vencida o estado `Suspendido`).
  * Alguno de los ítems documentales marcados como **"Críticos para Rojo"** por el club (ej. *Apto Médico*) se encuentra en estado `Vencido` o `Faltante`.
  * El socio se encuentra en estado institucional `Inactivo / Baja`.
* **Estado `AMARILLO` (Advertencia / Atención):** Se activa si **no** cumple ninguna condición de `ROJO`, pero cumple al menos una condición de advertencia configurada por el club:
  * Alguno de los ítems documentales marcados como **"Advertencia para Amarillo"** está `Faltante` (ej. falta Foto DNI) o `Por vencer` (ej. Apto Médico dentro de los 30 días previos).
  * El socio posee cuotas emitidas en estado `Pendiente` (aún no vencidas, opcional según configuración del club).
* **Estado `VERDE` (Habilitado / Óptimo):** Se activa únicamente cuando **no** existe ninguna condición de `ROJO` ni de `AMARILLO` (cuotas al día y todos los ítems documentales requeridos con check vigente).

---

### 3.6. Ciclo de Vida Comercial SaaS: Clubes Fundadores (3% / 90 días)
Regla específica para los **primeros 10 clubes** incorporados bajo la modalidad de lanzamiento:

* **Activación:** Al marcar un tenant como `Plan Fundador (3%)`, se registra su `Fecha de Alta Comercial` y su `Fecha Fin Período Fundador` (`Fecha de Alta + 90 días corridos`).
* **Períodos de Corte:** Mensual calendario (del día `1` al último día de cada mes).
* **Base de Cálculo:** Sumatoria de todos los cobros registrados con estado `Confirmado / Exitoso` dentro del mes calendario (incluyendo Efectivo, Transferencia y Link de Pago Online).
  * *Exclusión por Anulación:* Todo pago que haya sido **anulado** dentro del mismo período (o antes de la emisión de la liquidación) se **resta automáticamente** de la base imponible. Si se anula un pago correspondiente a un mes ya liquidado, genera un saldo a favor (nota de crédito) descontable en la siguiente liquidación.
* **Cálculo de Comisión:** `Base de Cálculo * 3%`.
* **Ventana de Pago y Suspensión:**
  * El día `1` de cada mes, el sistema genera el resumen de liquidación del mes anterior y notifica al Administrador del club.
  * El club dispone desde el día `1` hasta el día `10` inclusive para abonar la comisión a GREX.
  * **Si al día `11` a las 00:00 hs la liquidación permanece impaga:** La cuenta del club pasa automáticamente a estado `Suspendida por falta de pago SaaS` (bloqueando el acceso operativo al panel administrativo y portal de socios hasta que se regularice el pago).
* **Transición Post-90 Días:** Finalizados los 3 meses promocionales, el club migra automáticamente al plan de suscripción fija mensual correspondiente a su tramo de socios activos (`<=150`, `151-500`, `501-1000`, `+1000`).

---

## 4. Matriz de Roles y Permisos (RBAC Multi-Tenant)

Cada usuario interno de un club posee un único rol asignado dentro de ese tenant:

| Módulo / Acción | Administrador | Tesorero | Secretario | Delegado | SuperAdmin GREX |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Configuración del Club** (reglas, cuotas, planes, MP) | Sí | No | No | No | Soporte |
| **Gestión de Usuarios y Roles del Club** | Sí | No | No | No | Soporte |
| **Alta / Edición / Baja de Socios** | Sí | No | Sí | No | No |
| **Ver Padrón y Ficha de Socios** | Todos | Todos | Todos | Solo categorías asignadas | No |
| **Gestión de Legajo Digital** (subir/ver papeles) | Sí | Solo lectura | Sí | Solo lectura (semáforo/apto) | No |
| **Registrar Cobros** (Efectivo / Transferencia) | Sí | Sí | Configurable por club | No | No |
| **Anular Cobros Registrados** | Sí | Sí | No (solo si tiene cobro habilitado) | No | No |
| **Ver Reportes Financieros y Recaudación** | Sí | Sí | No | No | Solo totales SaaS |
| **Enviar Comunicados y Avisos por Email / WPP** | Sí | Solo avisos de deuda | Sí | No | No |
| **Blanquear Contraseña de Socio** | Sí | No | Sí | No | Sí (extremo) |

*Nota sobre el rol `Delegado`:* Al crear un usuario Delegado, el Administrador selecciona explícitamente a qué **Disciplina(s) y Categoría(s)** tiene acceso (ej. solo *Fútbol - Sub 15* y *Sub 17*). El Delegado no puede visualizar socios ni información financiera de categorías no asignadas.

---

## 5. Historias de Usuario y Criterios de Aceptación (MVP)

### Épica 1: Configuración del Club y Parametrización
* **HU-01 — Configuración de reglas de cobranza y vencimientos**
  * **Como** Administrador del club, **quiero** configurar los días de emisión, vencimiento, recargos por mora y umbrales de morosidad, **para** adaptar el sistema al estatuto de mi institución.
  * **Criterios de Aceptación:**
    * *Given* un Administrador en la sección de Configuración Financiera,
    * *When* define día de emisión (ej. 1), día de vencimiento (ej. 10), tipo de recargo (ninguno, % o monto fijo), días para `Moroso` y días para `Suspendido`,
    * *Then* el sistema guarda los parámetros y los aplica a partir de los próximos cálculos diarios y futuras emisiones sin alterar recibos ya pagados.

* **HU-02 — Configuración de medios de pago y recargo online**
  * **Como** Administrador del club, **quiero** vincular mi propia cuenta de Mercado Pago y definir un porcentaje de recargo opcional para pagos online, **para** recibir el dinero directamente en la cuenta del club sin perder margen por comisiones de pasarela.
  * **Criterios de Aceptación:**
    * *Given* un club con cuenta de Mercado Pago vinculada y recargo online configurado en `X%` (ej. 5%),
    * *When* un socio genera un link de pago para una cuota de `$10.000`,
    * *Then* el link de Mercado Pago se genera por `$10.500` con destino directo a la cuenta del club, detallando `$10.000` de cuota y `$500` de costo de servicio online.

---

### Épica 2: Padrón, Legajo Digital y Acceso del Socio
* **HU-03 — Alta de socio y generación de credenciales**
  * **Como** Administrador o Secretario, **quiero** dar de alta a un socio con sus datos personales, email, disciplinas y categorías, **para** incorporarlo al padrón y habilitar su portal.
  * **Criterios de Aceptación:**
    * *Given* los datos obligatorios del socio (Nombre, Apellido, DNI único dentro del club, Email válido, al menos una categoría/cuota o estado),
    * *When* se confirma el alta,
    * *Then* el sistema crea el socio en estado `Activo`, genera una **contraseña temporal aleatoria** y dispara automáticamente un correo electrónico de bienvenida con su usuario (DNI), clave temporal y enlace directo al Portal del Socio.

* **HU-04 — Autogestión de contraseña y blanqueo multinivel**
  * **Como** Socio, **quiero** iniciar sesión con mi DNI y clave temporal, cambiar mi contraseña y poder recuperarla por email si la olvido, **para** mantener acceso seguro a mi carnet y pagos.
  * **Criterios de Aceptación:**
    * *Given* un socio en el Portal del Socio,
    * *When* ingresa por primera vez con DNI + clave temporal, puede cambiar su clave desde su perfil.
    * *When* hace clic en *"Olvidé mi contraseña"* e ingresa su DNI, el sistema envía un enlace/clave de restablecimiento al email registrado en su ficha.
    * *When* un socio no tiene acceso a su email, un **Administrador/Secretario del club** puede ejecutar *"Blanquear contraseña"* desde su ficha (enviando nueva clave temporal o mostrándola en pantalla por única vez). En casos extremos de bloqueo total, el **SuperAdmin de GREX** también dispone de esta acción auditada.

* **HU-05 — Gestión de Legajo Digital y alertas de Apto Médico**
  * **Como** Secretario o Administrador, **quiero** subir archivos (Apto Médico con fecha de vencimiento, DNI, autorizaciones) a la ficha del socio, **para** centralizar sus papeles y recibir alertas automáticas.
  * **Criterios de Aceptación:**
    * *Given* una ficha de socio donde se carga un Apto Médico con fecha de vencimiento `30/06/2027`,
    * *When* falten exactamente los días configurados por el club (ej. 30 días -> `31/05/2027`), el estado del documento cambia automáticamente a `Por vencer` y actualiza el semáforo del carnet si corresponde.
    * *When* llega el `01/07/2027` sin renovación, el estado pasa a `Vencido`, mostrando alerta visual roja en ficha, carnet y vista del Delegado, sin bloquear cobranzas.

---

### Épica 3: Cobranzas, Orden Cronológico y Anulaciones
* **HU-06 — Registro de cobro manual con regla cronológica y asignación**
  * **Como** Tesorero o Administrador, **quiero** registrar un pago en efectivo o transferencia de un socio, **para** cancelar sus deudas y emitir su recibo.
  * **Criterios de Aceptación:**
    * *Given* un socio que adeuda cuotas mensuales de `Marzo` y `Abril` y además un `Pago Único (Indumentaria)`,
    * *When* el Tesorero selecciona cobrar **Cuotas Mensuales** por el valor de 1 cuota, el sistema **obliga** a cancelar primero `Marzo` (la más antigua) antes de permitir seleccionar `Abril` (orden cronológico estricto).
    * *When* el socio tiene simultáneamente cuotas mensuales y pagos únicos pendientes, el Tesorero puede **elegir libremente** si el dinero recibido se imputa a cancelar el Pago Único o las Cuotas Mensuales.
    * *Then* no se permiten pagos parciales de una misma cuota; al confirmar, la cuota pasa a `Pagada` y se genera el Recibo PDF correlativo.

* **HU-07 — Conciliación automática de Link de Pago Online**
  * **Como** Socio, **quiero** abonar mis cuotas pendientes desde mi portal mediante link de pago, **para** ponerme al día sin ir a la sede del club.
  * **Criterios de Aceptación:**
    * *Given* un socio con cuotas pendientes/vencidas en su portal (respetando orden cronológico en cuotas mensuales),
    * *When* completa el pago exitosamente en Mercado Pago,
    * *Then* al recibirse la notificación de aprobación de la pasarela, el sistema marca automáticamente la cuota como `Pagada`, registra el método `Link de Pago Online`, emite el recibo PDF y lo envía por correo al socio.

* **HU-08 — Anulación auditable de un pago erróneo**
  * **Como** Administrador o Tesorero, **quiero** anular un cobro cargado por error, **para** corregir la caja y restaurar la deuda del socio sin perder trazabilidad.
  * **Criterios de Aceptación:**
    * *Given* un pago previamente registrado en estado `Confirmado`,
    * *When* el usuario autoriza la acción *"Anular Pago"* ingresando un motivo obligatorio,
    * *Then* el recibo original pasa a estado `Anulado` (conservando su número y registro en auditoría), la cuota vuelve a su estado anterior (`Pendiente` o `Vencida` según la fecha actual) y el monto se descuenta de la recaudación del período (impactando también en el cálculo del 3% para clubes fundadores).

---

### Épica 4: Comunicación y Tablero Gerencial
* **HU-09 — Notificación masiva personalizada por Email y apoyo WhatsApp**
  * **Como** Administrador o Secretario, **quiero** seleccionar un grupo de socios (por estado de deuda, disciplina o categoría) y enviarles una notificación masiva por correo, **para** recordar vencimientos o enviar comunicados institucionales.
  * **Criterios de Aceptación:**
    * *Given* una selección de `N` socios filtrados en el padrón o listado de morosos,
    * *When* el usuario presiona *"Notificar Situación"* o *"Enviar Comunicado"*,
    * *Then* el sistema envía `N` correos electrónicos individuales personalizados (con nombre del socio, detalle exacto de sus cuotas adeudadas si aplica y enlace directo a su portal). Adicionalmente, en cada fila de socio existe un botón individual *"Contactar por WhatsApp"* que abre WhatsApp con el mensaje pre-cargado.

* **HU-10 — Dashboard de efectividad de cobranza y morosidad**
  * **Como** Administrador o Tesorero, **quiero** visualizar en tiempo real el porcentaje de cobros exitosos del mes, lo recaudado por medio de pago y el listado de morosos, **para** tomar decisiones financieras.
  * **Criterios de Aceptación:**
    * *Given* el ingreso al Dashboard principal,
    * *Then* se visualiza: Total Emitido en el período, Total Cobrado (desglosado en Efectivo, Transferencia y Online), % de Efectividad de Cobranza, cantidad de socios `Al día` / `Morosos` / `Suspendidos` y alertas de Aptos Médicos vencidos.

---

## 6. Matriz de Casos Borde (Edge Cases)

| ID | Escenario / Caso Borde | Regla de Negocio Exacta |
| :--- | :--- | :--- |
| **CB-01** | **Cambio de categoría/plan a mitad de mes** (ej. pasa de Escuelita $10k a Competitivo $18k el día 15) | **No se prorratea ni se modifica la cuota ya emitida** del mes en curso. El nuevo valor de cuota entra en vigencia automáticamente en la próxima emisión programada (mes siguiente). |
| **CB-02** | **Socio con múltiples disciplinas** (ej. juega Fútbol y Básquet en el mismo club) | El socio posee un único legajo/carnet, pero se le generan líneas de cuota independientes por cada concepto asignado (ej. Cuota Social + Cuota Fútbol + Cuota Básquet). Cada concepto mantiene su propio orden cronológico de pago. |
| **CB-03** | **Baja de socio a mitad de mes con cuota ya emitida** | Según configuración del club: por defecto la cuota ya emitida permanece `Exigible`. No se generan nuevas cuotas a partir del mes siguiente. |
| **CB-04** | **Pago online recibido sobre una cuota vencida justo cuando cambia el día de recargo** | El monto a cobrar en el link de pago se calcula al momento de generar la intención de pago. Si el link expiró o no se pagó antes del cambio de regla de mora, al generar un nuevo intento toma el monto actualizado con recargo. |
| **CB-05** | **Doble pago accidental (ej. socio paga por Link Online mientras Tesorero carga efectivo)** | Si una cuota ya pasó a `Pagada` por un canal, el sistema bloquea el registro manual duplicado. Si por concurrencia de webhooks ingresaran dos pagos online sobre la misma cuota, el segundo queda registrado como `Saldo a favor del socio` imputable a la próxima cuota, notificando al Administrador. |
| **CB-06** | **Socio sin dirección de Email cargada al momento del alta** | El sistema permite el alta (ej. menor sin mail propio, usando el del tutor), pero si el campo Email está vacío, advierte que no recibirá clave automática ni notificaciones por correo, obligando al Admin/Secretario a entregar la clave temporal manualmente o cargar el correo del tutor. |
| **CB-07** | **Mismo DNI registrado en dos clubes distintos de GREX** | **Permitido.** Como el sistema es *multi-tenant*, el DNI es único **dentro de cada club**, pero una misma persona puede ser socia de Club Olimpo y de otro club que use GREX Socios con cuentas independientes. |
| **CB-08** | **Anulación de un pago en un Club Fundador luego de cerrada la liquidación mensual** | Si el pago pertenecía a un mes ya cerrado (ej. cobrado en Abril, liquidado el 1 de Mayo, anulado el 5 de Mayo), el sistema registra un **Crédito por Anulación (3% del monto anulado)** que se resta automáticamente de la liquidación del mes siguiente (1 de Junio). |
| **CB-09** | **Incumplimiento de pago de comisión 3% el día 11 (Club Fundador)** | El sistema suspende automáticamente el acceso al panel de gestión del club a las 00:00 hs del día 11. Los datos del club permanecen intactos y seguros; apenas se confirma el pago de la liquidación pendiente, el acceso se restablece instantáneamente. |