# 03_Pantallas_y_Flujos.md — GREX Socios

**Versión:** 1.1 (Especificación UI/UX & Arquitectura de Pantallas MVP — Aprobada)  
**Autor:** Product Designer (UI/UX) — GREX Socios  
**Stakeholder / Fundador:** Brian (Presidente Club Olimpo)  
**Documentos Base:** `01_Vision_y_MVP.md`, `02_Reglas_de_Negocio.md`  
**Estado:** Aprobado para Arquitectura Técnica (Tech Lead) y Desarrollo Frontend

---

## 1. Sistema Visual, Principios UX y Paradigma de Dispositivo

1. **Estética Limpia, Moderna y Dual (Modo Claro / Modo Oscuro):**
   * Interfaz minimalista de alto contraste (estilo SaaS moderno) con **Modo Claro por defecto** (fondos blancos/grises suaves para lectura descansada en oficina) y **Modo Oscuro opcional** conmutable desde el perfil del usuario (ideal para uso nocturno o en cancha desde el celular).
   * **Identidad Dinámica por Club (White-Label Ligero):** El encabezado del panel, los recibos PDF y el Carnet Digital adaptan automáticamente el **Escudo/Logo** y el **Color Primario Institucional** configurados por cada club, manteniendo intactos los colores semánticos del semáforo (`Verde Esmeralda`, `Ámbar`, `Rojo Coral`).
2. **Doble Paradigma de Dispositivo:**
   * **Panel Administrativo (Admin / Tesorero / Secretario):** *Desktop-first* (optimizado para PC de secretaría con tablas densas, filtros instantáneos y modales laterales), totalmente responsivo en tablets.
   * **Portal del Socio y Vista Delegado:** *Mobile-first* (diseñado para uso con una sola mano en el celular en la puerta de la cancha o desde casa, sin menús profundos).
3. **Regla de los 2 Clics y Acción Rápida Global (`+ Registrar Cobro`):**
   * Un botón de acción rápida **`[+ Registrar Cobro]`** permanece siempre accesible en la barra superior (y como botón flotante en móvil) para Admin, Tesorero y Secretario habilitado, permitiendo cobrar cualquier cuota por DNI o apellido en menos de 10 segundos sin abandonar la pantalla actual.
4. **Prevención de Errores Financieros por Diseño:**
   * La interfaz impide físicamente acciones inválidas según las reglas de negocio (deshabilita el checkbox de *Abril* si *Marzo* aún no fue seleccionado, bloquea montos parciales y exige motivo escrito antes de habilitar el botón de anulación).

---

## 2. Arquitectura de Información y Navegación por Rol

La barra lateral izquierda del Panel Administrativo renderiza **únicamente** las secciones permitidas para el rol autenticado:

| Sección / Ruta | Administrador | Tesorero | Secretario | Delegado |
| :--- | :---: | :---: | :---: | :---: |
| **1. Inicio (Dashboard)** | Completo (Finanzas + Padrón) | Completo (Finanzas + Mora) | Operativo (Padrón + Papeles) | *Redirige directo a Vista Delegado* |
| **2. Padrón de Socios** | Completo (CRUD + Cobro + Blanqueo) | Lectura + Cobro | Completo (CRUD + Legajo + Blanqueo; Cobro si está habilitado) | **Vista Simplificada** (Solo categorías asignadas, sin dinero) |
| **3. Caja y Cobranzas** | Completo (Cobros + Recibos + Anulaciones) | Completo (Cobros + Recibos + Anulaciones) | Solo si el club habilitó cobro al Secretario | Oculto |
| **4. Comunicaciones** | Envíos masivos (Deuda + Institucionales) | Solo avisos de deuda | Envíos masivos (Papeles + Institucionales) | Oculto |
| **5. Configuración del Club** | Completo (6 pestañas + Plan/3%) | Oculto | Oculto | Oculto |

---

## 3. Panel Administrativo — Wireframes Textuales y Estructura de Pantallas

### 3.1. Acceso Administrativo y Pantalla de Suspensión SaaS
* **Pantalla `A-01`: Login Administrativo**
  * **Layout:** Tarjeta centrada sobre fondo neutro con marca **GREX Socios**.
  * **Campos:** Email institucional, Contraseña (con botón ver/ocultar), enlace *"¿Olvidaste tu contraseña?"*.
  * **Acción Principal:** Botón `[Ingresar al Panel]`.
