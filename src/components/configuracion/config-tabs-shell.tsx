"use client";

import {
  Building2,
  CreditCard,
  Layers,
  Scale,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ClubRow, ClubSettingsRow, UserClubRow } from "@/lib/auth/session";
import type {
  Database,
  RequiredDocumentsConfig,
  SemaphoreRulesConfig,
} from "@/types/database";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TabInstitution } from "@/components/configuracion/tab-institution";
import { TabStructure } from "@/components/configuracion/tab-structure";
import { TabBilling } from "@/components/configuracion/tab-billing";
import {
  TabMercadoPago,
  type SafeMercadoPagoStatus,
} from "@/components/configuracion/tab-mercadopago";
import { TabSemaphore } from "@/components/configuracion/tab-semaphore";
import {
  TabTeamPlan,
  type FounderLiveMetrics,
} from "@/components/configuracion/tab-team-plan";

type DisciplineRow = Database["public"]["Tables"]["disciplines"]["Row"];
type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type FeeConceptRow = Database["public"]["Tables"]["fee_concepts"]["Row"];
type SettlementRow = Database["public"]["Tables"]["founder_settlements"]["Row"];

interface ConfigTabsShellProps {
  club: ClubRow;
  settings: ClubSettingsRow;
  appUrl: string;
  disciplines: DisciplineRow[];
  categories: CategoryRow[];
  feeConcepts: FeeConceptRow[];
  mpStatus: SafeMercadoPagoStatus;
  mpConnected?: boolean;
  mpError?: string | null;
  initialTab?: string;
  docsConfig: RequiredDocumentsConfig;
  semaphoreRules: SemaphoreRulesConfig;
  staff: UserClubRow[];
  settlements: SettlementRow[];
  founderLiveMetrics: FounderLiveMetrics;
}

const VALID_TABS = new Set([
  "institucion",
  "estructura",
  "cobranza",
  "mercadopago",
  "semaforo",
  "equipo",
]);

export function ConfigTabsShell({
  club,
  settings,
  appUrl,
  disciplines,
  categories,
  feeConcepts,
  mpStatus,
  mpConnected = false,
  mpError = null,
  initialTab = "institucion",
  docsConfig,
  semaphoreRules,
  staff,
  settlements,
  founderLiveMetrics,
}: ConfigTabsShellProps) {
  const defaultTab = VALID_TABS.has(initialTab) ? initialTab : "institucion";

  return (
    <Tabs defaultValue={defaultTab} className="space-y-6">
      <div className="overflow-x-auto pb-1">
        <TabsList className="inline-flex h-auto w-max min-w-full justify-start gap-1 p-1">
          <TabsTrigger value="institucion" className="gap-1.5 px-3 py-2">
            <Building2 className="size-4" />
            <span>1. Institución</span>
          </TabsTrigger>
          <TabsTrigger value="estructura" className="gap-1.5 px-3 py-2">
            <Layers className="size-4" />
            <span>2. Disciplinas y Cuotas</span>
          </TabsTrigger>
          <TabsTrigger value="cobranza" className="gap-1.5 px-3 py-2">
            <Scale className="size-4" />
            <span>3. Cobranza y Mora</span>
          </TabsTrigger>
          <TabsTrigger value="mercadopago" className="gap-1.5 px-3 py-2">
            <CreditCard className="size-4" />
            <span>4. Mercado Pago</span>
          </TabsTrigger>
          <TabsTrigger value="semaforo" className="gap-1.5 px-3 py-2">
            <ShieldCheck className="size-4" />
            <span>5. Legajo y Semáforo</span>
          </TabsTrigger>
          <TabsTrigger value="equipo" className="gap-1.5 px-3 py-2">
            <Users className="size-4" />
            <span>6. Equipo y Plan GREX</span>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="institucion">
        <TabInstitution club={club} appUrl={appUrl} />
      </TabsContent>

      <TabsContent value="estructura">
        <TabStructure
          disciplines={disciplines}
          categories={categories}
          feeConcepts={feeConcepts}
        />
      </TabsContent>

      <TabsContent value="cobranza">
        <TabBilling settings={settings} />
      </TabsContent>

      <TabsContent value="mercadopago">
        <TabMercadoPago
          settings={settings}
          mpStatus={mpStatus}
          mpConnected={mpConnected}
          mpError={mpError}
        />
      </TabsContent>

      <TabsContent value="semaforo">
        <TabSemaphore
          initialMedicalAlertDays={settings.medical_alert_days}
          initialDocsConfig={docsConfig}
          initialSemaphoreRules={semaphoreRules}
        />
      </TabsContent>

      <TabsContent value="equipo">
        <TabTeamPlan
          club={club}
          settings={settings}
          staff={staff}
          disciplines={disciplines}
          categories={categories}
          settlements={settlements}
          founderLiveMetrics={founderLiveMetrics}
        />
      </TabsContent>
    </Tabs>
  );
}
