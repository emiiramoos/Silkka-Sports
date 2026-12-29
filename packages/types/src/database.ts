
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type CheckoutKind = "start_license" | "finish_signup" | "license_category" | "credentials" | "extra_competition"
export type Courtesy = {
  id: string; email: string | null; organization_id: string | null; organization: string | null; categories: number; credentials: number
  note: string; created_at: string; expires_at: string | null; status: "open" | "claimed" | "used" | "cancelled" | "expired"
  trial_days: number | null; link: boolean
}
export type PaidOrder = { kind: CheckoutKind } & (
  | { status: "applied"; result: { id: string; org: string } }
  | { status: "pending"; result?: null; checked?: boolean }
  | { status: "canceled" | "expired"; result?: null }
  | { status: "failed"; result?: null; error?: string }
  | { status: "void"; result?: null }
)
export type PaymentOrderStatus = "pending" | "paid" | "applied" | "expired" | "error" | "void"
export type AdminPaymentOrder = {
  id: string; kind: CheckoutKind; status: PaymentOrderStatus; amount_cents: number; organization_id: string | null
  organization_name: string | null; buyer_email: string | null; created_at: string; paid_at: string | null
  applied_at: string | null; voided_at: string | null; paid_via: "return" | "webhook" | "admin" | "system" | null
  last_error: string | null; void_reason: string | null; paid_cents: number | null
  refund_status: "pending" | "done" | null; refunded_cents: number | null; refunded_at: string | null
  payment_ref: string | null; overdue: boolean; can_check: boolean
  buyer_deleted: boolean; needs_decision: boolean; remove_block: string | null
  delivery_decision: "removed" | "kept" | null; decision_note: string | null; decided_at: string | null
  refund_open: number; settled_at: string | null; settled_note: string | null; outside_cents: number
  /** Lo que falta por devolver de una compra retirada; negativo si se devolvió de más. */
  refund_due: number | null; unverified: boolean
}

export type LegalDocumentKind = "privacy_notice" | "terms_organizer" | "terms_user"
  | "privacy_short" | "security_policy" | "minors_image" | "local_storage" | "payments"

export type RegistrationStatus = "pending" | "approved" | "rejected" | "cancelled"
type RegistrationTeam = { organization_id: string; organization_name: string; league_name: string; team_name: string; logo_path: string | null }
type RegistrationFields = { first_name: string; last_name: string; sport_name: string | null; birthdate: string;
  position: string | null; jersey_number: number | null; phone: string | null; curp_masked: string; photo_path: string | null }
type RegistrationLink = { id: string; organization_id: string; team_id: string; max_uses: number; expires_at: string;
  revoked_at: string | null; created_by: string | null; created_at: string }
type Registration = RegistrationFields & { id: string; organization_id: string; team_id: string; link_id: string; user_id: string;
  curp_consent_at: string; status: RegistrationStatus; reject_reason: string | null; reviewed_by: string | null;
  reviewed_at: string | null; player_id: string | null; created_at: string; updated_at: string }
type ReadOnlyTable<Row> = { Row: Row; ComputedFields: never; Insert: never; Update: never; Relationships: [] }