* **Pantalla `A-02`: Bloqueo por Liquidación Fundadores Vencida (Día 11+)**
  * **Trigger:** Club Fundador con liquidación del 3% impaga al día 11 del mes.
  * **Layout:** Pantalla completa de bloqueo suave (sin sidebar) con aviso claro de suspensión temporal.
  * **Contenido:** Resumen del período adeudado, monto exacto del 3% calculado sobre cobros netos, datos de transferencia / link de pago a GREX y botón `[Informar / Abonar Liquidación]`.
  * **Nota UX:** Se aclara explícitamente que los datos de los socios están intactos y el acceso se restablece al confirmar el pago.

---

### 3.2. Pantalla `A-03`: Dashboard Gerencial (Inicio)
Diseñado para responder en 3 segundos: *¿Cuánta plata entró? ¿Quién debe? ¿Qué papeles vencen?*

* **Barra Superior Fija (Header Global — Presente en todo el panel):**
  * Izquierda: Escudo y Nombre del Club + Badge de Plan (ej. `Club Fundador · Corte 3%`).
  * Centro: **Buscador Global Rápido (`Ctrl + K`)** por Nombre, Apellido o DNI (abre la ficha del socio al instante).
  * Derecha: **Botón Primario Global `[+ Registrar Cobro]`** (visible según rol), selector rápido de tema (`Sol / Luna` para Modo Claro/Oscuro) y menú de usuario (Nombre, Rol, Cerrar sesión).
* **Fila 1 — Tarjetas KPI (4 columnas):**
  1. **Recaudado del Mes:** `$X.XXX.XXX` (Subtexto: *vs. $X.XXX.XXX emitido esperado*).
  2. **Efectividad de Cobranza:** `XX,X%` con barra de progreso visual.
  3. **Estado del Padrón:** Contadores cliqueables -> `XXX Al día` (Verde) · `XX Morosos` (Ámbar) · `X Suspendidos` (Rojo). *(Al hacer clic, filtra directo el Padrón).*
  4. **Alertas Documentales:** `XX Aptos Médicos vencidos` · `XX Por vencer`. *(Cliqueable hacia filtro documental).*
* **Fila 2 — Desglose y Acción Rápida (2 columnas):**
  * **Columna Izquierda (Desglose por Medio de Pago):** Gráfico de barras horizontales simples: `Efectivo ($ / %)`, `Transferencia ($ / %)`, `Link Online MP ($ / %)`.
  * **Columna Derecha (Acciones Rápidas y Últimos Movimientos):**
    * Botones directos: `[+ Nuevo Socio]`, `[Enviar Aviso a Morosos]`.
    * Lista compacta de los últimos 5 recibos emitidos con enlace directo al comprobante PDF.

---

### 3.3. Pantalla `A-04`: Padrón de Socios
* **Encabezado:** Título *"Padrón de Socios (Total Activos: XXX)"* + Botón primario `[+ Nuevo Socio]` + Botón secundario `[Exportar CSV]`.
* **Barra de Filtros Combinables (en una sola línea):**
  * Input de búsqueda (Nombre o DNI).
  * Selector `Estado Institucional`: *Activos (por defecto)* / *Inactivos-Baja* / *Todos*.
  * Selector `Solvencia`: *Todos* / *Al día* / *Morosos* / *Suspendidos*.
  * Selector `Disciplina` -> `Categoría` (en cascada).
  * Selector `Semáforo Carnet`: *Todos* / *Verde* / *Amarillo* / *Rojo*.
* **Tabla Principal (Columnas optimizadas):**
  1. **Semáforo:** Punto de color (`Verde` / `Amarillo` / `Rojo`) con tooltip explicativo al pasar el mouse (ej. *"Rojo: 2 cuotas vencidas + Apto médico vencido"*).
  2. **Socio:** Apellido y Nombre + DNI debajo en texto secundario.
  3. **Disciplina / Categoría:** Etiquetas (chips) de sus actividades (ej. `Fútbol · Sub-15`, `Cuota Social`).
  4. **Estado Financiero:** Badge (`Al día` / `Moroso - $XX.XXX` / `Suspendido`).
  5. **Apto Médico:** Badge (`Vigente` / `Por vencer (12d)` / `Vencido` / `Faltante`).
  6. **Acciones Rápidas (Iconos en fila):**
     * `[Cobrar]` (Abre Modal `M-01` precargado con ese socio).
     * `[WhatsApp]` (Abre WhatsApp Web/App con mensaje personalizado y link a su portal).
     * `[Ver Ficha]` (Abre Pantalla `A-05`).

