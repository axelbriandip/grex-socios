# 01_Vision_y_MVP.md — GREX Socios

**Versión:** 1.0 (Definición Oficial MVP)  
**Autor:** Product Manager — GREX Socios  
**Stakeholder / Fundador:** Brian (Presidente Club Olimpo / Creador Ecosistema GREX)  
**Estado:** Aprobado — Listo para Análisis Funcional (Business Analyst)

---

## 1. Visión del Producto y Ecosistema

**GREX Socios** es una plataforma SaaS B2B *multi-tenant* diseñada para modernizar, ordenar y automatizar la gestión administrativa, documental y financiera de clubes deportivos.

Forma parte de la suite vertical **Ecosistema GREX** para instituciones deportivas:
1. **Grex Club** *(Activo)*: Sitios web auto-administrables para clubes.
2. **Grex Socios** *(En construcción — Foco actual)*: Gestión integral de socios/jugadores, legajos digitales, cobranzas y carnet digital.
3. **Grex Tienda** *(Futuro)*: E-commerce e indumentaria oficial para clubes.
4. **Grex Torneo** *(Futuro)*: Gestión de ligas, fixtures y competencias.

### Propuesta de Valor
* **Para la Comisión Directiva / Administración del Club:** Reemplaza planillas de Excel dispersas, cuadernos y talonarios físicos por un panel centralizado, simple y ordenado. Permite visualizar en segundos quién está al día, quién debe, qué documentación vence y ejecutar cobranzas masivas sin fricción.
* **Para el Socio / Jugador / Padre:** Transparencia y autogestión sin barreras técnicas (sin descargar apps pesadas ni recordar contraseñas complejas) para consultar su estado de cuenta, descargar recibos y exhibir su carnet digital desde el celular.

---

## 2. Cliente Ideal (ICP) y Mercado Objetivo

* **Mercado Geográfico Inicial:** Argentina (adaptado a la realidad operativa de clubes locales, medios de pago nacionales y normativa documental deportiva).
* **Segmento Principal:** Clubes deportivos de barrio, clubes sociales y deportivos, y entidades amateur/semi-profesionales.
* **Escalabilidad de Tamaño:** Arquitectura flexible diseñada para adaptarse tanto a clubes pequeños (**~50 socios**, 1 disciplina, 1 categoría) como a clubes grandes (**+2.000 socios**, múltiples disciplinas y múltiples categorías por disciplina).
* **Primer Cliente Piloto (Laboratorio Real):** **Club Olimpo** (validación en producción real antes de la comercialización masiva).

---

## 3. Modelo de Negocio y Estrategia Go-To-Market

### 3.1. Estrategia de Lanzamiento: "Promo Clubes Fundadores"
Para eliminar cualquier barrera de entrada y validar el producto rápidamente en el mercado:
* **Cupo limitado:** Exclusivo para los **primeros 10 clubes fundadores** que se sumen a la plataforma.
* **Condición comercial (primeros 3 meses):** Durante sus primeros **90 días** de operación, estos 10 clubes no abonan cuota fija mensual; pagan únicamente un **3% sobre el monto total de los cobros exitosos registrados en el sistema** (aplica a cualquier medio de pago: efectivo, transferencia o link de pago online).
* **Transición:** Una vez completados los primeros 10 clubes fundadores (para nuevos clientes) y transcurridos los 3 meses iniciales de cada fundador, el club migra automáticamente al esquema estándar de suscripción mensual según su cantidad de socios activos.

### 3.2. Planes Estándar de Suscripción Mensual
Una vez finalizada la etapa de lanzamiento, GREX Socios opera mediante suscripción mensual escalonada por tramos de socios activos:

| Plan | Rango de Socios Activos | Valor Mensual (ARS) |
| :--- | :--- | :--- |
| **Plan Semilla** | Hasta 150 socios | **$50.000 / mes** |
| **Plan Club** | De 151 a 500 socios | **$100.000 / mes** |
| **Plan Pro** | De 501 a 1.000 socios | **$150.000 / mes** |
| **Plan Institucional** | Más de 1.000 socios | **A medida (Cotización personalizada)** |

---

## 4. Alcance del Producto: MVP (Versión 1.0) vs. Roadmap

### 4.1. Qué ENTRA en el MVP (Indispensable para lanzar y vender)

#### Módulo A: Estructura del Club y Padrón Flexible
* Configuración *multi-tenant* por club (logo, datos institucionales, identidad básica).
* Jerarquía organizativa flexible: **Disciplinas** (ej. Fútbol, Básquet, Patín) -> **Categorías** (ej. Primera, Sub-15, Infantiles). Soporta clubes monodisciplina de 1 categoría o clubes multidisciplinarios complejos.
* Ficha integral del Socio/Jugador: datos personales, contacto (Email y WhatsApp), datos de tutor/padre (para menores), asignación a una o varias disciplinas/categorías y estado operativo (Activo, Inactivo/Baja).