export type Database = {
  
  "public": {
          Tables: {
            category_licenses: ReadOnlyTable<{ id: string; organization_id: string; purchased_by: string | null; purchased_at: string;
              price_cents: number; competition_id: string | null; category_id: string | null; code: string; redeemed_at: string | null; voided_at: string | null }>
            tournament_reviews: ReadOnlyTable<{ organization_id: string; competition_id: string; reviewed_at: string; reviewed_by: string; note: string }>
            tournament_acts: ReadOnlyTable<{ id: string; organization_id: string; competition_id: string; category_id: string | null;
              created_at: string; created_by: string; reasons: string[]; explanation: string; evidence: string; approved_at: string | null; approved_by: string | null }>
            tournament_letters: ReadOnlyTable<{ id: string; organization_id: string; competition_id: string; category_id: string | null;
              target: string; effective_on: string; body: string }>
            tournament_category_teams: ReadOnlyTable<{ organization_id: string; competition_id: string; category_id: string; team_id: string }>
            tournament_categories: ReadOnlyTable<{ id: string; organization_id: string; competition_id: string; name: string;
              playoff_seeds: string[] | null; champion_team_id: string | null; finished_at: string | null;
              price_cents: number; paid_at: string | null; provider: string; created_by: string | null; created_at: string }>
            tournament_category_players: ReadOnlyTable<{ organization_id: string; competition_id: string; category_id: string; player_id: string }>
            team_registration_links: ReadOnlyTable<RegistrationLink>
            player_registrations: ReadOnlyTable<Registration>
            "announcements": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"id": string,"league_id": string | null,"organization_id": string,"published_at": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"league_id"?: string | null,"organization_id": string,"published_at"?: string | null,"title": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"league_id"?: string | null,"organization_id"?: string,"published_at"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"athletes": {
                  Row: {
                    "created_at": string,"id": string,"public_profile": boolean,"sport_code": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"public_profile"?: boolean,"sport_code"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"public_profile"?: boolean,"sport_code"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_is_platform_admin": boolean,"created_at": string,"data": Json | null,"entity": string,"entity_id": string | null,"id": number,"organization_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_is_platform_admin"?: boolean,"created_at"?: string,"data"?: Json | null,"entity": string,"entity_id"?: string | null,"id"?: never,"organization_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_is_platform_admin"?: boolean,"created_at"?: string,"data"?: Json | null,"entity"?: string,"entity_id"?: string | null,"id"?: never,"organization_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_log_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"benefit_categories": {
                  Row: {
                    "conditions": string | null,"description": string,"exclusions": string | null,"id": string,"is_active": boolean,"min_quantity": number | null,"name": string,"requires_quote": boolean,"slug": string,"sort_order": number,"tier_group": string,"wholesale_terms": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "conditions"?: string | null,"description": string,"exclusions"?: string | null,"id"?: string,"is_active"?: boolean,"min_quantity"?: number | null,"name": string,"requires_quote"?: boolean,"slug": string,"sort_order"?: number,"tier_group": string,"wholesale_terms"?: string | null
                  }
                  Update: {
                    "conditions"?: string | null,"description"?: string,"exclusions"?: string | null,"id"?: string,"is_active"?: boolean,"min_quantity"?: number | null,"name"?: string,"requires_quote"?: boolean,"slug"?: string,"sort_order"?: number,"tier_group"?: string,"wholesale_terms"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"benefit_program_categories": {
                  Row: {
                    "category_id": string,"program_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"program_id": string
                  }
                  Update: {
                    "category_id"?: string,"program_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "benefit_program_categories_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "benefit_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "benefit_program_categories_program_id_fkey"
      columns: ["program_id"]
isOneToOne: false
      referencedRelation: "benefit_programs"
      referencedColumns: ["id"]
    }
                  ]
                },"benefit_programs": {
                  Row: {
                    "audience": string,"coming_soon": boolean,"discount_pct": number,"highlights": string[],"id": string,"is_active": boolean,"membership_price_cents": number | null,"name": string,"plan_id": string | null,"sort_order": number,"summary": string,"updated_at": string,"valid_from": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience": string,"coming_soon"?: boolean,"discount_pct": number,"highlights"?: string[],"id": string,"is_active"?: boolean,"membership_price_cents"?: number | null,"name": string,"plan_id"?: string | null,"sort_order"?: number,"summary": string,"updated_at"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Update: {
                    "audience"?: string,"coming_soon"?: boolean,"discount_pct"?: number,"highlights"?: string[],"id"?: string,"is_active"?: boolean,"membership_price_cents"?: number | null,"name"?: string,"plan_id"?: string | null,"sort_order"?: number,"summary"?: string,"updated_at"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "benefit_programs_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: true
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"competitions": {
                  Row: {
                    "starts_on": string, "ends_on": string, "category": string | null,"champion_team_id": string | null,"created_at": string,"extra_id": string | null,"finished_at": string | null,"format": Database["public"]['Enums']["competition_format"],"id": string,"name": string,"organization_id": string,"playoff_seeds": (string)[] | null,"playoff_started_at": string | null,"rules": NonNullable<Json>,"season_id": string,"status": Database["public"]['Enums']["record_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "starts_on": string, "ends_on": string, "category"?: string | null,"champion_team_id"?: string | null,"created_at"?: string,"extra_id"?: string | null,"finished_at"?: string | null,"format"?: Database["public"]['Enums']["competition_format"],"id"?: string,"name": string,"organization_id": string,"playoff_seeds"?: (string)[] | null,"playoff_started_at"?: string | null,"rules"?: NonNullable<Json>,"season_id": string,"status"?: Database["public"]['Enums']["record_status"]
                  }
                  Update: {
                    "category"?: string | null,"champion_team_id"?: string | null,"created_at"?: string,"extra_id"?: string | null,"finished_at"?: string | null,"format"?: Database["public"]['Enums']["competition_format"],"id"?: string,"name"?: string,"organization_id"?: string,"playoff_seeds"?: (string)[] | null,"playoff_started_at"?: string | null,"rules"?: NonNullable<Json>,"season_id"?: string,"status"?: Database["public"]['Enums']["record_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "competitions_champion_fk"
      columns: ["organization_id","champion_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "competitions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competitions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "competitions_organization_id_season_id_fkey"
      columns: ["organization_id","season_id"]
isOneToOne: false
      referencedRelation: "seasons"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"competition_extras": {
                  Row: {
                    "competition_id": string | null,"created_at": string,"currency": string,"id": string,"organization_id": string,"price_cents": number,"provider": string,"purchased_by": string | null,"status": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "competition_id"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"organization_id": string,"price_cents": number,"provider"?: string,"purchased_by"?: string | null,"status"?: string,"used_at"?: string | null
                  }
                  Update: {
                    "competition_id"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"organization_id"?: string,"price_cents"?: number,"provider"?: string,"purchased_by"?: string | null,"status"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "competition_extras_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"contact_messages": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"kind": string,"message": string,"name": string,"phone": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id"?: string,"kind": string,"message": string,"name": string,"phone"?: string | null,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"kind"?: string,"message"?: string,"name"?: string,"phone"?: string | null,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"contact_replies": {
                  Row: {
                    "body": string,"created_at": string,"delivery": string,"error": string | null,"from_address": string,"id": string,"message_id": string,"provider_id": string | null,"sent_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"delivery": string,"error"?: string | null,"from_address": string,"id"?: string,"message_id": string,"provider_id"?: string | null,"sent_by": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"delivery"?: string,"error"?: string | null,"from_address"?: string,"id"?: string,"message_id"?: string,"provider_id"?: string | null,"sent_by"?: string
                  }
                  Relationships: [
                  ]
                },"credential_purchases": {
                  Row: {
                    "created_at": string,"currency": string,"id": string,"organization_id": string,"provider": string,"purchased_by": string | null,"quantity": number,"status": string,"total_cents": number,"unit_price_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"currency"?: string,"id"?: string,"organization_id": string,"provider"?: string,"purchased_by"?: string | null,"quantity": number,"status"?: string,"total_cents": number,"unit_price_cents": number
                  }
                  Update: {
                    "created_at"?: string,"currency"?: string,"id"?: string,"organization_id"?: string,"provider"?: string,"purchased_by"?: string | null,"quantity"?: number,"status"?: string,"total_cents"?: number,"unit_price_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "credential_purchases_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credential_purchases_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"finance_entries": {
                  Row: {
                    "amount_cents": number,"category": string,"created_at": string,"created_by": string | null,"currency": string,"description": string | null,"due_on": string | null,"id": string,"kind": Database["public"]['Enums']["finance_kind"],"league_id": string | null,"match_id": string | null,"organization_id": string,"paid_at": string | null,"payment_method": string | null,"player_id": string | null,"status": Database["public"]['Enums']["finance_status"],"team_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string | null,"due_on"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["finance_kind"],"league_id"?: string | null,"match_id"?: string | null,"organization_id": string,"paid_at"?: string | null,"payment_method"?: string | null,"player_id"?: string | null,"status"?: Database["public"]['Enums']["finance_status"],"team_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"category"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string | null,"due_on"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["finance_kind"],"league_id"?: string | null,"match_id"?: string | null,"organization_id"?: string,"paid_at"?: string | null,"payment_method"?: string | null,"player_id"?: string | null,"status"?: Database["public"]['Enums']["finance_status"],"team_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "finance_entries_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "finance_entries_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "finance_entries_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "finance_entries_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "finance_entries_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "public_matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "finance_entries_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "finance_entries_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "finance_entries_organization_id_team_id_fkey"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"league_id": string | null,"organization_id": string,"permissions": (string)[] | null,"player_id": string | null,"revoked_at": string | null,"role": Database["public"]['Enums']["org_role"],"team_id": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"league_id"?: string | null,"organization_id": string,"permissions"?: (string)[] | null,"player_id"?: string | null,"revoked_at"?: string | null,"role": Database["public"]['Enums']["org_role"],"team_id"?: string | null,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"league_id"?: string | null,"organization_id"?: string,"permissions"?: (string)[] | null,"player_id"?: string | null,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["org_role"],"team_id"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "invitations_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "invitations_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "invitations_organization_id_team_id_fkey"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"leagues": {
                  Row: {
                    city: string | null; country: string | null; play_days: string[]; grounds: string | null; social_links: string | null;
                    "created_at": string,"description": string | null,"gender": Database["public"]['Enums']["gender_branch"],"id": string,"is_public": boolean,"modality": Database["public"]['Enums']["modality"],"name": string,"organization_id": string,"settings": NonNullable<Json>,"slug": string,"status": Database["public"]['Enums']["record_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    city?: string | null; country?: string | null; play_days?: string[]; grounds?: string | null; social_links?: string | null;
                    "created_at"?: string,"description"?: string | null,"gender"?: Database["public"]['Enums']["gender_branch"],"id"?: string,"is_public"?: boolean,"modality"?: Database["public"]['Enums']["modality"],"name": string,"organization_id": string,"settings"?: NonNullable<Json>,"slug": string,"status"?: Database["public"]['Enums']["record_status"],"updated_at"?: string
                  }
                  Update: {
                    city?: string | null; country?: string | null; play_days?: string[]; grounds?: string | null; social_links?: string | null;
                    "created_at"?: string,"description"?: string | null,"gender"?: Database["public"]['Enums']["gender_branch"],"id"?: string,"is_public"?: boolean,"modality"?: Database["public"]['Enums']["modality"],"name"?: string,"organization_id"?: string,"settings"?: NonNullable<Json>,"slug"?: string,"status"?: Database["public"]['Enums']["record_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "leagues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leagues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"legal_acceptances": {
                  Row: {
                    "accepted_at": string,"document_id": string,"id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string,"document_id": string,"id"?: string,"user_id"?: string
                  }
                  Update: {
                    "accepted_at"?: string,"document_id"?: string,"id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "legal_acceptances_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "legal_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"legal_documents": {
                  Row: {
                    "body": string,"id": string,"kind": LegalDocumentKind,"legal_review_pending": boolean,"published_at": string | null,"status": string,"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"id"?: string,"kind": LegalDocumentKind,"legal_review_pending"?: boolean,"published_at"?: string | null,"status"?: string,"title": string,"updated_at"?: string,"version": number
                  }
                  Update: {
                    "body"?: string,"id"?: string,"kind"?: LegalDocumentKind,"legal_review_pending"?: boolean,"published_at"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"match_checkins": {
                  Row: {
                    "checked_in_at": string,"client_checkin_id": string,"created_at": string,"id": string,"match_id": string,"method": string,"organization_id": string,"player_id": string,"recorded_by": string | null,"review_note": string | null,"review_status": string,"reviewed_at": string | null,"reviewed_by": string | null,"suspension_conflict": boolean,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_in_at": string,"client_checkin_id": string,"created_at"?: string,"id"?: string,"match_id": string,"method": string,"organization_id": string,"player_id": string,"recorded_by"?: string | null,"review_note"?: string | null,"review_status": string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"suspension_conflict"?: boolean,"team_id": string
                  }
                  Update: {
                    "checked_in_at"?: string,"client_checkin_id"?: string,"created_at"?: string,"id"?: string,"match_id"?: string,"method"?: string,"organization_id"?: string,"player_id"?: string,"recorded_by"?: string | null,"review_note"?: string | null,"review_status"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"suspension_conflict"?: boolean,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_checkins_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_checkins_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_checkins_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_checkins_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "public_matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_checkins_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_checkins_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_checkins_organization_id_team_id_fkey"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"match_events": {
                  Row: {
                    "client_event_id": string,"created_at": string,"created_by": string | null,"id": string,"match_id": string,"minute": number | null,"note": string | null,"organization_id": string,"player_id": string | null,"related_player_id": string | null,"team_id": string,"type": Database["public"]['Enums']["match_event_type"],"voided": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "client_event_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"match_id": string,"minute"?: number | null,"note"?: string | null,"organization_id": string,"player_id"?: string | null,"related_player_id"?: string | null,"team_id": string,"type": Database["public"]['Enums']["match_event_type"],"voided"?: boolean
                  }
                  Update: {
                    "client_event_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"match_id"?: string,"minute"?: number | null,"note"?: string | null,"organization_id"?: string,"player_id"?: string | null,"related_player_id"?: string | null,"team_id"?: string,"type"?: Database["public"]['Enums']["match_event_type"],"voided"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_events_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_events_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "public_matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_events_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_events_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_events_organization_id_related_player_id_fkey"
      columns: ["organization_id","related_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_events_organization_id_related_player_id_fkey"
      columns: ["organization_id","related_player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_events_organization_id_team_id_fkey"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"match_schedule_changes": {
                  Row: {
                    "changed_by": string | null,"created_at": string,"id": string,"match_id": string,"new_at": string | null,"new_field": number | null,"new_venue": string | null,"organization_id": string,"previous_at": string | null,"previous_field": number | null,"previous_status": Database["public"]['Enums']["match_status"],"previous_venue": string | null,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_by"?: string | null,"created_at"?: string,"id"?: string,"match_id": string,"new_at"?: string | null,"new_field"?: number | null,"new_venue"?: string | null,"organization_id": string,"previous_at"?: string | null,"previous_field"?: number | null,"previous_status": Database["public"]['Enums']["match_status"],"previous_venue"?: string | null,"reason": string
                  }
                  Update: {
                    "changed_by"?: string | null,"created_at"?: string,"id"?: string,"match_id"?: string,"new_at"?: string | null,"new_field"?: number | null,"new_venue"?: string | null,"organization_id"?: string,"previous_at"?: string | null,"previous_field"?: number | null,"previous_status"?: Database["public"]['Enums']["match_status"],"previous_venue"?: string | null,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_schedule_changes_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_schedule_changes_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_schedule_changes_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "match_schedule_changes_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "public_matches"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"matches": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"away_score": number | null,"away_team_id": string,"category_id": string | null,"clock": Json | null,"competition_id": string,"created_at": string,"duration_minutes": number | null,"field_number": number | null,"home_score": number | null,"home_team_id": string,"id": string,"is_administrative_result": boolean,"organization_id": string,"playoff_round": number | null,"playoff_slot": number | null,"referee_id": string | null,"result_note": string | null,"round": number,"rulebook": Json | null,"scheduled_at": string | null,"shootout_away": number | null,"shootout_home": number | null,"stage": string,"status": Database["public"]['Enums']["match_status"],"submitted_at": string | null,"updated_at": string,"venue_id": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"away_score"?: number | null,"away_team_id": string,"category_id"?: string | null,"clock"?: Json | null,"competition_id": string,"created_at"?: string,"duration_minutes"?: number | null,"field_number"?: number | null,"home_score"?: number | null,"home_team_id": string,"id"?: string,"is_administrative_result"?: boolean,"organization_id": string,"playoff_round"?: number | null,"playoff_slot"?: number | null,"referee_id"?: string | null,"result_note"?: string | null,"round": number,"rulebook"?: Json | null,"scheduled_at"?: string | null,"shootout_away"?: number | null,"shootout_home"?: number | null,"stage"?: string,"status"?: Database["public"]['Enums']["match_status"],"submitted_at"?: string | null,"updated_at"?: string,"venue_id"?: string | null,"version"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"away_score"?: number | null,"away_team_id"?: string,"category_id"?: string | null,"clock"?: Json | null,"competition_id"?: string,"created_at"?: string,"duration_minutes"?: number | null,"field_number"?: number | null,"home_score"?: number | null,"home_team_id"?: string,"id"?: string,"is_administrative_result"?: boolean,"organization_id"?: string,"playoff_round"?: number | null,"playoff_slot"?: number | null,"referee_id"?: string | null,"result_note"?: string | null,"round"?: number,"rulebook"?: Json | null,"scheduled_at"?: string | null,"shootout_away"?: number | null,"shootout_home"?: number | null,"stage"?: string,"status"?: Database["public"]['Enums']["match_status"],"submitted_at"?: string | null,"updated_at"?: string,"venue_id"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "matches_category_fk"
      columns: ["organization_id","competition_id","category_id"]
      isOneToOne: false
      referencedRelation: "tournament_categories"
      referencedColumns: ["organization_id","competition_id","id"]
    },{
      foreignKeyName: "matches_organization_id_away_team_id_fkey"
      columns: ["organization_id","away_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_competition_id_fkey"
      columns: ["organization_id","competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_organization_id_home_team_id_fkey"
      columns: ["organization_id","home_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_referee_id_fkey"
      columns: ["organization_id","referee_id"]
isOneToOne: false
      referencedRelation: "referees"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_venue_id_fkey"
      columns: ["organization_id","venue_id"]
isOneToOne: false
      referencedRelation: "public_venues"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_venue_id_fkey"
      columns: ["organization_id","venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"league_id": string | null,"organization_id": string,"permissions": (string)[] | null,"role": Database["public"]['Enums']["org_role"],"team_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"league_id"?: string | null,"organization_id": string,"permissions"?: (string)[] | null,"role": Database["public"]['Enums']["org_role"],"team_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"league_id"?: string | null,"organization_id"?: string,"permissions"?: (string)[] | null,"role"?: Database["public"]['Enums']["org_role"],"team_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_league_fk"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "memberships_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_team_fk"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"org_notice_reads": {
                  Row: {
                    "notice_id": string,"organization_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "notice_id": string,"organization_id": string,"read_at"?: string,"user_id": string
                  }
                  Update: {
                    "notice_id"?: string,"organization_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                  ]
                },"org_notices": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"email_status": string,"emailed_count": number,"id": string,"kind": string,"organization_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"email_status"?: string,"emailed_count"?: number,"id"?: string,"kind": string,"organization_id": string,"title": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"email_status"?: string,"emailed_count"?: number,"id"?: string,"kind"?: string,"organization_id"?: string,"title"?: string
                  }
                  Relationships: [
                  ]
                },"organizations": {
                  Row: {
                    "city": string | null,"contact_email": string | null,"contact_phone": string | null,"created_at": string,"created_by": string | null,"id": string,"logo_path": string | null,"name": string,"primary_color": string,"secondary_color": string,"slug": string,"status": Database["public"]['Enums']["org_status"],"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"contact_email"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"logo_path"?: string | null,"name": string,"primary_color"?: string,"secondary_color"?: string,"slug": string,"status"?: Database["public"]['Enums']["org_status"],"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "city"?: string | null,"contact_email"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"logo_path"?: string | null,"name"?: string,"primary_color"?: string,"secondary_color"?: string,"slug"?: string,"status"?: Database["public"]['Enums']["org_status"],"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"partner_agreements": {
                  Row: {
                    "benefit_text": string,"discount_pct": number | null,"id": string,"internal_notes": string | null,"is_public": boolean,"kind": string,"partner_name": string,"status": string,"valid_from": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "benefit_text": string,"discount_pct"?: number | null,"id"?: string,"internal_notes"?: string | null,"is_public"?: boolean,"kind": string,"partner_name": string,"status"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Update: {
                    "benefit_text"?: string,"discount_pct"?: number | null,"id"?: string,"internal_notes"?: string | null,"is_public"?: boolean,"kind"?: string,"partner_name"?: string,"status"?: string,"valid_from"?: string | null,"valid_until"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"permission_catalog": {
                  Row: {
                    "description": string,"group": string,"key": string,"label": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"group": string,"key": string,"label": string,"sort_order": number
                  }
                  Update: {
                    "description"?: string,"group"?: string,"key"?: string,"label"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"plans": {
                  Row: {
                    "volume_discounts": NonNullable<Json>,"max_categories_per_order": number,"max_category_teams": number,"billing_interval": string,"created_at": string,"category_price_cents": number,"included_categories": number,"credential_bulk_price_cents": number,"credential_bulk_threshold": number,"credential_pack_sizes": (number)[],"credential_price_cents": number,"currency": string,"description": string | null,"features": NonNullable<Json>,"grace_days": number,"id": string,"included_credentials": number,"is_active": boolean,"extra_competition_price_cents": number,"is_public": boolean,"max_active_competitions": number | null,"max_active_leagues": number | null,"max_admins": number,"max_players": number,"max_teams": number,"name": string,"price_cents": number,"sort_order": number,"trial_days": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "volume_discounts"?: NonNullable<Json>,"max_categories_per_order"?: number,"max_category_teams"?: number,"billing_interval"?: string,"created_at"?: string,"category_price_cents"?: number,"included_categories"?: number,"credential_bulk_price_cents"?: number,"credential_bulk_threshold"?: number,"credential_pack_sizes"?: (number)[],"credential_price_cents"?: number,"currency"?: string,"description"?: string | null,"features"?: NonNullable<Json>,"grace_days"?: number,"id": string,"included_credentials"?: number,"is_active"?: boolean,"extra_competition_price_cents"?: number,"is_public"?: boolean,"max_active_competitions"?: number | null,"max_active_leagues"?: number | null,"max_admins"?: number,"max_players": number,"max_teams": number,"name": string,"price_cents": number,"sort_order"?: number,"trial_days"?: number,"updated_at"?: string
                  }
                  Update: {
                    "volume_discounts"?: NonNullable<Json>,"max_categories_per_order"?: number,"max_category_teams"?: number,"billing_interval"?: string,"created_at"?: string,"category_price_cents"?: number,"included_categories"?: number,"credential_bulk_price_cents"?: number,"credential_bulk_threshold"?: number,"credential_pack_sizes"?: (number)[],"credential_price_cents"?: number,"currency"?: string,"description"?: string | null,"features"?: NonNullable<Json>,"grace_days"?: number,"id"?: string,"included_credentials"?: number,"is_active"?: boolean,"extra_competition_price_cents"?: number,"is_public"?: boolean,"max_active_competitions"?: number | null,"max_active_leagues"?: number | null,"max_admins"?: number,"max_players"?: number,"max_teams"?: number,"name"?: string,"price_cents"?: number,"sort_order"?: number,"trial_days"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_admins": {
                  Row: {
                    "granted_at": string,"granted_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "granted_at"?: string,"granted_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "granted_at"?: string,"granted_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_expenses": {
                  Row: {
                    "amount_cents": number,"category": string,"created_at": string,"description": string | null,"id": string,"is_cash_out": boolean,"month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category": string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_cash_out"?: boolean,"month": string
                  }
                  Update: {
                    "amount_cents"?: number,"category"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_cash_out"?: boolean,"month"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_settings": {
                  Row: {
                    "key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"player_credentials": {
                  Row: {
                    "activated_at": string,"activated_by": string | null,"expires_at": string,"id": string,"organization_id": string,"player_id": string,"source": string,"starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activated_at"?: string,"activated_by"?: string | null,"expires_at": string,"id"?: string,"organization_id": string,"player_id": string,"source": string,"starts_at"?: string
                  }
                  Update: {
                    "activated_at"?: string,"activated_by"?: string | null,"expires_at"?: string,"id"?: string,"organization_id"?: string,"player_id"?: string,"source"?: string,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_credentials_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_credentials_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_credentials_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "player_credentials_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"player_plus_memberships": {
                  Row: {
                    "athlete_id": string,"billing_mode": string,"cancelled_at": string | null,"current_period_end": string,"id": string,"price_cents": number,"started_at": string,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "athlete_id": string,"billing_mode"?: string,"cancelled_at"?: string | null,"current_period_end": string,"id"?: string,"price_cents": number,"started_at"?: string,"status"?: string,"user_id": string
                  }
                  Update: {
                    "athlete_id"?: string,"billing_mode"?: string,"cancelled_at"?: string | null,"current_period_end"?: string,"id"?: string,"price_cents"?: number,"started_at"?: string,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_plus_memberships_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    }
                  ]
                },"player_team_history": {
                  Row: {
                    "id": string,"joined_at": string,"left_at": string | null,"organization_id": string,"player_id": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"joined_at"?: string,"left_at"?: string | null,"organization_id": string,"player_id": string,"team_id": string
                  }
                  Update: {
                    "id"?: string,"joined_at"?: string,"left_at"?: string | null,"organization_id"?: string,"player_id"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "player_team_history_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_team_history_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "player_team_history_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "player_team_history_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "player_team_history_organization_id_team_id_fkey"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"players": {
                  Row: {
                    "athlete_id": string,"birthdate": string | null,"created_at": string,"credential_token": string,"email": string | null,"first_name": string,"guardian_consent_at": string | null,"guardian_name": string | null,"id": string,"jersey_number": number | null,"last_name": string,"organization_id": string,"phone": string | null,"photo_path": string | null,"position": string | null,"sport_name": string | null,"status": Database["public"]['Enums']["record_status"],"team_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "athlete_id": string,"birthdate"?: string | null,"created_at"?: string,"credential_token"?: string,"email"?: string | null,"first_name": string,"guardian_consent_at"?: string | null,"guardian_name"?: string | null,"id"?: string,"jersey_number"?: number | null,"last_name": string,"organization_id": string,"phone"?: string | null,"photo_path"?: string | null,"position"?: string | null,"sport_name"?: string | null,"status"?: Database["public"]['Enums']["record_status"],"team_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "athlete_id"?: string,"birthdate"?: string | null,"created_at"?: string,"credential_token"?: string,"email"?: string | null,"first_name"?: string,"guardian_consent_at"?: string | null,"guardian_name"?: string | null,"id"?: string,"jersey_number"?: number | null,"last_name"?: string,"organization_id"?: string,"phone"?: string | null,"photo_path"?: string | null,"position"?: string | null,"sport_name"?: string | null,"status"?: Database["public"]['Enums']["record_status"],"team_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "players_athlete_id_fkey"
      columns: ["athlete_id"]
isOneToOne: false
      referencedRelation: "athletes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_organization_id_team_id_fkey"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"profile_contacts": {
                  Row: {
                    "avatar_path": string | null,"phone": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"phone"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "avatar_path"?: string | null,"phone"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: []
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"display_name": string,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"display_name": string,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"referees": {
                  Row: {
                    "created_at": string,"display_name": string,"id": string,"organization_id": string,"phone": string | null,"status": Database["public"]['Enums']["record_status"],"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"id"?: string,"organization_id": string,"phone"?: string | null,"status"?: Database["public"]['Enums']["record_status"],"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"id"?: string,"organization_id"?: string,"phone"?: string | null,"status"?: Database["public"]['Enums']["record_status"],"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "referees_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "referees_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"sanctions": {
                  Row: {
                    "auto_key": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"competition_id": string | null,"created_at": string,"created_by": string | null,"id": string,"match_id": string | null,"matches_suspended": number,"organization_id": string,"player_id": string,"reason": string,"source": string,"starts_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_key"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"match_id"?: string | null,"matches_suspended"?: number,"organization_id": string,"player_id": string,"reason": string,"source"?: string,"starts_on"?: string
                  }
                  Update: {
                    "auto_key"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"competition_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"match_id"?: string | null,"matches_suspended"?: number,"organization_id"?: string,"player_id"?: string,"reason"?: string,"source"?: string,"starts_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sanctions_competition_fk"
      columns: ["organization_id","competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "sanctions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sanctions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sanctions_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "sanctions_organization_id_match_id_fkey"
      columns: ["organization_id","match_id"]
isOneToOne: false
      referencedRelation: "public_matches"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "sanctions_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "sanctions_organization_id_player_id_fkey"
      columns: ["organization_id","player_id"]
isOneToOne: false
      referencedRelation: "public_players"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"seasons": {
                  Row: {
                    "created_at": string,"ends_on": string | null,"id": string,"league_id": string,"name": string,"organization_id": string,"starts_on": string | null,"status": Database["public"]['Enums']["record_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_on"?: string | null,"id"?: string,"league_id": string,"name": string,"organization_id": string,"starts_on"?: string | null,"status"?: Database["public"]['Enums']["record_status"]
                  }
                  Update: {
                    "created_at"?: string,"ends_on"?: string | null,"id"?: string,"league_id"?: string,"name"?: string,"organization_id"?: string,"starts_on"?: string | null,"status"?: Database["public"]['Enums']["record_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "seasons_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "seasons_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "seasons_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"sponsors": {
                  Row: {
                    "amount_cents": number | null,"created_at": string,"ends_on": string | null,"id": string,"league_id": string | null,"logo_path": string | null,"name": string,"organization_id": string,"starts_on": string | null,"tier": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents"?: number | null,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"league_id"?: string | null,"logo_path"?: string | null,"name": string,"organization_id": string,"starts_on"?: string | null,"tier"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number | null,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"league_id"?: string | null,"logo_path"?: string | null,"name"?: string,"organization_id"?: string,"starts_on"?: string | null,"tier"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sponsors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsors_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"store_product_costs": {
                  Row: {
                    "direct_cost_cents": number,"product_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "direct_cost_cents": number,"product_id": string
                  }
                  Update: {
                    "direct_cost_cents"?: number,"product_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_product_costs_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "store_products"
      referencedColumns: ["id"]
    }
                  ]
                },"store_products": {
                  Row: {
                    "benefit_eligible": boolean,"category_id": string,"description": string,"id": string,"is_active": boolean,"min_quantity": number,"name": string,"public_price_cents": number,"requires_quote": boolean,"sku": string,"sort_order": number,"unit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "benefit_eligible"?: boolean,"category_id": string,"description": string,"id"?: string,"is_active"?: boolean,"min_quantity"?: number,"name": string,"public_price_cents": number,"requires_quote"?: boolean,"sku": string,"sort_order"?: number,"unit": string
                  }
                  Update: {
                    "benefit_eligible"?: boolean,"category_id"?: string,"description"?: string,"id"?: string,"is_active"?: boolean,"min_quantity"?: number,"name"?: string,"public_price_cents"?: number,"requires_quote"?: boolean,"sku"?: string,"sort_order"?: number,"unit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "benefit_categories"
      referencedColumns: ["id"]
    }
                  ]
                },"store_quote_requests": {
                  Row: {
                    "category_id": string,"created_at": string,"discount_pct": number,"exception_approved_by": string | null,"exception_reason": string | null,"final_unit_price_cents": number | null,"id": string,"margin_ok": boolean | null,"notes": string | null,"organization_id": string,"product_id": string | null,"program_id": string | null,"public_unit_price_cents": number | null,"quantity": number,"requested_by": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"created_at"?: string,"discount_pct"?: number,"exception_approved_by"?: string | null,"exception_reason"?: string | null,"final_unit_price_cents"?: number | null,"id"?: string,"margin_ok"?: boolean | null,"notes"?: string | null,"organization_id": string,"product_id"?: string | null,"program_id"?: string | null,"public_unit_price_cents"?: number | null,"quantity": number,"requested_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "category_id"?: string,"created_at"?: string,"discount_pct"?: number,"exception_approved_by"?: string | null,"exception_reason"?: string | null,"final_unit_price_cents"?: number | null,"id"?: string,"margin_ok"?: boolean | null,"notes"?: string | null,"organization_id"?: string,"product_id"?: string | null,"program_id"?: string | null,"public_unit_price_cents"?: number | null,"quantity"?: number,"requested_by"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "store_quote_requests_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "benefit_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "store_products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_program_id_fkey"
      columns: ["program_id"]
isOneToOne: false
      referencedRelation: "benefit_programs"
      referencedColumns: ["id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "cancel_at_period_end": boolean,"created_at": string,"current_period_end": string | null,"current_period_start": string | null,"free_until": string | null,"grace_ends_at": string | null,"id": string,"organization_id": string,"plan_id": string,"provider": string,"provider_customer_id": string | null,"provider_subscription_id": string | null,"status": Database["public"]['Enums']["subscription_status"],"trial_ends_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_at_period_end"?: boolean,"created_at"?: string,"current_period_end"?: string | null,"current_period_start"?: string | null,"free_until"?: string | null,"grace_ends_at"?: string | null,"id"?: string,"organization_id": string,"plan_id": string,"provider"?: string,"provider_customer_id"?: string | null,"provider_subscription_id"?: string | null,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "cancel_at_period_end"?: boolean,"created_at"?: string,"current_period_end"?: string | null,"current_period_start"?: string | null,"free_until"?: string | null,"grace_ends_at"?: string | null,"id"?: string,"organization_id"?: string,"plan_id"?: string,"provider"?: string,"provider_customer_id"?: string | null,"provider_subscription_id"?: string | null,"status"?: Database["public"]['Enums']["subscription_status"],"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: true
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: true
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"support_tickets": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"opened_by": string,"organization_id": string | null,"priority": string,"status": Database["public"]['Enums']["ticket_status"],"subject": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"opened_by"?: string,"organization_id"?: string | null,"priority"?: string,"status"?: Database["public"]['Enums']["ticket_status"],"subject": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"opened_by"?: string,"organization_id"?: string | null,"priority"?: string,"status"?: Database["public"]['Enums']["ticket_status"],"subject"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_tickets_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "support_tickets_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"id": string,"league_id": string,"logo_path": string | null,"name": string,"organization_id": string,"primary_color": string | null,"short_name": string | null,"status": Database["public"]['Enums']["team_status"],"withdrawn_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"league_id": string,"logo_path"?: string | null,"name": string,"organization_id": string,"primary_color"?: string | null,"short_name"?: string | null,"status"?: Database["public"]['Enums']["team_status"],"withdrawn_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"league_id"?: string,"logo_path"?: string | null,"name"?: string,"organization_id"?: string,"primary_color"?: string | null,"short_name"?: string | null,"status"?: Database["public"]['Enums']["team_status"],"withdrawn_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "teams_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "teams_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"venue_availability": {
                  Row: {
                    "ends_at": string,"id": string,"organization_id": string,"starts_at": string,"venue_id": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "ends_at": string,"id"?: string,"organization_id": string,"starts_at": string,"venue_id": string,"weekday": number
                  }
                  Update: {
                    "ends_at"?: string,"id"?: string,"organization_id"?: string,"starts_at"?: string,"venue_id"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "venue_availability_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venue_availability_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venue_availability_organization_id_venue_id_fkey"
      columns: ["organization_id","venue_id"]
isOneToOne: false
      referencedRelation: "public_venues"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "venue_availability_organization_id_venue_id_fkey"
      columns: ["organization_id","venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"venues": {
                  Row: {
                    "address": string | null,"created_at": string,"fields_count": number,"id": string,"name": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"fields_count"?: number,"id"?: string,"name": string,"organization_id": string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"fields_count"?: number,"id"?: string,"name"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"wellness_consents": {
                  Row: {
                    "accepted_at": string,"document_id": string,"id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string,"document_id": string,"id"?: string,"user_id"?: string
                  }
                  Update: {
                    "accepted_at"?: string,"document_id"?: string,"id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wellness_consents_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "wellness_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"wellness_content": {
                  Row: {
                    "audience": string,"category": string,"day_from": number,"day_to": number,"id": string,"instructions": string,"is_active": boolean,"positions": (string)[] | null,"precautions": string,"rationale": string,"references": NonNullable<Json>,"review_status": string,"reviewed_at": string | null,"reviewer_license": string | null,"reviewer_name": string | null,"slug": string,"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "audience"?: string,"category": string,"day_from": number,"day_to": number,"id"?: string,"instructions": string,"is_active"?: boolean,"positions"?: (string)[] | null,"precautions": string,"rationale": string,"references": NonNullable<Json>,"review_status"?: string,"reviewed_at"?: string | null,"reviewer_license"?: string | null,"reviewer_name"?: string | null,"slug": string,"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "audience"?: string,"category"?: string,"day_from"?: number,"day_to"?: number,"id"?: string,"instructions"?: string,"is_active"?: boolean,"positions"?: (string)[] | null,"precautions"?: string,"rationale"?: string,"references"?: NonNullable<Json>,"review_status"?: string,"reviewed_at"?: string | null,"reviewer_license"?: string | null,"reviewer_name"?: string | null,"slug"?: string,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"wellness_documents": {
                  Row: {
                    "body": string,"id": string,"kind": string,"legal_review_pending": boolean,"published_at": string | null,"status": string,"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"id"?: string,"kind"?: string,"legal_review_pending"?: boolean,"published_at"?: string | null,"status"?: string,"title": string,"updated_at"?: string,"version": number
                  }
                  Update: {
                    "body"?: string,"id"?: string,"kind"?: string,"legal_review_pending"?: boolean,"published_at"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"wellness_readiness": {
                  Row: {
                    "declared_fit_at": string | null,"medical_clearance_declared_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "declared_fit_at"?: string | null,"medical_clearance_declared_at"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "declared_fit_at"?: string | null,"medical_clearance_declared_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            public_category_results: ReadOnlyTable<{ competition_id: string; category_id: string; category_name: string;
              playoff_seeds: string[] | null; champion_team_id: string | null; match_ids: string[] }>
            "admin_store_quote_requests": {
                  Row: {
                    "category_id": string,"created_at": string,"discount_pct": number,"exception_approved_by": string | null,"exception_reason": string | null,"final_unit_price_cents": number | null,"id": string,"margin_ok": boolean | null,"notes": string | null,"organization_id": string,"product_id": string | null,"program_id": string | null,"public_unit_price_cents": number | null,"quantity": number,"requested_by": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "category_id"?: string | null,"created_at"?: string | null,"discount_pct"?: number | null,"exception_approved_by"?: string | null,"exception_reason"?: string | null,"final_unit_price_cents"?: number | null,"id"?: string | null,"margin_ok"?: boolean | null,"notes"?: string | null,"organization_id"?: string | null,"product_id"?: string | null,"program_id"?: string | null,"public_unit_price_cents"?: number | null,"quantity"?: number | null,"requested_by"?: string | null,"status"?: string | null,"updated_at"?: string | null
                         }
                        Update: {
                           "category_id"?: string | null,"created_at"?: string | null,"discount_pct"?: number | null,"exception_approved_by"?: string | null,"exception_reason"?: string | null,"final_unit_price_cents"?: number | null,"id"?: string | null,"margin_ok"?: boolean | null,"notes"?: string | null,"organization_id"?: string | null,"product_id"?: string | null,"program_id"?: string | null,"public_unit_price_cents"?: number | null,"quantity"?: number | null,"requested_by"?: string | null,"status"?: string | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "store_quote_requests_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "benefit_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "store_products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "store_quote_requests_program_id_fkey"
      columns: ["program_id"]
isOneToOne: false
      referencedRelation: "benefit_programs"
      referencedColumns: ["id"]
    }
                  ]
                },"public_match_events": {
                  Row: {
                    "id": string,"match_id": string,"minute": number | null,"player_id": string | null,"related_player_id": string | null,"team_id": string,"type": Database["public"]['Enums']["match_event_type"]
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"public_matches": {
                  Row: {
                    "away_score": number | null,"away_team_id": string,"competition_id": string,"field_number": number | null,"home_score": number | null,"home_team_id": string,"id": string,"is_administrative_result": boolean | null,"organization_id": string,"playoff_round": number | null,"playoff_slot": number | null,"round": number,"scheduled_at": string | null,"shootout_away": number | null,"shootout_home": number | null,"stage": string,"status": Database["public"]['Enums']["match_status"] | null,"venue_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "away_score"?: never,"away_team_id"?: string | null,"competition_id"?: string | null,"field_number"?: number | null,"home_score"?: never,"home_team_id"?: string | null,"id"?: string | null,"is_administrative_result"?: never,"organization_id"?: string | null,"playoff_round"?: number | null,"playoff_slot"?: number | null,"round"?: number | null,"scheduled_at"?: string | null,"shootout_away"?: never,"shootout_home"?: never,"stage"?: string | null,"status"?: never,"venue_id"?: string | null
                         }
                        Update: {
                           "away_score"?: never,"away_team_id"?: string | null,"competition_id"?: string | null,"field_number"?: number | null,"home_score"?: never,"home_team_id"?: string | null,"id"?: string | null,"is_administrative_result"?: never,"organization_id"?: string | null,"playoff_round"?: number | null,"playoff_slot"?: number | null,"round"?: number | null,"scheduled_at"?: string | null,"shootout_away"?: never,"shootout_home"?: never,"stage"?: string | null,"status"?: never,"venue_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "matches_organization_id_away_team_id_fkey"
      columns: ["organization_id","away_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_competition_id_fkey"
      columns: ["organization_id","competition_id"]
isOneToOne: false
      referencedRelation: "competitions"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_organization_id_home_team_id_fkey"
      columns: ["organization_id","home_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_venue_id_fkey"
      columns: ["organization_id","venue_id"]
isOneToOne: false
      referencedRelation: "public_venues"
      referencedColumns: ["organization_id","id"]
    },{
      foreignKeyName: "matches_organization_id_venue_id_fkey"
      columns: ["organization_id","venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"public_organizations": {
                  Row: {
                    "city": string | null,"id": string,"logo_path": string | null,"name": string,"primary_color": string,"secondary_color": string,"slug": string,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                           "city"?: string | null,"id"?: string | null,"logo_path"?: string | null,"name"?: string | null,"primary_color"?: string | null,"secondary_color"?: string | null,"slug"?: string | null,"timezone"?: string | null
                         }
                        Update: {
                           "city"?: string | null,"id"?: string | null,"logo_path"?: string | null,"name"?: string | null,"primary_color"?: string | null,"secondary_color"?: string | null,"slug"?: string | null,"timezone"?: string | null
                         }
                        Relationships: [
                    
                  ]
                },"public_partner_agreements": {
                  Row: {
                    "benefit_text": string,"discount_pct": number | null,"id": string,"kind": string,"partner_name": string,"valid_from": string | null,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "benefit_text"?: string | null,"discount_pct"?: number | null,"id"?: string | null,"kind"?: string | null,"partner_name"?: string | null,"valid_from"?: string | null,"valid_until"?: string | null
                         }
                        Update: {
                           "benefit_text"?: string | null,"discount_pct"?: number | null,"id"?: string | null,"kind"?: string | null,"partner_name"?: string | null,"valid_from"?: string | null,"valid_until"?: string | null
                         }
                        Relationships: [
                    
                  ]
                },"public_players": {
                  Row: {
                    "display_name": string | null,"id": string,"jersey_number": number | null,"organization_id": string,"photo_path": string | null,"position": string | null,"team_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "players_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "players_organization_id_team_id_fkey"
      columns: ["organization_id","team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"public_sponsors": {
                  Row: {
                    "id": string,"league_id": string | null,"logo_path": string | null,"name": string,"organization_id": string,"tier": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "id"?: string | null,"league_id"?: string | null,"logo_path"?: string | null,"name"?: string | null,"organization_id"?: string | null,"tier"?: string | null,"website_url"?: string | null
                         }
                        Update: {
                           "id"?: string | null,"league_id"?: string | null,"logo_path"?: string | null,"name"?: string | null,"organization_id"?: string | null,"tier"?: string | null,"website_url"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "sponsors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsors_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                },"public_venues": {
                  Row: {
                    "address": string | null,"id": string,"name": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "address"?: string | null,"id"?: string | null,"name"?: string | null,"organization_id"?: string | null
                         }
                        Update: {
                           "address"?: string | null,"id"?: string | null,"name"?: string | null,"organization_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "venues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venues_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"sponsor_contracts": {
                  Row: {
                    "amount_cents": number | null,"ends_on": string | null,"id": string,"league_id": string | null,"name": string,"organization_id": string,"starts_on": string | null,"tier": string
                  }
                  ComputedFields: never
                  Insert: {
                           "amount_cents"?: number | null,"ends_on"?: string | null,"id"?: string | null,"league_id"?: string | null,"name"?: string | null,"organization_id"?: string | null,"starts_on"?: string | null,"tier"?: string | null
                         }
                        Update: {
                           "amount_cents"?: number | null,"ends_on"?: string | null,"id"?: string | null,"league_id"?: string | null,"name"?: string | null,"organization_id"?: string | null,"starts_on"?: string | null,"tier"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "sponsors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsors_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "public_organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sponsors_organization_id_league_id_fkey"
      columns: ["organization_id","league_id"]
isOneToOne: false
      referencedRelation: "leagues"
      referencedColumns: ["organization_id","id"]
    }
                  ]
                }
          }
          Functions: {
billing_info: { Args: never; Returns: { mode: "simulated" | "stripe_test" | "invite"; ready: boolean; invite?: { categories: number; credentials: number; trial_days: number | null } | null } },
admin_courtesies: { Args: { p_org?: string }; Returns: Courtesy[] },
admin_invite_league: { Args: { p_email: string; p_categories: number; p_credentials: number; p_note: string }; Returns: string },
admin_create_trial_link: { Args: { p_credentials: number; p_days: number; p_note: string }; Returns: { id: string; token: string; expires_at: string } },
admin_set_trial: { Args: { p_org: string; p_days: number | null; p_seen: string; p_note: string }; Returns: string | null },
trial_link: { Args: { p_token: string }; Returns: { status: "invalid" | "cancelled" | "used" | "expired" } | { status: "open" | "mine"; categories: number; credentials: number; days: number } },
claim_trial_link: { Args: { p_token: string }; Returns: undefined },
admin_cancel_invite: { Args: { p_id: string }; Returns: undefined },
admin_grant_courtesy: { Args: { p_org: string; p_categories: number; p_credentials: number; p_note: string; p_request: string }; Returns: string },
create_checkout: { Args: { p_kind: CheckoutKind; p_params: Json }; Returns: { status: "free" } | { status: "checkout"; order: string; url: string } | { status: "paid"; order: string } | { status: "unavailable"; error?: string } },
apply_paid_order: { Args: { p_order: string }; Returns: PaidOrder },
my_paid_orders: { Args: never; Returns: { id: string; kind: CheckoutKind; amount_cents: number; organization_id: string | null; organization_name: string | null; paid_at: string }[] },
admin_payment_orders: { Args: { p_status?: string; p_limit?: number; p_before?: string; p_before_id?: string }; Returns: AdminPaymentOrder[] },
admin_unmatched_payments: { Args: never; Returns: { event_id: string; session_id: string | null; order_id: string | null; received_at: string }[] },
admin_check_payment_order: { Args: { p_order: string }; Returns: { status: PaymentOrderStatus; refund: "pending" | "done" | null; error?: string } },
admin_resolve_refund: { Args: { p_order: string; p_action: "remove" | "keep" | "settle"; p_note: string; p_refunded: number; p_outside?: number; p_outside_seen?: number }; Returns: "removed" | "kept" | "settled" | "changed" },
admin_payment_monitor: { Args: never; Returns: { last_run: string | null; last_stripe: string | null; ok: boolean; problem: "key" | "stopped" | "stripe" | "late" | null } },
report_client_error: { Args: { p_message: string; p_page: string }; Returns: undefined },
health: { Args: never; Returns: { ok: boolean } },
admin_system_status: { Args: never; Returns: { checked_at: string | null; running: boolean; problems: { code: string; detail: string; since: string }[]; errors: { page: string; message: string; hits: number; last_seen: string }[]; database_mb: number; limit_mb: number; emails_ready: boolean } },
admin_void_payment_order: { Args: { p_order: string; p_reason: string; p_expected: PaymentOrderStatus }; Returns: "void" | "paid" | "review" | "void_charged" },
panel_access: { Args: { p_org: string }; Returns: string },
signup_progress: { Args: { p_org?: string }; Returns: Json },
save_signup: { Args: { p_step: number; p_data: Json; p_org?: string }; Returns: string },
start_license: { Args: { p_organization: string; p_total_cents: number; p_org?: string }; Returns: string },
finish_signup: { Args: { p_org: string; p_quantity: number; p_total_cents: number }; Returns: string },
open_category: { Args: { p_org: string; p_competition: string; p_name: string; p_use_credit: boolean }; Returns: string },
redeem_coach_pass: { Args: { p_code: string; p_email: string }; Returns: string },
has_coach_pass: { Args: never; Returns: boolean },
            registration_max_per_link: { Args: never; Returns: number }
            registration_full_message: { Args: { p_token: string }; Returns: string | null }
            create_category_team: { Args: { p_org: string; p_league: string; p_competition: string; p_category: string; p_name: string; p_short_name: string; p_color: string }; Returns: string }
            create_team_registration_link: { Args: { p_team: string; p_days?: number; p_max_uses?: number }; Returns: string }
            revoke_team_registration_link: { Args: { p_link: string }; Returns: undefined }
            list_team_registration_links: { Args: { p_org: string }; Returns: (Pick<RegistrationLink,"id"|"team_id"|"max_uses"|"expires_at"|"revoked_at"> & { team_name: string; uses: number })[] }
            preview_team_registration: { Args: { p_token: string }; Returns: (RegistrationTeam & { remaining: number; expires_at: string; registration_status: RegistrationStatus | null })[] }
            submit_player_registration: { Args: { p_token: string; p_data: Json }; Returns: string }
            set_registration_photo: { Args: { p_registration: string; p_path: string }; Returns: undefined }
            cancel_player_registration: { Args: { p_registration: string }; Returns: undefined }
            my_player_registrations: { Args: { p_token?: string }; Returns: (RegistrationTeam & Pick<Registration,"id"|"status"|"reject_reason"|"player_id"|"photo_path">)[] }
            list_player_registrations: { Args: { p_org: string; p_status?: RegistrationStatus }; Returns: (RegistrationFields & { id: string; team_id: string; team_name: string; league_name: string; age: number; existing_curp: boolean; duplicate_name: boolean })[] }
            approve_player_registration: { Args: { p_registration: string; p_jersey?: number }; Returns: string }
            reject_player_registration: { Args: { p_registration: string; p_reason: string }; Returns: string | null }
            set_player_curp: { Args: { p_player: string; p_curp: string }; Returns: string }
            update_player_with_curp: { Args: { p_player: string; p_curp: string; p_data: Json }; Returns: string }
            player_curp_status: { Args: { p_org: string }; Returns: { player_id: string; curp_masked: string }[] }
            "accept_current_legal":
{ Args: { "p_document_ids"?: (string)[],"p_organizer"?: boolean }; Returns: undefined
                           },
"accept_invitation":
{ Args: { "p_token": string }; Returns: {
              "organization_id": string,"role": Database["public"]['Enums']["org_role"]
            }[]
                           },
"activate_player_credentials":
{ Args: { "p_org": string,"p_players": (string)[] }; Returns: Json
                           },
"activate_player_plus":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"add_sanction":
{ Args: { "p_matches": number,"p_org": string,"p_player": string,"p_reason": string }; Returns: string
                           },
"admin_send_org_notice":
{ Args: { "p_body": string,"p_kind": string,"p_org": string,"p_title": string }; Returns: Json
                           },
"admin_org_overview":
{ Args: { "p_org": string }; Returns: Json
                           },
"admin_request_step_up":
{ Args: never; Returns: Json
                           },
"admin_save_benefit_program":
{ Args: { "p_categories": string[],"p_id": string,"p_program": Json }; Returns: string
                           },
"admin_save_store_product":
{ Args: { "p_direct_cost_cents": number | null,"p_id": string | null,"p_product": Json }; Returns: string
                           },
"admin_set_program_categories":
{ Args: { "p_categories": string[],"p_program": string }; Returns: number
                           },
"admin_set_subscription_status":
{ Args: { "p_org": string,"p_reason": string,"p_status": Database["public"]['Enums']["subscription_status"] }; Returns: undefined
                           },
"admin_step_up_status":
{ Args: never; Returns: Json
                           },
"admin_verify_step_up":
{ Args: { "p_code": string }; Returns: Json
                           },
"approve_match_result":
{ Args: { "p_match": string }; Returns: undefined
                           },
"approve_quote_exception":
{ Args: { "p_reason": string,"p_request": string }; Returns: undefined
                           },
"assign_match_referee":
{ Args: { "p_match": string,"p_referee": string | null }; Returns: undefined
                           },
"can_edit_teams":
{ Args: { "p_org": string }; Returns: boolean
                           },
"can_manage_team":
{ Args: { "p_org": string }; Returns: boolean
                           },
"cancel_player_plus":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"cancel_playoffs":
{ Args: { "p_category"?: string | null,"p_competition": string }; Returns: undefined
                           },
"cancel_sanction":
{ Args: { "p_sanction": string }; Returns: undefined
                           },
"correct_match_result":
{ Args: { "p_administrative": boolean,"p_away": number,"p_home": number,"p_match": string,"p_reason": string }; Returns: undefined
                           },
"create_invitation":
{ Args: { "p_email": string,"p_league"?: string,"p_org": string,"p_permissions"?: (string)[],"p_player"?: string,"p_role": Database["public"]['Enums']["org_role"],"p_team"?: string }; Returns: string
                           },
"create_organization":
{ Args: { "p_name": string,"p_plan_id": string,"p_slug": string }; Returns: string
                           },
"create_quote_request":
{ Args: { "p_category": string,"p_notes"?: string,"p_org": string,"p_product"?: string,"p_quantity": number }; Returns: string
                           },
competition_directory: { Args: { p_org: string }; Returns: {
  competition_id: string; competition_name: string; active: boolean; category_id: string | null; category_name: string | null; team_ids: string[]
  playoff_seeds: string[] | null; champion_team_id: string | null; finished_at: string | null
}[] }
referee_match_context: { Args: { p_matches: string[] }; Returns: {
  match_id: string; competition_id: string; competition_name: string; category_id: string | null; category_name: string | null
  venue_name: string | null; timezone: string; home_name: string; away_name: string
}[] }
readonly_matches: { Args: { p_org: string }; Returns: { match_id: string }[] }
tournament_months: { Args: never; Returns: number }
admin_tournaments: { Args: never; Returns: { organization_id: string; competition_id: string; organization_name: string;
  league_name: string; tournament_name: string; starts_on: string; ends_on: string; max_months: number;
  alert_on: string | null; reminder: number | null }[] }
review_tournament: { Args: { p_org: string; p_competition: string; p_note: string }; Returns: string }
file_tournament_act: { Args: { p_org: string; p_competition: string; p_category?: string; p_reasons: string[];
  p_explanation: string; p_evidence: string }; Returns: string }
approve_tournament_act: { Args: { p_org: string; p_act: string }; Returns: string }
create_tournament: { Args: { p_org: string; p_starts_on: string; p_ends_on: string; p_name: string; p_league?: string; p_season?: string;
  p_league_name?: string; p_modality?: "f7" | "f11" | "rapido" }; Returns: string },
draft_category: { Args: { p_org: string; p_competition: string; p_name: string }; Returns: string }
license_category: { Args: { p_org: string; p_competition: string; p_category: string; p_expected_cents: number }; Returns: string }
enroll_category_teams: { Args: { p_org: string; p_competition: string; p_category: string; p_teams: string[] }; Returns: number }
create_tournament_category: { Args: { p_org: string; p_competition: string; p_name: string; p_players: string[];
  p_expected_cents: number }; Returns: string },
tournament_terms: { Args: { p_org: string }; Returns: { category_price_cents: number; included_categories: number;
  credential_price_cents: number; writable: boolean; can_buy: boolean; requires_license: boolean; available_credits: number; max_category_teams: number }[] },
"competition_slots":
{ Args: { "p_org": string }; Returns: {
              "credentials_per_competition": number,"extra_active": number,"extra_price_cents": number,"extras_available": number,"max_active": number | null,"regular_active": number
            }[]
                           },
"credential_balance":
{ Args: { "p_org": string }; Returns: {
              "available": number,"bulk_price_cents": number,"bulk_threshold": number,"competitions_counted": number,"included_per_competition": number,"included_total": number,"included_used": number,"pack_sizes": (number)[],"purchased_last_year": number,"purchased_total": number,"purchased_used": number,"unit_price_cents": number
            }[]
                           },
"delete_player":
{ Args: { "p_player": string }; Returns: undefined
                           },
"discipline_rules":
{ Args: { "p_org": string }; Returns: {
              "competition_id": string,"competition_name": string,"double_yellow_matches": number,"league_name": string,"red_card_matches": number,"yellow_cards_for_suspension": number,"yellow_suspension_matches": number
            }[]
                           },
"finish_competition":
{ Args: { "p_competition": string }; Returns: number
                           },
"import_players":
{ Args: { "p_org": string,"p_rows": Json }; Returns: Json
                           },
"invitation_players":
{ Args: { "p_org": string,"p_team": string }; Returns: {
              "first_name": string,"id": string,"last_name": string
            }[]
                           },
"invitation_scopes":
{ Args: { "p_org": string }; Returns: {
              "league_id": string,"league_name": string,"team_id": string,"team_name": string
            }[]
                           },
"league_builder_team_limit":
{ Args: { "p_org": string }; Returns: number
                           },
"league_can_regenerate":
{ Args: { "p_category"?: string,"p_competition": string }; Returns: boolean
                           },
"list_pending_invitations":
{ Args: { "p_org": string }; Returns: {
              "email": string,"expires_at": string,"id": string,"league_id": string,"player_id": string,"role": Database["public"]['Enums']["org_role"],"team_id": string
            }[]
                           },
"match_report":
{ Args: { "p_match": string }; Returns: Json
                           },
"match_play_minutes":
{ Args: { "p_match": string }; Returns: number
                           },
"my_credentials":
{ Args: Record<PropertyKey, never>; Returns: {
              "credential_token": string,"display_name": string,"full_name": string,"jersey_number": number | null,"organization_name": string,"photo_path": string | null,"player_id": string,"team_name": string | null,"valid_until": string | null
            }[]
                           },
"my_organization_roles":
{ Args: Record<PropertyKey, never>; Returns: {
              "league_id": string,"name": string,"organization_id": string,"role": Database["public"]['Enums']["org_role"],"slug": string,"team_id": string
            }[]
                           },
"my_pending_legal":
{ Args: { "p_organizer"?: boolean }; Returns: {
              "body": string,
"id": string,
"kind": LegalDocumentKind,
"legal_review_pending": boolean,
"published_at": string | null,
"status": string,
"title": string,
"updated_at": string,
"version": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "legal_documents"
        isOneToOne: false
        isSetofReturn: true
      } },
"mark_org_notice_read":
{ Args: { "p_notice": string }; Returns: undefined
                           },
"my_permissions":
{ Args: { "p_org": string }; Returns: (string)[]
                           },
"my_player_plus_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "can_view_plan": boolean,"document_id": string,"eligible": boolean,"membership_active": boolean,"position": string
            }[]
                           },
"my_recent_player_plus_matches":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"opponent": string,"position": string,"scheduled_at": string,"venue": string
            }[]
                           },
"my_upcoming_matches":
{ Args: { "p_days"?: number }; Returns: {
              "id": string,"opponent": string,"position": string,"scheduled_at": string,"venue": string
            }[]
                           },
"org_referees":
{ Args: { "p_org": string }; Returns: {
              "display_name": string,"has_account": boolean,"id": string
            }[]
                           },
"org_sanctions":
{ Args: { "p_include_finished"?: boolean,"p_org": string }; Returns: {
              "cancelled_at": string | null,"created_at": string,"id": string,"jersey_number": number | null,"match_label": string | null,"matches_suspended": number,"player_id": string,"player_name": string,"reason": string,"remaining": number,"served": number,"source": "manual" | "red_card" | "double_yellow" | "yellow_accumulation","sport_name": string | null,"team_name": string | null
            }[]
                           },
"platform_metrics":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"preview_invitation":
{ Args: { "p_token": string }; Returns: {
              "email": string,"email_matches": boolean,"guardian_required": boolean,"organization_name": string,"role": Database["public"]['Enums']["org_role"],"scope_name": string
            }[]
                           },
"publish_league":
{ Args: { "p_draft": Json,"p_fixtures": Json,"p_org": string }; Returns: string
                           },
"purchase_extra_competition":
{ Args: { "p_org": string }; Returns: string
                           },
"purchase_credentials":
{ Args: { "p_org": string,"p_quantity": number }; Returns: string
                           },
"referee_match_roster":
{ Args: { "p_match": string }; Returns: {
              "credential_valid_until": string | null,"display_name": string,"is_suspended": boolean,"jersey_number": number | null,"photo_path": string | null,"player_id": string,"require_checkin": boolean,"team_id": string,"token_sha256": string
            }[]
                           },
"referee_set_clock":
{ Args: { "p_clock": Json,"p_match": string }; Returns: Json
                           },
"regenerate_league_schedule":
{ Args: { "p_category"?: string,"p_bracket": Json,"p_competition": string,"p_fixtures": Json }; Returns: number
                           },
"reply_contact_message":
{ Args: { "p_body": string,"p_message": string }; Returns: string
                           },
"remove_team_member":
{ Args: { "p_id": string,"p_org": string }; Returns: undefined
                           },
"reschedule_match":
{ Args: { "p_field": number | null,"p_match": string,"p_reason": string,"p_scheduled_at": string,"p_venue": string | null }; Returns: undefined
                           },
"review_match_checkin":
{ Args: { "p_approve": boolean,"p_checkin": string,"p_note"?: string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "p_id": string }; Returns: undefined
                           },
"rotate_player_credential":
{ Args: { "p_player": string }; Returns: undefined
                           },
"save_league_venue":
{ Args: { "p_availability": Json,"p_org": string,"p_venue": Json }; Returns: string
                           },
"save_schedule":
{ Args: { "p_category"?: string,"p_competition": string,"p_fixtures": Json,"p_replace"?: boolean }; Returns: number
                           },
"set_admin_permissions":
{ Args: { "p_membership": string,"p_permissions": (string)[] }; Returns: undefined
                           },
"save_rulebook":
{ Args: { "p_league": string,"p_competition": string | null,"p_rules": Json }; Returns: undefined
                           },
"match_rulebook":
{ Args: { "p_match": string }; Returns: Json
                           },
"set_discipline_rules":
{ Args: { "p_competition": string,"p_double": number,"p_every": number,"p_red": number,"p_yellow": number }; Returns: undefined
                           },
"set_league_timezone":
{ Args: { "p_org": string,"p_timezone": string }; Returns: undefined
                           },
"set_match_shootout":
{ Args: { "p_away": number,"p_home": number,"p_match": string }; Returns: undefined
                           },
"set_match_status":
{ Args: { "p_match": string,"p_reason": string,"p_status": Database["public"]['Enums']["match_status"] }; Returns: undefined
                           },
"set_player_active":
{ Args: { "p_active": boolean,"p_player": string }; Returns: undefined
                           },
"simulate_first_payment":
{ Args: { "p_org": string }; Returns: undefined
                           },
"start_playoffs":
{ Args: { "p_category"?: string | null,"p_competition": string,"p_seeds": (string)[] }; Returns: number
                           },
"store_price_quote":
{ Args: { "p_org"?: string,"p_product": string,"p_quantity": number }; Returns: {
              "discount_pct": number,"eligible": boolean,"final_unit_price_cents": number,"needs_commercial_review": boolean,"program_id": string,"public_unit_price_cents": number,"reason": string,"requires_quote": boolean,"savings_cents": number,"total_cents": number
            }[]
                           },
"submit_contact_message":
{ Args: { "p_email": string,"p_kind": string,"p_message": string,"p_name": string,"p_phone"?: string,"p_website"?: string,"p_captcha_token"?: string }; Returns: string
                           },
"submit_match_result":
{ Args: { "p_away": number,"p_home": number,"p_match": string,"p_note"?: string }; Returns: Database["public"]['Enums']["match_status"]
                           },
"sync_match_checkins":
{ Args: { "p_items": Json,"p_match": string }; Returns: {
              "client_checkin_id": string | null,"message": string | null,"outcome": "accepted" | "pending_review" | "duplicate" | "rejected"
            }[]
                           },
"update_player":
{ Args: { "p_data": Json,"p_player": string }; Returns: Json
                           },
"register_player_in_team":
{ Args: { "p_jersey"?: number,"p_player": string,"p_team": string }; Returns: string
                           },
"player_history":
{ Args: { "p_player": string }; Returns: {
              "competition_id": string,"competition_name": string,"is_current": boolean,"league_name": string,"season_name": string,"team_name": string,"goals": number,"played": number,"red_cards": number,"team_id": string,"yellow_cards": number
            }[]
                           },
"public_player_history":
{ Args: { "p_player": string }; Returns: {
              "competition_id": string,"competition_name": string,"is_current": boolean,"league_name": string,"season_name": string,"team_name": string,"goals": number,"played": number
            }[]
                           },
"my_player_history":
{ Args: Record<PropertyKey, never>; Returns: {
              "competition_id": string,"competition_name": string,"is_current": boolean,"league_name": string,"season_name": string,"team_name": string,"goals": number,"organization_name": string
            }[]
                           },
"my_player_metrics":
{ Args: Record<PropertyKey, never>; Returns: {
              "competition_id": string,"competition_name": string,"is_current": boolean,"league_name": string,"season_name": string,"team_name": string,"goals": number,"organization_name": string,"played": number,"red_cards": number,"yellow_cards": number
            }[]
                           },
"verify_credential":
{ Args: { "p_token": string }; Returns: {
              "display_name": string,"is_suspended": boolean,"jersey_number": number,"photo_path": string,"player_id": string,"team_name": string
            }[]
                           },
"void_match_events":
{ Args: { "p_events": (string)[],"p_match": string }; Returns: number
                           },
"void_match_result":
{ Args: { "p_match": string,"p_reason": string }; Returns: undefined
                           },
"work_team_members":
{ Args: { "p_org": string }; Returns: {
              "display_name": string,"id": string,"league_id": string,"removable": boolean,"role": Database["public"]['Enums']["org_role"],"team_id": string
            }[]
                           }
          }
          Enums: {
            "competition_format": "round_robin"|"double_round_robin"|"groups"|"knockout","finance_kind": "income"|"expense","finance_status": "pending"|"paid"|"void","gender_branch": "varonil"|"femenil"|"mixto","match_event_type": "goal"|"own_goal"|"penalty_goal"|"assist"|"yellow_card"|"red_card"|"substitution"|"incident","match_status": "scheduled"|"in_progress"|"submitted"|"approved"|"suspended"|"cancelled"|"forfeit","modality": "f7"|"f11"|"rapido","org_role": "owner"|"league_admin"|"coordinator"|"referee"|"coach"|"player"|"finance","org_status": "active"|"suspended"|"archived","record_status": "active"|"archived","subscription_status": "trialing"|"active"|"past_due"|"grace"|"suspended"|"canceled"|"incomplete","team_status": "active"|"withdrawn","ticket_status": "open"|"in_progress"|"resolved"|"closed"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "competition_format": ["round_robin", "double_round_robin", "groups", "knockout"],"finance_kind": ["income", "expense"],"finance_status": ["pending", "paid", "void"],"gender_branch": ["varonil", "femenil", "mixto"],"match_event_type": ["goal", "own_goal", "penalty_goal", "assist", "yellow_card", "red_card", "substitution", "incident"],"match_status": ["scheduled", "in_progress", "submitted", "approved", "suspended", "cancelled", "forfeit"],"modality": ["f7", "f11", "rapido"],"org_role": ["owner", "league_admin", "coordinator", "referee", "coach", "player", "finance"],"org_status": ["active", "suspended", "archived"],"record_status": ["active", "archived"],"subscription_status": ["trialing", "active", "past_due", "grace", "suspended", "canceled", "incomplete"],"team_status": ["active", "withdrawn"],"ticket_status": ["open", "in_progress", "resolved", "closed"]
          }
        }
} as const
