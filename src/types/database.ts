/**
 * GREX Socios — Tipos TypeScript alineados 1:1 con el esquema SQL de Supabase.
 * Fuente de Verdad: /supabase/migrations/0001_initial_schema.sql
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ClubPlanType =
  | "founder_3pct"
  | "semilla"
  | "club"
  | "pro"
  | "institucional";

export type ClubSaasStatus = "active" | "suspended_saas";

export type OnLeaveFeePolicy = "keep_exigible" | "void_not_overdue";

export type LateFeeType = "none" | "percentage" | "fixed_amount";

export type ClubUserRole = "admin" | "treasurer" | "secretary" | "delegate";

export type FeePeriodicity = "monthly" | "semiannual" | "annual" | "one_time";

export type MemberStatus = "active" | "inactive";

export type MemberFinancialStatus = "up_to_date" | "moroso" | "suspended";

export type SemaphoreStatus = "green" | "yellow" | "red";

export type MemberDocStatus = "missing" | "valid" | "expiring_soon" | "expired";

export type ObligationKind = "recurrent" | "one_time";

export type ObligationStatus = "pending" | "overdue" | "paid" | "voided";

export type PaymentMethod = "cash" | "transfer" | "mercadopago";

export type ReceiptStatus = "confirmed" | "voided";

export type FounderSettlementStatus = "pending" | "paid" | "overdue_suspended";

export type CommunicationChannel = "email";

export interface RequiredDocumentConfigItem {
  label: string;
  enabled: boolean;
  has_expiration: boolean;
}

export interface RequiredDocumentsConfig {
  apto_medico: RequiredDocumentConfigItem;
  dni: RequiredDocumentConfigItem;
  autorizacion_menores: RequiredDocumentConfigItem;
  ficha_liga: RequiredDocumentConfigItem;
  [docType: string]: RequiredDocumentConfigItem;
}

export interface SemaphoreRulesConfig {
  red: {
    min_overdue_obligations: number;
    critical_docs_expired_or_missing: string[];
    suspended_triggers_red: boolean;
    inactive_triggers_red: boolean;
  };
  yellow: {
    warn_docs_expiring_soon: string[];
    warn_docs_missing: string[];
    pending_obligation_triggers_yellow: boolean;
  };
}

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      platform_admins: {
        Row: {
          auth_user_id: string;
          email: string;
          full_name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          auth_user_id: string;
          email: string;
          full_name: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          auth_user_id?: string;
          email?: string;
          full_name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      clubs: {
        Row: {
          id: string;
          slug: string;
          name: string;
          logo_url: string | null;
          primary_color: string;
          contact_email: string | null;
          contact_phone: string | null;
          address: string | null;
          plan_type: ClubPlanType;
          founder_started_at: string | null;
          founder_ends_at: string | null;
          saas_status: ClubSaasStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          logo_url?: string | null;
          primary_color?: string;
          contact_email?: string | null;
          contact_phone?: string | null;
          address?: string | null;
          plan_type?: ClubPlanType;
          founder_started_at?: string | null;
          founder_ends_at?: string | null;
          saas_status?: ClubSaasStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          logo_url?: string | null;
          primary_color?: string;
          contact_email?: string | null;
          contact_phone?: string | null;
          address?: string | null;
          plan_type?: ClubPlanType;
          founder_started_at?: string | null;
          founder_ends_at?: string | null;
          saas_status?: ClubSaasStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      club_counters: {
        Row: {
          club_id: string;
          last_member_number: number;
          last_receipt_number: number;
          updated_at: string;
        };
        Insert: {
          club_id: string;
          last_member_number?: number;
          last_receipt_number?: number;
          updated_at?: string;
        };
        Update: {
          club_id?: string;
          last_member_number?: number;
          last_receipt_number?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "club_counters_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: true;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
      club_integrations: {
        Row: {
          club_id: string;
          mp_user_id: string | null;
          mp_account_name: string | null;
          mp_access_token: string | null;
          mp_refresh_token: string | null;
          mp_token_expires_at: string | null;
          mp_connected_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          club_id: string;
          mp_user_id?: string | null;
          mp_account_name?: string | null;
          mp_access_token?: string | null;
          mp_refresh_token?: string | null;
          mp_token_expires_at?: string | null;
          mp_connected_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          club_id?: string;
          mp_user_id?: string | null;
          mp_account_name?: string | null;
          mp_access_token?: string | null;
          mp_refresh_token?: string | null;
          mp_token_expires_at?: string | null;
          mp_connected_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "club_integrations_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: true;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
      club_settings: {
        Row: {
          club_id: string;
          emission_day: number;
          due_day: number;
          on_leave_fee_policy: OnLeaveFeePolicy;
          late_fee_type: LateFeeType;
          late_fee_value: number;
          days_to_moroso: number;
          days_to_suspended: number | null;
          medical_alert_days: number;
          online_payment_surcharge_pct: number;
          secretary_can_collect: boolean;
          required_documents_config: Json;
          semaphore_rules: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          club_id: string;
          emission_day?: number;
          due_day?: number;
          on_leave_fee_policy?: OnLeaveFeePolicy;
          late_fee_type?: LateFeeType;
          late_fee_value?: number;
          days_to_moroso?: number;
          days_to_suspended?: number | null;
          medical_alert_days?: number;
          online_payment_surcharge_pct?: number;
          secretary_can_collect?: boolean;
          required_documents_config?: Json;
          semaphore_rules?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          club_id?: string;
          emission_day?: number;
          due_day?: number;
          on_leave_fee_policy?: OnLeaveFeePolicy;
          late_fee_type?: LateFeeType;
          late_fee_value?: number;
          days_to_moroso?: number;
          days_to_suspended?: number | null;
          medical_alert_days?: number;
          online_payment_surcharge_pct?: number;
          secretary_can_collect?: boolean;
          required_documents_config?: Json;
          semaphore_rules?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "club_settings_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: true;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
      users_club: {
        Row: {
          id: string;
          club_id: string;
          auth_user_id: string;
          full_name: string;
          email: string;
          role: ClubUserRole;
          assigned_category_ids: string[];
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          auth_user_id: string;
          full_name: string;
          email: string;
          role: ClubUserRole;
          assigned_category_ids?: string[];
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          auth_user_id?: string;
          full_name?: string;
          email?: string;
          role?: ClubUserRole;
          assigned_category_ids?: string[];
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "users_club_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
      disciplines: {
        Row: {
          id: string;
          club_id: string;
          name: string;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          name: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          name?: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "disciplines_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          id: string;
          club_id: string;
          discipline_id: string;
          name: string;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          discipline_id: string;
          name: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          discipline_id?: string;
          name?: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "categories_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "categories_discipline_id_fkey";
            columns: ["discipline_id"];
            isOneToOne: false;
            referencedRelation: "disciplines";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_concepts: {
        Row: {
          id: string;
          club_id: string;
          name: string;
          periodicity: FeePeriodicity;
          base_amount: number;
          discipline_id: string | null;
          category_id: string | null;
          fixed_start_date: string | null;
          fixed_due_date: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          name: string;
          periodicity: FeePeriodicity;
          base_amount: number;
          discipline_id?: string | null;
          category_id?: string | null;
          fixed_start_date?: string | null;
          fixed_due_date?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          name?: string;
          periodicity?: FeePeriodicity;
          base_amount?: number;
          discipline_id?: string | null;
          category_id?: string | null;
          fixed_start_date?: string | null;
          fixed_due_date?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_concepts_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_concepts_discipline_id_fkey";
            columns: ["discipline_id"];
            isOneToOne: false;
            referencedRelation: "disciplines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_concepts_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      members: {
        Row: {
          id: string;
          club_id: string;
          member_number: number;
          dni: string;
          first_name: string;
          last_name: string;
          birth_date: string | null;
          birth_city: string | null;
          nationality: string;
          email: string | null;
          phone_whatsapp: string | null;
          photo_url: string | null;
          guardian_name: string | null;
          guardian_phone: string | null;
          guardian_email: string | null;
          notes: string | null;
          auth_user_id: string | null;
          must_change_password: boolean;
          status: MemberStatus;
          deactivated_at: string | null;
          deactivation_reason: string | null;
          financial_status: MemberFinancialStatus;
          semaphore_status: SemaphoreStatus;
          semaphore_reasons: Json;
          credit_balance: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          member_number?: number;
          dni: string;
          first_name: string;
          last_name: string;
          birth_date?: string | null;
          birth_city?: string | null;
          nationality?: string;
          email?: string | null;
          phone_whatsapp?: string | null;
          photo_url?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          guardian_email?: string | null;
          notes?: string | null;
          auth_user_id?: string | null;
          must_change_password?: boolean;
          status?: MemberStatus;
          deactivated_at?: string | null;
          deactivation_reason?: string | null;
          financial_status?: MemberFinancialStatus;
          semaphore_status?: SemaphoreStatus;
          semaphore_reasons?: Json;
          credit_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          member_number?: number;
          dni?: string;
          first_name?: string;
          last_name?: string;
          birth_date?: string | null;
          birth_city?: string | null;
          nationality?: string;
          email?: string | null;
          phone_whatsapp?: string | null;
          photo_url?: string | null;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          guardian_email?: string | null;
          notes?: string | null;
          auth_user_id?: string | null;
          must_change_password?: boolean;
          status?: MemberStatus;
          deactivated_at?: string | null;
          deactivation_reason?: string | null;
          financial_status?: MemberFinancialStatus;
          semaphore_status?: SemaphoreStatus;
          semaphore_reasons?: Json;
          credit_balance?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "members_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
      member_categories: {
        Row: {
          id: string;
          club_id: string;
          member_id: string;
          category_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          member_id: string;
          category_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          member_id?: string;
          category_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_categories_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_categories_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_categories_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      member_fees: {
        Row: {
          id: string;
          club_id: string;
          member_id: string;
          fee_concept_id: string;
          is_active: boolean;
          starts_at: string;
          ends_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          member_id: string;
          fee_concept_id: string;
          is_active?: boolean;
          starts_at?: string;
          ends_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          member_id?: string;
          fee_concept_id?: string;
          is_active?: boolean;
          starts_at?: string;
          ends_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_fees_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_fees_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_fees_fee_concept_id_fkey";
            columns: ["fee_concept_id"];
            isOneToOne: false;
            referencedRelation: "fee_concepts";
            referencedColumns: ["id"];
          },
        ];
      };
      member_documents: {
        Row: {
          id: string;
          club_id: string;
          member_id: string;
          doc_type: string;
          file_path: string | null;
          expires_at: string | null;
          status: MemberDocStatus;
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          member_id: string;
          doc_type: string;
          file_path?: string | null;
          expires_at?: string | null;
          status?: MemberDocStatus;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          member_id?: string;
          doc_type?: string;
          file_path?: string | null;
          expires_at?: string | null;
          status?: MemberDocStatus;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_documents_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_documents_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      obligations: {
        Row: {
          id: string;
          club_id: string;
          member_id: string;
          fee_concept_id: string | null;
          concept_name: string;
          kind: ObligationKind;
          period_year: number | null;
          period_month: number | null;
          issue_date: string;
          due_date: string;
          base_amount: number;
          surcharge_amount: number;
          total_amount: number;
          status: ObligationStatus;
          notes: string | null;
          voided_at: string | null;
          voided_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          member_id: string;
          fee_concept_id?: string | null;
          concept_name: string;
          kind: ObligationKind;
          period_year?: number | null;
          period_month?: number | null;
          issue_date: string;
          due_date: string;
          base_amount: number;
          surcharge_amount?: number;
          total_amount: number;
          status?: ObligationStatus;
          notes?: string | null;
          voided_at?: string | null;
          voided_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          member_id?: string;
          fee_concept_id?: string | null;
          concept_name?: string;
          kind?: ObligationKind;
          period_year?: number | null;
          period_month?: number | null;
          issue_date?: string;
          due_date?: string;
          base_amount?: number;
          surcharge_amount?: number;
          total_amount?: number;
          status?: ObligationStatus;
          notes?: string | null;
          voided_at?: string | null;
          voided_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "obligations_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "obligations_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "obligations_fee_concept_id_fkey";
            columns: ["fee_concept_id"];
            isOneToOne: false;
            referencedRelation: "fee_concepts";
            referencedColumns: ["id"];
          },
        ];
      };
      receipts: {
        Row: {
          id: string;
          club_id: string;
          member_id: string;
          receipt_number: number;
          payment_method: PaymentMethod;
          payment_reference: string | null;
          mp_payment_id: string | null;
          subtotal_amount: number;
          online_surcharge_amount: number;
          total_amount: number;
          status: ReceiptStatus;
          collected_by_user_id: string | null;
          voided_at: string | null;
          voided_by_user_id: string | null;
          voided_reason: string | null;
          pdf_storage_path: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          member_id: string;
          receipt_number?: number;
          payment_method: PaymentMethod;
          payment_reference?: string | null;
          mp_payment_id?: string | null;
          subtotal_amount: number;
          online_surcharge_amount?: number;
          total_amount: number;
          status?: ReceiptStatus;
          collected_by_user_id?: string | null;
          voided_at?: string | null;
          voided_by_user_id?: string | null;
          voided_reason?: string | null;
          pdf_storage_path?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          member_id?: string;
          receipt_number?: number;
          payment_method?: PaymentMethod;
          payment_reference?: string | null;
          mp_payment_id?: string | null;
          subtotal_amount?: number;
          online_surcharge_amount?: number;
          total_amount?: number;
          status?: ReceiptStatus;
          collected_by_user_id?: string | null;
          voided_at?: string | null;
          voided_by_user_id?: string | null;
          voided_reason?: string | null;
          pdf_storage_path?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receipts_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipts_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      receipt_items: {
        Row: {
          id: string;
          club_id: string;
          receipt_id: string;
          obligation_id: string;
          concept_name: string;
          period_label: string | null;
          amount: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          receipt_id: string;
          obligation_id: string;
          concept_name: string;
          period_label?: string | null;
          amount: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          receipt_id?: string;
          obligation_id?: string;
          concept_name?: string;
          period_label?: string | null;
          amount?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receipt_items_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipt_items_receipt_id_fkey";
            columns: ["receipt_id"];
            isOneToOne: false;
            referencedRelation: "receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipt_items_obligation_id_fkey";
            columns: ["obligation_id"];
            isOneToOne: false;
            referencedRelation: "obligations";
            referencedColumns: ["id"];
          },
        ];
      };
      founder_settlements: {
        Row: {
          id: string;
          club_id: string;
          period_year: number;
          period_month: number;
          gross_collected: number;
          voided_same_period: number;
          prior_credits_applied: number;
          net_base_amount: number;
          commission_pct: number;
          commission_amount: number;
          status: FounderSettlementStatus;
          due_date: string;
          paid_at: string | null;
          payment_reference: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          period_year: number;
          period_month: number;
          gross_collected?: number;
          voided_same_period?: number;
          prior_credits_applied?: number;
          net_base_amount?: number;
          commission_pct?: number;
          commission_amount?: number;
          status?: FounderSettlementStatus;
          due_date: string;
          paid_at?: string | null;
          payment_reference?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          period_year?: number;
          period_month?: number;
          gross_collected?: number;
          voided_same_period?: number;
          prior_credits_applied?: number;
          net_base_amount?: number;
          commission_pct?: number;
          commission_amount?: number;
          status?: FounderSettlementStatus;
          due_date?: string;
          paid_at?: string | null;
          payment_reference?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "founder_settlements_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
      founder_credit_notes: {
        Row: {
          id: string;
          club_id: string;
          source_receipt_id: string;
          original_settlement_id: string;
          applied_settlement_id: string | null;
          credit_amount: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          source_receipt_id: string;
          original_settlement_id: string;
          applied_settlement_id?: string | null;
          credit_amount: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          source_receipt_id?: string;
          original_settlement_id?: string;
          applied_settlement_id?: string | null;
          credit_amount?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "founder_credit_notes_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "founder_credit_notes_source_receipt_id_fkey";
            columns: ["source_receipt_id"];
            isOneToOne: false;
            referencedRelation: "receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "founder_credit_notes_original_settlement_id_fkey";
            columns: ["original_settlement_id"];
            isOneToOne: false;
            referencedRelation: "founder_settlements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "founder_credit_notes_applied_settlement_id_fkey";
            columns: ["applied_settlement_id"];
            isOneToOne: false;
            referencedRelation: "founder_settlements";
            referencedColumns: ["id"];
          },
        ];
      };
      communication_logs: {
        Row: {
          id: string;
          club_id: string;
          sent_by_user_id: string | null;
          channel: CommunicationChannel;
          template_type: string;
          subject: string;
          recipients_count: number;
          omitted_no_email_count: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          club_id: string;
          sent_by_user_id?: string | null;
          channel?: CommunicationChannel;
          template_type: string;
          subject: string;
          recipients_count?: number;
          omitted_no_email_count?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          club_id?: string;
          sent_by_user_id?: string | null;
          channel?: CommunicationChannel;
          template_type?: string;
          subject?: string;
          recipients_count?: number;
          omitted_no_email_count?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "communication_logs_club_id_fkey";
            columns: ["club_id"];
            isOneToOne: false;
            referencedRelation: "clubs";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_platform_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      get_user_club_role: {
        Args: { p_club_id: string };
        Returns: ClubUserRole | null;
      };
      is_club_member_of: {
        Args: { p_club_id: string };
        Returns: boolean;
      };
      get_authenticated_member_id: {
        Args: { p_club_id: string };
        Returns: string | null;
      };
      is_delegate_allowed_member: {
        Args: { p_club_id: string; p_member_id: string };
        Returns: boolean;
      };
      secretary_can_collect_in_club: {
        Args: { p_club_id: string };
        Returns: boolean;
      };
    };
    Enums: {
      club_plan_type: ClubPlanType;
      club_saas_status: ClubSaasStatus;
      on_leave_fee_policy: OnLeaveFeePolicy;
      late_fee_type: LateFeeType;
      club_user_role: ClubUserRole;
      fee_periodicity: FeePeriodicity;
      member_status: MemberStatus;
      member_financial_status: MemberFinancialStatus;
      semaphore_status: SemaphoreStatus;
      member_doc_status: MemberDocStatus;
      obligation_kind: ObligationKind;
      obligation_status: ObligationStatus;
      payment_method: PaymentMethod;
      receipt_status: ReceiptStatus;
      founder_settlement_status: FounderSettlementStatus;
      communication_channel: CommunicationChannel;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

/**
 * Helper para generar el email técnico de autenticación de un socio (CB-07).
 * Permite que un mismo DNI exista en múltiples clubes de GREX de forma independiente.
 */
export function buildMemberAuthEmail(dni: string, clubSlug: string): string {
  const cleanDni = dni.replace(/\D/g, "");
  return `${cleanDni}@${clubSlug.toLowerCase()}.member.grex.local`;
}