---

### 3.4. Pantalla `A-05`: Ficha Integral 360° del Socio
* **Cabecera Fija (Sticky Header):**
  * Avatar/Foto + Nombre Completo + N° Socio + DNI + Badge `Activo` / `Inactivo`.
  * Indicador grande del **Semáforo del Carnet Digital** (`Habilitado` / `Atención` / `Inhabilitado`) con desglose de motivos.
  * Botones de acción superior: `[Registrar Cobro]` (Primario), `[WhatsApp]`, `[Enviar Email]`, `[Más acciones ▾]` (*Blanquear contraseña*, *Dar de baja / Reincorporar*).
* **Navegación por Pestañas (4 Tabs):**
  * **Tab 1: Cuenta Corriente y Cuotas (Abierta por defecto)**
    * Resumen superior: *Deuda Exigible Total ($)* | *Próximo Vencimiento ($)* | *Saldo a Favor ($)*.
    * Botón `[+ Asignar Pago Único]` (ej. Indumentaria, Seguro).
    * **Tabla de Obligaciones:** Columnas: *Concepto* (Cuota Social, Cuota Fútbol, Pago Único), *Período*, *Vencimiento*, *Monto Base*, *Recargo Mora*, *Total*, *Estado* (`Pendiente`, `Vencida`, `Pagada`, `Anulada`), *Acción* (`[Cobrar]` o `[Descargar Recibo PDF]`).
  * **Tab 2: Legajo Digital (Papeles)**
    * Tarjetas individuales por cada ítem documental configurado por el club (ej. *Apto Médico*, *DNI Frente y Dorso*, *Autorización Menores*).
    * Cada tarjeta muestra: Estado (`Vigente`, `Por vencer`, `Vencido`, `Faltante`), Fecha de vencimiento (si aplica), botón `[Ver / Descargar Archivo]` y botón `[Subir / Actualizar Archivo]`.
  * **Tab 3: Disciplinas y Cuotas Asignadas**
    * Lista de cuotas recurrentes activas del socio (Mensuales, Semestrales, Anuales) con botón `[Cambiar Categoría / Plan]`.
    * *Banner informativo visible al editar:* *"Los cambios de categoría o valor de cuota se aplicarán automáticamente a partir de la próxima emisión mensual, sin modificar cuotas ya generadas."*
  * **Tab 4: Datos Personales y Contacto**
    * Datos filiatorios, teléfono WhatsApp, Email de acceso al portal, datos del Tutor/Padre (para menores) y notas internas.

---

### 3.5. Modal `M-01`: Registro de Cobro Rápido (Con Regla Cronológica)
Componente crítico accesible desde el botón global **`[+ Registrar Cobro]`** o desde cualquier fila de socio.

* **Paso 1 — Selección de Socio (Autofocus inmediato si se abrió desde el botón global):** Autocompletado instantáneo por Nombre, Apellido o DNI.
* **Paso 2 — Selección de Deudas a Cancelar (Dividido en 2 bloques claros):**
  * **Bloque A: Cuotas Recurrentes (Orden Cronológico Obligatorio):**
    * Lista ordenada de más antigua a más reciente.
    * **Comportamiento UI:** Solo está habilitado el checkbox de la **cuota más antigua impaga** de cada concepto. Las cuotas posteriores aparecen con candado visual y tooltip: *"Debes seleccionar primero la cuota de [Mes Anterior]"*. Al tildar la primera, se habilita la segunda, y así sucesivamente.
    * No existe campo para editar el monto (evita pagos parciales).
  * **Bloque B: Pagos Únicos Pendientes (Selección Libre):**
    * Checkboxes independientes: el tesorero puede tildar un Pago Único sin necesidad de cancelar primero las cuotas mensuales (y viceversa).
* **Paso 3 — Medio de Pago y Confirmación:**
  * Selector segmentado: `( ) Efectivo` | `( ) Transferencia Bancaria`.
  * Campo opcional: *Referencia / N° Comprobante bancario* (visible si elige Transferencia).
  * **Total a Cobrar en grande:** `$XX.XXX`.
  * Botones: `[Confirmar Cobro y Generar Recibo]` (Primario) | `[Cancelar]`.
* **Post-Confirmación Inmediata:** Muestra toast/modal de éxito con 2 acciones directas: `[Descargar Recibo PDF]` y `[Enviar Recibo por WhatsApp]`.

