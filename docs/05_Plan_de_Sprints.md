# 05_Plan_de_Sprints.md — GREX Socios

**Versión:** 1.0 (Plan de Ejecución Intensivo — 10 Días)  
**Autor:** Project Manager / Scrum Master — GREX Socios  
**Stakeholder / Fundador:** Brian (Presidente Club Olimpo)  
**Documentos Base:** `01_Vision_y_MVP.md`, `02_Reglas_de_Negocio.md`, `03_Pantallas_y_Flujos.md`, `04_Onboarding_y_Migracion.md`  
**Ventana de Ejecución:** 17 de Diciembre al 27 de Diciembre de 2026 (10 días · ~60 horas netas)  
**Hito de Lanzamiento:** 27 de Diciembre — Puesta en producción con Club Olimpo + Apertura cupos 10 Clubes Fundadores.

---

## 1. Estrategia de Ejecución y Ritmo de Trabajo

Dado que contamos con **10 días corridos de dedicación intensiva (6 hs/día)** asistidos por agentes técnicos en **Google Antigravity**, dividimos el desarrollo en **5 Sprints Cortos de 2 días cada uno (12 horas por Sprint)**.

### Regla de Oro de Dependencias (Para no bloquearse)
1. **Nada de UI sin Reglas ni Esquema:** Primero se construye el modelo de datos *multi-tenant* (`club_id`) y las reglas financieras; luego se conectan las pantallas.
2. **Modo de Orquestación en Antigravity (Recomendado):**
   * **Fase de Cimientos (Sprints 1 y 2):** Ejecución **secuencial** (`Tech Lead` -> `Backend` -> `Frontend`) para garantizar integridad en la base de datos y en la lógica de dinero.
   * **Fase de Expansión (Sprints 3 y 4):** Ejecución **en paralelo controlado** (2 agentes trabajando en simultáneo en módulos independientes: ej. Portal del Socio + Comunicaciones/Importador).
   * **Fase de Blindaje (Sprint 5):** Ejecución de `QA` + `Seguridad` + `DevOps` antes de cargar el padrón real de Club Olimpo.

---

## 2. Mapa de Dependencias Críticas

```text
[Sprint 1: Setup + Auth + Multi-Tenant + Config Club]
       │
       ▼
[Sprint 2: Padrón de Socios + Legajo Digital + Semáforo]
       │
       ├──────────────────────────────────────┐
       ▼                                      ▼
[Sprint 3: Motor Cuotas + Cobros Manuales   [Sprint 4A: Portal Socio + Carnet QR
 + Mercado Pago + Recibos PDF + Anulación]   + Checkout Online MP]
       │                                      │
       └──────────────────┬───────────────────┘
                          ▼
[Sprint 4B: Dashboard Gerencial + Emails Masivos + Importador Excel + Liquidación 3%]
                          │
                          ▼
[Sprint 5: Auditoría Seguridad Multi-Tenant + QA End-to-End + Deploy + Carga Club Olimpo]