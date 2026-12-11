// Generated from the Supabase database (project "whyspace"). Don't edit by hand:
// regenerate after each migration with the Supabase CLI or MCP
// (supabase gen types typescript).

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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      activity: {
        Row: {
          artifact_id: string | null
          doing: string
          id: string
          live_until: string | null
          profile_id: string
          project_id: string
          started_at: string
          state: Database["public"]["Enums"]["activity_state"]
          thread_id: string | null
          tool: string | null
          tool_doing: string | null
          updated_at: string
        }
        Insert: {
          artifact_id?: string | null
          doing: string
          id?: string
          live_until?: string | null
          profile_id?: string
          project_id: string
          started_at?: string
          state?: Database["public"]["Enums"]["activity_state"]
          thread_id?: string | null
          tool?: string | null
          tool_doing?: string | null
          updated_at?: string
        }
        Update: {
          artifact_id?: string | null
          doing?: string
          id?: string
          live_until?: string | null
          profile_id?: string
          project_id?: string
          started_at?: string
          state?: Database["public"]["Enums"]["activity_state"]
          thread_id?: string | null
          tool?: string | null
          tool_doing?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_artifact_fkey"
            columns: ["artifact_id", "project_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "activity_member_fkey"
            columns: ["project_id", "profile_id"]
            isOneToOne: false
            referencedRelation: "project_members"
            referencedColumns: ["project_id", "profile_id"]
          },
          {
            foreignKeyName: "activity_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      ai_credit_grants: {
        Row: {
          created_at: string
          credits: number
          id: string
          month: string
          note: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          credits: number
          id?: string
          month: string
          note?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          credits?: number
          id?: string
          month?: string
          note?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_credit_grants_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage: {
        Row: {
          cache_read_tokens: number
          cache_write_tokens: number
          cost_usd: number
          created_at: string
          id: string
          input_tokens: number
          job: string
          model: string
          outcome: string
          output_tokens: number
          profile_id: string | null
          prompt_version: string
          requests: number
          run_id: string
          workspace_id: string | null
        }
        Insert: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          cost_usd?: number
          created_at?: string
          id?: string
          input_tokens?: number
          job: string
          model: string
          outcome?: string
          output_tokens?: number
          profile_id?: string | null
          prompt_version: string
          requests?: number
          run_id?: string
          workspace_id?: string | null
        }
        Update: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          cost_usd?: number
          created_at?: string
          id?: string
          input_tokens?: number
          job?: string
          model?: string
          outcome?: string
          output_tokens?: number
          profile_id?: string | null
          prompt_version?: string
          requests?: number
          run_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_usage_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      artifact_sources: {
        Row: {
          added_by: string | null
          artifact_id: string
          created_at: string
          project_id: string
          source_id: string
        }
        Insert: {
          added_by?: string | null
          artifact_id: string
          created_at?: string
          project_id: string
          source_id: string
        }
        Update: {
          added_by?: string | null
          artifact_id?: string
          created_at?: string
          project_id?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "artifact_sources_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifact_sources_artifact_fkey"
            columns: ["artifact_id", "project_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "artifact_sources_source_fkey"
            columns: ["source_id", "project_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      artifact_versions: {
        Row: {
          artifact_id: string
          body: string
          created_at: string
          id: string
          note: string | null
          number: number
          project_id: string
          saved_by: string | null
          tool: string | null
          tool_chat_id: string | null
        }
        Insert: {
          artifact_id: string
          body: string
          created_at?: string
          id?: string
          note?: string | null
          number: number
          project_id: string
          saved_by?: string | null
          tool?: string | null
          tool_chat_id?: string | null
        }
        Update: {
          artifact_id?: string
          body?: string
          created_at?: string
          id?: string
          note?: string | null
          number?: number
          project_id?: string
          saved_by?: string | null
          tool?: string | null
          tool_chat_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "artifact_versions_artifact_fkey"
            columns: ["artifact_id", "project_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "artifact_versions_saved_by_fkey"
            columns: ["saved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifact_versions_tool_chat_id_fkey"
            columns: ["tool_chat_id"]
            isOneToOne: false
            referencedRelation: "tool_chats"
            referencedColumns: ["id"]
          },
        ]
      }
      artifacts: {
        Row: {
          added_by: string | null
          archived_at: string | null
          archived_by: string | null
          body: string | null
          created_at: string
          file_path: string | null
          id: string
          kind: Database["public"]["Enums"]["artifact_kind"]
          location: string | null
          name: string
          owner_id: string | null
          project_id: string
          search: unknown
          source: string
          summary: string | null
          thread_id: string | null
          updated_at: string
          url: string | null
          version: string | null
        }
        Insert: {
          added_by?: string | null
          archived_at?: string | null
          archived_by?: string | null
          body?: string | null
          created_at?: string
          file_path?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["artifact_kind"]
          location?: string | null
          name: string
          owner_id?: string | null
          project_id: string
          search?: unknown
          source?: string
          summary?: string | null
          thread_id?: string | null
          updated_at?: string
          url?: string | null
          version?: string | null
        }
        Update: {
          added_by?: string | null
          archived_at?: string | null
          archived_by?: string | null
          body?: string | null
          created_at?: string
          file_path?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["artifact_kind"]
          location?: string | null
          name?: string
          owner_id?: string | null
          project_id?: string
          search?: unknown
          source?: string
          summary?: string | null
          thread_id?: string | null
          updated_at?: string
          url?: string | null
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "artifacts_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifacts_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifacts_owner_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifacts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artifacts_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      chat_members: {
        Row: {
          chat_id: string
          joined_at: string
          last_read_at: string | null
          profile_id: string
        }
        Insert: {
          chat_id: string
          joined_at?: string
          last_read_at?: string | null
          profile_id: string
        }
        Update: {
          chat_id?: string
          joined_at?: string
          last_read_at?: string | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_members_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_message_decisions: {
        Row: {
          decision_id: string
          message_id: string
          position: number
        }
        Insert: {
          decision_id: string
          message_id: string
          position?: number
        }
        Update: {
          decision_id?: string
          message_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "chat_message_decisions_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_decisions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          answered_from_id: string | null
          author_id: string
          body: string
          by_duet: boolean
          caught_decision_id: string | null
          chat_id: string
          clash_id: string | null
          created_at: string
          duet_action_id: string | null
          edited_at: string | null
          id: string
          only_for_author: boolean
          quote_id: string | null
          reply_to_id: string | null
          sure: Database["public"]["Enums"]["duet_sure"] | null
        }
        Insert: {
          answered_from_id?: string | null
          author_id?: string
          body: string
          by_duet?: boolean
          caught_decision_id?: string | null
          chat_id: string
          clash_id?: string | null
          created_at?: string
          duet_action_id?: string | null
          edited_at?: string | null
          id?: string
          only_for_author?: boolean
          quote_id?: string | null
          reply_to_id?: string | null
          sure?: Database["public"]["Enums"]["duet_sure"] | null
        }
        Update: {
          answered_from_id?: string | null
          author_id?: string
          body?: string
          by_duet?: boolean
          caught_decision_id?: string | null
          chat_id?: string
          clash_id?: string | null
          created_at?: string
          duet_action_id?: string | null
          edited_at?: string | null
          id?: string
          only_for_author?: boolean
          quote_id?: string | null
          reply_to_id?: string | null
          sure?: Database["public"]["Enums"]["duet_sure"] | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_answered_from_id_fkey"
            columns: ["answered_from_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_caught_decision_id_fkey"
            columns: ["caught_decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_clash_id_fkey"
            columns: ["clash_id"]
            isOneToOne: false
            referencedRelation: "clashes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_duet_action_fkey"
            columns: ["duet_action_id"]
            isOneToOne: false
            referencedRelation: "duet_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_quote_fkey"
            columns: ["quote_id", "chat_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id", "chat_id"]
          },
          {
            foreignKeyName: "chat_messages_reply_fkey"
            columns: ["reply_to_id", "chat_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id", "chat_id"]
          },
        ]
      }
      chat_threads: {
        Row: {
          chat_id: string
          linked_at: string
          thread_id: string
        }
        Insert: {
          chat_id: string
          linked_at?: string
          thread_id: string
        }
        Update: {
          chat_id?: string
          linked_at?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_threads_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_threads_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id"]
          },
        ]
      }
      chats: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          kind: Database["public"]["Enums"]["chat_kind"]
          name: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind: Database["public"]["Enums"]["chat_kind"]
          name?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["chat_kind"]
          name?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chats_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chats_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      clash_checks: {
        Row: {
          against_id: string | null
          against_words: string | null
          asked_by: string | null
          created_at: string
          decision_id: string
          id: string
          listed: number
          ms: number | null
          note: string | null
          outcome: string
          project_id: string
          read: number
          standing: number
          tool: string | null
          words: string
        }
        Insert: {
          against_id?: string | null
          against_words?: string | null
          asked_by?: string | null
          created_at?: string
          decision_id: string
          id?: string
          listed?: number
          ms?: number | null
          note?: string | null
          outcome: string
          project_id: string
          read?: number
          standing?: number
          tool?: string | null
          words: string
        }
        Update: {
          against_id?: string | null
          against_words?: string | null
          asked_by?: string | null
          created_at?: string
          decision_id?: string
          id?: string
          listed?: number
          ms?: number | null
          note?: string | null
          outcome?: string
          project_id?: string
          read?: number
          standing?: number
          tool?: string | null
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "clash_checks_against_id_fkey"
            columns: ["against_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clash_checks_asked_by_fkey"
            columns: ["asked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clash_checks_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clash_checks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      clash_views: {
        Row: {
          clash_id: string
          done_at: string | null
          profile_id: string
          seen_at: string
        }
        Insert: {
          clash_id: string
          done_at?: string | null
          profile_id?: string
          seen_at?: string
        }
        Update: {
          clash_id?: string
          done_at?: string | null
          profile_id?: string
          seen_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clash_views_clash_id_fkey"
            columns: ["clash_id"]
            isOneToOne: false
            referencedRelation: "clashes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clash_views_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      clashes: {
        Row: {
          answer: Database["public"]["Enums"]["clash_answer"] | null
          answer_note: string | null
          answered_at: string | null
          answered_by: string | null
          asked_at: string | null
          by_whyspace: boolean
          check_id: string | null
          clashes_with_id: string
          created_at: string
          decision_id: string
          dismissed_against_words: string | null
          dismissed_at: string | null
          dismissed_by: string | null
          dismissed_words: string | null
          held: boolean
          id: string
          note: string
          project_id: string
          question: string | null
          raised_by: string | null
          resolved_at: string | null
          resolved_by: string | null
          state: Database["public"]["Enums"]["clash_state"]
        }
        Insert: {
          answer?: Database["public"]["Enums"]["clash_answer"] | null
          answer_note?: string | null
          answered_at?: string | null
          answered_by?: string | null
          asked_at?: string | null
          by_whyspace?: boolean
          check_id?: string | null
          clashes_with_id: string
          created_at?: string
          decision_id: string
          dismissed_against_words?: string | null
          dismissed_at?: string | null
          dismissed_by?: string | null
          dismissed_words?: string | null
          held?: boolean
          id?: string
          note: string
          project_id: string
          question?: string | null
          raised_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          state?: Database["public"]["Enums"]["clash_state"]
        }
        Update: {
          answer?: Database["public"]["Enums"]["clash_answer"] | null
          answer_note?: string | null
          answered_at?: string | null
          answered_by?: string | null
          asked_at?: string | null
          by_whyspace?: boolean
          check_id?: string | null
          clashes_with_id?: string
          created_at?: string
          decision_id?: string
          dismissed_against_words?: string | null
          dismissed_at?: string | null
          dismissed_by?: string | null
          dismissed_words?: string | null
          held?: boolean
          id?: string
          note?: string
          project_id?: string
          question?: string | null
          raised_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          state?: Database["public"]["Enums"]["clash_state"]
        }
        Relationships: [
          {
            foreignKeyName: "clashes_answered_by_fkey"
            columns: ["answered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clashes_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "clash_checks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clashes_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "clashes_dismissed_by_fkey"
            columns: ["dismissed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clashes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clashes_raised_by_fkey"
            columns: ["raised_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clashes_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clashes_with_fkey"
            columns: ["clashes_with_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      context_docs: {
        Row: {
          body: string | null
          by_whyspace: boolean
          covers_at: string
          created_at: string
          id: string
          number: number
          project_id: string
          thread_id: string | null
          writing_until: string | null
          written_at: string | null
          written_by: string | null
        }
        Insert: {
          body?: string | null
          by_whyspace?: boolean
          covers_at?: string
          created_at?: string
          id?: string
          number?: number
          project_id: string
          thread_id?: string | null
          writing_until?: string | null
          written_at?: string | null
          written_by?: string | null
        }
        Update: {
          body?: string | null
          by_whyspace?: boolean
          covers_at?: string
          created_at?: string
          id?: string
          number?: number
          project_id?: string
          thread_id?: string | null
          writing_until?: string | null
          written_at?: string | null
          written_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "context_docs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_docs_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "context_docs_written_by_fkey"
            columns: ["written_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      context_versions: {
        Row: {
          body: string
          by_whyspace: boolean
          covers_at: string
          doc_id: string
          id: string
          note: string | null
          number: number
          project_id: string
          restored_from: number | null
          written_at: string
          written_by: string | null
        }
        Insert: {
          body: string
          by_whyspace?: boolean
          covers_at?: string
          doc_id: string
          id?: string
          note?: string | null
          number: number
          project_id: string
          restored_from?: number | null
          written_at?: string
          written_by?: string | null
        }
        Update: {
          body?: string
          by_whyspace?: boolean
          covers_at?: string
          doc_id?: string
          id?: string
          note?: string | null
          number?: number
          project_id?: string
          restored_from?: number | null
          written_at?: string
          written_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "context_versions_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: false
            referencedRelation: "context_docs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_versions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_versions_written_by_fkey"
            columns: ["written_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_artifacts: {
        Row: {
          artifact_id: string
          checked_at: string | null
          created_at: string
          decision_id: string
          found_by: string | null
          knot_id: string | null
          out_of_date: string | null
          project_id: string
        }
        Insert: {
          artifact_id: string
          checked_at?: string | null
          created_at?: string
          decision_id: string
          found_by?: string | null
          knot_id?: string | null
          out_of_date?: string | null
          project_id: string
        }
        Update: {
          artifact_id?: string
          checked_at?: string | null
          created_at?: string
          decision_id?: string
          found_by?: string | null
          knot_id?: string | null
          out_of_date?: string | null
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_artifacts_artifact_fkey"
            columns: ["artifact_id", "project_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "decision_artifacts_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "decision_artifacts_knot_fkey"
            columns: ["knot_id", "project_id"]
            isOneToOne: false
            referencedRelation: "knots"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      decision_doc_checks: {
        Row: {
          again_at: string | null
          checked_at: string | null
          decision_id: string
          held_until: string | null
          project_id: string
          said: string | null
        }
        Insert: {
          again_at?: string | null
          checked_at?: string | null
          decision_id: string
          held_until?: string | null
          project_id: string
          said?: string | null
        }
        Update: {
          again_at?: string | null
          checked_at?: string | null
          decision_id?: string
          held_until?: string | null
          project_id?: string
          said?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decision_doc_checks_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      decision_deciders: {
        Row: {
          decision_id: string
          profile_id: string
          project_id: string
        }
        Insert: {
          decision_id: string
          profile_id: string
          project_id: string
        }
        Update: {
          decision_id?: string
          profile_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_deciders_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "decision_deciders_member_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_links: {
        Row: {
          created_at: string
          decision_id: string
          follows_id: string
          project_id: string
        }
        Insert: {
          created_at?: string
          decision_id: string
          follows_id: string
          project_id: string
        }
        Update: {
          created_at?: string
          decision_id?: string
          follows_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_links_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "decision_links_follows_fkey"
            columns: ["follows_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      decision_meanings: {
        Row: {
          decision_id: string
          made_at: string
          meaning: string
          project_id: string
          words: string
        }
        Insert: {
          decision_id: string
          made_at?: string
          meaning: string
          project_id: string
          words: string
        }
        Update: {
          decision_id?: string
          made_at?: string
          meaning?: string
          project_id?: string
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_meanings_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: true
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_meanings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_options: {
        Row: {
          created_at: string
          decision_id: string
          id: string
          position: number
          title: string
          why_not: string | null
        }
        Insert: {
          created_at?: string
          decision_id: string
          id?: string
          position?: number
          title: string
          why_not?: string | null
        }
        Update: {
          created_at?: string
          decision_id?: string
          id?: string
          position?: number
          title?: string
          why_not?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decision_options_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_replies: {
        Row: {
          author_id: string
          body: string
          created_at: string
          decision_id: string
          id: string
          updated_at: string
        }
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          decision_id: string
          id?: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          decision_id?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_replies_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_replies_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_sources: {
        Row: {
          artifact_id: string | null
          chat_message_id: string | null
          created_at: string
          decision_id: string
          id: string
          kind: Database["public"]["Enums"]["source_kind"]
          label: string
          quote: string | null
          tool: string | null
          url: string | null
        }
        Insert: {
          artifact_id?: string | null
          chat_message_id?: string | null
          created_at?: string
          decision_id: string
          id?: string
          kind: Database["public"]["Enums"]["source_kind"]
          label: string
          quote?: string | null
          tool?: string | null
          url?: string | null
        }
        Update: {
          artifact_id?: string | null
          chat_message_id?: string | null
          created_at?: string
          decision_id?: string
          id?: string
          kind?: Database["public"]["Enums"]["source_kind"]
          label?: string
          quote?: string | null
          tool?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decision_sources_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_sources_chat_message_id_fkey"
            columns: ["chat_message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decision_sources_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_versions: {
        Row: {
          decision_id: string
          id: string
          kind: string
          number: number
          project_id: string
          restored_from: number | null
          saved_at: string
          saved_by: string | null
          state: Database["public"]["Enums"]["decision_state"]
          title: string
          tool: string | null
          was_guess: boolean
          why: string | null
        }
        Insert: {
          decision_id: string
          id?: string
          kind: string
          number: number
          project_id: string
          restored_from?: number | null
          saved_at?: string
          saved_by?: string | null
          state: Database["public"]["Enums"]["decision_state"]
          title: string
          tool?: string | null
          was_guess?: boolean
          why?: string | null
        }
        Update: {
          decision_id?: string
          id?: string
          kind?: string
          number?: number
          project_id?: string
          restored_from?: number | null
          saved_at?: string
          saved_by?: string | null
          state?: Database["public"]["Enums"]["decision_state"]
          title?: string
          tool?: string | null
          was_guess?: boolean
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decision_versions_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "decision_versions_saved_by_fkey"
            columns: ["saved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      decisions: {
        Row: {
          author_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decide_by: string | null
          decided_at: string
          id: string
          logged_by_tool: string | null
          project_id: string
          replaces_id: string | null
          search: unknown
          state: Database["public"]["Enums"]["decision_state"]
          thread_id: string | null
          title: string
          tool_chat_id: string | null
          updated_at: string
          version: number
          why: string | null
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        Insert: {
          author_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decide_by?: string | null
          decided_at?: string
          id?: string
          logged_by_tool?: string | null
          project_id: string
          replaces_id?: string | null
          search?: unknown
          state?: Database["public"]["Enums"]["decision_state"]
          thread_id?: string | null
          title: string
          tool_chat_id?: string | null
          updated_at?: string
          version?: number
          why?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          author_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decide_by?: string | null
          decided_at?: string
          id?: string
          logged_by_tool?: string | null
          project_id?: string
          replaces_id?: string | null
          search?: unknown
          state?: Database["public"]["Enums"]["decision_state"]
          thread_id?: string | null
          title?: string
          tool_chat_id?: string | null
          updated_at?: string
          version?: number
          why?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decisions_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_replaces_fkey"
            columns: ["replaces_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "decisions_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "decisions_tool_chat_id_fkey"
            columns: ["tool_chat_id"]
            isOneToOne: false
            referencedRelation: "tool_chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "decisions_withdrawn_by_fkey"
            columns: ["withdrawn_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      drive_access: {
        Row: {
          access: string | null
          artifact_id: string
          checked_at: string
          exact: boolean
          profile_id: string
          project_id: string
        }
        Insert: {
          access?: string | null
          artifact_id: string
          checked_at?: string
          exact?: boolean
          profile_id: string
          project_id: string
        }
        Update: {
          access?: string | null
          artifact_id?: string
          checked_at?: string
          exact?: boolean
          profile_id?: string
          project_id?: string
        }
        Relationships: []
      }
      drive_changes: {
        Row: {
          artifact_id: string
          body: string | null
          created_at: string
          how: string
          id: string
          made_at: string | null
          message_id: string
          passage: string | null
          problem: string | null
          project_id: string
          proposed_by: string
          rows: Json | null
          sheet: string | null
          state: string
          summary: string
        }
        Insert: {
          artifact_id: string
          body?: string | null
          created_at?: string
          how: string
          id?: string
          made_at?: string | null
          message_id: string
          passage?: string | null
          problem?: string | null
          project_id: string
          proposed_by: string
          rows?: Json | null
          sheet?: string | null
          state?: string
          summary: string
        }
        Update: {
          artifact_id?: string
          body?: string | null
          created_at?: string
          how?: string
          id?: string
          made_at?: string | null
          message_id?: string
          passage?: string | null
          problem?: string | null
          project_id?: string
          proposed_by?: string
          rows?: Json | null
          sheet?: string | null
          state?: string
          summary?: string
        }
        Relationships: []
      }
      drive_files: {
        Row: {
          added_by: string | null
          artifact_id: string
          checked_at: string | null
          created_at: string
          cut: boolean
          file_id: string
          gone_at: string | null
          mime_type: string
          modified_at: string | null
          project_id: string
          read_at: string | null
        }
        Insert: {
          added_by?: string | null
          artifact_id: string
          checked_at?: string | null
          created_at?: string
          cut?: boolean
          file_id: string
          gone_at?: string | null
          mime_type: string
          modified_at?: string | null
          project_id: string
          read_at?: string | null
        }
        Update: {
          added_by?: string | null
          artifact_id?: string
          checked_at?: string | null
          created_at?: string
          cut?: boolean
          file_id?: string
          gone_at?: string | null
          mime_type?: string
          modified_at?: string | null
          project_id?: string
          read_at?: string | null
        }
        Relationships: []
      }
      duet_actions: {
        Row: {
          answer: string | null
          answered_at: string | null
          decision_id: string | null
          draft: string | null
          draft_from: string | null
          happened_at: string
          id: string
          kind: Database["public"]["Enums"]["duet_action_kind"]
          owner_id: string
          project_id: string
          question: string | null
          save_as: string | null
          saved_decision_id: string | null
          summary: string
          sure: Database["public"]["Enums"]["duet_sure"] | null
          teammate_id: string | null
          thread_id: string | null
          touches_decision_id: string | null
          usage_id: string | null
          where_said: string | null
        }
        Insert: {
          answer?: string | null
          answered_at?: string | null
          decision_id?: string | null
          draft?: string | null
          draft_from?: string | null
          happened_at?: string
          id?: string
          kind: Database["public"]["Enums"]["duet_action_kind"]
          owner_id: string
          project_id: string
          question?: string | null
          save_as?: string | null
          saved_decision_id?: string | null
          summary: string
          sure?: Database["public"]["Enums"]["duet_sure"] | null
          teammate_id?: string | null
          thread_id?: string | null
          touches_decision_id?: string | null
          usage_id?: string | null
          where_said?: string | null
        }
        Update: {
          answer?: string | null
          answered_at?: string | null
          decision_id?: string | null
          draft?: string | null
          draft_from?: string | null
          happened_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["duet_action_kind"]
          owner_id?: string
          project_id?: string
          question?: string | null
          save_as?: string | null
          saved_decision_id?: string | null
          summary?: string
          sure?: Database["public"]["Enums"]["duet_sure"] | null
          teammate_id?: string | null
          thread_id?: string | null
          touches_decision_id?: string | null
          usage_id?: string | null
          where_said?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "duet_actions_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "duet_actions_draft_from_fkey"
            columns: ["draft_from", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "duet_actions_owner_fkey"
            columns: ["project_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "project_members"
            referencedColumns: ["project_id", "profile_id"]
          },
          {
            foreignKeyName: "duet_actions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_actions_saved_fkey"
            columns: ["saved_decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "duet_actions_teammate_fkey"
            columns: ["teammate_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_actions_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "duet_actions_touches_fkey"
            columns: ["touches_decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "duet_actions_usage_id_fkey"
            columns: ["usage_id"]
            isOneToOne: false
            referencedRelation: "ai_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      duet_chats: {
        Row: {
          created_at: string
          id: string
          profile_id: string
          title: string | null
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          profile_id?: string
          title?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          profile_id?: string
          title?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "duet_chats_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_chats_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      duet_log_asks: {
        Row: {
          answer: string | null
          answered_at: string | null
          chat_id: string
          created_at: string
          decided: boolean
          deciders: string[]
          decision_id: string | null
          id: string
          message_id: string
          mode: string
          owner_id: string
          project_id: string | null
          thread_id: string | null
          title: string
          usage_id: string | null
          why: string | null
          workspace_id: string
        }
        Insert: {
          answer?: string | null
          answered_at?: string | null
          chat_id: string
          created_at?: string
          decided?: boolean
          deciders?: string[]
          decision_id?: string | null
          id?: string
          message_id: string
          mode: string
          owner_id: string
          project_id?: string | null
          thread_id?: string | null
          title: string
          usage_id?: string | null
          why?: string | null
          workspace_id: string
        }
        Update: {
          answer?: string | null
          answered_at?: string | null
          chat_id?: string
          created_at?: string
          decided?: boolean
          deciders?: string[]
          decision_id?: string | null
          id?: string
          message_id?: string
          mode?: string
          owner_id?: string
          project_id?: string | null
          thread_id?: string | null
          title?: string
          usage_id?: string | null
          why?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "duet_log_asks_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_log_asks_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_log_asks_message_fkey"
            columns: ["message_id", "chat_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id", "chat_id"]
          },
          {
            foreignKeyName: "duet_log_asks_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_log_asks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_log_asks_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_log_asks_usage_id_fkey"
            columns: ["usage_id"]
            isOneToOne: false
            referencedRelation: "ai_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_log_asks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          }
        ]
      }
      duet_logs: {
        Row: {
          created_at: string
          decided: boolean
          decision_id: string | null
          id: string
          logged_at: string | null
          message_id: string
          owner_id: string
          title: string
          usage_id: string | null
          why: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          decided?: boolean
          decision_id?: string | null
          id?: string
          logged_at?: string | null
          message_id: string
          owner_id: string
          title: string
          usage_id?: string | null
          why?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          decided?: boolean
          decision_id?: string | null
          id?: string
          logged_at?: string | null
          message_id?: string
          owner_id?: string
          title?: string
          usage_id?: string | null
          why?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "duet_logs_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_logs_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "duet_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_logs_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_logs_usage_id_fkey"
            columns: ["usage_id"]
            isOneToOne: false
            referencedRelation: "ai_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      duet_message_refs: {
        Row: {
          artifact_id: string | null
          decision_id: string | null
          id: string
          message_id: string
          position: number
          version: number | null
        }
        Insert: {
          artifact_id?: string | null
          decision_id?: string | null
          id?: string
          message_id: string
          position?: number
          version?: number | null
        }
        Update: {
          artifact_id?: string | null
          decision_id?: string | null
          id?: string
          message_id?: string
          position?: number
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "duet_message_refs_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_message_refs_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_message_refs_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "duet_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      duet_messages: {
        Row: {
          body: string
          caught: boolean
          caught_project_id: string | null
          chat_id: string
          created_at: string
          id: string
          role: Database["public"]["Enums"]["duet_role"]
          sure: Database["public"]["Enums"]["duet_sure"] | null
          usage_id: string | null
        }
        Insert: {
          body: string
          caught?: boolean
          caught_project_id?: string | null
          chat_id: string
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["duet_role"]
          sure?: Database["public"]["Enums"]["duet_sure"] | null
          usage_id?: string | null
        }
        Update: {
          body?: string
          caught?: boolean
          caught_project_id?: string | null
          chat_id?: string
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["duet_role"]
          sure?: Database["public"]["Enums"]["duet_sure"] | null
          usage_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "duet_messages_caught_project_id_fkey"
            columns: ["caught_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "duet_chats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "duet_messages_usage_id_fkey"
            columns: ["usage_id"]
            isOneToOne: false
            referencedRelation: "ai_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      github_accounts: {
        Row: {
          connected_at: string
          github_id: number
          login: string
          profile_id: string
        }
        Insert: {
          connected_at?: string
          github_id: number
          login: string
          profile_id: string
        }
        Update: {
          connected_at?: string
          github_id?: number
          login?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "github_accounts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      github_installs: {
        Row: {
          account_login: string
          added_at: string
          added_by: string | null
          installation_id: number
          workspace_id: string
        }
        Insert: {
          account_login: string
          added_at?: string
          added_by?: string | null
          installation_id: number
          workspace_id: string
        }
        Update: {
          account_login?: string
          added_at?: string
          added_by?: string | null
          installation_id?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "github_installs_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "github_installs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      github_work: {
        Row: {
          author_github_id: number | null
          author_login: string | null
          branch: string | null
          created_at: string
          decision_ids: string[]
          id: string
          key: string
          kind: string
          last_action: string
          last_at: string
          last_github_id: number | null
          last_login: string | null
          number: number | null
          project_id: string
          project_repo_id: string
          state: string
          thread_from: string | null
          thread_id: string | null
          title: string
          updated_at: string
          url: string
        }
        Insert: {
          author_github_id?: number | null
          author_login?: string | null
          branch?: string | null
          created_at?: string
          decision_ids?: string[]
          id?: string
          key: string
          kind: string
          last_action: string
          last_at: string
          last_github_id?: number | null
          last_login?: string | null
          number?: number | null
          project_id: string
          project_repo_id: string
          state: string
          thread_from?: string | null
          thread_id?: string | null
          title: string
          updated_at?: string
          url: string
        }
        Update: {
          author_github_id?: number | null
          author_login?: string | null
          branch?: string | null
          created_at?: string
          decision_ids?: string[]
          id?: string
          key?: string
          kind?: string
          last_action?: string
          last_at?: string
          last_github_id?: number | null
          last_login?: string | null
          number?: number | null
          project_id?: string
          project_repo_id?: string
          state?: string
          thread_from?: string | null
          thread_id?: string | null
          title?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "github_work_repo_fkey"
            columns: ["project_repo_id", "project_id"]
            isOneToOne: false
            referencedRelation: "project_repos"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "github_work_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      hidden_threads: {
        Row: {
          hidden_at: string
          profile_id: string
          thread_id: string
        }
        Insert: {
          hidden_at?: string
          profile_id?: string
          thread_id: string
        }
        Update: {
          hidden_at?: string
          profile_id?: string
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hidden_threads_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hidden_threads_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id"]
          },
        ]
      }
      invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          code_hash: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          project_id: string | null
          workspace_id: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          code_hash: string
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          project_id?: string | null
          workspace_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          code_hash?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          project_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invites_accepted_by_fkey"
            columns: ["accepted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invites_project_in_workspace"
            columns: ["project_id", "workspace_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "workspace_id"]
          },
          {
            foreignKeyName: "invites_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      knot_assignees: {
        Row: {
          added_at: string
          knot_id: string
          profile_id: string
          project_id: string
        }
        Insert: {
          added_at?: string
          knot_id: string
          profile_id: string
          project_id: string
        }
        Update: {
          added_at?: string
          knot_id?: string
          profile_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knot_assignees_knot_fkey"
            columns: ["knot_id", "project_id"]
            isOneToOne: false
            referencedRelation: "knots"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "knot_assignees_member_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      knot_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          knot_id: string
          updated_at: string
        }
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          id?: string
          knot_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          knot_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "knot_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knot_comments_knot_id_fkey"
            columns: ["knot_id"]
            isOneToOne: false
            referencedRelation: "knots"
            referencedColumns: ["id"]
          },
        ]
      }
      knot_links: {
        Row: {
          artifact_id: string | null
          created_at: string
          decision_id: string | null
          id: string
          knot_id: string
          meeting_id: string | null
          project_id: string
        }
        Insert: {
          artifact_id?: string | null
          created_at?: string
          decision_id?: string | null
          id?: string
          knot_id: string
          meeting_id?: string | null
          project_id: string
        }
        Update: {
          artifact_id?: string | null
          created_at?: string
          decision_id?: string | null
          id?: string
          knot_id?: string
          meeting_id?: string | null
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knot_links_artifact_fkey"
            columns: ["artifact_id", "project_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "knot_links_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "knot_links_knot_fkey"
            columns: ["knot_id", "project_id"]
            isOneToOne: false
            referencedRelation: "knots"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "knot_links_meeting_fkey"
            columns: ["meeting_id", "project_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      knots: {
        Row: {
          assignee_id: string | null
          created_at: string
          created_by: string
          decision_id: string | null
          description: string | null
          due_on: string | null
          id: string
          is_update: boolean
          priority: Database["public"]["Enums"]["knot_priority"]
          project_id: string
          prompt: string | null
          search: unknown
          state: Database["public"]["Enums"]["knot_state"]
          thread_id: string | null
          tied_at: string | null
          title: string
          tool: string | null
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          created_at?: string
          created_by?: string
          decision_id?: string | null
          description?: string | null
          due_on?: string | null
          id?: string
          is_update?: boolean
          priority?: Database["public"]["Enums"]["knot_priority"]
          project_id: string
          prompt?: string | null
          search?: unknown
          state?: Database["public"]["Enums"]["knot_state"]
          thread_id?: string | null
          tied_at?: string | null
          title: string
          tool?: string | null
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          created_at?: string
          created_by?: string
          decision_id?: string | null
          description?: string | null
          due_on?: string | null
          id?: string
          is_update?: boolean
          priority?: Database["public"]["Enums"]["knot_priority"]
          project_id?: string
          prompt?: string | null
          search?: unknown
          state?: Database["public"]["Enums"]["knot_state"]
          thread_id?: string | null
          tied_at?: string | null
          title?: string
          tool?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "knots_assignee_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knots_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knots_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "knots_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knots_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      meeting_asks: {
        Row: {
          answer: string | null
          answered_at: string | null
          created_at: string
          decision_id: string | null
          id: string
          meeting_at: string | null
          meeting_id: string
          meeting_title: string
          owner_id: string
          people: string | null
          position: number
          project_id: string | null
          thread_id: string | null
          title: string
          usage_id: string | null
          why: string | null
          workspace_id: string
        }
        Insert: {
          answer?: string | null
          answered_at?: string | null
          created_at?: string
          decision_id?: string | null
          id?: string
          meeting_at?: string | null
          meeting_id: string
          meeting_title: string
          owner_id: string
          people?: string | null
          position?: number
          project_id?: string | null
          thread_id?: string | null
          title: string
          usage_id?: string | null
          why?: string | null
          workspace_id: string
        }
        Update: {
          answer?: string | null
          answered_at?: string | null
          created_at?: string
          decision_id?: string | null
          id?: string
          meeting_at?: string | null
          meeting_id?: string
          meeting_title?: string
          owner_id?: string
          people?: string | null
          position?: number
          project_id?: string | null
          thread_id?: string | null
          title?: string
          usage_id?: string | null
          why?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_asks_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_asks_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_asks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_asks_read_fkey"
            columns: ["owner_id", "meeting_id"]
            isOneToOne: false
            referencedRelation: "meeting_reads"
            referencedColumns: ["profile_id", "meeting_id"]
          },
          {
            foreignKeyName: "meeting_asks_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_asks_usage_id_fkey"
            columns: ["usage_id"]
            isOneToOne: false
            referencedRelation: "ai_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_asks_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          }
        ]
      }
      meeting_attendees: {
        Row: {
          meeting_id: string
          profile_id: string
          project_id: string
          responded_at: string | null
          response: Database["public"]["Enums"]["meeting_response"]
        }
        Insert: {
          meeting_id: string
          profile_id: string
          project_id: string
          responded_at?: string | null
          response?: Database["public"]["Enums"]["meeting_response"]
        }
        Update: {
          meeting_id?: string
          profile_id?: string
          project_id?: string
          responded_at?: string | null
          response?: Database["public"]["Enums"]["meeting_response"]
        }
        Relationships: [
          {
            foreignKeyName: "meeting_attendees_meeting_fkey"
            columns: ["meeting_id", "project_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "meeting_attendees_member_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_reads: {
        Row: {
          asks: number
          meeting_at: string | null
          meeting_id: string
          profile_id: string
          read_at: string
          title: string
          usage_id: string | null
          workspace_id: string | null
        }
        Insert: {
          asks?: number
          meeting_at?: string | null
          meeting_id: string
          profile_id: string
          read_at?: string
          title: string
          usage_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          asks?: number
          meeting_at?: string | null
          meeting_id?: string
          profile_id?: string
          read_at?: string
          title?: string
          usage_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meeting_reads_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_reads_usage_id_fkey"
            columns: ["usage_id"]
            isOneToOne: false
            referencedRelation: "ai_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_reads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          }
        ]
      }
      meetings: {
        Row: {
          agenda: string | null
          created_at: string
          created_by: string | null
          ends_at: string
          host_id: string | null
          id: string
          project_id: string
          repeats: string | null
          starts_at: string
          title: string
          updated_at: string
        }
        Insert: {
          agenda?: string | null
          created_at?: string
          created_by?: string | null
          ends_at: string
          host_id?: string | null
          id?: string
          project_id: string
          repeats?: string | null
          starts_at: string
          title: string
          updated_at?: string
        }
        Update: {
          agenda?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string
          host_id?: string | null
          id?: string
          project_id?: string
          repeats?: string | null
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_host_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meetings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      member_settings: {
        Row: {
          duet_answers_in_slack: boolean
          duet_asks_to_log: boolean
          duet_level: Database["public"]["Enums"]["duet_level"]
          email_clashes: boolean
          email_decisions_to_confirm: boolean
          email_meeting_invites: boolean
          email_mentions: boolean
          email_updates_to_make: boolean
          profile_id: string
          updated_at: string
        }
        Insert: {
          duet_answers_in_slack?: boolean
          duet_asks_to_log?: boolean
          duet_level?: Database["public"]["Enums"]["duet_level"]
          email_clashes?: boolean
          email_decisions_to_confirm?: boolean
          email_meeting_invites?: boolean
          email_mentions?: boolean
          email_updates_to_make?: boolean
          profile_id?: string
          updated_at?: string
        }
        Update: {
          duet_answers_in_slack?: boolean
          duet_asks_to_log?: boolean
          duet_level?: Database["public"]["Enums"]["duet_level"]
          email_clashes?: boolean
          email_decisions_to_confirm?: boolean
          email_meeting_invites?: boolean
          email_mentions?: boolean
          email_updates_to_make?: boolean
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_settings_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          created_at: string
          created_by: string | null
          done_at: string | null
          due_on: string
          id: string
          name: string
          project_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_on: string
          id?: string
          name: string
          project_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_on?: string
          id?: string
          name?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "milestones_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_artifacts: {
        Row: {
          artifact_id: string
          context: string | null
          notice_id: string
          position: number
          project_id: string
        }
        Insert: {
          artifact_id: string
          context?: string | null
          notice_id: string
          position?: number
          project_id: string
        }
        Update: {
          artifact_id?: string
          context?: string | null
          notice_id?: string
          position?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_artifacts_artifact_fkey"
            columns: ["artifact_id", "project_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "notice_artifacts_notice_fkey"
            columns: ["notice_id", "project_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      notices: {
        Row: {
          body: string | null
          by_whyspace: boolean
          choices: Json | null
          created_at: string
          decision_id: string | null
          done_at: string | null
          id: string
          kind: Database["public"]["Enums"]["notice_kind"]
          knot_id: string | null
          meeting_id: string | null
          need: Database["public"]["Enums"]["notice_need"] | null
          project_id: string
          read_at: string | null
          recipient_id: string
          sender_id: string | null
          source: string | null
          summary: string
          touches: string | null
        }
        Insert: {
          body?: string | null
          by_whyspace?: boolean
          choices?: Json | null
          created_at?: string
          decision_id?: string | null
          done_at?: string | null
          id?: string
          kind: Database["public"]["Enums"]["notice_kind"]
          knot_id?: string | null
          meeting_id?: string | null
          need?: Database["public"]["Enums"]["notice_need"] | null
          project_id: string
          read_at?: string | null
          recipient_id: string
          sender_id?: string | null
          source?: string | null
          summary: string
          touches?: string | null
        }
        Update: {
          body?: string | null
          by_whyspace?: boolean
          choices?: Json | null
          created_at?: string
          decision_id?: string | null
          done_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["notice_kind"]
          knot_id?: string | null
          meeting_id?: string | null
          need?: Database["public"]["Enums"]["notice_need"] | null
          project_id?: string
          read_at?: string | null
          recipient_id?: string
          sender_id?: string | null
          source?: string | null
          summary?: string
          touches?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notices_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "notices_knot_fkey"
            columns: ["knot_id", "project_id"]
            isOneToOne: false
            referencedRelation: "knots"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "notices_meeting_fkey"
            columns: ["meeting_id", "project_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "notices_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notices_recipient_fkey"
            columns: ["project_id", "recipient_id"]
            isOneToOne: false
            referencedRelation: "project_members"
            referencedColumns: ["project_id", "profile_id"]
          },
          {
            foreignKeyName: "notices_sender_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          duet_face: Json | null
          email: string
          id: string
          name: string
          title: string | null
          user_id: string | null
        }
        Insert: {
          avatar_path?: string | null
          created_at?: string
          duet_face?: Json | null
          email: string
          id?: string
          name: string
          title?: string | null
          user_id?: string | null
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          duet_face?: Json | null
          email?: string
          id?: string
          name?: string
          title?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      project_members: {
        Row: {
          joined_at: string
          last_seen_at: string | null
          pin_position: number | null
          pinned: boolean
          profile_id: string
          project_id: string
        }
        Insert: {
          joined_at?: string
          last_seen_at?: string | null
          pin_position?: number | null
          pinned?: boolean
          profile_id: string
          project_id: string
        }
        Update: {
          joined_at?: string
          last_seen_at?: string | null
          pin_position?: number | null
          pinned?: boolean
          profile_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_repos: {
        Row: {
          id: string
          installation_id: number | null
          last_activity_at: string | null
          linked_at: string
          linked_by: string | null
          name: string
          owner: string
          project_id: string
          repo_id: number
          state: string
          thread_id: string | null
        }
        Insert: {
          id?: string
          installation_id?: number | null
          last_activity_at?: string | null
          linked_at?: string
          linked_by?: string | null
          name: string
          owner: string
          project_id: string
          repo_id: number
          state?: string
          thread_id?: string | null
        }
        Update: {
          id?: string
          installation_id?: number | null
          last_activity_at?: string | null
          linked_at?: string
          linked_by?: string | null
          name?: string
          owner?: string
          project_id?: string
          repo_id?: number
          state?: string
          thread_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_repos_linked_by_fkey"
            columns: ["linked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_repos_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "project_repos_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_work: {
        Row: {
          last_at: string
          profile_id: string
          project_id: string
          tool: string | null
        }
        Insert: {
          last_at?: string
          profile_id: string
          project_id: string
          tool?: string | null
        }
        Update: {
          last_at?: string
          profile_id?: string
          project_id?: string
          tool?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_work_member_fkey"
            columns: ["project_id", "profile_id"]
            isOneToOne: true
            referencedRelation: "project_members"
            referencedColumns: ["project_id", "profile_id"]
          },
          {
            foreignKeyName: "project_work_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_work_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          archived_tool: string | null
          brief: string | null
          color: Database["public"]["Enums"]["mark_color"]
          cover_path: string | null
          created_at: string
          created_by: string | null
          icon: string
          id: string
          name: string
          search: unknown
          workspace_id: string
        }
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          archived_tool?: string | null
          brief?: string | null
          color?: Database["public"]["Enums"]["mark_color"]
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          icon?: string
          id?: string
          name: string
          search?: unknown
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          archived_tool?: string | null
          brief?: string | null
          color?: Database["public"]["Enums"]["mark_color"]
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          icon?: string
          id?: string
          name?: string
          search?: unknown
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_views: {
        Row: {
          created_at: string
          filters: Json
          id: string
          locked: boolean
          name: string
          page: Database["public"]["Enums"]["views_page"]
          position: number
          profile_id: string
          project_id: string | null
          sort_desc: boolean
          sort_key: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          filters?: Json
          id?: string
          locked?: boolean
          name: string
          page: Database["public"]["Enums"]["views_page"]
          position?: number
          profile_id?: string
          project_id?: string | null
          sort_desc?: boolean
          sort_key?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          filters?: Json
          id?: string
          locked?: boolean
          name?: string
          page?: Database["public"]["Enums"]["views_page"]
          position?: number
          profile_id?: string
          project_id?: string | null
          sort_desc?: boolean
          sort_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_views_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_views_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      skipped_needs: {
        Row: {
          decision_id: string | null
          duet_action_id: string | null
          id: string
          knot_id: string | null
          notice_id: string | null
          profile_id: string
          skipped_at: string
        }
        Insert: {
          decision_id?: string | null
          duet_action_id?: string | null
          id?: string
          knot_id?: string | null
          notice_id?: string | null
          profile_id?: string
          skipped_at?: string
        }
        Update: {
          decision_id?: string | null
          duet_action_id?: string | null
          id?: string
          knot_id?: string | null
          notice_id?: string | null
          profile_id?: string
          skipped_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "skipped_needs_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skipped_needs_duet_action_id_fkey"
            columns: ["duet_action_id"]
            isOneToOne: false
            referencedRelation: "duet_actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skipped_needs_knot_id_fkey"
            columns: ["knot_id"]
            isOneToOne: false
            referencedRelation: "knots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skipped_needs_notice_id_fkey"
            columns: ["notice_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skipped_needs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stars: {
        Row: {
          artifact_id: string | null
          created_at: string
          id: string
          profile_id: string
          project_repo_id: string | null
        }
        Insert: {
          artifact_id?: string | null
          created_at?: string
          id?: string
          profile_id?: string
          project_repo_id?: string | null
        }
        Update: {
          artifact_id?: string | null
          created_at?: string
          id?: string
          profile_id?: string
          project_repo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stars_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stars_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stars_project_repo_id_fkey"
            columns: ["project_repo_id"]
            isOneToOne: false
            referencedRelation: "project_repos"
            referencedColumns: ["id"]
          },
        ]
      }
      summaries: {
        Row: {
          body: string
          id: string
          kind: Database["public"]["Enums"]["summary_kind"]
          profile_id: string | null
          project_id: string
          thread_id: string | null
          written_at: string
        }
        Insert: {
          body: string
          id?: string
          kind: Database["public"]["Enums"]["summary_kind"]
          profile_id?: string | null
          project_id: string
          thread_id?: string | null
          written_at?: string
        }
        Update: {
          body?: string
          id?: string
          kind?: Database["public"]["Enums"]["summary_kind"]
          profile_id?: string | null
          project_id?: string
          thread_id?: string | null
          written_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "summaries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "summaries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "summaries_thread_fkey"
            columns: ["thread_id", "project_id"]
            isOneToOne: false
            referencedRelation: "threads"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      threads: {
        Row: {
          archived_at: string | null
          color: Database["public"]["Enums"]["thread_color"]
          created_at: string
          created_by: string | null
          icon: string
          id: string
          intent: string | null
          name: string
          position: number
          project_id: string
          search: unknown
        }
        Insert: {
          archived_at?: string | null
          color?: Database["public"]["Enums"]["thread_color"]
          created_at?: string
          created_by?: string | null
          icon?: string
          id?: string
          intent?: string | null
          name: string
          position?: number
          project_id: string
          search?: unknown
        }
        Update: {
          archived_at?: string | null
          color?: Database["public"]["Enums"]["thread_color"]
          created_at?: string
          created_by?: string | null
          icon?: string
          id?: string
          intent?: string | null
          name?: string
          position?: number
          project_id?: string
          search?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "threads_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "threads_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      tool_chats: {
        Row: {
          external_id: string | null
          id: string
          last_logged_at: string
          oauth_client_id: string | null
          profile_id: string
          reviewed_at: string | null
          started_at: string
          title: string | null
          tool: string
        }
        Insert: {
          external_id?: string | null
          id?: string
          last_logged_at?: string
          oauth_client_id?: string | null
          profile_id?: string
          reviewed_at?: string | null
          started_at?: string
          title?: string | null
          tool: string
        }
        Update: {
          external_id?: string | null
          id?: string
          last_logged_at?: string
          oauth_client_id?: string | null
          profile_id?: string
          reviewed_at?: string | null
          started_at?: string
          title?: string | null
          tool?: string
        }
        Relationships: [
          {
            foreignKeyName: "tool_chats_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          joined_at: string
          left_at: string | null
          limited: boolean
          profile_id: string
          workspace_id: string
        }
        Insert: {
          joined_at?: string
          left_at?: string | null
          limited?: boolean
          profile_id: string
          workspace_id: string
        }
        Update: {
          joined_at?: string
          left_at?: string | null
          limited?: boolean
          profile_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          ai_on: boolean
          created_at: string
          id: string
          name: string
          owner_id: string | null
          plan: string
        }
        Insert: {
          ai_on?: boolean
          created_at?: string
          id?: string
          name: string
          owner_id?: string | null
          plan?: string
        }
        Update: {
          ai_on?: boolean
          created_at?: string
          id?: string
          name?: string
          owner_id?: string | null
          plan?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspaces_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      doc_check_claim: { Args: { p_decision_id: string }; Returns: Json }
      doc_check_release: { Args: { p_decision_id: string }; Returns: undefined }
      doc_fixed: {
        Args: {
          p_artifact_id: string
          p_based_on: number
          p_body: string
          p_decisions: string[]
          p_note: string
        }
        Returns: number
      }
      docs_behind: {
        Args: { p_workspace_id: string }
        Returns: {
          changed_at: string
          decision_id: string
          held_until: string | null
          project_id: string
        }[]
      }
      docs_checked: {
        Args: { p_decision_id: string; p_read: Json; p_said: string }
        Returns: number
      }
      undo_doc_fix: {
        Args: { p_artifact_id: string; p_number: number }
        Returns: number
      }
      disconnect_granola: { Args: never; Returns: undefined }
      duet_meetings_saved: {
        Args: {
          p_asks?: Json
          p_meeting_at?: string
          p_meeting_id: string
          p_people?: string
          p_title: string
          p_usage_id?: string
          p_workspace_id: string
        }
        Returns: Json
      }
      duet_meetings_start: { Args: { p_workspace_id: string }; Returns: Json }
      granola_broken: { Args: { p_profile: string }; Returns: undefined }
      granola_client: { Args: never; Returns: Json }
      granola_client_saved: {
        Args: { p_client_id: string; p_redirect_uri: string }
        Returns: undefined
      }
      granola_connect: {
        Args: {
          p_access_token: string
          p_account: string
          p_client_id: string
          p_expires_at: string
          p_profile: string
          p_refresh_token: string
        }
        Returns: undefined
      }
      granola_tokens: { Args: { p_profile: string }; Returns: Json }
      granola_tokens_saved: {
        Args: {
          p_access_token: string
          p_expires_at: string
          p_profile: string
          p_refresh_token: string
        }
        Returns: undefined
      }
      log_meeting_ask: {
        Args: {
          p_ask_id: string
          p_project_id: string
          p_thread_id?: string
          p_title: string
          p_why: string
        }
        Returns: string
      }
      my_granola: { Args: never; Returns: Json }
      my_drive: { Args: never; Returns: Json }
      dismiss_drive_change: { Args: { p_change_id: string }; Returns: boolean }
      accept_invite: {
        Args: { p_code: string; p_name: string; p_user_id: string }
        Returns: string
      }
      accept_my_invite: {
        Args: { p_code?: string; p_invite_id?: string }
        Returns: string
      }
      account_of_email: {
        Args: { p_email: string }
        Returns: {
          confirmed: boolean
          user_id: string
        }[]
      }
      add_project_member: {
        Args: { p_profile_id: string; p_project_id: string }
        Returns: undefined
      }
      ai_credits_by_person: {
        Args: { p_workspace_id: string }
        Returns: {
          profile_id: string | null
          used: number
        }[]
      }
      ai_room: { Args: { p_workspace_id: string }; Returns: string }
      answer_clash: {
        Args: {
          p_answer: Database["public"]["Enums"]["clash_answer"]
          p_clash_id: string
          p_note?: string
        }
        Returns: undefined
      }
      cancel_invite: { Args: { p_invite_id: string }; Returns: undefined }
      clash_email_sent: {
        Args: { p_clash_id: string; p_sent: boolean }
        Returns: undefined
      }
      clash_emails_claim: { Args: { p_limit?: number }; Returns: Json }
      clash_emails_waiting: { Args: never; Returns: number }
      clash_judged: {
        Args: {
          p_against_id?: string
          p_check_id: string
          p_decision_id: string
          p_listed?: number
          p_ms?: number
          p_note?: string
          p_outcome: string
          p_question?: string
          p_read?: number
          p_standing?: number
          p_words: string
        }
        Returns: Json
      }
      clash_meanings: { Args: { p_rows: Json }; Returns: number }
      clash_read: {
        Args: { p_decision_id: string; p_everything?: boolean; p_meaning?: string }
        Returns: Json
      }
      connector_ai_room: { Args: { p_workspace_id: string }; Returns: string }
      connector_answer_clash: {
        Args: {
          p_answer: string
          p_decision_id: string
          p_reason?: string
          p_title?: string
          p_why?: string
        }
        Returns: Json
      }
      connector_clash_judged: {
        Args: {
          p_against_id?: string
          p_check_id: string
          p_decision_id: string
          p_listed?: number
          p_ms?: number
          p_note?: string
          p_outcome: string
          p_question?: string
          p_read?: number
          p_standing?: number
          p_words: string
        }
        Returns: Json
      }
      connector_clash_meanings: { Args: { p_rows: Json }; Returns: number }
      connector_clash_read: {
        Args: { p_decision_id: string; p_everything?: boolean; p_meaning?: string }
        Returns: Json
      }
      connector_log_ai_usage: {
        Args: {
          p_cache_read_tokens: number
          p_cache_write_tokens: number
          p_cost_usd: number
          p_input_tokens: number
          p_job: string
          p_model: string
          p_outcome: string
          p_output_tokens: number
          p_prompt_version: string
          p_requests: number
          p_run_id: string
          p_workspace_id: string
        }
        Returns: string
      }
      context_claim: {
        Args: { p_project_id: string; p_thread_id?: string }
        Returns: Json
      }
      context_release: { Args: { p_doc_id: string }; Returns: undefined }
      context_written: {
        Args: {
          p_based_on: number
          p_body: string
          p_covers_at: string
          p_doc_id: string
          p_note?: string
        }
        Returns: number
      }
      create_project: {
        Args: {
          p_brief?: string
          p_color?: Database["public"]["Enums"]["mark_color"]
          p_icon?: string
          p_name: string
          p_workspace_id: string
        }
        Returns: string
      }
      create_workspace: {
        Args: { p_name: string; p_your_name?: string }
        Returns: string
      }
      create_workspace_invite: {
        Args: { p_email: string; p_project_id?: string; p_workspace_id: string }
        Returns: {
          added: boolean
          invite_id: string
        }[]
      }
      dismiss_clash: { Args: { p_clash_id: string }; Returns: undefined }
      duet_doc: { Args: { p_artifact_id: string }; Returns: Json }
      duet_log_read: { Args: { p_message_id: string }; Returns: Json }
      duet_log_saved: {
        Args: {
          p_by?: string[]
          p_decided: boolean
          p_message_id: string
          p_project_id?: string
          p_thread_id?: string
          p_title: string
          p_usage_id?: string
          p_why?: string
        }
        Returns: Json
      }
      duet_record: { Args: { p_workspace_id: string }; Returns: Json }
      duet_reply_read: { Args: { p_message_id: string }; Returns: Json }
      duet_reply_saved: {
        Args: {
          p_about?: string
          p_decisions?: string[]
          p_message_id: string
          p_outcome: string
          p_project_id?: string
          p_sure?: Database["public"]["Enums"]["duet_sure"]
          p_text?: string
          p_usage_id?: string
        }
        Returns: Json
      }
      duet_save_answer: {
        Args: {
          p_answer: string
          p_asked_at?: string
          p_chat_id: string
          p_question: string
          p_refs?: Json
          p_sure?: Database["public"]["Enums"]["duet_sure"]
          p_usage_id?: string
          p_workspace_id: string
        }
        Returns: Json
      }
      duet_told_read: {
        Args: { p_chat_id?: string; p_workspace_id: string }
        Returns: Json
      }
      duet_told_saved: {
        Args: {
          p_asked_at?: string
          p_chat_id: string
          p_decided: boolean
          p_message: string
          p_project_id?: string
          p_thread_id?: string
          p_title: string
          p_usage_id?: string
          p_why?: string
          p_workspace_id: string
        }
        Returns: Json
      }
      edit_decision: {
        Args: {
          p_based_on: number
          p_decision_id: string
          p_title: string
          p_why: string
        }
        Returns: number
      }
      github_add_install: {
        Args: {
          p_installation: number
          p_login: string
          p_profile: string
          p_workspace: string
        }
        Returns: undefined
      }
      github_connect: {
        Args: { p_github_id: number; p_login: string; p_profile: string }
        Returns: string
      }
      github_drop: { Args: { p_key: string; p_repo_id: number }; Returns: number }
      github_link: {
        Args: {
          p_installation: number
          p_name: string
          p_owner: string
          p_profile: string
          p_project: string
          p_repo_id: number
        }
        Returns: Database["public"]["Tables"]["project_repos"]["Row"]
      }
      github_paused: {
        Args: { p_forget: boolean; p_installation: number; p_repo_ids: number[] }
        Returns: number
      }
      github_repo_gone: { Args: { p_repo_id: number }; Returns: number }
      github_repo_seen: {
        Args: {
          p_installation: number
          p_name: string
          p_owner: string
          p_private: boolean
          p_repo_id: number
        }
        Returns: number
      }
      github_resumed: {
        Args: { p_installation: number; p_repo_ids: number[] }
        Returns: number
      }
      github_save: { Args: { p_items: Json; p_repo_id: number }; Returns: number }
      invite_preview: {
        Args: { p_code: string }
        Returns: {
          email: string
          expires_at: string
          has_account: boolean
          invited_by_name: string
          name: string
          project_id: string
          project_name: string
          title: string
          workspace_id: string
          workspace_name: string
        }[]
      }
      issue_invite_code: { Args: { p_invite_id: string }; Returns: string }
      leave_workspace: { Args: { p_workspace_id: string }; Returns: undefined }
      limit_member: {
        Args: {
          p_profile_id: string
          p_project_id: string
          p_workspace_id: string
        }
        Returns: undefined
      }
      log_ai_usage: {
        Args: {
          p_cache_read_tokens?: number
          p_cache_write_tokens?: number
          p_cost_usd?: number
          p_input_tokens?: number
          p_job: string
          p_model: string
          p_outcome?: string
          p_output_tokens?: number
          p_prompt_version: string
          p_requests?: number
          p_run_id?: string
          p_workspace_id: string
        }
        Returns: string
      }
      log_decision_ask: {
        Args: {
          p_ask_id: string
          p_project_id: string
          p_thread_id?: string
          p_title: string
          p_why: string
        }
        Returns: string
      }
      log_told: {
        Args: { p_log_id: string; p_project_id: string; p_thread_id?: string }
        Returns: string
      }
      make_member: {
        Args: { p_profile_id: string; p_workspace_id: string }
        Returns: undefined
      }
      my_ai_credits: {
        Args: never
        Returns: {
          allowance: number | null
          plan: string
          resets_on: string
          state: string
          used: number
          workspace_id: string
        }[]
      }
      my_connected_tools: {
        Args: never
        Returns: {
          client_id: string
          client_uri: string
          connected_at: string
          logo_uri: string
          name: string
          scopes: string
        }[]
      }
      my_invites: {
        Args: never
        Returns: {
          id: string
          invited_by_name: string
          project_name: string
          workspace_id: string
          workspace_name: string
        }[]
      }
      my_tool_addresses: {
        Args: never
        Returns: {
          back_to: string
          client_id: string
        }[]
      }
      note_tool_address: { Args: { p_authorization: string }; Returns: string }
      remove_member: {
        Args: { p_profile_id: string; p_workspace_id: string }
        Returns: undefined
      }
      remove_project_member: {
        Args: { p_profile_id: string; p_project_id: string }
        Returns: undefined
      }
      report_error: {
        Args: {
          p_app?: string
          p_kind: string
          p_message: string
          p_route?: string
          p_stack?: string
        }
        Returns: undefined
      }
      restore_decision_version: {
        Args: { p_based_on: number; p_decision_id: string; p_number: number }
        Returns: number
      }
      save_context: {
        Args: {
          p_based_on?: number
          p_body: string
          p_project_id: string
          p_restored_from?: number
          p_thread_id: string
        }
        Returns: number
      }
      search_all: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          detail: string
          id: string
          kind: string
          project_id: string
          rank: number
          state: string
          thread_id: string
          title: string
        }[]
      }
      see_clash: { Args: { p_clash_id: string; p_done?: boolean }; Returns: undefined }
      start_chat: {
        Args: {
          p_name?: string
          p_people: string[]
          p_thread_ids?: string[]
          p_workspace_id?: string
        }
        Returns: string
      }
      talk_about_clash: { Args: { p_clash_id: string }; Returns: string }
      touch_project: { Args: { p_project_id: string }; Returns: undefined }
      transfer_workspace: {
        Args: { p_profile_id: string; p_workspace_id: string }
        Returns: undefined
      }
      workspace_files: {
        Args: { p_workspace_id: string }
        Returns: {
          bucket_id: string
          name: string
        }[]
      }
    }
    Enums: {
      activity_state: "active" | "idle"
      artifact_kind:
        | "prototype"
        | "design"
        | "repo"
        | "doc"
        | "ai_output"
        | "sheet"
        | "video"
      chat_kind: "dm" | "group"
      clash_answer: "took_theirs" | "kept_mine" | "settled_together"
      clash_state: "open" | "resolved"
      decision_state: "open" | "inferred" | "confirmed"
      duet_action_kind: "answered" | "precedent" | "asked"
      duet_level: "answer" | "draft" | "off"
      duet_role: "member" | "duet"
      duet_sure: "sure" | "fairly" | "unsure"
      knot_priority: "urgent" | "high" | "medium" | "low" | "none"
      knot_state: "open" | "in_progress" | "tied"
      mark_color: "apricot" | "rose" | "sky" | "leaf" | "forest" | "lavender" | "gray"
      meeting_response: "invited" | "accepted" | "declined"
      notice_kind: "review" | "change" | "alert" | "invite" | "mention"
      notice_need: "decide" | "do"
      source_kind:
        | "chat"
        | "meeting"
        | "doc"
        | "research"
        | "test"
        | "clip"
        | "feedback"
      summary_kind: "standing" | "week"
      thread_color:
        | "orange"
        | "blue"
        | "yellow"
        | "green"
        | "purple"
        | "pink"
        | "teal"
        | "gray"
      views_page: "decisions" | "knots"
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
      activity_state: ["active", "idle"],
      artifact_kind: [
        "prototype",
        "design",
        "repo",
        "doc",
        "ai_output",
        "sheet",
        "video",
      ],
      chat_kind: ["dm", "group"],
      clash_answer: ["took_theirs", "kept_mine", "settled_together"],
      clash_state: ["open", "resolved"],
      decision_state: ["open", "inferred", "confirmed"],
      duet_action_kind: ["answered", "precedent", "asked"],
      duet_level: ["answer", "draft", "off"],
      duet_role: ["member", "duet"],
      duet_sure: ["sure", "fairly", "unsure"],
      knot_priority: ["urgent", "high", "medium", "low", "none"],
      knot_state: ["open", "in_progress", "tied"],
      mark_color: ["apricot", "rose", "sky", "leaf", "forest", "lavender", "gray"],
      meeting_response: ["invited", "accepted", "declined"],
      notice_kind: ["review", "change", "alert", "invite", "mention"],
      notice_need: ["decide", "do"],
      source_kind: [
        "chat",
        "meeting",
        "doc",
        "research",
        "test",
        "clip",
        "feedback",
      ],
      summary_kind: ["standing", "week"],
      thread_color: [
        "orange",
        "blue",
        "yellow",
        "green",
        "purple",
        "pink",
        "teal",
        "gray",
      ],
      views_page: ["decisions", "knots"],
    },
  },
} as const