---

### 3.6. Pantalla `A-06`: Caja, Movimientos y Anulaciones
* **Resumen de Caja Filtrable por Rango de Fechas:** Total Efectivo | Total Transferencias | Total Links Online | Total Anulado.
* **Tabla de Recibos:** N° Recibo correlativo, Fecha y hora, Socio, Conceptos abonados, Medio de pago, Usuario que cobró, Estado (`Confirmado` / `Anulado`).
* **Flujo de Anulación (Modal `M-02`):**
  * Al hacer clic en `[Anular]` sobre un recibo confirmado:
  * **Advertencia visual:** *"Esta acción revertirá las cuotas asociadas a estado Pendiente/Vencida y descontará el monto de la recaudación. El recibo quedará registrado como Anulado en el historial."*
  * **Campo Obligatorio:** *Motivo de anulación* (mínimo 10 caracteres).
  * Botón destructivo rojo: `[Confirmar Anulación]`.

---

### 3.7. Pantalla `A-07`: Comunicaciones (Envío Masivo por Email)
* **Paso 1 — Destinatarios (Segmentación Rápida):**
  * Opciones rápidas: `Todos los socios activos` | `Socios con cuotas vencidas (Morosos/Suspendidos)` | `Aptos médicos vencidos o por vencer` | `Por Disciplina / Categoría`.
  * Contador dinámico en vivo: *"Se enviará a **142 socios** con email válido (3 socios sin email cargado serán omitidos — [Ver listado])"*.
* **Paso 2 — Plantilla y Contenido:**
  * Selector de plantilla: *Recordatorio de Vencimiento*, *Aviso de Mora*, *Renovación de Apto Médico*, *Comunicado Institucional Libre*.
  * Variables dinámicas insertables con 1 clic: `{Nombre_Socio}`, `{Detalle_Deuda}`, `{Total_Adeudado}`, `{Link_Portal}`.
  * Vista previa en tiempo real de cómo lo verá el socio en su celular.
* **Acción:** Botón `[Enviar Correos Ahora]`.

---

### 3.8. Pantalla `A-08`: Configuración del Club (Solo Rol Administrador)
Organizada en **6 pestañas claras** con valores por defecto ya precargados:

1. **Institución:** Nombre del club, Escudo/Logo, Color institucional, Datos de contacto para recibos.
2. **Disciplinas y Categorías:** Árbol editable de Disciplinas (ej. Fútbol, Patín) -> Categorías (ej. Sub-15, Primera) y catálogo de **Conceptos de Cuota** (Mensual, Semestral con fecha inicio/vencimiento fija, Anual, Pago Único).
3. **Reglas de Cobranza y Mora:**
   * Día de emisión mensual (`1` a `28`).
   * Día de vencimiento estándar (`1` a `28`).
   * Recargo post-vencimiento: `Sin recargo` / `Porcentaje (%)` / `Monto fijo ($)`.
   * Días para pasar a `Moroso` (def. `1`) y días para `Suspendido` (def. `60` o desactivado).
   * Regla ante baja a mitad de mes: `Mantener cuota emitida exigible` vs. `Anular cuota no vencida`.
4. **Pasarela Online (Mercado Pago):**
   * Estado de conexión OAuth (`Conectado a cuenta: [Nombre Cuenta MP Club]` / Botón `[Vincular Mercado Pago]`).
   * Porcentaje de recargo opcional por pago online (`0%` por defecto, editable).
5. **Legajo y Semáforo del Carnet:**
   * Checklist de documentos requeridos (Apto Médico, DNI, Autorización, Ficha Liga) + Días de aviso previo para `Por vencer` (def. `30`).
   * **Configurador Visual del Semáforo:** Qué condiciones disparan `ROJO` (ej. `>= 1` cuota vencida o Apto Médico vencido) y qué condiciones disparan `AMARILLO` (ej. Apto por vencer o falta foto DNI).
6. **Equipo, Roles y Suscripción GREX:**
   * Gestión de usuarios internos (`Administrador`, `Tesorero`, `Secretario`, `Delegado` con selector de categorías asignadas) + Switch *"Permitir que el Secretario registre cobros"*.
   * **Bloque Plan GREX:** Muestra estado actual (ej. *Plan Fundador: Día 42 de 90 — Comisión 3%*), tabla de liquidaciones mensuales (del 1 al 10 de cada mes) y botón de pago.

