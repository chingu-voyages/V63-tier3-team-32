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
      ai_usage: {
        Row: {
          created_at: string
          id: string
          organizer_id: string
          type: Database["public"]["Enums"]["ai_usage_type"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organizer_id: string
          type: Database["public"]["Enums"]["ai_usage_type"]
        }
        Update: {
          created_at?: string
          id?: string
          organizer_id?: string
          type?: Database["public"]["Enums"]["ai_usage_type"]
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_organizer_id_fkey"
            columns: ["organizer_id"]
            isOneToOne: false
            referencedRelation: "organizers"
            referencedColumns: ["id"]
          },
        ]
      }
      analyses: {
        Row: {
          created_at: string
          event_id: string
          figures: NonNullable<Json>
          generated_at: string
          id: string
          narrative: string
          stale: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          figures: NonNullable<Json>
          generated_at: string
          id?: string
          narrative: string
          stale?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          figures?: NonNullable<Json>
          generated_at?: string
          id?: string
          narrative?: string
          stale?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "analyses_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      email_promotion: {
        Row: {
          created_at: string
          date: string
          email_body: string
          email_subject: string
          event_id: string
          id: string
          promo_brief_id: string | null
          revision_instruction: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          email_body: string
          email_subject: string
          event_id: string
          id?: string
          promo_brief_id?: string | null
          revision_instruction?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          email_body?: string
          email_subject?: string
          event_id?: string
          id?: string
          promo_brief_id?: string | null
          revision_instruction?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_promotion_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_email_promotion_promo_brief"
            columns: ["event_id", "promo_brief_id"]
            isOneToOne: false
            referencedRelation: "promo_briefs"
            referencedColumns: ["event_id", "id"]
          },
        ]
      }
      event_feedback: {
        Row: {
          created_at: string
          event_id: string
          highlights: string | null
          id: string
          overall_rating: number
          registration_id: string
          updated_at: string
          would_attend_again: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          highlights?: string | null
          id?: string
          overall_rating: number
          registration_id: string
          updated_at?: string
          would_attend_again?: boolean | null
        }
        Update: {
          created_at?: string
          event_id?: string
          highlights?: string | null
          id?: string
          overall_rating?: number
          registration_id?: string
          updated_at?: string
          would_attend_again?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "event_feedback_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_event_feedback_registration"
            columns: ["event_id", "registration_id"]
            isOneToOne: true
            referencedRelation: "registrations"
            referencedColumns: ["event_id", "registration_id"]
          },
        ]
      }
      events: {
        Row: {
          category: Database["public"]["Enums"]["event_category"]
          created_at: string
          description: string | null
          ends_at: string | null
          format: Database["public"]["Enums"]["event_format"]
          id: string
          location: string | null
          name: string
          organizer_id: string
          registration_link: string | null
          revenue: number | null
          starts_at: string | null
          status: Database["public"]["Enums"]["event_status"]
          target_attendance: number | null
          ticket_price: number
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: Database["public"]["Enums"]["event_category"]
          created_at?: string
          description?: string | null
          ends_at?: string | null
          format?: Database["public"]["Enums"]["event_format"]
          id?: string
          location?: string | null
          name: string
          organizer_id: string
          registration_link?: string | null
          revenue?: number | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["event_status"]
          target_attendance?: number | null
          ticket_price?: number
          timezone: string
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["event_category"]
          created_at?: string
          description?: string | null
          ends_at?: string | null
          format?: Database["public"]["Enums"]["event_format"]
          id?: string
          location?: string | null
          name?: string
          organizer_id?: string
          registration_link?: string | null
          revenue?: number | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["event_status"]
          target_attendance?: number | null
          ticket_price?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_organizer_id_fkey"
            columns: ["organizer_id"]
            isOneToOne: false
            referencedRelation: "organizers"
            referencedColumns: ["id"]
          },
        ]
      }
      organizers: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          is_guest: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          id: string
          is_guest: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          is_guest?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      promo_briefs: {
        Row: {
          audience: string
          call_to_action: string
          created_at: string
          date: string
          event_id: string
          id: string
          purpose: string
          tone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          call_to_action: string
          created_at?: string
          date: string
          event_id: string
          id?: string
          purpose: string
          tone: string
          updated_at?: string
        }
        Update: {
          audience?: string
          call_to_action?: string
          created_at?: string
          date?: string
          event_id?: string
          id?: string
          purpose?: string
          tone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "promo_briefs_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      registrations: {
        Row: {
          checked_in_at: string | null
          created_at: string
          date: string
          email_id: string | null
          event_id: string
          id: string
          name: string
          registration_id: string
          segment: string | null
          source: Database["public"]["Enums"]["registration_source"] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string | null
          created_at?: string
          date: string
          email_id?: string | null
          event_id: string
          id?: string
          name: string
          registration_id: string
          segment?: string | null
          source?: Database["public"]["Enums"]["registration_source"] | null
          updated_at?: string
        }
        Update: {
          checked_in_at?: string | null
          created_at?: string
          date?: string
          email_id?: string | null
          event_id?: string
          id?: string
          name?: string
          registration_id?: string
          segment?: string | null
          source?: Database["public"]["Enums"]["registration_source"] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "registrations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      ai_usage_type: "analysis" | "comparison" | "promo" | "revision"
      event_category:
        | "educational"
        | "brand_promotion"
        | "tech"
        | "wellness_and_fitness"
        | "others"
      event_format: "online" | "in_person" | "hybrid"
      event_status: "draft" | "upcoming" | "completed"
      registration_source: "email" | "social" | "referral" | "other"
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
      ai_usage_type: ["analysis", "comparison", "promo", "revision"],
      event_category: [
        "educational",
        "brand_promotion",
        "tech",
        "wellness_and_fitness",
        "others",
      ],
      event_format: ["online", "in_person", "hybrid"],
      event_status: ["draft", "upcoming", "completed"],
      registration_source: ["email", "social", "referral", "other"],
    },
  },
} as const
