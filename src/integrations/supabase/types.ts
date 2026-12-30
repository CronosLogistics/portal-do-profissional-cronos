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
      auditoria_logs: {
        Row: {
          acao: string
          alvo: string
          antes: Json | null
          autor_id: string | null
          autor_nome: string
          criado_em: string
          depois: Json | null
          id: string
          modulo: string
          operacao: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          alvo?: string
          antes?: Json | null
          autor_id?: string | null
          autor_nome?: string
          criado_em?: string
          depois?: Json | null
          id?: string
          modulo: string
          operacao: string
        }
        Update: {
          acao?: string
          alvo?: string
          antes?: Json | null
          autor_id?: string | null
          autor_nome?: string
          criado_em?: string
          depois?: Json | null
          id?: string
          modulo?: string
          operacao?: string
        }
        Relationships: []
      }
      avisos: {
        Row: {
          arquivado_em: string | null
          autor_id: string
          criado_em: string
          departamentos_ids: string[]
          editado_em: string | null
          exige_confirmacao: boolean
          expira_em: string | null
          html_rico: boolean
          id: string
          importante: boolean
          mensagem: string
          perfil_id: string
          permite_interacao: boolean
          publicar_em: string
          tipo: string
          titulo: string
          usuarios_ids: string[]
        }
        ComputedFields: never
        Insert: {
          arquivado_em?: string | null
          autor_id?: string
          criado_em?: string
          departamentos_ids?: string[]
          editado_em?: string | null
          exige_confirmacao?: boolean
          expira_em?: string | null
          html_rico?: boolean
          id?: string
          importante?: boolean
          mensagem?: string
          perfil_id: string
          permite_interacao?: boolean
          publicar_em?: string
          tipo?: string
          titulo: string
          usuarios_ids?: string[]
        }
        Update: {
          arquivado_em?: string | null
          autor_id?: string
          criado_em?: string
          departamentos_ids?: string[]
          editado_em?: string | null
          exige_confirmacao?: boolean
          expira_em?: string | null
          html_rico?: boolean
          id?: string
          importante?: boolean
          mensagem?: string
          perfil_id?: string
          permite_interacao?: boolean
          publicar_em?: string
          tipo?: string
          titulo?: string
          usuarios_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "avisos_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      avisos_comentarios: {
        Row: {
          aviso_id: string
          criado_em: string
          editado_em: string | null
          gif_url: string | null
          id: string
          texto: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          aviso_id: string
          criado_em?: string
          editado_em?: string | null
          gif_url?: string | null
          id?: string
          texto: string
          usuario_id?: string
        }
        Update: {
          aviso_id?: string
          criado_em?: string
          editado_em?: string | null
          gif_url?: string | null
          id?: string
          texto?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_comentarios_aviso_id_fkey"
            columns: ["aviso_id"]
            isOneToOne: false
            referencedRelation: "avisos"
            referencedColumns: ["id"]
          },
        ]
      }
      avisos_confirmacoes: {
        Row: {
          aviso_id: string
          confirmado_em: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          aviso_id: string
          confirmado_em?: string
          usuario_id: string
        }
        Update: {
          aviso_id?: string
          confirmado_em?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_confirmacoes_aviso_id_fkey"
            columns: ["aviso_id"]
            isOneToOne: false
            referencedRelation: "avisos"
            referencedColumns: ["id"]
          },
        ]
      }
      avisos_leituras: {
        Row: {
          aviso_id: string
          lido_em: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          aviso_id: string
          lido_em?: string
          usuario_id?: string
        }
        Update: {
          aviso_id?: string
          lido_em?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_leituras_aviso_id_fkey"
            columns: ["aviso_id"]
            isOneToOne: false
            referencedRelation: "avisos"
            referencedColumns: ["id"]
          },
        ]
      }
      avisos_reacoes: {
        Row: {
          aviso_id: string
          criado_em: string
          emoji: string
          id: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          aviso_id: string
          criado_em?: string
          emoji: string
          id?: string
          usuario_id?: string
        }
        Update: {
          aviso_id?: string
          criado_em?: string
          emoji?: string
          id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_reacoes_aviso_id_fkey"
            columns: ["aviso_id"]
            isOneToOne: false
            referencedRelation: "avisos"
            referencedColumns: ["id"]
          },
        ]
      }
      benefit_images: {
        Row: {
          benefit_id: string
          caption: string
          created_at: string
          id: string
          image_url: string | null
          sort_order: number
          updated_at: string
          year: string
        }
        ComputedFields: never
        Insert: {
          benefit_id: string
          caption?: string
          created_at?: string
          id?: string
          image_url?: string | null
          sort_order?: number
          updated_at?: string
          year?: string
        }
        Update: {
          benefit_id?: string
          caption?: string
          created_at?: string
          id?: string
          image_url?: string | null
          sort_order?: number
          updated_at?: string
          year?: string
        }
        Relationships: [
          {
            foreignKeyName: "benefit_images_benefit_id_fkey"
            columns: ["benefit_id"]
            isOneToOne: false
            referencedRelation: "benefits"
            referencedColumns: ["id"]
          },
        ]
      }
      benefits: {
        Row: {
          contacts: string
          contacts_title: string
          created_at: string
          how_to_use: string
          how_to_use_title: string
          icon: string
          id: string
          intro: string
          intro_title: string
          is_active: boolean
          materials_label: string
          materials_url: string | null
          needs_content: boolean
          rules: string
          rules_title: string
          slug: string
          sort_order: number
          summary: string
          title: string
          updated_at: string
          values_info: string
          values_title: string
          website: string | null
          website_label: string
        }
        ComputedFields: never
        Insert: {
          contacts?: string
          contacts_title?: string
          created_at?: string
          how_to_use?: string
          how_to_use_title?: string
          icon?: string
          id?: string
          intro?: string
          intro_title?: string
          is_active?: boolean
          materials_label?: string
          materials_url?: string | null
          needs_content?: boolean
          rules?: string
          rules_title?: string
          slug: string
          sort_order?: number
          summary?: string
          title: string
          updated_at?: string
          values_info?: string
          values_title?: string
          website?: string | null
          website_label?: string
        }
        Update: {
          contacts?: string
          contacts_title?: string
          created_at?: string
          how_to_use?: string
          how_to_use_title?: string
          icon?: string
          id?: string
          intro?: string
          intro_title?: string
          is_active?: boolean
          materials_label?: string
          materials_url?: string | null
          needs_content?: boolean
          rules?: string
          rules_title?: string
          slug?: string
          sort_order?: number
          summary?: string
          title?: string
          updated_at?: string
          values_info?: string
          values_title?: string
          website?: string | null
          website_label?: string
        }
        Relationships: []
      }
      compilados_elogios: {
        Row: {
          atualizado_em: string
          aviso_id: string | null
          html: string
          id: string
          mes_ano: string
          recebido_em: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          aviso_id?: string | null
          html: string
          id?: string
          mes_ano: string
          recebido_em?: string
        }
        Update: {
          atualizado_em?: string
          aviso_id?: string | null
          html?: string
          id?: string
          mes_ano?: string
          recebido_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "compilados_elogios_aviso_id_fkey"
            columns: ["aviso_id"]
            isOneToOne: false
            referencedRelation: "avisos"
            referencedColumns: ["id"]
          },
        ]
      }
      departamento_liderados: {
        Row: {
          departamento_id: string
          lider_id: string
          liderado_id: string
        }
        ComputedFields: never
        Insert: {
          departamento_id: string
          lider_id: string
          liderado_id: string
        }
        Update: {
          departamento_id?: string
          lider_id?: string
          liderado_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "departamento_liderados_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos_portal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departamento_liderados_lider_id_fkey"
            columns: ["lider_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departamento_liderados_liderado_id_fkey"
            columns: ["liderado_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      departamento_relacoes: {
        Row: {
          departamento_id: string
          lider_email: string
          liderado_email: string
        }
        ComputedFields: never
        Insert: {
          departamento_id: string
          lider_email: string
          liderado_email: string
        }
        Update: {
          departamento_id?: string
          lider_email?: string
          liderado_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "departamento_relacoes_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos_portal"
            referencedColumns: ["id"]
          },
        ]
      }
      departamentos_portal: {
        Row: {
          atualizado_em: string
          id: string
          nome: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          id: string
          nome: string
        }
        Update: {
          atualizado_em?: string
          id?: string
          nome?: string
        }
        Relationships: []
      }
      departamentos_sincronizacao: {
        Row: {
          ativada: boolean
          atualizado_em: string | null
          em_execucao_desde: string | null
          erro: string | null
          id: boolean
        }
        ComputedFields: never
        Insert: {
          ativada?: boolean
          atualizado_em?: string | null
          em_execucao_desde?: string | null
          erro?: string | null
          id?: boolean
        }
        Update: {
          ativada?: boolean
          atualizado_em?: string | null
          em_execucao_desde?: string | null
          erro?: string | null
          id?: boolean
        }
        Relationships: []
      }
      documentos: {
        Row: {
          atualizado_em: string
          cargo: string | null
          criado_em: string
          criado_por: string | null
          departamento: string | null
          id: string
          titulo: string
          url: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          cargo?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento?: string | null
          id?: string
          titulo: string
          url: string
        }
        Update: {
          atualizado_em?: string
          cargo?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento?: string | null
          id?: string
          titulo?: string
          url?: string
        }
        Relationships: []
      }
      felizometro_participacoes: {
        Row: {
          dia: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          dia: string
          usuario_id: string
        }
        Update: {
          dia?: string
          usuario_id?: string
        }
        Relationships: []
      }
      felizometro_respostas: {
        Row: {
          departamento_id: string | null
          dia: string
          id: string
          relato: string
          sentimento: number
          sentimento_pulso: number | null
          setor: string
        }
        ComputedFields: never
        Insert: {
          departamento_id?: string | null
          dia: string
          id?: string
          relato?: string
          sentimento: number
          sentimento_pulso?: number | null
          setor: string
        }
        Update: {
          departamento_id?: string | null
          dia?: string
          id?: string
          relato?: string
          sentimento?: number
          sentimento_pulso?: number | null
          setor?: string
        }
        Relationships: []
      }
      formularios: {
        Row: {
          acao: string
          atualizado_em: string
          codigo: string
          criado_em: string
          descricao: string
          id: string
          ordem: number
          setor: string
          titulo: string
          url: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          atualizado_em?: string
          codigo?: string
          criado_em?: string
          descricao?: string
          id?: string
          ordem?: number
          setor: string
          titulo: string
          url: string
        }
        Update: {
          acao?: string
          atualizado_em?: string
          codigo?: string
          criado_em?: string
          descricao?: string
          id?: string
          ordem?: number
          setor?: string
          titulo?: string
          url?: string
        }
        Relationships: []
      }
      historico_acessos: {
        Row: {
          acessado_em: string
          id: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          acessado_em?: string
          id?: string
          usuario_id: string
        }
        Update: {
          acessado_em?: string
          id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "historico_acessos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      insider_edicoes: {
        Row: {
          atualizado_em: string
          aviso_id: string | null
          conteudo: NonNullable<Json>
          criado_em: string
          id: string
          mes_ano: string
          origem: string
          revisao: number
          titulo: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          aviso_id?: string | null
          conteudo?: NonNullable<Json>
          criado_em?: string
          id?: string
          mes_ano: string
          origem?: string
          revisao?: number
          titulo: string
        }
        Update: {
          atualizado_em?: string
          aviso_id?: string | null
          conteudo?: NonNullable<Json>
          criado_em?: string
          id?: string
          mes_ano?: string
          origem?: string
          revisao?: number
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "insider_edicoes_aviso_id_fkey"
            columns: ["aviso_id"]
            isOneToOne: true
            referencedRelation: "avisos"
            referencedColumns: ["id"]
          },
        ]
      }
      insider_preparacoes: {
        Row: {
          concluido_em: string | null
          em_execucao_desde: string | null
          erro: string | null
          mes_ano: string
          token: string | null
        }
        ComputedFields: never
        Insert: {
          concluido_em?: string | null
          em_execucao_desde?: string | null
          erro?: string | null
          mes_ano: string
          token?: string | null
        }
        Update: {
          concluido_em?: string | null
          em_execucao_desde?: string | null
          erro?: string | null
          mes_ano?: string
          token?: string | null
        }
        Relationships: []
      }
      mencoes: {
        Row: {
          autor_id: string
          aviso_id: string | null
          comentario_id: string | null
          criado_em: string
          id: string
          lido_em: string | null
          origem: string
          post_id: string | null
          usuario_id: string
          via_departamento: boolean
        }
        ComputedFields: never
        Insert: {
          autor_id: string
          aviso_id?: string | null
          comentario_id?: string | null
          criado_em?: string
          id?: string
          lido_em?: string | null
          origem: string
          post_id?: string | null
          usuario_id: string
          via_departamento?: boolean
        }
        Update: {
          autor_id?: string
          aviso_id?: string | null
          comentario_id?: string | null
          criado_em?: string
          id?: string
          lido_em?: string | null
          origem?: string
          post_id?: string | null
          usuario_id?: string
          via_departamento?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "mencoes_aviso_id_fkey"
            columns: ["aviso_id"]
            isOneToOne: false
            referencedRelation: "avisos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mencoes_comentario_id_fkey"
            columns: ["comentario_id"]
            isOneToOne: false
            referencedRelation: "mural_comentarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mencoes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "mural_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      mural_comentarios: {
        Row: {
          criado_em: string
          editado_em: string | null
          gif_url: string | null
          id: string
          post_id: string
          texto: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          editado_em?: string | null
          gif_url?: string | null
          id?: string
          post_id: string
          texto: string
          usuario_id?: string
        }
        Update: {
          criado_em?: string
          editado_em?: string | null
          gif_url?: string | null
          id?: string
          post_id?: string
          texto?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mural_comentarios_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "mural_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      mural_leituras: {
        Row: {
          lido_em: string
          post_id: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          lido_em?: string
          post_id: string
          usuario_id?: string
        }
        Update: {
          lido_em?: string
          post_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mural_leituras_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "mural_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      mural_posts: {
        Row: {
          anos_casa: number | null
          autor_id: string
          criado_em: string
          data_post: string
          id: string
          imagem_path: string | null
          publicar_em: string | null
          texto: string
          tipo: string
          titulo: string
          visivel_ate: string | null
        }
        ComputedFields: never
        Insert: {
          anos_casa?: number | null
          autor_id?: string
          criado_em?: string
          data_post?: string
          id?: string
          imagem_path?: string | null
          publicar_em?: string | null
          texto?: string
          tipo?: string
          titulo: string
          visivel_ate?: string | null
        }
        Update: {
          anos_casa?: number | null
          autor_id?: string
          criado_em?: string
          data_post?: string
          id?: string
          imagem_path?: string | null
          publicar_em?: string | null
          texto?: string
          tipo?: string
          titulo?: string
          visivel_ate?: string | null
        }
        Relationships: []
      }
      mural_reacoes: {
        Row: {
          criado_em: string
          emoji: string
          id: string
          post_id: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          emoji: string
          id?: string
          post_id: string
          usuario_id?: string
        }
        Update: {
          criado_em?: string
          emoji?: string
          id?: string
          post_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mural_reacoes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "mural_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      offices: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      organograma_ajustes: {
        Row: {
          area: string | null
          atualizado_em: string
          atualizado_por: string | null
          oculto: boolean
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          atualizado_em?: string
          atualizado_por?: string | null
          oculto?: boolean
          usuario_id: string
        }
        Update: {
          area?: string | null
          atualizado_em?: string
          atualizado_por?: string | null
          oculto?: boolean
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organograma_ajustes_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_attachments: {
        Row: {
          created_at: string
          file_path: string
          id: string
          mime_type: string
          name: string
          partner_id: string
          size_bytes: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path: string
          id?: string
          mime_type?: string
          name?: string
          partner_id: string
          size_bytes?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          file_path?: string
          id?: string
          mime_type?: string
          name?: string
          partner_id?: string
          size_bytes?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_attachments_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_categories: {
        Row: {
          created_at: string
          description: string
          icon: string
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          icon?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          icon?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      partner_offices: {
        Row: {
          office_id: string
          partner_id: string
        }
        ComputedFields: never
        Insert: {
          office_id: string
          partner_id: string
        }
        Update: {
          office_id?: string
          partner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_offices_office_id_fkey"
            columns: ["office_id"]
            isOneToOne: false
            referencedRelation: "offices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_offices_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          address: string | null
          all_offices: boolean
          benefit_description: string
          category: Database["public"]["Enums"]["partner_category"]
          category_slug: string | null
          created_at: string
          discount: string
          how_to_use: string
          id: string
          instagram: string | null
          is_active: boolean
          is_featured: boolean
          logo_url: string | null
          name: string
          rules: string
          slug: string
          summary: string
          updated_at: string
          website: string | null
          website_label: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          all_offices?: boolean
          benefit_description?: string
          category?: Database["public"]["Enums"]["partner_category"]
          category_slug?: string | null
          created_at?: string
          discount?: string
          how_to_use?: string
          id?: string
          instagram?: string | null
          is_active?: boolean
          is_featured?: boolean
          logo_url?: string | null
          name: string
          rules?: string
          slug: string
          summary?: string
          updated_at?: string
          website?: string | null
          website_label?: string
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          all_offices?: boolean
          benefit_description?: string
          category?: Database["public"]["Enums"]["partner_category"]
          category_slug?: string | null
          created_at?: string
          discount?: string
          how_to_use?: string
          id?: string
          instagram?: string | null
          is_active?: boolean
          is_featured?: boolean
          logo_url?: string | null
          name?: string
          rules?: string
          slug?: string
          summary?: string
          updated_at?: string
          website?: string | null
          website_label?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partners_category_slug_fkey"
            columns: ["category_slug"]
            isOneToOne: false
            referencedRelation: "partner_categories"
            referencedColumns: ["slug"]
          },
        ]
      }
      perfil_competencias: {
        Row: {
          competencias: string[]
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          competencias?: string[]
          usuario_id: string
        }
        Update: {
          competencias?: string[]
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_competencias_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      perfil_permissoes: {
        Row: {
          perfil_id: string
          permissao: string
        }
        ComputedFields: never
        Insert: {
          perfil_id: string
          permissao: string
        }
        Update: {
          perfil_id?: string
          permissao?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_permissoes_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      perfil_privacidade: {
        Row: {
          mostrar_aniversario: boolean
          mostrar_badges: boolean
          mostrar_elogios: boolean
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          mostrar_aniversario?: boolean
          mostrar_badges?: boolean
          mostrar_elogios?: boolean
          usuario_id: string
        }
        Update: {
          mostrar_aniversario?: boolean
          mostrar_badges?: boolean
          mostrar_elogios?: boolean
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_privacidade_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      perfil_sobre: {
        Row: {
          texto: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          texto?: string
          usuario_id: string
        }
        Update: {
          texto?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfil_sobre_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      perfis: {
        Row: {
          ativo: boolean
          criado_em: string
          departamento_sp_id: string | null
          descricao: string
          id: string
          nivel_departamento: string | null
          nome: string
          sistema: boolean
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          criado_em?: string
          departamento_sp_id?: string | null
          descricao?: string
          id?: string
          nivel_departamento?: string | null
          nome: string
          sistema?: boolean
        }
        Update: {
          ativo?: boolean
          criado_em?: string
          departamento_sp_id?: string | null
          descricao?: string
          id?: string
          nivel_departamento?: string | null
          nome?: string
          sistema?: boolean
        }
        Relationships: []
      }
      permissoes_individuais: {
        Row: {
          criado_em: string
          permissao: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          permissao: string
          usuario_id: string
        }
        Update: {
          criado_em?: string
          permissao?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "permissoes_individuais_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ponto_mapeamento: {
        Row: {
          atualizado_em: string
          email_corporativo: string
          origem_carga_id: string | null
          participa_controle: boolean
          sharepoint_item_id: string
          situacao: string | null
          tangerino_id: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          email_corporativo: string
          origem_carga_id?: string | null
          participa_controle: boolean
          sharepoint_item_id: string
          situacao?: string | null
          tangerino_id?: string | null
        }
        Update: {
          atualizado_em?: string
          email_corporativo?: string
          origem_carga_id?: string | null
          participa_controle?: boolean
          sharepoint_item_id?: string
          situacao?: string | null
          tangerino_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ponto_mapeamento_origem_carga_id_fkey"
            columns: ["origem_carga_id"]
            isOneToOne: false
            referencedRelation: "ponto_mapeamento_cargas"
            referencedColumns: ["id"]
          },
        ]
      }
      ponto_mapeamento_carga_linhas: {
        Row: {
          carga_id: string
          departamento: string | null
          email_corporativo: string
          gestor_direto_email: string | null
          linha_numero: number
          mensagens: string[]
          nivel_hierarquico: string | null
          nome: string | null
          participa_controle: boolean
          regime: string | null
          resultado: string
          sharepoint_item_id: string | null
          situacao_cadastro: string | null
          tangerino_id: string | null
        }
        ComputedFields: never
        Insert: {
          carga_id: string
          departamento?: string | null
          email_corporativo: string
          gestor_direto_email?: string | null
          linha_numero: number
          mensagens?: string[]
          nivel_hierarquico?: string | null
          nome?: string | null
          participa_controle: boolean
          regime?: string | null
          resultado: string
          sharepoint_item_id?: string | null
          situacao_cadastro?: string | null
          tangerino_id?: string | null
        }
        Update: {
          carga_id?: string
          departamento?: string | null
          email_corporativo?: string
          gestor_direto_email?: string | null
          linha_numero?: number
          mensagens?: string[]
          nivel_hierarquico?: string | null
          nome?: string | null
          participa_controle?: boolean
          regime?: string | null
          resultado?: string
          sharepoint_item_id?: string | null
          situacao_cadastro?: string | null
          tangerino_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ponto_mapeamento_carga_linhas_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "ponto_mapeamento_cargas"
            referencedColumns: ["id"]
          },
        ]
      }
      ponto_mapeamento_cargas: {
        Row: {
          aplicada_em: string | null
          arquivo_hash: string
          arquivo_nome: string
          criado_em: string
          criado_por: string | null
          id: string
          modo: string
          relatorio: NonNullable<Json>
          revertida_em: string | null
          snapshot_antes: Json | null
          snapshot_depois: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          aplicada_em?: string | null
          arquivo_hash: string
          arquivo_nome: string
          criado_em?: string
          criado_por?: string | null
          id?: string
          modo: string
          relatorio?: NonNullable<Json>
          revertida_em?: string | null
          snapshot_antes?: Json | null
          snapshot_depois?: Json | null
          status: string
        }
        Update: {
          aplicada_em?: string | null
          arquivo_hash?: string
          arquivo_nome?: string
          criado_em?: string
          criado_por?: string | null
          id?: string
          modo?: string
          relatorio?: NonNullable<Json>
          revertida_em?: string | null
          snapshot_antes?: Json | null
          snapshot_depois?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "ponto_mapeamento_cargas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          employee_id: string | null
          entra_oid: string | null
          full_name: string
          id: string
          is_active: boolean
          primeiro_acesso: string | null
          sincronizado_em: string | null
          tour_visto_em: string | null
          ultimo_acesso: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          employee_id?: string | null
          entra_oid?: string | null
          full_name?: string
          id: string
          is_active?: boolean
          primeiro_acesso?: string | null
          sincronizado_em?: string | null
          tour_visto_em?: string | null
          ultimo_acesso?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          employee_id?: string | null
          entra_oid?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          primeiro_acesso?: string | null
          sincronizado_em?: string | null
          tour_visto_em?: string | null
          ultimo_acesso?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      profissional_departamento: {
        Row: {
          atualizado_em: string
          departamento_id: string | null
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          departamento_id?: string | null
          usuario_id: string
        }
        Update: {
          atualizado_em?: string
          departamento_id?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profissional_departamento_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos_portal"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profissional_departamento_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      questionarios_internos: {
        Row: {
          anonimo: boolean
          criado_em: string
          criador_id: string
          departamentos_ids: string[]
          descricao: string
          excluindo: boolean
          expira_em: string | null
          id: string
          perguntas: NonNullable<Json>
          revisao: number
          sharepoint_registrado: boolean
          sincronizacao_ate: string | null
          titulo: string
          usuarios_ids: string[]
        }
        ComputedFields: never
        Insert: {
          anonimo: boolean
          criado_em?: string
          criador_id: string
          departamentos_ids?: string[]
          descricao?: string
          excluindo?: boolean
          expira_em?: string | null
          id?: string
          perguntas: NonNullable<Json>
          revisao?: number
          sharepoint_registrado?: boolean
          sincronizacao_ate?: string | null
          titulo: string
          usuarios_ids?: string[]
        }
        Update: {
          anonimo?: boolean
          criado_em?: string
          criador_id?: string
          departamentos_ids?: string[]
          descricao?: string
          excluindo?: boolean
          expira_em?: string | null
          id?: string
          perguntas?: NonNullable<Json>
          revisao?: number
          sharepoint_registrado?: boolean
          sincronizacao_ate?: string | null
          titulo?: string
          usuarios_ids?: string[]
        }
        Relationships: []
      }
      questionarios_participacoes: {
        Row: {
          questionario_id: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          questionario_id: string
          usuario_id: string
        }
        Update: {
          questionario_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "questionarios_participacoes_questionario_id_fkey"
            columns: ["questionario_id"]
            isOneToOne: false
            referencedRelation: "questionarios_internos"
            referencedColumns: ["id"]
          },
        ]
      }
      questionarios_rascunhos: {
        Row: {
          anonimo: boolean
          atualizado_em: string
          autor_id: string
          criado_em: string
          departamentos_ids: string[]
          descricao: string
          expira_em: string | null
          id: string
          perguntas: NonNullable<Json>
          titulo: string
          usuarios_ids: string[]
        }
        ComputedFields: never
        Insert: {
          anonimo?: boolean
          atualizado_em?: string
          autor_id?: string
          criado_em?: string
          departamentos_ids?: string[]
          descricao?: string
          expira_em?: string | null
          id?: string
          perguntas?: NonNullable<Json>
          titulo?: string
          usuarios_ids?: string[]
        }
        Update: {
          anonimo?: boolean
          atualizado_em?: string
          autor_id?: string
          criado_em?: string
          departamentos_ids?: string[]
          descricao?: string
          expira_em?: string | null
          id?: string
          perguntas?: NonNullable<Json>
          titulo?: string
          usuarios_ids?: string[]
        }
        Relationships: []
      }
      questionarios_respostas: {
        Row: {
          id: string
          perguntas: Json | null
          questionario_id: string
          respondente_id: string | null
          respostas: NonNullable<Json>
          sharepoint_registrado: boolean
        }
        ComputedFields: never
        Insert: {
          id?: string
          perguntas?: Json | null
          questionario_id: string
          respondente_id?: string | null
          respostas: NonNullable<Json>
          sharepoint_registrado?: boolean
        }
        Update: {
          id?: string
          perguntas?: Json | null
          questionario_id?: string
          respondente_id?: string | null
          respostas?: NonNullable<Json>
          sharepoint_registrado?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "questionarios_respostas_questionario_id_fkey"
            columns: ["questionario_id"]
            isOneToOne: false
            referencedRelation: "questionarios_internos"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_programs: {
        Row: {
          contacts: string
          contacts_title: string
          created_at: string
          description: string
          description_title: string
          how_to_join: string
          how_to_join_title: string
          icon: string
          id: string
          is_active: boolean
          materials_label: string
          materials_url: string | null
          needs_content: boolean
          rules: string
          rules_title: string
          slug: string
          sort_order: number
          summary: string
          title: string
          updated_at: string
          website: string | null
          website_label: string
        }
        ComputedFields: never
        Insert: {
          contacts?: string
          contacts_title?: string
          created_at?: string
          description?: string
          description_title?: string
          how_to_join?: string
          how_to_join_title?: string
          icon?: string
          id?: string
          is_active?: boolean
          materials_label?: string
          materials_url?: string | null
          needs_content?: boolean
          rules?: string
          rules_title?: string
          slug: string
          sort_order?: number
          summary?: string
          title: string
          updated_at?: string
          website?: string | null
          website_label?: string
        }
        Update: {
          contacts?: string
          contacts_title?: string
          created_at?: string
          description?: string
          description_title?: string
          how_to_join?: string
          how_to_join_title?: string
          icon?: string
          id?: string
          is_active?: boolean
          materials_label?: string
          materials_url?: string | null
          needs_content?: boolean
          rules?: string
          rules_title?: string
          slug?: string
          sort_order?: number
          summary?: string
          title?: string
          updated_at?: string
          website?: string | null
          website_label?: string
        }
        Relationships: []
      }
      site_content: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      solicitacoes_ferias: {
        Row: {
          abono: boolean
          ano_direito: number
          created_at: string
          dias: number
          gestor_email: string | null
          gestor_id: string | null
          gestor_nome: string | null
          id: string
          inicio: string
          motivo_recusa: string | null
          observacoes: string | null
          periodo_id: string
          respondido_em: string | null
          status: string
          termino: string
          updated_at: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          abono?: boolean
          ano_direito: number
          created_at?: string
          dias: number
          gestor_email?: string | null
          gestor_id?: string | null
          gestor_nome?: string | null
          id?: string
          inicio: string
          motivo_recusa?: string | null
          observacoes?: string | null
          periodo_id: string
          respondido_em?: string | null
          status?: string
          termino: string
          updated_at?: string
          usuario_id: string
        }
        Update: {
          abono?: boolean
          ano_direito?: number
          created_at?: string
          dias?: number
          gestor_email?: string | null
          gestor_id?: string | null
          gestor_nome?: string | null
          id?: string
          inicio?: string
          motivo_recusa?: string | null
          observacoes?: string | null
          periodo_id?: string
          respondido_em?: string | null
          status?: string
          termino?: string
          updated_at?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "solicitacoes_ferias_gestor_id_fkey"
            columns: ["gestor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitacoes_ferias_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      status_sincronizacao: {
        Row: {
          alterados: number
          disparado_por: string | null
          em_execucao_desde: string | null
          erro: string | null
          executado_em: string | null
          id: boolean
          origem: string | null
          sucesso: boolean | null
        }
        ComputedFields: never
        Insert: {
          alterados?: number
          disparado_por?: string | null
          em_execucao_desde?: string | null
          erro?: string | null
          executado_em?: string | null
          id?: boolean
          origem?: string | null
          sucesso?: boolean | null
        }
        Update: {
          alterados?: number
          disparado_por?: string | null
          em_execucao_desde?: string | null
          erro?: string | null
          executado_em?: string | null
          id?: boolean
          origem?: string | null
          sucesso?: boolean | null
        }
        Relationships: []
      }
      treinamentos_avisos: {
        Row: {
          criado_em: string
          destinatario_email: string
          enviar_email: boolean
          id: string
          lido_em: string | null
          link_portal: string
          texto: string
          tipo: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          destinatario_email: string
          enviar_email?: boolean
          id?: string
          lido_em?: string | null
          link_portal?: string
          texto?: string
          tipo: string
          titulo: string
        }
        Update: {
          criado_em?: string
          destinatario_email?: string
          enviar_email?: boolean
          id?: string
          lido_em?: string | null
          link_portal?: string
          texto?: string
          tipo?: string
          titulo?: string
        }
        Relationships: []
      }
      treinamentos_complementos: {
        Row: {
          atualizado_em: string
          dados: NonNullable<Json>
          item_id: string
          lista: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          dados?: NonNullable<Json>
          item_id: string
          lista: string
        }
        Update: {
          atualizado_em?: string
          dados?: NonNullable<Json>
          item_id?: string
          lista?: string
        }
        Relationships: []
      }
      treinamentos_turmas: {
        Row: {
          agendamento_id: string
          atualizado_em: string
          codigo: string
          dados: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          atualizado_em?: string
          codigo: string
          dados: NonNullable<Json>
        }
        Update: {
          agendamento_id?: string
          atualizado_em?: string
          codigo?: string
          dados?: NonNullable<Json>
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      usuario_perfis: {
        Row: {
          atribuido_em: string
          atribuido_por: string | null
          perfil_id: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          atribuido_em?: string
          atribuido_por?: string | null
          perfil_id: string
          usuario_id: string
        }
        Update: {
          atribuido_em?: string
          atribuido_por?: string | null
          perfil_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_perfis_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuario_perfis_usuario_id_fkey"
            columns: ["usuario_id"]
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
      acompanhamento_aviso: { Args: { _aviso_id: string }; Returns: Json }
      admin_contagem_profissionais: {
        Args: Record<PropertyKey, never>
        Returns: {
          ativos: number
          inativos: number
          total: number
        }[]
      }
      admin_listar_profissionais: {
        Args: {
          _busca: string
          _deslocamento: number
          _filtro: string
          _limite: number
        }
        Returns: {
          email: string
          employee_id: string
          entra_oid: string
          full_name: string
          id: string
          is_active: boolean
          perfil: Database["public"]["Enums"]["app_role"]
          primeiro_acesso: string
          sincronizado_em: string
          total: number
          ultimo_acesso: string
        }[]
      }
      admin_listar_profissionais_perfis: {
        Args: {
          _busca: string
          _deslocamento: number
          _filtro: string
          _limite: number
        }
        Returns: {
          email: string
          employee_id: string
          entra_oid: string
          full_name: string
          id: string
          is_active: boolean
          perfis: Json
          primeiro_acesso: string
          sincronizado_em: string
          total: number
          ultimo_acesso: string
        }[]
      }
      administra_avisos: { Args: Record<PropertyKey, never>; Returns: boolean }
      agendar_edicao_insider: {
        Args: {
          _id: string
          _perfil: string
          _publicar_em: string
          _revisao: number
        }
        Returns: string
      }
      aplicar_carga_ponto_mapeamento: {
        Args: { _carga_id: string }
        Returns: Json
      }
      aplicar_departamentos: { Args: { _snapshot: Json }; Returns: number }
      aprovar_solicitacao_ferias: {
        Args: { _id: string }
        Returns: {
          abono: boolean
          ano_direito: number
          created_at: string
          dias: number
          gestor_email: string | null
          gestor_id: string | null
          gestor_nome: string | null
          id: string
          inicio: string
          motivo_recusa: string | null
          observacoes: string | null
          periodo_id: string
          respondido_em: string | null
          status: string
          termino: string
          updated_at: string
          usuario_id: string
        }
        SetofOptions: {
          from: "*"
          to: "solicitacoes_ferias"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      autores_auditoria: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          nome: string
        }[]
      }
      aviso_disponivel: { Args: { _id: string }; Returns: boolean }
      aviso_para_usuario: {
        Args: { _aviso_id: string; _usuario_id: string }
        Returns: boolean
      }
      aviso_vigente: {
        Args: { _arquivado: string; _expira: string; _publicar: string }
        Returns: boolean
      }
      avisos_enviados: {
        Args: Record<PropertyKey, never>
        Returns: {
          arquivado_em: string
          ativos: number
          autor_id: string
          autor_nome: string
          editado_em: string
          expira_em: string
          id: string
          lidos: number
          mensagem: string
          perfil_id: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      avisos_enviados_confirmacao: {
        Args: Record<PropertyKey, never>
        Returns: {
          arquivado_em: string
          ativos: number
          autor_id: string
          autor_nome: string
          editado_em: string
          exige_confirmacao: boolean
          expira_em: string
          id: string
          lidos: number
          mensagem: string
          perfil_id: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      avisos_enviados_destinatarios: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      avisos_enviados_importantes: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      buscar_mencionaveis: {
        Args: { _busca: string }
        Returns: {
          id: string
          nome: string
          tipo: string
        }[]
      }
      buscar_profissionais_ativos: {
        Args: { _busca: string }
        Returns: {
          email: string
          full_name: string
          id: string
        }[]
      }
      cancelar_agendamento_insider: {
        Args: { _id: string; _revisao: number }
        Returns: number
      }
      cancelar_carga_ponto: { Args: { _carga_id: string }; Returns: undefined }
      cancelar_solicitacao_ferias: {
        Args: { _id: string }
        Returns: {
          abono: boolean
          ano_direito: number
          created_at: string
          dias: number
          gestor_email: string | null
          gestor_id: string | null
          gestor_nome: string | null
          id: string
          inicio: string
          motivo_recusa: string | null
          observacoes: string | null
          periodo_id: string
          respondido_em: string | null
          status: string
          termino: string
          updated_at: string
          usuario_id: string
        }
        SetofOptions: {
          from: "*"
          to: "solicitacoes_ferias"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      compilado_vigente: {
        Args: Record<PropertyKey, never>
        Returns: {
          editado_em: string
          id: string
          mensagem: string
          mes_ano: string
          perfil_nome: string
          publicar_em: string
          titulo: string
        }[]
      }
      confirmar_leitura_aviso: { Args: { _aviso_id: string }; Returns: string }
      contar_avisos_importantes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      contar_nao_lidos: { Args: Record<PropertyKey, never>; Returns: number }
      contar_notificacoes: { Args: Record<PropertyKey, never>; Returns: number }
      contar_questionarios_pendentes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      criar_questionario: {
        Args: {
          _anonimo: boolean
          _departamentos_ids?: string[]
          _descricao: string
          _perguntas: Json
          _titulo: string
          _usuarios_ids?: string[]
        }
        Returns: string
      }
      criar_questionario_com_prazo: {
        Args: {
          _anonimo: boolean
          _departamentos_ids?: string[]
          _descricao: string
          _expira_em?: string
          _perguntas: Json
          _titulo: string
          _usuarios_ids?: string[]
        }
        Returns: string
      }
      departamentos_destinatarios_avisos: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          nome: string
        }[]
      }
      departamentos_destinatarios_questionarios: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          nome: string
        }[]
      }
      destinatarios_selecao_avisos: {
        Args: { _busca?: string }
        Returns: {
          id: string
          nome: string
          tipo: string
        }[]
      }
      destinatarios_selecao_questionarios: {
        Args: { _busca?: string }
        Returns: {
          id: string
          nome: string
          tipo: string
        }[]
      }
      editar_questionario: {
        Args: {
          _descricao: string
          _id: string
          _perguntas: Json
          _titulo: string
        }
        Returns: undefined
      }
      editar_questionario_com_prazo: {
        Args: {
          _descricao: string
          _expira_em?: string
          _id: string
          _perguntas: Json
          _titulo: string
        }
        Returns: undefined
      }
      felizometro_pendente: { Args: Record<PropertyKey, never>; Returns: Json }
      finalizar_exclusao_questionario: {
        Args: { _id: string }
        Returns: undefined
      }
      gere_aviso: {
        Args: { _autor: string; _perfil: string }
        Returns: boolean
      }
      gestao_questionario: { Args: { _id: string }; Returns: Json }
      gif_permitido: { Args: { _url: string }; Returns: boolean }
      gravar_carga_ponto_staging: {
        Args: {
          _arquivo_hash: string
          _arquivo_nome: string
          _criado_por: string
          _linhas: Json
          _modo: string
          _relatorio: Json
        }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      iniciar_exclusao_questionario: {
        Args: { _id: string }
        Returns: undefined
      }
      insider_agendamentos: {
        Args: Record<PropertyKey, never>
        Returns: {
          edicao_id: string
          publicar_em: string
        }[]
      }
      insider_vigente: {
        Args: Record<PropertyKey, never>
        Returns: {
          editado_em: string
          id: string
          mensagem: string
          perfil_nome: string
          publicar_em: string
          titulo: string
        }[]
      }
      interacoes_compilado: { Args: { _aviso_id: string }; Returns: Json }
      is_active_user: { Args: { _user_id: string }; Returns: boolean }
      is_editor: { Args: { _user_id: string }; Returns: boolean }
      liberar_registro_questionario: {
        Args: { _id: string }
        Returns: undefined
      }
      limpar_estilo_aviso: { Args: { _css: string }; Returns: string }
      limpar_html_aviso: { Args: { _html: string }; Returns: string }
      limpar_html_aviso_rico: { Args: { _html: string }; Returns: string }
      listar_auditoria: {
        Args: {
          _ate: string
          _autor: string
          _de: string
          _deslocamento: number
          _limite: number
          _modulo: string
        }
        Returns: {
          acao: string
          alvo: string
          antes: Json
          autor_id: string
          autor_nome: string
          criado_em: string
          depois: Json
          id: string
          modulo: string
          operacao: string
          total: number
        }[]
      }
      listar_avisos: {
        Args: {
          _deslocamento?: number
          _limite?: number
          _so_nao_lidos?: boolean
        }
        Returns: {
          editado_em: string
          expira_em: string
          id: string
          lido: boolean
          mensagem: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      listar_avisos_confirmacao: {
        Args: {
          _aviso_id?: string
          _deslocamento?: number
          _limite?: number
          _priorizar?: boolean
          _so_nao_lidos?: boolean
          _so_obrigatorios?: boolean
        }
        Returns: {
          confirmado_em: string
          editado_em: string
          exige_confirmacao: boolean
          expira_em: string
          id: string
          lido: boolean
          mensagem: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      listar_mural: {
        Args: Record<PropertyKey, never>
        Returns: {
          anos_casa: number
          comentarios: Json
          criado_em: string
          data_post: string
          id: string
          imagem_path: string
          publicar_em: string
          texto: string
          tipo: string
          titulo: string
          visivel_ate: string
        }[]
      }
      listar_mural_com_reacoes: {
        Args: Record<PropertyKey, never>
        Returns: {
          anos_casa: number
          comentarios: Json
          criado_em: string
          data_post: string
          id: string
          imagem_path: string
          minha_reacao: string
          publicar_em: string
          reacoes: Json
          texto: string
          tipo: string
          titulo: string
          visivel_ate: string
        }[]
      }
      listar_notificacoes: {
        Args: {
          _aviso_id?: string
          _deslocamento?: number
          _limite?: number
          _priorizar?: boolean
          _so_nao_lidos?: boolean
          _so_obrigatorios?: boolean
        }
        Returns: {
          confirmado_em: string
          editado_em: string
          exige_confirmacao: boolean
          expira_em: string
          id: string
          lido: boolean
          mensagem: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      listar_notificacoes_importantes: {
        Args: {
          _aviso_id?: string
          _deslocamento?: number
          _limite?: number
          _priorizar?: boolean
          _so_importantes?: boolean
          _so_nao_lidos?: boolean
          _so_obrigatorios?: boolean
        }
        Returns: {
          confirmado_em: string
          editado_em: string
          exige_confirmacao: boolean
          expira_em: string
          id: string
          importante: boolean
          lido: boolean
          mensagem: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      listar_questionarios: { Args: Record<PropertyKey, never>; Returns: Json }
      marcar_carga_ponto_pronta: {
        Args: { _carga_id: string }
        Returns: undefined
      }
      marcar_mencao_lida: { Args: { _id: string }; Returns: undefined }
      marcar_mural_lido: { Args: { _post_id: string }; Returns: undefined }
      marcar_todas_notificacoes_lidas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      marcar_todos_avisos_lidos: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      marcar_tour_visto: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      membros_perfil: {
        Args: { _perfil_id: string }
        Returns: {
          email: string
          full_name: string
          id: string
          is_active: boolean
        }[]
      }
      meu_escopo_departamento: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      meus_perfis_remetentes: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          nome: string
        }[]
      }
      minhas_permissoes: { Args: Record<PropertyKey, never>; Returns: string[] }
      mural_post_vigente: {
        Args: { _hoje: string; _publicado: string }
        Returns: boolean
      }
      mural_publicado: {
        Args: { _data: string; _publicar_em: string }
        Returns: boolean
      }
      mural_vigentes: {
        Args: Record<PropertyKey, never>
        Returns: {
          anos_casa: number
          data_post: string
          id: string
          imagem_path: string
          texto: string
          tipo: string
          titulo: string
        }[]
      }
      notificacoes_mencoes: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmado_em: string
          editado_em: string
          exige_confirmacao: boolean
          expira_em: string
          id: string
          lido: boolean
          mensagem: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      notificacoes_mural: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmado_em: string
          editado_em: string
          exige_confirmacao: boolean
          expira_em: string
          id: string
          lido: boolean
          mensagem: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      notificacoes_questionarios: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmado_em: string
          editado_em: string
          exige_confirmacao: boolean
          expira_em: string
          id: string
          lido: boolean
          mensagem: string
          perfil_nome: string
          publicar_em: string
          tipo: string
          titulo: string
        }[]
      }
      painel_felizometro: {
        Args: { _fim: string; _inicio: string }
        Returns: Json
      }
      pode_acompanhar_ferias: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      pode_editar_organograma: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      pode_enviar_como: { Args: { _perfil_id: string }; Returns: boolean }
      pode_gerir_insider: { Args: Record<PropertyKey, never>; Returns: boolean }
      pode_gerir_mural: { Args: Record<PropertyKey, never>; Returns: boolean }
      pode_interagir_compilado: {
        Args: { _aviso_id: string }
        Returns: boolean
      }
      pode_ler_insider: { Args: { _id: string }; Returns: boolean }
      pode_ver_felizometro: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      pode_ver_relatorios_acesso: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      ponto_mapeamento_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      primeiro_util_mes: { Args: { _data: string }; Returns: string }
      publicar_edicao_insider: {
        Args: { _id: string; _perfil: string; _revisao: number }
        Returns: string
      }
      purgar_auditoria_logs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      questionario_para_usuario: {
        Args: { _questionario_id: string; _usuario_id: string }
        Returns: boolean
      }
      questionario_prazo_vigente: { Args: { _prazo: string }; Returns: boolean }
      receber_aviso_automatico: {
        Args: { _html: string; _titulo: string }
        Returns: string
      }
      receber_compilado: {
        Args: { _html: string; _mes_ano: string; _titulo: string }
        Returns: string
      }
      recusar_solicitacao_ferias: {
        Args: { _id: string; _motivo: string }
        Returns: {
          abono: boolean
          ano_direito: number
          created_at: string
          dias: number
          gestor_email: string | null
          gestor_id: string | null
          gestor_nome: string | null
          id: string
          inicio: string
          motivo_recusa: string | null
          observacoes: string | null
          periodo_id: string
          respondido_em: string | null
          status: string
          termino: string
          updated_at: string
          usuario_id: string
        }
        SetofOptions: {
          from: "*"
          to: "solicitacoes_ferias"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      registrar_mencoes: {
        Args: {
          _autor: string
          _aviso: string
          _coment: string
          _origem: string
          _post: string
          _texto: string
        }
        Returns: undefined
      }
      relatorio_acessos_eventos: {
        Args: { _de: string }
        Returns: {
          acessado_em: string
          usuario_id: string
        }[]
      }
      relatorio_acessos_usuarios: {
        Args: Record<PropertyKey, never>
        Returns: {
          acessos_30d: number
          ativo: boolean
          departamento: string
          email: string
          nome: string
          primeiro_acesso: string
          total_acessos: number
          ultimo_acesso: string
          usuario_id: string
        }[]
      }
      relatorio_felizometro: {
        Args: { _fim: string; _inicio: string }
        Returns: Json
      }
      reservar_departamentos: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      reservar_insider: {
        Args: { _mes: string; _token: string }
        Returns: boolean
      }
      reservar_registro_questionario: {
        Args: { _id: string }
        Returns: boolean
      }
      reservar_sincronizacao: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      resolver_destinatarios_aviso: {
        Args: { _departamentos_ids?: string[]; _usuarios_ids?: string[] }
        Returns: {
          id: string
          nome: string
          tipo: string
        }[]
      }
      resolver_destinatarios_questionario: {
        Args: { _departamentos_ids?: string[]; _usuarios_ids?: string[] }
        Returns: {
          id: string
          nome: string
          tipo: string
        }[]
      }
      responder_felizometro: {
        Args: { _relato?: string; _sentimento: number }
        Returns: undefined
      }
      responder_felizometro_v2: {
        Args: { _relato?: string; _sentimento: number }
        Returns: undefined
      }
      responder_questionario: {
        Args: { _id: string; _respostas: Json }
        Returns: string
      }
      reverter_carga_ponto_mapeamento: {
        Args: { _carga_id: string }
        Returns: undefined
      }
      rotulo_remetente_aviso: {
        Args: { _autor_id: string; _perfil_id: string }
        Returns: string
      }
      salvar_edicao_insider: {
        Args: {
          _conteudo: Json
          _id: string
          _revisao: number
          _titulo: string
        }
        Returns: {
          atualizado_em: string
          aviso_id: string | null
          conteudo: NonNullable<Json>
          criado_em: string
          id: string
          mes_ano: string
          origem: string
          revisao: number
          titulo: string
        }
        SetofOptions: {
          from: "*"
          to: "insider_edicoes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      salvar_organograma: { Args: { _ajustes: Json }; Returns: undefined }
      tem_permissao: { Args: { _permissao: string }; Returns: boolean }
      tour_pendente: { Args: Record<PropertyKey, never>; Returns: boolean }
      usuario_tem_permissao: {
        Args: { _permissao: string; _user_id: string }
        Returns: boolean
      }
      validar_integridade_carga_ponto: {
        Args: { _carga_id: string }
        Returns: undefined
      }
      validar_perguntas_questionario: {
        Args: { _perguntas: Json }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "rh" | "funcionario"
      partner_category:
        | "saude-bem-estar"
        | "esportes"
        | "gastronomia"
        | "estetica"
        | "educacao"
        | "compras-servicos"
        | "lazer"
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
      app_role: ["admin", "rh", "funcionario"],
      partner_category: [
        "saude-bem-estar",
        "esportes",
        "gastronomia",
        "estetica",
        "educacao",
        "compras-servicos",
        "lazer",
      ],
    },
  },
} as const
