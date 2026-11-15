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
      clashes: {
        Row: {
          clashes_with_id: string
          created_at: string
          decision_id: string
          id: string
          note: string
          project_id: string
          raised_by: string | null
          resolved_at: string | null
          resolved_by: string | null
          state: Database["public"]["Enums"]["clash_state"]
        }
        Insert: {
          clashes_with_id: string
          created_at?: string
          decision_id: string
          id?: string
          note: string
          project_id: string
          raised_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          state?: Database["public"]["Enums"]["clash_state"]
        }
        Update: {
          clashes_with_id?: string
          created_at?: string
          decision_id?: string
          id?: string
          note?: string
          project_id?: string
          raised_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          state?: Database["public"]["Enums"]["clash_state"]
        }
        Relationships: [
          {
            foreignKeyName: "clashes_decision_fkey"
            columns: ["decision_id", "project_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id", "project_id"]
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
      decision_sources: {
        Row: {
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
            foreignKeyName: "decision_sources_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      decisions: {
        Row: {
          author_id: string
          created_at: string
          decided_at: string
          id: string
          project_id: string
          replaces_id: string | null
          state: Database["public"]["Enums"]["decision_state"]
          thread_id: string | null
          title: string
          updated_at: string
          why: string | null
        }
        Insert: {
          author_id?: string
          created_at?: string
          decided_at?: string
          id?: string
          project_id: string
          replaces_id?: string | null
          state?: Database["public"]["Enums"]["decision_state"]
          thread_id?: string | null
          title: string
          updated_at?: string
          why?: string | null
        }
        Update: {
          author_id?: string
          created_at?: string
          decided_at?: string
          id?: string
          project_id?: string
          replaces_id?: string | null
          state?: Database["public"]["Enums"]["decision_state"]
          thread_id?: string | null
          title?: string
          updated_at?: string
          why?: string | null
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
          project_id: string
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
          project_id: string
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
          project_id?: string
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
        ]
      }
      knots: {
        Row: {
          assignee_id: string | null
          created_at: string
          created_by: string
          decision_id: string | null
          due_on: string | null
          id: string
          project_id: string
          state: Database["public"]["Enums"]["knot_state"]
          tied_at: string | null
          title: string
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          created_at?: string
          created_by?: string
          decision_id?: string | null
          due_on?: string | null
          id?: string
          project_id: string
          state?: Database["public"]["Enums"]["knot_state"]
          tied_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          created_at?: string
          created_by?: string
          decision_id?: string | null
          due_on?: string | null
          id?: string
          project_id?: string
          state?: Database["public"]["Enums"]["knot_state"]
          tied_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "knots_assignee_fkey"
            columns: ["project_id", "assignee_id"]
            isOneToOne: false
            referencedRelation: "project_members"
            referencedColumns: ["project_id", "profile_id"]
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
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          id: string
          name: string
          title: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          name: string
          title?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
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
          profile_id: string
          project_id: string
        }
        Insert: {
          joined_at?: string
          profile_id: string
          project_id: string
        }
        Update: {
          joined_at?: string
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
      projects: {
        Row: {
          brief: string | null
          created_at: string
          id: string
          name: string
          workspace_id: string
        }
        Insert: {
          brief?: string | null
          created_at?: string
          id?: string
          name: string
          workspace_id: string
        }
        Update: {
          brief?: string | null
          created_at?: string
          id?: string
          name?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      threads: {
        Row: {
          created_at: string
          id: string
          name: string
          position: number
          project_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          position?: number
          project_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          position?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "threads_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invite: {
        Args: { p_code: string; p_name: string; p_user_id: string }
        Returns: string
      }
      create_invite: {
        Args: { p_email: string; p_project_id: string }
        Returns: string
      }
      invite_preview: {
        Args: { p_code: string }
        Returns: {
          email: string
          expires_at: string
          has_account: boolean
          invited_by_name: string
          name: string
          project_name: string
          title: string
          workspace_name: string
        }[]
      }
    }
    Enums: {
      clash_state: "open" | "resolved"
      decision_state: "open" | "inferred" | "confirmed"
      knot_state: "open" | "in_progress" | "tied"
      source_kind: "chat" | "meeting" | "doc" | "research" | "test"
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
      clash_state: ["open", "resolved"],
      decision_state: ["open", "inferred", "confirmed"],
      knot_state: ["open", "in_progress", "tied"],
      source_kind: ["chat", "meeting", "doc", "research", "test"],
    },
  },
} as const