---

### 3.9. Pantalla `A-09`: Vista Simplificada para Rol `Delegado` (Mobile-First)
* **Interfaz ultra limpia (sin montos en pesos, sin configuración, sin edición):**
* **Cabecera:** Nombre del Delegado + Badge con sus categorías asignadas (ej. *Fútbol · Sub-15 y Sub-17*).
* **Buscador + Filtro Rápido:** `[Todos (45)]` | `[Habilitados Verde (38)]` | `[Atención Amarillo (4)]` | `[Inhabilitados Rojo (3)]`.
* **Tarjetas de Jugadores:**
  * Foto + Nombre + Categoría.
  * **Semáforo grande a la derecha** (`Verde` / `Amarillo` / `Rojo`) + etiqueta clara del motivo (ej. *"Apto Médico Vencido"* o *"Cuota vencida"* — sin exponer deuda exacta).

---

## 4. Portal del Socio y Carnet Digital (Mobile-First)

Diseñado como una **Web App progresiva liviana** accesible desde cualquier navegador móvil sin instalación, con soporte para Modo Claro/Oscuro.

### 4.1. Pantalla `S-01`: Ingreso del Socio
* **Cabecera:** Escudo y Nombre del Club.
* **Campos:**
  * `DNI (sin puntos)` (Teclado numérico automático en móvil).
  * `Contraseña` (Con enlace *"¿Olvidaste tu contraseña?"* que envía enlace de restablecimiento al email registrado en su ficha).
* **Acción:** Botón grande `[Ingresar a mi Portal]`.
* *Flujo Primer Ingreso:* Si entra con la clave temporal generada en el alta, muestra un banner sugerido para personalizar su contraseña en 1 paso desde `Mi Perfil`.

---

### 4.2. Pantalla `S-02`: Carnet Digital (Pantalla Principal Post-Login)
Es la primera pantalla que ve el socio al entrar, pensada para exhibir en la puerta del club o al entrenador con claridad absoluta.

* **Estructura Visual (Tarjeta Vertical Tipo Credencial Oficial):**
  * **Franja Superior Institucional:** Logo del Club + Nombre del Club + N° de Socio (en el color primario del club).
  * **Cuerpo Central:** Foto del socio + Nombre y Apellido + DNI + Disciplina(s) y Categoría(s).
  * **Código QR de Identificación:** QR centrado y nítido que codifica el identificador único del socio dentro del club (listo para lectura rápida con cámara de celular o futuros lectores de portería).
  * **Banner Semáforo (Protagonista Visual):**
    * **VERDE:** Fondo verde esmeralda · Ícono Check · *"HABILITADO — Cuotas y documentación al día"*.
    * **AMARILLO:** Fondo ámbar · Ícono Alerta · *"ATENCIÓN — Revisá tu documentación o cuotas próximas a vencer"*.
    * **ROJO:** Fondo rojo coral · Ícono Cruz · *"INHABILITADO — Tenés cuotas vencidas o documentación pendiente"*.
  * **Detalle Desplegable del Estado (Debajo del carnet):**
    * Check verde / rojo individual por cada requisito configurado por el club (ej. `✔ Cuotas sociales`, `✖ Apto Médico (Venció el 10/11/2026)`, `✔ Foto DNI`).
* **Barra de Navegación Inferior (Bottom Nav — 3 Ítems fijos):**
  * `[Mi Carnet]` | `[Mis Cuotas]` | `[Mi Perfil]`

---

### 4.3. Pantalla `S-03`: Mis Cuotas y Pagos Online
* **Bloque 1 — Deuda Pendiente / A Pagar:**
  * Lista de cuotas `Vencidas` y `Pendientes`.
  * **Regla Cronológica Aplicada en UI:** Si debe *Marzo* y *Abril*, el botón `[Pagar]` solo está activo en *Marzo* (la más antigua), o puede tocar `[Pagar Todo ($XX.XXX)]`.
  * **Desglose Transparente antes de ir a Mercado Pago (Bottom Sheet `S-04`):**
    * Concepto: *Cuota Social Marzo 2026* -> `$15.000`
    * *(Si el club configuró recargo por mora)* Recargo por mora -> `$1.500`
    * *(Si el club configuró recargo online)* Costo de servicio pago online (5%) -> `$825`
    * **Total a abonar:** `$17.325`
    * Botón primario: `[Ir a pagar con Mercado Pago]`.