#### Módulo B: Legajo Digital y Documentación
* Carga, almacenamiento y visualización de documentos adjuntos por socio:
  * **Apto médico / Ficha médica:** Con fecha de vencimiento y alerta visual automática cuando está próximo a vencer o vencido.
  * **Documento de Identidad (DNI):** Foto de frente y dorso.
  * **Autorizaciones y Fichas:** Autorizaciones de menores/viajes y fichas de inscripción o liga.

#### Módulo C: Gestión de Cuotas y Cobranzas
* **Flexibilidad de conceptos de cobro:**
  * Asignación de **múltiples cuotas recurrentes** a un mismo socio (ej. Cuota Social + Cuota Deportiva Fútbol + Cuota Deportiva Patín) con periodicidad mensual, semestral o anual.
  * Creación de **pagos únicos adicionales** (ej. inscripción, seguro anual, indumentaria, bono contribución, rifa).
* **Medios de pago soportados en V1:**
  * Registro manual en panel administrativo de **Efectivo** y **Transferencia bancaria** (con opción de registrar referencia/comprobante).
  * Generación de **Link de Pago online** (integración con pasarela local, ej. Mercado Pago) con conciliación automática al acreditarse el pago.
* **Comprobantes:** Generación automática de **Recibo interno en PDF** (comprobante no fiscal con logo del club, numeración correlativa y detalle de conceptos abonados).

#### Módulo D: Portal del Socio y Carnet Digital (Vista Sin Fricción)
* Acceso directo y simple desde el navegador móvil (vía DNI y/o link directo, sin registro complejo de usuario/contraseña):
  * **Carnet Digital:** Foto, nombre completo, número de socio, disciplina/categoría y semáforo visual de estado (Al día / Con deuda / Apto médico vencido).
  * **Estado de Cuenta:** Historial de cuotas pagas, pendientes y vencidas, con acceso directo para abonar mediante link de pago y descargar recibos en PDF.

#### Módulo E: Comunicación Club -> Socio
* **Motor Principal — Email Masivo Personalizado y Automático (Costo ~0):**
  * Selección masiva o segmentada de socios (ej. todos los morosos, una disciplina o categoría específica) para disparar con un solo clic correos individuales y personalizados (nombre del socio, detalle exacto de su deuda, recibos PDF adjuntos y link directo a su portal/carnet).
  * Envío de comunicados institucionales generales o segmentados.
* **Canal Complementario — Botón de WhatsApp (Click-to-Chat sin costo de API):**
  * Botón de acción rápida en la ficha individual del socio para abrir WhatsApp Web/App con un mensaje pre-armado para casos puntuales o atención directa, sin incurrir en costos por mensaje de API oficial.

#### Módulo F: Tablero e Informes Gerenciales
* Dashboard principal para la administración del club con métricas claras en tiempo real:
  * Total recaudado en el período vs. Total esperado (% de efectividad de cobranza).
  * Listado accionable de **Morosos** y socios pendientes de pago (filtrable por disciplina, categoría y antigüedad de deuda).
  * Reporte de alertas de documentación vencida (aptos médicos).

---

### 4.2. Qué QUEDA FUERA del MVP (Roadmap Fases 2 y 3)

Para garantizar un lanzamiento rápido y evitar sobre-ingeniería, las siguientes funcionalidades se postergan explícitamente:

* **Versión 2.0 (Automatización Financiera y Comunicación Multicanal):**
  * **Débito Automático recurrente** (adhesión con CBU y tarjetas de crédito/débito). *(Prioridad #1 post-MVP)*.
  * Integración con **WhatsApp Business API oficial** para notificaciones masivas automatizadas por WhatsApp.
  * Grupos familiares (un titular responsable que agrupa y abona las cuotas de varios socios/hijos con reglas de descuento automático).
* **Versión 3.0 (Escala y Ecosistema GREX):**
  * Facturación electrónica oficial integrada con **ARCA (ex AFIP)**.
  * Control de acceso físico en portería/molinetes mediante lectura QR del carnet digital.
  * App móvil nativa (iOS / Android) y conexión unificada (SSO) con **Grex Club**, **Grex Tienda** y **Grex Torneo**.

---

## 5. Criterios de Éxito del MVP (Validación)

El MVP se considerará validado y listo para incorporar a los **10 Clubes Fundadores** cuando, tras implementarse en el **Club Olimpo** durante un ciclo operativo completo (30 días):
1. El padrón activo y los legajos digitales (DNI, apto médico, autorizaciones) estén cargados y consultables en segundos desde el panel administrativo.
2. Se complete un ciclo mensual real de emisión de cuotas, envío masivo de notificaciones personalizadas por email y cobranza (registrando efectivo, transferencias y links de pago) sin errores de cálculo en los saldos ni en el cálculo del 3% de liquidación.
3. Los socios puedan visualizar su carnet digital y estado de cuenta desde su celular sin fricción ni necesidad de soporte técnico constante.