export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      account_approvals: {
        Row: {
          created_at: string
          decided_at: string | null
          email: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          email?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          email?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      activities: {
        Row: {
          assigned_to: string | null
          contact_id: string | null
          created_at: string
          deal_id: string | null
          done: boolean
          due_at: string | null
          id: string
          notes: string | null
          subject: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          done?: boolean
          due_at?: string | null
          id?: string
          notes?: string | null
          subject: string
          type?: string
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          deal_id?: string | null
          done?: boolean
          due_at?: string | null
          id?: string
          notes?: string | null
          subject?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      api_connections: {
        Row: {
          auth_header: string
          auth_scheme: string
          base_url: string
          contacts_path: string
          created_at: string
          id: string
          imported_count: number
          label: string
          last_error: string | null
          last_sync_at: string | null
          provider: string
          quick_sync_at: string | null
          quick_sync_mark: string | null
          secret_ciphertext: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_header?: string
          auth_scheme?: string
          base_url: string
          contacts_path?: string
          created_at?: string
          id?: string
          imported_count?: number
          label?: string
          last_error?: string | null
          last_sync_at?: string | null
          provider?: string
          quick_sync_at?: string | null
          quick_sync_mark?: string | null
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth_header?: string
          auth_scheme?: string
          base_url?: string
          contacts_path?: string
          created_at?: string
          id?: string
          imported_count?: number
          label?: string
          last_error?: string | null
          last_sync_at?: string | null
          provider?: string
          quick_sync_at?: string | null
          quick_sync_mark?: string | null
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          key_prefix: string
          label: string
          last_used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          key_prefix: string
          label?: string
          last_used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          label?: string
          last_used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      app_branding: {
        Row: {
          app_icon_data_url: string | null
          app_name: string
          background_color: string
          favicon_data_url: string | null
          logo_data_url: string | null
          short_name: string
          theme_color: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_icon_data_url?: string | null
          app_name?: string
          background_color?: string
          favicon_data_url?: string | null
          logo_data_url?: string | null
          short_name?: string
          theme_color?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          app_icon_data_url?: string | null
          app_name?: string
          background_color?: string
          favicon_data_url?: string | null
          logo_data_url?: string | null
          short_name?: string
          theme_color?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      campaign_recipients: {
        Row: {
          campaign_id: string
          clicked_at: string | null
          clicks_count: number
          contact_id: string | null
          created_at: string
          email: string
          error: string | null
          id: string
          last_click_url: string | null
          link_clicks: NonNullable<Json>
          opened_at: string | null
          opens_count: number
          provider_message_id: string | null
          scheduled_for: string
          send_day: string
          sent_at: string | null
          status: string
          track_token: string | null
          user_id: string
          variant: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          clicked_at?: string | null
          clicks_count?: number
          contact_id?: string | null
          created_at?: string
          email: string
          error?: string | null
          id?: string
          last_click_url?: string | null
          link_clicks?: NonNullable<Json>
          opened_at?: string | null
          opens_count?: number
          provider_message_id?: string | null
          scheduled_for?: string
          send_day?: string
          sent_at?: string | null
          status?: string
          track_token?: string | null
          user_id: string
          variant?: string
        }
        Update: {
          campaign_id?: string
          clicked_at?: string | null
          clicks_count?: number
          contact_id?: string | null
          created_at?: string
          email?: string
          error?: string | null
          id?: string
          last_click_url?: string | null
          link_clicks?: NonNullable<Json>
          opened_at?: string | null
          opens_count?: number
          provider_message_id?: string | null
          scheduled_for?: string
          send_day?: string
          sent_at?: string | null
          status?: string
          track_token?: string | null
          user_id?: string
          variant?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          ab_enabled: boolean
          ab_split: number
          attachments: NonNullable<Json>
          body: string
          body_b: string | null
          bounces: number
          clicks: number
          created_at: string
          daily_limit: number
          design: NonNullable<Json>
          editor_mode: string
          from_name: string | null
          html_body: string | null
          html_body_b: string | null
          id: string
          list_id: string | null
          mailbox_id: string | null
          name: string
          opens: number
          orfeo_record_id: string | null
          preheader: string | null
          project_id: string | null
          recipients_count: number
          reply_to: string | null
          scheduled_at: string | null
          send_hour: number
          sender_identity_id: string | null
          sending_domain_id: string | null
          sent_at: string | null
          sequence_delay_days: number
          sequence_id: string | null
          status: string
          subject: string
          subject_b: string | null
          unsubscribes: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ab_enabled?: boolean
          ab_split?: number
          attachments?: NonNullable<Json>
          body: string
          body_b?: string | null
          bounces?: number
          clicks?: number
          created_at?: string
          daily_limit?: number
          design?: NonNullable<Json>
          editor_mode?: string
          from_name?: string | null
          html_body?: string | null
          html_body_b?: string | null
          id?: string
          list_id?: string | null
          mailbox_id?: string | null
          name: string
          opens?: number
          orfeo_record_id?: string | null
          preheader?: string | null
          project_id?: string | null
          recipients_count?: number
          reply_to?: string | null
          scheduled_at?: string | null
          send_hour?: number
          sender_identity_id?: string | null
          sending_domain_id?: string | null
          sent_at?: string | null
          sequence_delay_days?: number
          sequence_id?: string | null
          status?: string
          subject: string
          subject_b?: string | null
          unsubscribes?: number
          user_id: string
        }
        Update: {
          ab_enabled?: boolean
          ab_split?: number
          attachments?: NonNullable<Json>
          body?: string
          body_b?: string | null
          bounces?: number
          clicks?: number
          created_at?: string
          daily_limit?: number
          design?: NonNullable<Json>
          editor_mode?: string
          from_name?: string | null
          html_body?: string | null
          html_body_b?: string | null
          id?: string
          list_id?: string | null
          mailbox_id?: string | null
          name?: string
          opens?: number
          orfeo_record_id?: string | null
          preheader?: string | null
          project_id?: string | null
          recipients_count?: number
          reply_to?: string | null
          scheduled_at?: string | null
          send_hour?: number
          sender_identity_id?: string | null
          sending_domain_id?: string | null
          sent_at?: string | null
          sequence_delay_days?: number
          sequence_id?: string | null
          status?: string
          subject?: string
          subject_b?: string | null
          unsubscribes?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_orfeo_record_id_fkey"
            columns: ["orfeo_record_id"]
            isOneToOne: false
            referencedRelation: "orfeo_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_sender_identity_fkey"
            columns: ["sender_identity_id"]
            isOneToOne: false
            referencedRelation: "sender_identities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaigns_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channel_members: {
        Row: {
          channel_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          channel_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_channel_members_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channels: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          kind: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          name?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          attachments: NonNullable<Json>
          author_name: string
          body: string
          channel_id: string
          created_at: string
          id: string
          mentions: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          author_name: string
          body: string
          channel_id: string
          created_at?: string
          id?: string
          mentions?: string[]
          user_id: string
        }
        Update: {
          attachments?: NonNullable<Json>
          author_name?: string
          body?: string
          channel_id?: string
          created_at?: string
          id?: string
          mentions?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          created_at: string
          domain: string | null
          id: string
          industry: string | null
          name: string
          notes: string | null
          size: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain?: string | null
          id?: string
          industry?: string | null
          name: string
          notes?: string | null
          size?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          domain?: string | null
          id?: string
          industry?: string | null
          name?: string
          notes?: string | null
          size?: string | null
          user_id?: string
        }
        Relationships: []
      }
      contact_list_members: {
        Row: {
          contact_id: string
          created_at: string
          list_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          list_id: string
          user_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          list_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_list_members_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_list_members_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_lists: {
        Row: {
          created_at: string
          filter_rules: Json | null
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filter_rules?: Json | null
          id?: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string
          filter_rules?: Json | null
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      contacts: {
        Row: {
          company_id: string | null
          created_at: string
          custom_fields: NonNullable<Json>
          email: string
          first_name: string | null
          id: string
          in_crm: boolean
          is_disposable: boolean
          is_role_account: boolean
          last_name: string | null
          list_id: string | null
          mx_found: boolean
          phone: string | null
          reason: string | null
          score: number
          search_text: string
          status: string
          tags: string[]
          user_id: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          email: string
          first_name?: string | null
          id?: string
          in_crm?: boolean
          is_disposable?: boolean
          is_role_account?: boolean
          last_name?: string | null
          list_id?: string | null
          mx_found?: boolean
          phone?: string | null
          reason?: string | null
          score?: number
          search_text?: string
          status?: string
          tags?: string[]
          user_id: string
          verified_at?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          custom_fields?: NonNullable<Json>
          email?: string
          first_name?: string | null
          id?: string
          in_crm?: boolean
          is_disposable?: boolean
          is_role_account?: boolean
          last_name?: string | null
          list_id?: string | null
          mx_found?: boolean
          phone?: string | null
          reason?: string | null
          score?: number
          search_text?: string
          status?: string
          tags?: string[]
          user_id?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_company_fk"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_events: {
        Row: {
          amount: number
          created_at: string
          id: string
          kind: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      crm_creation_requests: {
        Row: {
          created_at: string
          error: string | null
          id: string
          payload: NonNullable<Json>
          progress: NonNullable<Json>
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          id: string
          payload: NonNullable<Json>
          progress?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          payload?: NonNullable<Json>
          progress?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      custom_fields: {
        Row: {
          created_at: string
          field_type: string
          id: string
          key: string
          label: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          field_type?: string
          id?: string
          key: string
          label: string
          user_id: string
        }
        Update: {
          created_at?: string
          field_type?: string
          id?: string
          key?: string
          label?: string
          user_id?: string
        }
        Relationships: []
      }
      deals: {
        Row: {
          company_id: string | null
          contact_id: string | null
          created_at: string
          currency: string
          expected_close: string | null
          id: string
          stage: string
          title: string
          user_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          currency?: string
          expected_close?: string | null
          id?: string
          stage?: string
          title: string
          user_id: string
          value?: number
        }
        Update: {
          company_id?: string | null
          contact_id?: string | null
          created_at?: string
          currency?: string
          expected_close?: string | null
          id?: string
          stage?: string
          title?: string
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      document_views: {
        Row: {
          asset_id: string
          contact_id: string | null
          email: string | null
          id: string
          last_seen_at: string
          page_count: number
          pages: NonNullable<Json>
          source: string | null
          source_id: string | null
          started_at: string
          total_seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          contact_id?: string | null
          email?: string | null
          id?: string
          last_seen_at?: string
          page_count?: number
          pages?: NonNullable<Json>
          source?: string | null
          source_id?: string | null
          started_at?: string
          total_seconds?: number
          user_id: string
        }
        Update: {
          asset_id?: string
          contact_id?: string | null
          email?: string | null
          id?: string
          last_seen_at?: string
          page_count?: number
          pages?: NonNullable<Json>
          source?: string | null
          source_id?: string | null
          started_at?: string
          total_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_views_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_views_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      domain_checks: {
        Row: {
          auth_score: number
          blacklisted_count: number
          blacklists: NonNullable<Json>
          bounce_rate: number
          checked_at: string
          complaint_rate: number
          dkim: boolean
          dkim_key_bits: number
          dmarc: boolean
          dmarc_policy: string | null
          domain: string
          id: string
          mx: boolean
          mx_hosts: NonNullable<Json>
          score: number
          spf: boolean
          spf_include_found: boolean
          spf_lookups: number
          spf_record: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_score?: number
          blacklisted_count?: number
          blacklists?: NonNullable<Json>
          bounce_rate?: number
          checked_at?: string
          complaint_rate?: number
          dkim?: boolean
          dkim_key_bits?: number
          dmarc?: boolean
          dmarc_policy?: string | null
          domain: string
          id?: string
          mx?: boolean
          mx_hosts?: NonNullable<Json>
          score?: number
          spf?: boolean
          spf_include_found?: boolean
          spf_lookups?: number
          spf_record?: string | null
          user_id: string
        }
        Update: {
          auth_score?: number
          blacklisted_count?: number
          blacklists?: NonNullable<Json>
          bounce_rate?: number
          checked_at?: string
          complaint_rate?: number
          dkim?: boolean
          dkim_key_bits?: number
          dmarc?: boolean
          dmarc_policy?: string | null
          domain?: string
          id?: string
          mx?: boolean
          mx_hosts?: NonNullable<Json>
          score?: number
          spf?: boolean
          spf_include_found?: boolean
          spf_lookups?: number
          spf_record?: string | null
          user_id?: string
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          attachments: NonNullable<Json>
          created_at: string
          design: NonNullable<Json>
          editor_mode: string
          html_body: string
          id: string
          list_id: string | null
          name: string
          orfeo_record_id: string | null
          preheader: string | null
          project_id: string | null
          subject: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          created_at?: string
          design?: NonNullable<Json>
          editor_mode?: string
          html_body?: string
          id?: string
          list_id?: string | null
          name: string
          orfeo_record_id?: string | null
          preheader?: string | null
          project_id?: string | null
          subject?: string
          user_id: string
        }
        Update: {
          attachments?: NonNullable<Json>
          created_at?: string
          design?: NonNullable<Json>
          editor_mode?: string
          html_body?: string
          id?: string
          list_id?: string | null
          name?: string
          orfeo_record_id?: string | null
          preheader?: string | null
          project_id?: string | null
          subject?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_templates_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "contact_lists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_templates_orfeo_record_id_fkey"
            columns: ["orfeo_record_id"]
            isOneToOne: false
            referencedRelation: "orfeo_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_templates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      form_submissions: {
        Row: {
          answers: NonNullable<Json>
          contact_id: string | null
          created_at: string
          email: string | null
          email_status: string | null
          form_id: string
          id: string
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          contact_id?: string | null
          created_at?: string
          email?: string | null
          email_status?: string | null
          form_id: string
          id?: string
          source?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          contact_id?: string | null
          created_at?: string
          email?: string | null
          email_status?: string | null
          form_id?: string
          id?: string
          source?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "form_submissions_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
        ]
      }
      forms: {
        Row: {
          created_at: string
          description: string
          fields: NonNullable<Json>
          id: string
          is_published: boolean
          settings: NonNullable<Json>
          slug: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          fields?: NonNullable<Json>
          id?: string
          is_published?: boolean
          settings?: NonNullable<Json>
          slug: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string
          fields?: NonNullable<Json>
          id?: string
          is_published?: boolean
          settings?: NonNullable<Json>
          slug?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mail_messages: {
        Row: {
          body_html: string | null
          body_text: string | null
          bounced_at: string | null
          cc: string | null
          clicked_at: string | null
          clicks_count: number
          contact_id: string | null
          created_at: string
          delivered_at: string | null
          direction: string
          error: string | null
          from_email: string
          from_name: string | null
          id: string
          link_clicks: NonNullable<Json>
          mailbox_id: string | null
          opened_at: string | null
          opens_count: number
          provider_message_id: string | null
          sent_by: string | null
          source: string
          status: string
          subject: string
          to_email: string
          track_token: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body_html?: string | null
          body_text?: string | null
          bounced_at?: string | null
          cc?: string | null
          clicked_at?: string | null
          clicks_count?: number
          contact_id?: string | null
          created_at?: string
          delivered_at?: string | null
          direction: string
          error?: string | null
          from_email: string
          from_name?: string | null
          id?: string
          link_clicks?: NonNullable<Json>
          mailbox_id?: string | null
          opened_at?: string | null
          opens_count?: number
          provider_message_id?: string | null
          sent_by?: string | null
          source?: string
          status?: string
          subject?: string
          to_email: string
          track_token?: string | null
          user_id: string
        }
        Update: {
          body_html?: string | null
          body_text?: string | null
          bounced_at?: string | null
          cc?: string | null
          clicked_at?: string | null
          clicks_count?: number
          contact_id?: string | null
          created_at?: string
          delivered_at?: string | null
          direction?: string
          error?: string | null
          from_email?: string
          from_name?: string | null
          id?: string
          link_clicks?: NonNullable<Json>
          mailbox_id?: string | null
          opened_at?: string | null
          opens_count?: number
          provider_message_id?: string | null
          sent_by?: string | null
          source?: string
          status?: string
          subject?: string
          to_email?: string
          track_token?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mail_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mail_messages_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
        ]
      }
      mailboxes: {
        Row: {
          created_at: string
          from_email: string
          from_name: string
          id: string
          imap_error: string | null
          imap_host: string | null
          imap_last_sync_at: string | null
          imap_port: number | null
          imap_secret_ciphertext: string | null
          imap_state: NonNullable<Json>
          imap_user: string | null
          inbound_token: string | null
          is_default: boolean
          label: string
          last_checked_at: string | null
          last_error: string | null
          provider: string
          secret_ciphertext: string | null
          smtp_host: string | null
          smtp_port: number | null
          smtp_secure: boolean
          smtp_user: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_email: string
          from_name?: string
          id?: string
          imap_error?: string | null
          imap_host?: string | null
          imap_last_sync_at?: string | null
          imap_port?: number | null
          imap_secret_ciphertext?: string | null
          imap_state?: NonNullable<Json>
          imap_user?: string | null
          inbound_token?: string | null
          is_default?: boolean
          label?: string
          last_checked_at?: string | null
          last_error?: string | null
          provider?: string
          secret_ciphertext?: string | null
          smtp_host?: string | null
          smtp_port?: number | null
          smtp_secure?: boolean
          smtp_user?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          from_email?: string
          from_name?: string
          id?: string
          imap_error?: string | null
          imap_host?: string | null
          imap_last_sync_at?: string | null
          imap_port?: number | null
          imap_secret_ciphertext?: string | null
          imap_state?: NonNullable<Json>
          imap_user?: string | null
          inbound_token?: string | null
          is_default?: boolean
          label?: string
          last_checked_at?: string | null
          last_error?: string | null
          provider?: string
          secret_ciphertext?: string | null
          smtp_host?: string | null
          smtp_port?: number | null
          smtp_secure?: boolean
          smtp_user?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      media_assets: {
        Row: {
          bucket: string
          created_at: string
          folder_id: string | null
          id: string
          kind: string
          mime_type: string | null
          name: string
          path: string
          project_id: string | null
          public_url: string | null
          share_token: string | null
          size_bytes: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bucket?: string
          created_at?: string
          folder_id?: string | null
          id?: string
          kind?: string
          mime_type?: string | null
          name: string
          path: string
          project_id?: string | null
          public_url?: string | null
          share_token?: string | null
          size_bytes?: number
          user_id: string
        }
        Update: {
          bucket?: string
          created_at?: string
          folder_id?: string | null
          id?: string
          kind?: string
          mime_type?: string | null
          name?: string
          path?: string
          project_id?: string | null
          public_url?: string | null
          share_token?: string | null
          size_bytes?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "media_folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      media_folders: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          kind: string
          link: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      orfeo_records: {
        Row: {
          connection_id: string | null
          data: NonNullable<Json>
          external_id: string
          id: string
          label: string
          resource: string
          synced_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id?: string | null
          data?: NonNullable<Json>
          external_id: string
          id?: string
          label?: string
          resource: string
          synced_at?: string
          user_id: string
        }
        Update: {
          connection_id?: string | null
          data?: NonNullable<Json>
          external_id?: string
          id?: string
          label?: string
          resource?: string
          synced_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orfeo_records_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "api_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          company: string | null
          created_at: string
          credits: number
          email: string | null
          full_name: string | null
          id: string
          locale: string
          signature_html: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          company?: string | null
          created_at?: string
          credits?: number
          email?: string | null
          full_name?: string | null
          id: string
          locale?: string
          signature_html?: string
        }
        Update: {
          avatar_url?: string | null
          company?: string | null
          created_at?: string
          credits?: number
          email?: string | null
          full_name?: string | null
          id?: string
          locale?: string
          signature_html?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      provider_keys: {
        Row: {
          base_url: string
          created_at: string
          id: string
          label: string
          last_checked_at: string | null
          last_error: string | null
          provider: string
          secret_ciphertext: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          base_url?: string
          created_at?: string
          id?: string
          label?: string
          last_checked_at?: string | null
          last_error?: string | null
          provider?: string
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          base_url?: string
          created_at?: string
          id?: string
          label?: string
          last_checked_at?: string | null
          last_error?: string | null
          provider?: string
          secret_ciphertext?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sender_identities: {
        Row: {
          created_at: string
          from_email: string
          from_name: string
          id: string
          is_default: boolean
          reply_to: string | null
          sending_domain_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_email: string
          from_name?: string
          id?: string
          is_default?: boolean
          reply_to?: string | null
          sending_domain_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          from_email?: string
          from_name?: string
          id?: string
          is_default?: boolean
          reply_to?: string | null
          sending_domain_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sender_identities_sending_domain_id_fkey"
            columns: ["sending_domain_id"]
            isOneToOne: false
            referencedRelation: "sending_domains"
            referencedColumns: ["id"]
          },
        ]
      }
      sending_domains: {
        Row: {
          blacklisted_count: number
          blacklists: NonNullable<Json>
          bounce_rate: number
          complaint_rate: number
          created_at: string
          dkim: boolean
          dkim_key_bits: number
          dkim_public_key: string | null
          dkim_selector: string
          dmarc: boolean
          dmarc_value: string
          domain: string
          from_email: string | null
          id: string
          last_error: string | null
          mx: boolean
          mx_hosts: NonNullable<Json>
          resolved_ips: NonNullable<Json>
          score: number
          spf: boolean
          spf_include: string
          spf_include_found: boolean
          spf_lookups: number
          spf_value: string
          tracking_cname: string | null
          user_id: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          blacklisted_count?: number
          blacklists?: NonNullable<Json>
          bounce_rate?: number
          complaint_rate?: number
          created_at?: string
          dkim?: boolean
          dkim_key_bits?: number
          dkim_public_key?: string | null
          dkim_selector?: string
          dmarc?: boolean
          dmarc_value?: string
          domain: string
          from_email?: string | null
          id?: string
          last_error?: string | null
          mx?: boolean
          mx_hosts?: NonNullable<Json>
          resolved_ips?: NonNullable<Json>
          score?: number
          spf?: boolean
          spf_include?: string
          spf_include_found?: boolean
          spf_lookups?: number
          spf_value?: string
          tracking_cname?: string | null
          user_id: string
          verified_at?: string | null
        }
        Update: {
          blacklisted_count?: number
          blacklists?: NonNullable<Json>
          bounce_rate?: number
          complaint_rate?: number
          created_at?: string
          dkim?: boolean
          dkim_key_bits?: number
          dkim_public_key?: string | null
          dkim_selector?: string
          dmarc?: boolean
          dmarc_value?: string
          domain?: string
          from_email?: string | null
          id?: string
          last_error?: string | null
          mx?: boolean
          mx_hosts?: NonNullable<Json>
          resolved_ips?: NonNullable<Json>
          score?: number
          spf?: boolean
          spf_include?: string
          spf_include_found?: boolean
          spf_lookups?: number
          spf_value?: string
          tracking_cname?: string | null
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      sequence_enrollments: {
        Row: {
          contact_id: string
          current_step: number
          email: string
          enrolled_at: string
          id: string
          last_mailbox_id: string | null
          next_run_at: string
          sequence_id: string
          status: string
          stopped_reason: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          current_step?: number
          email: string
          enrolled_at?: string
          id?: string
          last_mailbox_id?: string | null
          next_run_at?: string
          sequence_id: string
          status?: string
          stopped_reason?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          contact_id?: string
          current_step?: number
          email?: string
          enrolled_at?: string
          id?: string
          last_mailbox_id?: string | null
          next_run_at?: string
          sequence_id?: string
          status?: string
          stopped_reason?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sequence_enrollments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sequence_enrollments_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      sequence_steps: {
        Row: {
          body: string | null
          channel: string
          condition_logic: string
          conditions: NonNullable<Json>
          created_at: string
          delay_days: number
          id: string
          sequence_id: string
          step_order: number
          subject: string | null
          task_assignee_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          channel?: string
          condition_logic?: string
          conditions?: NonNullable<Json>
          created_at?: string
          delay_days?: number
          id?: string
          sequence_id: string
          step_order?: number
          subject?: string | null
          task_assignee_id?: string | null
          user_id: string
        }
        Update: {
          body?: string | null
          channel?: string
          condition_logic?: string
          conditions?: NonNullable<Json>
          created_at?: string
          delay_days?: number
          id?: string
          sequence_id?: string
          step_order?: number
          subject?: string | null
          task_assignee_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sequence_steps_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      sequences: {
        Row: {
          created_at: string
          daily_limit: number
          id: string
          mailbox_ids: string[]
          max_delay_sec: number
          min_delay_sec: number
          name: string
          ramp_up_enabled: boolean
          ramp_up_increment: number
          ramp_up_start: number
          started_at: string | null
          status: string
          stop_on_click: boolean
          stop_on_reply: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_limit?: number
          id?: string
          mailbox_ids?: string[]
          max_delay_sec?: number
          min_delay_sec?: number
          name: string
          ramp_up_enabled?: boolean
          ramp_up_increment?: number
          ramp_up_start?: number
          started_at?: string | null
          status?: string
          stop_on_click?: boolean
          stop_on_reply?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          daily_limit?: number
          id?: string
          mailbox_ids?: string[]
          max_delay_sec?: number
          min_delay_sec?: number
          name?: string
          ramp_up_enabled?: boolean
          ramp_up_increment?: number
          ramp_up_start?: number
          started_at?: string | null
          status?: string
          stop_on_click?: boolean
          stop_on_reply?: boolean
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      warmup_logs: {
        Row: {
          created_at: string
          error: string | null
          from_mailbox_id: string
          id: string
          kind: string
          status: string
          subject: string
          to_mailbox_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          from_mailbox_id: string
          id?: string
          kind?: string
          status?: string
          subject: string
          to_mailbox_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          from_mailbox_id?: string
          id?: string
          kind?: string
          status?: string
          subject?: string
          to_mailbox_id?: string
          user_id?: string
        }
        Relationships: []
      }
      warmup_plans: {
        Row: {
          created_at: string
          daily_increment: number
          daily_max: number
          daily_start: number
          enabled: boolean
          id: string
          last_run_at: string | null
          mailbox_id: string
          replied_today: number
          reply_rate: number
          sent_today: number
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_increment?: number
          daily_max?: number
          daily_start?: number
          enabled?: boolean
          id?: string
          last_run_at?: string | null
          mailbox_id: string
          replied_today?: number
          reply_rate?: number
          sent_today?: number
          started_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          daily_increment?: number
          daily_max?: number
          daily_start?: number
          enabled?: boolean
          id?: string
          last_run_at?: string | null
          mailbox_id?: string
          replied_today?: number
          reply_rate?: number
          sent_today?: number
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warmup_plans_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_access_channel: {
        Args: { _channel: string; _uid: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_approved: { Args: { _user_id: string }; Returns: boolean }
      request_account_access: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      track_email_event: {
        Args: { _kind: string; _token: string; _url?: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