* **Bloque 2 — Historial de Pagos y Recibos:**
  * Lista cronológica de cuotas pagadas con fecha, medio de pago y botón directo `[Descargar Recibo PDF]`.

---

### 4.4. Pantalla `S-05`: Mi Perfil y Seguridad
* Datos de contacto registrados en el club (Email y Teléfono — lectura con aviso *"Si cambiaste tu email o teléfono, avisá en secretaría"*).
* Preferencia visual: Switch rápido `Modo Claro / Modo Oscuro`.
* Sección **Cambiar Contraseña:** Contraseña actual -> Nueva contraseña -> Confirmar nueva contraseña -> `[Guardar Nueva Clave]`.
* Botón `[Cerrar Sesión]`.

---

## 5. Flujos Críticos de Usuario (User Flows)

### Flujo 1: Alta de Socio y Primer Acceso
1. Admin/Secretario completa formulario `[+ Nuevo Socio]` (Nombre, Apellido, DNI, Email, Categorías/Cuotas) -> `[Guardar Socio]`.
2. Sistema valida DNI único dentro del club, genera contraseña temporal aleatoria y dispara Email de bienvenida.
3. UI muestra modal de confirmación con las credenciales generadas por única vez (útil si el socio es menor sin email propio y el padre está presente en secretaría) + botón `[Copiar datos para WhatsApp]`.
4. Socio abre el link en su celular, ingresa DNI + clave temporal y accede al instante a su Carnet Digital con su QR y semáforo.

### Flujo 2: Cobro Online del Socio y Conciliación Automática
1. Socio entra a `Mis Cuotas` -> toca `[Pagar]` en su cuota más antigua -> revisa desglose (incluyendo recargo online si aplica) -> toca `[Ir a pagar con Mercado Pago]`.
2. Completa pago en checkout oficial de Mercado Pago (dinero va directo a la cuenta del club).
3. Webhook confirma aprobación -> Sistema marca cuota como `Pagada`, emite Recibo PDF correlativo, actualiza Semáforo del Carnet a `Verde` (si no hay otros bloqueos) y envía recibo por Email al socio.

---

## 6. Guía de UX Writing (Microcopys del Sistema)

* **Tono de voz:** Claro, directo, respetuoso y sin tecnicismos bancarios ni legales innecesarios.
* **Botones de Acción:** Siempre verbo en infinitivo + objeto concreto (`Registrar cobro`, `Descargar recibo PDF`, `Blanquear contraseña`, `Anular recibo`). Evitar genéricos como `Aceptar` o `Procesar`.

### Tabla de Mensajes Clave y Estados Vacíos (Empty States)

| Contexto | Pantalla / Componente | Texto Exacto (UX Writing) |
| :--- | :--- | :--- |
| **Empty State: Sin deudas** | Portal del Socio (`Mis Cuotas`) | *"¡Estás al día! No tenés cuotas pendientes ni vencidas en este momento."* |
| **Empty State: Padrón vacío** | Panel Admin (`Padrón` - Club nuevo) | *"Todavía no cargaste socios en el padrón. Creá el primero manualmente o importá tu planilla para empezar."* + `[+ Cargar Primer Socio]` |
| **Empty State: Filtro sin resultados** | Panel Admin (`Padrón` / `Caja`) | *"No encontramos socios que coincidan con los filtros aplicados."* + `[Limpiar filtros]` |
| **Bloqueo orden cronológico** | Modal Cobro / Portal Socio | *"Para mantener el orden de tu cuenta, primero debés abonar la cuota más antigua ([Mes/Año])."* |
| **Confirmación de baja** | Ficha del Socio (`Dar de baja`) | *"¿Dar de baja a [Nombre]? No se le generarán nuevas cuotas a partir del próximo mes. Su historial y deudas anteriores se conservarán."* |
| **Blanqueo de contraseña** | Ficha del Socio (`Admin/Sec`) | *"Se generó una nueva contraseña temporal para [Nombre] y se envió a [email@dominio.com]. Clave temporal: [XXXXXX]"* |
| **Error de login socio** | Login Portal Socio | *"El DNI o la contraseña no coinciden. Verificá los datos o tocá 'Olvidé mi contraseña' para recibir una nueva en tu correo."* |
| **Alerta Apto Médico vencido** | Carnet Digital / Delegado | *"Apto médico vencido el [DD/MM/AAAA]. Presentá el certificado renovado en secretaría para regularizar tu habilitación."* |