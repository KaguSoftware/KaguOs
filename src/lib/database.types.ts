// Generated from supabase/migrations. Don't edit: run `npm run db:types`.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "announcements": {
                  Row: {
                    "active": boolean,"body": string,"created_at": string,"created_by": string | null,"id": string,"tone": "info" | "primary" | "warning","updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"tone"?: "info" | "primary" | "warning","updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"tone"?: "info" | "primary" | "warning","updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"api_writes": {
                  Row: {
                    "created_at": string,"id": number,"key_id": string | null,"op": string,"row_key": Json | null,"target": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"key_id"?: string | null,"op": string,"row_key"?: Json | null,"target": string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"key_id"?: string | null,"op"?: string,"row_key"?: Json | null,"target"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "api_writes_key_id_fkey"
      columns: ["key_id"]
isOneToOne: false
      referencedRelation: "fin_api_keys"
      referencedColumns: ["id"]
    }
                  ]
                },"client_projects": {
                  Row: {
                    "created_at": string,"created_by": string | null,"project_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"project_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"project_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_projects_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_projects_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_projects_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "ad_account_owner": "client" | "kagu","brand_notes": string | null,"created_at": string,"created_by": string | null,"currency": "TRY" | "USD" | "EUR","engagement_kind": "retainer" | "project" | "ad_fee","id": string,"is_demo": boolean,"monthly_deliverables": number | null,"name": string,"status": "active" | "paused" | "ended","updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ad_account_owner"?: "client" | "kagu","brand_notes"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","engagement_kind"?: "retainer" | "project" | "ad_fee","id"?: string,"is_demo"?: boolean,"monthly_deliverables"?: number | null,"name": string,"status"?: "active" | "paused" | "ended","updated_at"?: string
                  }
                  Update: {
                    "ad_account_owner"?: "client" | "kagu","brand_notes"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","engagement_kind"?: "retainer" | "project" | "ad_fee","id"?: string,"is_demo"?: boolean,"monthly_deliverables"?: number | null,"name"?: string,"status"?: "active" | "paused" | "ended","updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clients_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comms_meetings": {
                  Row: {
                    "attendees": (string)[],"created_at": string,"created_by": string | null,"held_on": string,"id": string,"is_demo": boolean,"notes": string | null,"summary": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attendees"?: (string)[],"created_at"?: string,"created_by"?: string | null,"held_on": string,"id"?: string,"is_demo"?: boolean,"notes"?: string | null,"summary"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "attendees"?: (string)[],"created_at"?: string,"created_by"?: string | null,"held_on"?: string,"id"?: string,"is_demo"?: boolean,"notes"?: string | null,"summary"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comms_meetings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comms_notes": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"pinned": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"pinned"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"pinned"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comms_notes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contact_interactions": {
                  Row: {
                    "contact_id": string,"created_at": string,"created_by": string | null,"happened_on": string,"id": string,"is_demo": boolean,"kind": "call" | "email" | "meeting" | "message" | "note","summary": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id": string,"created_at"?: string,"created_by"?: string | null,"happened_on"?: string,"id"?: string,"is_demo"?: boolean,"kind"?: "call" | "email" | "meeting" | "message" | "note","summary": string
                  }
                  Update: {
                    "contact_id"?: string,"created_at"?: string,"created_by"?: string | null,"happened_on"?: string,"id"?: string,"is_demo"?: boolean,"kind"?: "call" | "email" | "meeting" | "message" | "note","summary"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_interactions_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contact_interactions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contact_links": {
                  Row: {
                    "contact_id": string,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"label": string,"note": string | null,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"label": string,"note"?: string | null,"url"?: string | null
                  }
                  Update: {
                    "contact_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"label"?: string,"note"?: string | null,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_links_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contact_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contacts": {
                  Row: {
                    "company": string | null,"created_at": string,"created_by": string | null,"email": string | null,"id": string,"is_demo": boolean,"kind": "lead" | "client","name": string,"notes": string | null,"owner_id": string | null,"phone": string | null,"status": "new" | "contacted" | "negotiating" | "won" | "lost" | "active" | "dormant","updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: "lead" | "client","name": string,"notes"?: string | null,"owner_id"?: string | null,"phone"?: string | null,"status"?: "new" | "contacted" | "negotiating" | "won" | "lost" | "active" | "dormant","updated_at"?: string
                  }
                  Update: {
                    "company"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: "lead" | "client","name"?: string,"notes"?: string | null,"owner_id"?: string | null,"phone"?: string | null,"status"?: "new" | "contacted" | "negotiating" | "won" | "lost" | "active" | "dormant","updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contacts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contacts_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"contracts": {
                  Row: {
                    "client": string,"client_id": string | null,"created_at": string,"created_by": string | null,"ends_on": string | null,"file_path": string | null,"id": string,"is_demo": boolean,"notes": string | null,"starts_on": string | null,"status": "draft" | "active" | "expired" | "terminated","title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client": string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"ends_on"?: string | null,"file_path"?: string | null,"id"?: string,"is_demo"?: boolean,"notes"?: string | null,"starts_on"?: string | null,"status"?: "draft" | "active" | "expired" | "terminated","title": string,"updated_at"?: string
                  }
                  Update: {
                    "client"?: string,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"ends_on"?: string | null,"file_path"?: string | null,"id"?: string,"is_demo"?: boolean,"notes"?: string | null,"starts_on"?: string | null,"status"?: "draft" | "active" | "expired" | "terminated","title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contracts_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contracts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"debug_focus": {
                  Row: {
                    "active": boolean,"body": string,"created_at": string,"created_by": string | null,"id": string,"parts": NonNullable<Json>,"project_ids": (string)[],"rank": number,"tone": "info" | "primary" | "warning","updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"parts"?: NonNullable<Json>,"project_ids"?: (string)[],"rank"?: number,"tone"?: "info" | "primary" | "warning","updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"parts"?: NonNullable<Json>,"project_ids"?: (string)[],"rank"?: number,"tone"?: "info" | "primary" | "warning","updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debug_focus_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"debug_task_images": {
                  Row: {
                    "created_at": string,"created_by": string | null,"file_path": string,"height": number | null,"id": string,"is_demo": boolean,"task_id": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"file_path": string,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"task_id": string,"width"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"file_path"?: string,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"task_id"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "debug_task_images_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debug_task_images_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "debug_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"debug_task_notes": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"task_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"task_id": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"task_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debug_task_notes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debug_task_notes_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "debug_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"debug_tasks": {
                  Row: {
                    "archived_at": string | null,"assignee_id": string | null,"created_at": string,"created_by": string | null,"description": string | null,"done_at": string | null,"due_on": string | null,"found_by": string | null,"id": string,"is_demo": boolean,"kind": "fix" | "feature" | "audit","priority": "low" | "medium" | "high" | "urgent","project_id": string | null,"state": "open" | "in_progress" | "done","suggested_for": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"assignee_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"done_at"?: string | null,"due_on"?: string | null,"found_by"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: "fix" | "feature" | "audit","priority"?: "low" | "medium" | "high" | "urgent","project_id"?: string | null,"state"?: "open" | "in_progress" | "done","suggested_for"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"assignee_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"done_at"?: string | null,"due_on"?: string | null,"found_by"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: "fix" | "feature" | "audit","priority"?: "low" | "medium" | "high" | "urgent","project_id"?: string | null,"state"?: "open" | "in_progress" | "done","suggested_for"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debug_tasks_assignee_id_fkey"
      columns: ["assignee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debug_tasks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debug_tasks_found_by_fkey"
      columns: ["found_by"]
isOneToOne: false
      referencedRelation: "debug_tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debug_tasks_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debug_tasks_suggested_for_fkey"
      columns: ["suggested_for"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_accounts": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"currency": string,"id": string,"kind": "bank" | "cash" | "provider" | "card" | "other","name": string,"notes": string | null,"opening_balance_minor": number,"opening_date": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"id"?: string,"kind"?: "bank" | "cash" | "provider" | "card" | "other","name": string,"notes"?: string | null,"opening_balance_minor"?: number,"opening_date"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"id"?: string,"kind"?: "bank" | "cash" | "provider" | "card" | "other","name"?: string,"notes"?: string | null,"opening_balance_minor"?: number,"opening_date"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_accounts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_accounts_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_api_keys": {
                  Row: {
                    "created_at": string,"id": string,"key_hash": string,"key_prefix": string,"last_used_at": string | null,"name": string,"revoked_at": string | null,"scopes": (string)[],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"key_hash": string,"key_prefix": string,"last_used_at"?: string | null,"name": string,"revoked_at"?: string | null,"scopes"?: (string)[],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"key_hash"?: string,"key_prefix"?: string,"last_used_at"?: string | null,"name"?: string,"revoked_at"?: string | null,"scopes"?: (string)[],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fin_audit_log": {
                  Row: {
                    "action": "insert" | "update" | "delete","actor": string | null,"at": string,"id": number,"new": Json | null,"old": Json | null,"row_id": string | null,"source": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": "insert" | "update" | "delete","actor"?: string | null,"at"?: string,"id"?: never,"new"?: Json | null,"old"?: Json | null,"row_id"?: string | null,"source"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: "insert" | "update" | "delete","actor"?: string | null,"at"?: string,"id"?: never,"new"?: Json | null,"old"?: Json | null,"row_id"?: string | null,"source"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fin_categories": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string | null,"expense_group": "company_fee" | "subscription" | "other" | null,"id": string,"kind": "income" | "expense" | "transfer" | "equity","name": string,"parent_id": string | null,"slug": string | null,"sort_order": number,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"expense_group"?: "company_fee" | "subscription" | "other" | null,"id"?: string,"kind": "income" | "expense" | "transfer" | "equity","name": string,"parent_id"?: string | null,"slug"?: string | null,"sort_order"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"expense_group"?: "company_fee" | "subscription" | "other" | null,"id"?: string,"kind"?: "income" | "expense" | "transfer" | "equity","name"?: string,"parent_id"?: string | null,"slug"?: string | null,"sort_order"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_categories_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_categories_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "fin_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_categories_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_counterparties": {
                  Row: {
                    "archived_at": string | null,"client_id": string | null,"created_at": string,"created_by": string | null,"default_currency": string | null,"email": string | null,"id": string,"name": string,"notes": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","tax_id": string | null,"type": "client" | "vendor" | "both","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_currency"?: string | null,"email"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","tax_id"?: string | null,"type"?: "client" | "vendor" | "both","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_currency"?: string | null,"email"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","tax_id"?: string | null,"type"?: "client" | "vendor" | "both","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_counterparties_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_counterparties_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_counterparties_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_deals": {
                  Row: {
                    "amount_minor": number | null,"counterparty_id": string | null,"created_at": string,"created_by": string | null,"currency": string | null,"expected_close_date": string | null,"fin_project_id": string | null,"id": string,"notes": string | null,"payment_schedule": NonNullable<Json>,"probability": number,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","stage": "lead" | "proposal" | "negotiation" | "won" | "lost","title": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor"?: number | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"expected_close_date"?: string | null,"fin_project_id"?: string | null,"id"?: string,"notes"?: string | null,"payment_schedule"?: NonNullable<Json>,"probability"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","stage"?: "lead" | "proposal" | "negotiation" | "won" | "lost","title": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"expected_close_date"?: string | null,"fin_project_id"?: string | null,"id"?: string,"notes"?: string | null,"payment_schedule"?: NonNullable<Json>,"probability"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","stage"?: "lead" | "proposal" | "negotiation" | "won" | "lost","title"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_deals_counterparty_id_fkey"
      columns: ["counterparty_id"]
isOneToOne: false
      referencedRelation: "fin_counterparties"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_deals_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_deals_fin_project_id_fkey"
      columns: ["fin_project_id"]
isOneToOne: false
      referencedRelation: "fin_projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_deals_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_fx_rates": {
                  Row: {
                    "currency": string,"fetched_at": string,"forex_buying": number | null,"forex_selling": number | null,"id": string,"rate_date": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "currency": string,"fetched_at"?: string,"forex_buying"?: number | null,"forex_selling"?: number | null,"id"?: string,"rate_date": string,"source"?: string
                  }
                  Update: {
                    "currency"?: string,"fetched_at"?: string,"forex_buying"?: number | null,"forex_selling"?: number | null,"id"?: string,"rate_date"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fin_invoice_payments": {
                  Row: {
                    "amount_minor": number,"created_at": string,"created_by": string | null,"id": string,"invoice_fx_rate": number | null,"invoice_id": string,"kur_farki_try_minor": number | null,"payment_fx_rate": number | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status": "active" | "void","transaction_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_fx_rate"?: number | null,"invoice_id": string,"kur_farki_try_minor"?: number | null,"payment_fx_rate"?: number | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "active" | "void","transaction_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"invoice_fx_rate"?: number | null,"invoice_id"?: string,"kur_farki_try_minor"?: number | null,"payment_fx_rate"?: number | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "active" | "void","transaction_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_invoice_payments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_invoice_payments_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "fin_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_invoice_payments_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "fin_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_invoice_payments_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_invoices": {
                  Row: {
                    "attachment_path": string | null,"counterparty_id": string | null,"created_at": string,"created_by": string | null,"currency": string,"due_date": string | null,"fin_project_id": string | null,"fx_rate": number | null,"fx_rate_date": string | null,"fx_source": "identity" | "tcmb" | "tcmb_stale" | "manual" | "legacy_manual" | "missing" | null,"gross_minor": number,"gross_try_minor": number | null,"id": string,"internal_number": string,"issue_date": string,"kdv_bp": number,"kdv_minor": number,"net_minor": number,"notes": string | null,"official_number": string | null,"reverses_id": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status": "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attachment_path"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency": string,"due_date"?: string | null,"fin_project_id"?: string | null,"fx_rate"?: number | null,"fx_rate_date"?: string | null,"fx_source"?: "identity" | "tcmb" | "tcmb_stale" | "manual" | "legacy_manual" | "missing" | null,"gross_minor": number,"gross_try_minor"?: number | null,"id"?: string,"internal_number": string,"issue_date": string,"kdv_bp"?: number,"kdv_minor"?: number,"net_minor": number,"notes"?: string | null,"official_number"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "attachment_path"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"due_date"?: string | null,"fin_project_id"?: string | null,"fx_rate"?: number | null,"fx_rate_date"?: string | null,"fx_source"?: "identity" | "tcmb" | "tcmb_stale" | "manual" | "legacy_manual" | "missing" | null,"gross_minor"?: number,"gross_try_minor"?: number | null,"id"?: string,"internal_number"?: string,"issue_date"?: string,"kdv_bp"?: number,"kdv_minor"?: number,"net_minor"?: number,"notes"?: string | null,"official_number"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "draft" | "sent" | "partially_paid" | "paid" | "overdue" | "void","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_invoices_counterparty_id_fkey"
      columns: ["counterparty_id"]
isOneToOne: false
      referencedRelation: "fin_counterparties"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_invoices_fin_project_id_fkey"
      columns: ["fin_project_id"]
isOneToOne: false
      referencedRelation: "fin_projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_invoices_reverses_id_fkey"
      columns: ["reverses_id"]
isOneToOne: false
      referencedRelation: "fin_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_invoices_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_members": {
                  Row: {
                    "created_at": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"fin_milestones": {
                  Row: {
                    "amount_minor": number | null,"created_at": string,"created_by": string | null,"currency": string | null,"due_date": string | null,"fin_project_id": string,"id": string,"invoice_id": string | null,"name": string,"sort_order": number,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status": "planned" | "invoiced" | "paid","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor"?: number | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"due_date"?: string | null,"fin_project_id": string,"id"?: string,"invoice_id"?: string | null,"name": string,"sort_order"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "planned" | "invoiced" | "paid","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"due_date"?: string | null,"fin_project_id"?: string,"id"?: string,"invoice_id"?: string | null,"name"?: string,"sort_order"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "planned" | "invoiced" | "paid","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_milestones_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_milestones_fin_project_id_fkey"
      columns: ["fin_project_id"]
isOneToOne: false
      referencedRelation: "fin_projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_milestones_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "fin_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_milestones_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_partner_ledger": {
                  Row: {
                    "amount_minor": number,"created_at": string,"created_by": string | null,"entry_date": string,"fin_project_id": string | null,"id": string,"kind": "capital_in" | "draw" | "profit_allocation" | "adjustment" | "project_payout","note": string | null,"partner_id": string,"period_end": string | null,"period_start": string | null,"reverses_id": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status": "posted" | "void","transaction_id": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"created_by"?: string | null,"entry_date": string,"fin_project_id"?: string | null,"id"?: string,"kind": "capital_in" | "draw" | "profit_allocation" | "adjustment" | "project_payout","note"?: string | null,"partner_id": string,"period_end"?: string | null,"period_start"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "posted" | "void","transaction_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"created_by"?: string | null,"entry_date"?: string,"fin_project_id"?: string | null,"id"?: string,"kind"?: "capital_in" | "draw" | "profit_allocation" | "adjustment" | "project_payout","note"?: string | null,"partner_id"?: string,"period_end"?: string | null,"period_start"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "posted" | "void","transaction_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_partner_ledger_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_partner_ledger_fin_project_id_fkey"
      columns: ["fin_project_id"]
isOneToOne: false
      referencedRelation: "fin_projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_partner_ledger_partner_id_fkey"
      columns: ["partner_id"]
isOneToOne: false
      referencedRelation: "fin_partners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_partner_ledger_reverses_id_fkey"
      columns: ["reverses_id"]
isOneToOne: true
      referencedRelation: "fin_partner_ledger"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_partner_ledger_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "fin_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_partner_ledger_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_partners": {
                  Row: {
                    "active": boolean,"created_at": string,"created_by": string | null,"id": string,"name": string,"notes": string | null,"profile_id": string | null,"profit_share_bp": number,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"profile_id"?: string | null,"profit_share_bp"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"profile_id"?: string | null,"profit_share_bp"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_partners_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_partners_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_partners_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_project_shares": {
                  Row: {
                    "active": boolean,"created_at": string,"created_by": string | null,"fin_project_id": string,"id": string,"notes": string | null,"partner_id": string,"share_bp": number,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"fin_project_id": string,"id"?: string,"notes"?: string | null,"partner_id": string,"share_bp": number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"created_by"?: string | null,"fin_project_id"?: string,"id"?: string,"notes"?: string | null,"partner_id"?: string,"share_bp"?: number,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_project_shares_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_project_shares_fin_project_id_fkey"
      columns: ["fin_project_id"]
isOneToOne: false
      referencedRelation: "fin_projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_project_shares_partner_id_fkey"
      columns: ["partner_id"]
isOneToOne: false
      referencedRelation: "fin_partners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_project_shares_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_projects": {
                  Row: {
                    "archived_at": string | null,"billing_model": "fixed" | "milestone" | "retainer" | "hourly","contract_value_minor": number | null,"counterparty_id": string | null,"created_at": string,"created_by": string | null,"currency": string | null,"end_date": string | null,"hours": number | null,"id": string,"name": string,"notes": string | null,"payout_basis": "revenue" | "profit","project_id": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","start_date": string | null,"status": "active" | "paused" | "done" | "cancelled","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"billing_model"?: "fixed" | "milestone" | "retainer" | "hourly","contract_value_minor"?: number | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"end_date"?: string | null,"hours"?: number | null,"id"?: string,"name": string,"notes"?: string | null,"payout_basis"?: "revenue" | "profit","project_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","start_date"?: string | null,"status"?: "active" | "paused" | "done" | "cancelled","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"billing_model"?: "fixed" | "milestone" | "retainer" | "hourly","contract_value_minor"?: number | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"end_date"?: string | null,"hours"?: number | null,"id"?: string,"name"?: string,"notes"?: string | null,"payout_basis"?: "revenue" | "profit","project_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","start_date"?: string | null,"status"?: "active" | "paused" | "done" | "cancelled","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_projects_counterparty_id_fkey"
      columns: ["counterparty_id"]
isOneToOne: false
      referencedRelation: "fin_counterparties"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_projects_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_projects_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_projects_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_recurring_rules": {
                  Row: {
                    "account_id": string | null,"active": boolean,"amount_minor": number,"anchor_day": number | null,"auto_post": boolean,"category_id": string | null,"counterparty_id": string | null,"created_at": string,"created_by": string | null,"currency": string,"description": string,"direction": "in" | "out","end_date": string | null,"fin_project_id": string | null,"id": string,"interval": "monthly" | "yearly" | "custom","interval_months": number,"kdv_bp": number | null,"legacy_recurring_item_id": string | null,"needs_verification": boolean,"next_date": string,"notes": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"active"?: boolean,"amount_minor": number,"anchor_day"?: number | null,"auto_post"?: boolean,"category_id"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency": string,"description": string,"direction": "in" | "out","end_date"?: string | null,"fin_project_id"?: string | null,"id"?: string,"interval"?: "monthly" | "yearly" | "custom","interval_months"?: number,"kdv_bp"?: number | null,"legacy_recurring_item_id"?: string | null,"needs_verification"?: boolean,"next_date": string,"notes"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "account_id"?: string | null,"active"?: boolean,"amount_minor"?: number,"anchor_day"?: number | null,"auto_post"?: boolean,"category_id"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string,"direction"?: "in" | "out","end_date"?: string | null,"fin_project_id"?: string | null,"id"?: string,"interval"?: "monthly" | "yearly" | "custom","interval_months"?: number,"kdv_bp"?: number | null,"legacy_recurring_item_id"?: string | null,"needs_verification"?: boolean,"next_date"?: string,"notes"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_recurring_rules_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "fin_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_recurring_rules_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "fin_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_recurring_rules_counterparty_id_fkey"
      columns: ["counterparty_id"]
isOneToOne: false
      referencedRelation: "fin_counterparties"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_recurring_rules_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_recurring_rules_fin_project_id_fkey"
      columns: ["fin_project_id"]
isOneToOne: false
      referencedRelation: "fin_projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_recurring_rules_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_review_flags": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"kind": "reclassify_partner_ledger" | "possible_double_count" | "other","note": string,"record_id": string,"record_table": "fin_transactions" | "fin_recurring_rules" | "fin_invoices","resolution_note": string | null,"resolved_at": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": "reclassify_partner_ledger" | "possible_double_count" | "other","note": string,"record_id": string,"record_table": "fin_transactions" | "fin_recurring_rules" | "fin_invoices","resolution_note"?: string | null,"resolved_at"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: "reclassify_partner_ledger" | "possible_double_count" | "other","note"?: string,"record_id"?: string,"record_table"?: "fin_transactions" | "fin_recurring_rules" | "fin_invoices","resolution_note"?: string | null,"resolved_at"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_review_flags_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_review_flags_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_settings": {
                  Row: {
                    "base_currency": string,"created_at": string,"created_by": string | null,"default_kdv_bp": number,"enabled_currencies": (string)[],"fiscal_year_start_month": number,"id": string,"kdv_declared_through": string | null,"reminders": NonNullable<Json>,"singleton": boolean,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","tax_reserve_bp": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string,"created_at"?: string,"created_by"?: string | null,"default_kdv_bp"?: number,"enabled_currencies"?: (string)[],"fiscal_year_start_month"?: number,"id"?: string,"kdv_declared_through"?: string | null,"reminders"?: NonNullable<Json>,"singleton"?: boolean,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","tax_reserve_bp"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "base_currency"?: string,"created_at"?: string,"created_by"?: string | null,"default_kdv_bp"?: number,"enabled_currencies"?: (string)[],"fiscal_year_start_month"?: number,"id"?: string,"kdv_declared_through"?: string | null,"reminders"?: NonNullable<Json>,"singleton"?: boolean,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","tax_reserve_bp"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_settings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_settings_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_tax_reserve_ledger": {
                  Row: {
                    "amount_minor": number,"created_at": string,"created_by": string | null,"entry_date": string,"id": string,"kind": "auto_income" | "auto_reversal" | "release" | "manual","note": string | null,"reverses_id": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status": "posted" | "void","transaction_id": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"created_by"?: string | null,"entry_date": string,"id"?: string,"kind": "auto_income" | "auto_reversal" | "release" | "manual","note"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "posted" | "void","transaction_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"created_by"?: string | null,"entry_date"?: string,"id"?: string,"kind"?: "auto_income" | "auto_reversal" | "release" | "manual","note"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "posted" | "void","transaction_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_tax_reserve_ledger_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_tax_reserve_ledger_reverses_id_fkey"
      columns: ["reverses_id"]
isOneToOne: true
      referencedRelation: "fin_tax_reserve_ledger"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_tax_reserve_ledger_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "fin_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_tax_reserve_ledger_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fin_transactions": {
                  Row: {
                    "account_id": string | null,"amount_minor": number,"amount_try_minor": number | null,"attachment_path": string | null,"category_id": string | null,"counter_account_id": string | null,"counterparty_id": string | null,"created_at": string,"created_by": string | null,"currency": string,"description": string | null,"direction": "in" | "out" | "transfer","fin_project_id": string | null,"fx_override_reason": string | null,"fx_rate": number | null,"fx_rate_date": string | null,"fx_source": "identity" | "tcmb" | "tcmb_stale" | "manual" | "legacy_manual" | "missing" | null,"id": string,"import_hash": string | null,"invoice_number": string | null,"kdv_bp": number | null,"kdv_minor": number | null,"legacy_transaction_id": string | null,"net_minor": number | null,"notes": string | null,"occurred_on": string,"payment_method": string | null,"receipt_number": string | null,"recurring_due_on": string | null,"recurring_rule_id": string | null,"reverses_id": string | null,"source": "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status": "pending" | "posted" | "void","updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"amount_minor": number,"amount_try_minor"?: number | null,"attachment_path"?: string | null,"category_id"?: string | null,"counter_account_id"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency": string,"description"?: string | null,"direction": "in" | "out" | "transfer","fin_project_id"?: string | null,"fx_override_reason"?: string | null,"fx_rate"?: number | null,"fx_rate_date"?: string | null,"fx_source"?: "identity" | "tcmb" | "tcmb_stale" | "manual" | "legacy_manual" | "missing" | null,"id"?: string,"import_hash"?: string | null,"invoice_number"?: string | null,"kdv_bp"?: number | null,"kdv_minor"?: number | null,"legacy_transaction_id"?: string | null,"net_minor"?: number | null,"notes"?: string | null,"occurred_on": string,"payment_method"?: string | null,"receipt_number"?: string | null,"recurring_due_on"?: string | null,"recurring_rule_id"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "pending" | "posted" | "void","updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "account_id"?: string | null,"amount_minor"?: number,"amount_try_minor"?: number | null,"attachment_path"?: string | null,"category_id"?: string | null,"counter_account_id"?: string | null,"counterparty_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string | null,"direction"?: "in" | "out" | "transfer","fin_project_id"?: string | null,"fx_override_reason"?: string | null,"fx_rate"?: number | null,"fx_rate_date"?: string | null,"fx_source"?: "identity" | "tcmb" | "tcmb_stale" | "manual" | "legacy_manual" | "missing" | null,"id"?: string,"import_hash"?: string | null,"invoice_number"?: string | null,"kdv_bp"?: number | null,"kdv_minor"?: number | null,"legacy_transaction_id"?: string | null,"net_minor"?: number | null,"notes"?: string | null,"occurred_on"?: string,"payment_method"?: string | null,"receipt_number"?: string | null,"recurring_due_on"?: string | null,"recurring_rule_id"?: string | null,"reverses_id"?: string | null,"source"?: "ui" | "mcp" | "import" | "recurring" | "migration" | "system","status"?: "pending" | "posted" | "void","updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fin_transactions_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "fin_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "fin_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_counter_account_id_fkey"
      columns: ["counter_account_id"]
isOneToOne: false
      referencedRelation: "fin_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_counterparty_id_fkey"
      columns: ["counterparty_id"]
isOneToOne: false
      referencedRelation: "fin_counterparties"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_fin_project_id_fkey"
      columns: ["fin_project_id"]
isOneToOne: false
      referencedRelation: "fin_projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_recurring_rule_id_fkey"
      columns: ["recurring_rule_id"]
isOneToOne: false
      referencedRelation: "fin_recurring_rules"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_reverses_id_fkey"
      columns: ["reverses_id"]
isOneToOne: true
      referencedRelation: "fin_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fin_transactions_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"fx_rates": {
                  Row: {
                    "currency": "USD" | "EUR","rate_to_try": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "currency": "USD" | "EUR","rate_to_try": number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "currency"?: "USD" | "EUR","rate_to_try"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fx_rates_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"idea_comments": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"id": string,"idea_id": string,"is_demo": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"idea_id": string,"is_demo"?: boolean
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"idea_id"?: string,"is_demo"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "idea_comments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "idea_comments_idea_id_fkey"
      columns: ["idea_id"]
isOneToOne: false
      referencedRelation: "ideas"
      referencedColumns: ["id"]
    }
                  ]
                },"idea_votes": {
                  Row: {
                    "created_at": string,"idea_id": string,"is_demo": boolean,"user_id": string,"value": -1 | 1
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"idea_id": string,"is_demo"?: boolean,"user_id": string,"value"?: -1 | 1
                  }
                  Update: {
                    "created_at"?: string,"idea_id"?: string,"is_demo"?: boolean,"user_id"?: string,"value"?: -1 | 1
                  }
                  Relationships: [
                    {
      foreignKeyName: "idea_votes_idea_id_fkey"
      columns: ["idea_id"]
isOneToOne: false
      referencedRelation: "ideas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "idea_votes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ideas": {
                  Row: {
                    "body": string | null,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"project_id": string | null,"promoted_project_id": string | null,"required_count": number | null,"sector": string | null,"stage": "open" | "discussing" | "accepted" | "promoted" | "rejected","status": "open" | "promoted" | "archived" | "rejected","title": string,"type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"project_id"?: string | null,"promoted_project_id"?: string | null,"required_count"?: number | null,"sector"?: string | null,"stage"?: "open" | "discussing" | "accepted" | "promoted" | "rejected","status"?: "open" | "promoted" | "archived" | "rejected","title": string,"type"?: string | null
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"project_id"?: string | null,"promoted_project_id"?: string | null,"required_count"?: number | null,"sector"?: string | null,"stage"?: "open" | "discussing" | "accepted" | "promoted" | "rejected","status"?: "open" | "promoted" | "archived" | "rejected","title"?: string,"type"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ideas_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ideas_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ideas_promoted_project_id_fkey"
      columns: ["promoted_project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"marketing_campaigns": {
                  Row: {
                    "budget": number | null,"channel": "instagram" | "linkedin" | "x" | "tiktok" | "youtube" | "google-ads" | "meta-ads" | "email" | "seo" | "website" | "other","client_id": string | null,"created_at": string,"created_by": string | null,"currency": "TRY" | "USD" | "EUR","ends_on": string | null,"goal_metric": "reach" | "leads" | "sales" | "followers" | null,"goal_target": number | null,"id": string,"is_demo": boolean,"name": string,"notes": string | null,"platform": "meta" | "tiktok" | "google" | "other" | null,"retro_avoid": string | null,"retro_worked": string | null,"spend_actual": number,"starts_on": string | null,"status": "idea" | "planned" | "running" | "done","updated_at": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "budget"?: number | null,"channel"?: "instagram" | "linkedin" | "x" | "tiktok" | "youtube" | "google-ads" | "meta-ads" | "email" | "seo" | "website" | "other","client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","ends_on"?: string | null,"goal_metric"?: "reach" | "leads" | "sales" | "followers" | null,"goal_target"?: number | null,"id"?: string,"is_demo"?: boolean,"name": string,"notes"?: string | null,"platform"?: "meta" | "tiktok" | "google" | "other" | null,"retro_avoid"?: string | null,"retro_worked"?: string | null,"spend_actual"?: number,"starts_on"?: string | null,"status"?: "idea" | "planned" | "running" | "done","updated_at"?: string,"url"?: string | null
                  }
                  Update: {
                    "budget"?: number | null,"channel"?: "instagram" | "linkedin" | "x" | "tiktok" | "youtube" | "google-ads" | "meta-ads" | "email" | "seo" | "website" | "other","client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","ends_on"?: string | null,"goal_metric"?: "reach" | "leads" | "sales" | "followers" | null,"goal_target"?: number | null,"id"?: string,"is_demo"?: boolean,"name"?: string,"notes"?: string | null,"platform"?: "meta" | "tiktok" | "google" | "other" | null,"retro_avoid"?: string | null,"retro_worked"?: string | null,"spend_actual"?: number,"starts_on"?: string | null,"status"?: "idea" | "planned" | "running" | "done","updated_at"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "marketing_campaigns_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "marketing_campaigns_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"marketing_links": {
                  Row: {
                    "client_id": string | null,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"note": string | null,"sort": number,"title": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"note"?: string | null,"sort"?: number,"title": string,"url": string
                  }
                  Update: {
                    "client_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"note"?: string | null,"sort"?: number,"title"?: string,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "marketing_links_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "marketing_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"marketing_posts": {
                  Row: {
                    "campaign_id": string | null,"channel": string,"client_id": string,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"notes": string | null,"owner_id": string | null,"publish_on": string | null,"status": "idea" | "making" | "scheduled" | "posted","title": string,"updated_at": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign_id"?: string | null,"channel"?: string,"client_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"notes"?: string | null,"owner_id"?: string | null,"publish_on"?: string | null,"status"?: "idea" | "making" | "scheduled" | "posted","title"?: string,"updated_at"?: string,"url"?: string | null
                  }
                  Update: {
                    "campaign_id"?: string | null,"channel"?: string,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"notes"?: string | null,"owner_id"?: string | null,"publish_on"?: string | null,"status"?: "idea" | "making" | "scheduled" | "posted","title"?: string,"updated_at"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "marketing_posts_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "marketing_campaigns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "marketing_posts_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "marketing_posts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "marketing_posts_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_images": {
                  Row: {
                    "created_at": string,"file_path": string,"height": number | null,"id": string,"message_id": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_path": string,"height"?: number | null,"id"?: string,"message_id": string,"width"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"file_path"?: string,"height"?: number | null,"id"?: string,"message_id"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_images_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    }
                  ]
                },"message_mentions": {
                  Row: {
                    "created_at": string,"message_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"message_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"message_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_mentions_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_mentions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_reads": {
                  Row: {
                    "read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "read_at"?: string,"user_id": string
                  }
                  Update: {
                    "read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"message_reports": {
                  Row: {
                    "created_at": string,"id": string,"message_id": string,"reason": string | null,"reporter_id": string,"resolution": "dismissed" | "removed" | null,"resolved_at": string | null,"resolved_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"message_id": string,"reason"?: string | null,"reporter_id": string,"resolution"?: "dismissed" | "removed" | null,"resolved_at"?: string | null,"resolved_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"message_id"?: string,"reason"?: string | null,"reporter_id"?: string,"resolution"?: "dismissed" | "removed" | null,"resolved_at"?: string | null,"resolved_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_reports_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_reports_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"read_at": string | null,"recipient_id": string | null,"reply_to_id": string | null,"sender_id": string,"task_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"read_at"?: string | null,"recipient_id"?: string | null,"reply_to_id"?: string | null,"sender_id": string,"task_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"read_at"?: string | null,"recipient_id"?: string | null,"reply_to_id"?: string | null,"sender_id"?: string,"task_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_reply_to_id_fkey"
      columns: ["reply_to_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "debug_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"href": string | null,"id": string,"kind": "client_intake" | "creative_assigned" | "creative_review" | "creative_status" | "debug_note" | "debug_suggested" | "debug_task_new" | "idea_comment" | "idea_new" | "idea_promoted" | "learn_answer" | "learn_proof" | "learn_question" | "learn_review" | "message" | "reminder_shared" | "status_change" | "system_alert" | "team_date" | "team_given" | "team_vote" | "test_retest" | "weekly_digest","read_at": string | null,"recipient_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"href"?: string | null,"id"?: string,"kind": "client_intake" | "creative_assigned" | "creative_review" | "creative_status" | "debug_note" | "debug_suggested" | "debug_task_new" | "idea_comment" | "idea_new" | "idea_promoted" | "learn_answer" | "learn_proof" | "learn_question" | "learn_review" | "message" | "reminder_shared" | "status_change" | "system_alert" | "team_date" | "team_given" | "team_vote" | "test_retest" | "weekly_digest","read_at"?: string | null,"recipient_id": string,"title": string
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"href"?: string | null,"id"?: string,"kind"?: "client_intake" | "creative_assigned" | "creative_review" | "creative_status" | "debug_note" | "debug_suggested" | "debug_task_new" | "idea_comment" | "idea_new" | "idea_promoted" | "learn_answer" | "learn_proof" | "learn_question" | "learn_review" | "message" | "reminder_shared" | "status_change" | "system_alert" | "team_date" | "team_given" | "team_vote" | "test_retest" | "weekly_digest","read_at"?: string | null,"recipient_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"pinboard_notes": {
                  Row: {
                    "audience": "everyone" | "admins" | "learn_only" | "work" | "people","audience_ids": (string)[],"body": string,"color": string,"created_at": string,"created_by": string | null,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience"?: "everyone" | "admins" | "learn_only" | "work" | "people","audience_ids"?: (string)[],"body": string,"color"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "audience"?: "everyone" | "admins" | "learn_only" | "work" | "people","audience_ids"?: (string)[],"body"?: string,"color"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pinboard_notes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "available_to_call": boolean,"color": string | null,"created_at": string,"email": string,"full_name": string | null,"id": string,"is_admin": boolean,"kind": "member" | "client","last_seen_at": string | null,"showcase_mode": boolean,"status_emoji": string | null,"status_kind": "none" | "working" | "focus" | "meeting" | "break" | "eating" | "away" | "chilling" | "sleeping" | "off" | "custom","status_text": string | null,"status_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "available_to_call"?: boolean,"color"?: string | null,"created_at"?: string,"email": string,"full_name"?: string | null,"id": string,"is_admin"?: boolean,"kind"?: "member" | "client","last_seen_at"?: string | null,"showcase_mode"?: boolean,"status_emoji"?: string | null,"status_kind"?: "none" | "working" | "focus" | "meeting" | "break" | "eating" | "away" | "chilling" | "sleeping" | "off" | "custom","status_text"?: string | null,"status_until"?: string | null
                  }
                  Update: {
                    "available_to_call"?: boolean,"color"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string | null,"id"?: string,"is_admin"?: boolean,"kind"?: "member" | "client","last_seen_at"?: string | null,"showcase_mode"?: boolean,"status_emoji"?: string | null,"status_kind"?: "none" | "working" | "focus" | "meeting" | "break" | "eating" | "away" | "chilling" | "sleeping" | "off" | "custom","status_text"?: string | null,"status_until"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"project_intake": {
                  Row: {
                    "created_at": string,"project_id": string,"submitted_at": string | null,"submitted_by": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"project_id": string,"submitted_at"?: string | null,"submitted_by"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"project_id"?: string,"submitted_at"?: string | null,"submitted_by"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_intake_project_id_fkey"
      columns: ["project_id"]
isOneToOne: true
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_intake_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"project_intake_answers": {
                  Row: {
                    "key": string,"project_id": string,"updated_at": string,"updated_by": string | null,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"project_id": string,"updated_at"?: string,"updated_by"?: string | null,"value"?: string
                  }
                  Update: {
                    "key"?: string,"project_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_intake_answers_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_intake_answers_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"project_intake_rows": {
                  Row: {
                    "created_at": string,"created_by": string | null,"data": NonNullable<Json>,"id": string,"project_id": string,"sort": number,"table_key": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"data"?: NonNullable<Json>,"id"?: string,"project_id": string,"sort"?: number,"table_key": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"data"?: NonNullable<Json>,"id"?: string,"project_id"?: string,"sort"?: number,"table_key"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_intake_rows_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_intake_rows_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_invoices": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string | null,"currency": "TRY" | "USD" | "EUR" | "IQD","due_on": string | null,"id": string,"issued_on": string,"note": string | null,"number": string,"paid_on": string | null,"project_id": string,"status": "draft" | "sent" | "paid" | "void","title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR" | "IQD","due_on"?: string | null,"id"?: string,"issued_on"?: string,"note"?: string | null,"number": string,"paid_on"?: string | null,"project_id": string,"status"?: "draft" | "sent" | "paid" | "void","title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR" | "IQD","due_on"?: string | null,"id"?: string,"issued_on"?: string,"note"?: string | null,"number"?: string,"paid_on"?: string | null,"project_id"?: string,"status"?: "draft" | "sent" | "paid" | "void","title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_invoices_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_links": {
                  Row: {
                    "created_at": string,"created_by": string | null,"detail": string | null,"id": string,"kind": "preview" | "install" | "design" | "document" | "other","label": string,"milestone_id": string | null,"project_id": string,"sort": number,"updated_at": string,"url": string,"visible_to_client": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"detail"?: string | null,"id"?: string,"kind"?: "preview" | "install" | "design" | "document" | "other","label": string,"milestone_id"?: string | null,"project_id": string,"sort"?: number,"updated_at"?: string,"url": string,"visible_to_client"?: boolean
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"detail"?: string | null,"id"?: string,"kind"?: "preview" | "install" | "design" | "document" | "other","label"?: string,"milestone_id"?: string | null,"project_id"?: string,"sort"?: number,"updated_at"?: string,"url"?: string,"visible_to_client"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_links_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_links_milestone_id_fkey"
      columns: ["milestone_id"]
isOneToOne: false
      referencedRelation: "project_milestones"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_links_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_milestones": {
                  Row: {
                    "completion": number,"created_at": string,"created_by": string | null,"depth": number | null,"detail": string | null,"done_on": string | null,"id": string,"parent_id": string | null,"project_id": string,"sort": number,"status": "planned" | "in_progress" | "done" | "blocked","target_on": string | null,"title": string,"updated_at": string,"visible_to_client": boolean,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "completion"?: number,"created_at"?: string,"created_by"?: string | null,"depth"?: never,"detail"?: string | null,"done_on"?: string | null,"id"?: string,"parent_id"?: string | null,"project_id": string,"sort"?: number,"status"?: "planned" | "in_progress" | "done" | "blocked","target_on"?: string | null,"title": string,"updated_at"?: string,"visible_to_client"?: boolean,"weight"?: number
                  }
                  Update: {
                    "completion"?: number,"created_at"?: string,"created_by"?: string | null,"depth"?: never,"detail"?: string | null,"done_on"?: string | null,"id"?: string,"parent_id"?: string | null,"project_id"?: string,"sort"?: number,"status"?: "planned" | "in_progress" | "done" | "blocked","target_on"?: string | null,"title"?: string,"updated_at"?: string,"visible_to_client"?: boolean,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_milestones_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_milestones_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "project_milestones"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_milestones_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_payment_installments": {
                  Row: {
                    "amount": number,"created_at": string,"due_on": string,"fin_transaction_id": string | null,"id": string,"invoice_id": string | null,"label": string | null,"note": string | null,"paid_on": string | null,"plan_id": string,"project_id": string,"seq": number,"status": "scheduled" | "invoiced" | "paid" | "waived","updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"due_on": string,"fin_transaction_id"?: string | null,"id"?: string,"invoice_id"?: string | null,"label"?: string | null,"note"?: string | null,"paid_on"?: string | null,"plan_id": string,"project_id": string,"seq"?: number,"status"?: "scheduled" | "invoiced" | "paid" | "waived","updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"due_on"?: string,"fin_transaction_id"?: string | null,"id"?: string,"invoice_id"?: string | null,"label"?: string | null,"note"?: string | null,"paid_on"?: string | null,"plan_id"?: string,"project_id"?: string,"seq"?: number,"status"?: "scheduled" | "invoiced" | "paid" | "waived","updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_payment_installments_fin_transaction_id_fkey"
      columns: ["fin_transaction_id"]
isOneToOne: false
      referencedRelation: "fin_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_payment_installments_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "project_invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_payment_installments_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "project_payment_plans"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_payment_installments_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_payment_plans": {
                  Row: {
                    "amount_each": number | null,"cadence": "weekly" | "monthly" | "quarterly" | "yearly","created_at": string,"created_by": string | null,"currency": "TRY" | "USD" | "EUR" | "IQD","ends_on": string | null,"id": string,"kind": "installments" | "recurring" | "custom","note": string | null,"project_id": string,"starts_on": string,"status": "draft" | "active" | "completed" | "cancelled","title": string,"updated_at": string,"visible_to_client": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_each"?: number | null,"cadence"?: "weekly" | "monthly" | "quarterly" | "yearly","created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR" | "IQD","ends_on"?: string | null,"id"?: string,"kind"?: "installments" | "recurring" | "custom","note"?: string | null,"project_id": string,"starts_on"?: string,"status"?: "draft" | "active" | "completed" | "cancelled","title": string,"updated_at"?: string,"visible_to_client"?: boolean
                  }
                  Update: {
                    "amount_each"?: number | null,"cadence"?: "weekly" | "monthly" | "quarterly" | "yearly","created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR" | "IQD","ends_on"?: string | null,"id"?: string,"kind"?: "installments" | "recurring" | "custom","note"?: string | null,"project_id"?: string,"starts_on"?: string,"status"?: "draft" | "active" | "completed" | "cancelled","title"?: string,"updated_at"?: string,"visible_to_client"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_payment_plans_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_payment_plans_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_secrets": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"label": string,"note": string | null,"project_id": string,"secret": string | null,"updated_at": string,"url": string | null,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"label": string,"note"?: string | null,"project_id": string,"secret"?: string | null,"updated_at"?: string,"url"?: string | null,"username"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"label"?: string,"note"?: string | null,"project_id"?: string,"secret"?: string | null,"updated_at"?: string,"url"?: string | null,"username"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_secrets_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_secrets_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_test_account_categories": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"name": string,"password": string | null,"project_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"name": string,"password"?: string | null,"project_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"name"?: string,"password"?: string | null,"project_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_test_account_categories_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_test_account_categories_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_test_account_images": {
                  Row: {
                    "created_at": string,"created_by": string | null,"file_path": string,"height": number | null,"id": string,"is_demo": boolean,"project_id": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"file_path": string,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"project_id": string,"width"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"file_path"?: string,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"project_id"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_test_account_images_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_test_account_images_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"project_test_accounts": {
                  Row: {
                    "category": string | null,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"label": string | null,"note": string | null,"password": string | null,"project_id": string,"updated_at": string,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"label"?: string | null,"note"?: string | null,"password"?: string | null,"project_id": string,"updated_at"?: string,"username"?: string | null
                  }
                  Update: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"label"?: string | null,"note"?: string | null,"password"?: string | null,"project_id"?: string,"updated_at"?: string,"username"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_test_accounts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "project_test_accounts_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "client": string | null,"created_at": string,"created_by": string | null,"debug_position": number | null,"due_on": string | null,"id": string,"intake_pack": string | null,"is_demo": boolean,"name": string,"notes": string | null,"prod_url": string | null,"repo_url": string | null,"sector": string | null,"status": "planning" | "active" | "paused" | "done","type": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client"?: string | null,"created_at"?: string,"created_by"?: string | null,"debug_position"?: number | null,"due_on"?: string | null,"id"?: string,"intake_pack"?: string | null,"is_demo"?: boolean,"name": string,"notes"?: string | null,"prod_url"?: string | null,"repo_url"?: string | null,"sector"?: string | null,"status"?: "planning" | "active" | "paused" | "done","type"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "client"?: string | null,"created_at"?: string,"created_by"?: string | null,"debug_position"?: number | null,"due_on"?: string | null,"id"?: string,"intake_pack"?: string | null,"is_demo"?: boolean,"name"?: string,"notes"?: string | null,"prod_url"?: string | null,"repo_url"?: string | null,"sector"?: string | null,"status"?: "planning" | "active" | "paused" | "done","type"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"push_tokens": {
                  Row: {
                    "created_at": string,"last_seen": string,"platform": "ios" | "android","token": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"last_seen"?: string,"platform": "ios" | "android","token": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"last_seen"?: string,"platform"?: "ios" | "android","token"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_tokens_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"recurring_items": {
                  Row: {
                    "amount": number,"billing_day": number | null,"cadence": "monthly" | "yearly","canceled_on": string | null,"counterparty": string | null,"created_at": string,"created_by": string | null,"currency": "TRY" | "USD" | "EUR","id": string,"is_demo": boolean,"name": string,"notes": string | null,"started_on": string,"type": "income" | "expense"
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"billing_day"?: number | null,"cadence"?: "monthly" | "yearly","canceled_on"?: string | null,"counterparty"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","id"?: string,"is_demo"?: boolean,"name": string,"notes"?: string | null,"started_on": string,"type": "income" | "expense"
                  }
                  Update: {
                    "amount"?: number,"billing_day"?: number | null,"cadence"?: "monthly" | "yearly","canceled_on"?: string | null,"counterparty"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","id"?: string,"is_demo"?: boolean,"name"?: string,"notes"?: string | null,"started_on"?: string,"type"?: "income" | "expense"
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_items_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reminders": {
                  Row: {
                    "created_at": string,"created_by": string | null,"done": boolean,"due_on": string | null,"id": string,"owner_id": string | null,"scope": "personal" | "team","text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"done"?: boolean,"due_on"?: string | null,"id"?: string,"owner_id"?: string | null,"scope"?: "personal" | "team","text": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"done"?: boolean,"due_on"?: string | null,"id"?: string,"owner_id"?: string | null,"scope"?: "personal" | "team","text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reminders_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"section_memberships": {
                  Row: {
                    "access": "read" | "write","created_at": string,"section": "work" | "learn" | "management" | "debug" | "marketing" | "comms" | "chat" | "status" | "testing","user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "access"?: "read" | "write","created_at"?: string,"section": "work" | "learn" | "management" | "debug" | "marketing" | "comms" | "chat" | "status" | "testing","user_id": string
                  }
                  Update: {
                    "access"?: "read" | "write","created_at"?: string,"section"?: "work" | "learn" | "management" | "debug" | "marketing" | "comms" | "chat" | "status" | "testing","user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "section_memberships_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_goal_progress": {
                  Row: {
                    "completed_at": string,"goal_id": string,"is_demo": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string,"goal_id": string,"is_demo"?: boolean,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string,"goal_id"?: string,"is_demo"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_goal_progress_goal_id_fkey"
      columns: ["goal_id"]
isOneToOne: false
      referencedRelation: "sprint_goals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_goal_progress_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_goals": {
                  Row: {
                    "created_at": string,"detail": string | null,"id": string,"is_demo": boolean,"is_proof": boolean,"sort_order": number,"sprint_id": string,"stage_id": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"detail"?: string | null,"id"?: string,"is_demo"?: boolean,"is_proof"?: boolean,"sort_order"?: number,"sprint_id": string,"stage_id"?: string | null,"title": string
                  }
                  Update: {
                    "created_at"?: string,"detail"?: string | null,"id"?: string,"is_demo"?: boolean,"is_proof"?: boolean,"sort_order"?: number,"sprint_id"?: string,"stage_id"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_goals_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_goals_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "sprint_stages"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_participants": {
                  Row: {
                    "created_at": string,"is_demo": boolean,"sprint_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_demo"?: boolean,"sprint_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"is_demo"?: boolean,"sprint_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_participants_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_practices": {
                  Row: {
                    "body": string | null,"created_at": string,"id": string,"is_demo": boolean,"kind": "rule" | "session" | "build","label": string,"minutes": number | null,"sort_order": number,"sprint_id": string,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"is_demo"?: boolean,"kind": "rule" | "session" | "build","label": string,"minutes"?: number | null,"sort_order"?: number,"sprint_id": string,"title"?: string | null
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"is_demo"?: boolean,"kind"?: "rule" | "session" | "build","label"?: string,"minutes"?: number | null,"sort_order"?: number,"sprint_id"?: string,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_practices_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_proof_criteria": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"is_demo": boolean,"sort_order": number,"stage_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"is_demo"?: boolean,"sort_order"?: number,"stage_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"is_demo"?: boolean,"sort_order"?: number,"stage_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_proof_criteria_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "sprint_stages"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_proof_submissions": {
                  Row: {
                    "body": string | null,"created_at": string,"file_name": string | null,"file_path": string | null,"id": string,"is_demo": boolean,"review_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"sprint_id": string,"stage_id": string,"status": "submitted" | "accepted" | "changes_requested","updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"file_name"?: string | null,"file_path"?: string | null,"id"?: string,"is_demo"?: boolean,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"sprint_id": string,"stage_id": string,"status"?: "submitted" | "accepted" | "changes_requested","updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"file_name"?: string | null,"file_path"?: string | null,"id"?: string,"is_demo"?: boolean,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"sprint_id"?: string,"stage_id"?: string,"status"?: "submitted" | "accepted" | "changes_requested","updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_proof_submissions_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_proof_submissions_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_proof_submissions_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "sprint_stages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_proof_submissions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_question_replies": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"question_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"question_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"question_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_question_replies_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_question_replies_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "sprint_questions"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_questions": {
                  Row: {
                    "audience": "everyone" | "admins","body": string,"created_at": string,"created_by": string | null,"id": string,"is_demo": boolean,"sprint_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "audience"?: "everyone" | "admins","body": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"sprint_id": string
                  }
                  Update: {
                    "audience"?: "everyone" | "admins","body"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_demo"?: boolean,"sprint_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_questions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_questions_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_resource_progress": {
                  Row: {
                    "completed_at": string,"is_demo": boolean,"resource_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string,"is_demo"?: boolean,"resource_id": string,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string,"is_demo"?: boolean,"resource_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_resource_progress_resource_id_fkey"
      columns: ["resource_id"]
isOneToOne: false
      referencedRelation: "sprint_resources"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_resource_progress_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_resources": {
                  Row: {
                    "created_at": string,"file_path": string | null,"goal_id": string | null,"id": string,"is_demo": boolean,"kind": "link" | "video" | "read","sort_order": number,"source": string | null,"sprint_id": string,"stage_id": string | null,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_path"?: string | null,"goal_id"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: "link" | "video" | "read","sort_order"?: number,"source"?: string | null,"sprint_id": string,"stage_id"?: string | null,"title": string,"url"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"file_path"?: string | null,"goal_id"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: "link" | "video" | "read","sort_order"?: number,"source"?: string | null,"sprint_id"?: string,"stage_id"?: string | null,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_resources_goal_id_fkey"
      columns: ["goal_id"]
isOneToOne: false
      referencedRelation: "sprint_goals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_resources_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sprint_resources_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "sprint_stages"
      referencedColumns: ["id"]
    }
                  ]
                },"sprint_stages": {
                  Row: {
                    "created_at": string,"day_from": number | null,"day_to": number | null,"detail": string | null,"hours_high": number | null,"hours_low": number | null,"id": string,"is_demo": boolean,"kind": "stage" | "capstone","proof": string | null,"proof_brief": string | null,"proof_submit": string | null,"sort_order": number,"sprint_id": string,"summary": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day_from"?: number | null,"day_to"?: number | null,"detail"?: string | null,"hours_high"?: number | null,"hours_low"?: number | null,"id"?: string,"is_demo"?: boolean,"kind"?: "stage" | "capstone","proof"?: string | null,"proof_brief"?: string | null,"proof_submit"?: string | null,"sort_order"?: number,"sprint_id": string,"summary"?: string | null,"title": string
                  }
                  Update: {
                    "created_at"?: string,"day_from"?: number | null,"day_to"?: number | null,"detail"?: string | null,"hours_high"?: number | null,"hours_low"?: number | null,"id"?: string,"is_demo"?: boolean,"kind"?: "stage" | "capstone","proof"?: string | null,"proof_brief"?: string | null,"proof_submit"?: string | null,"sort_order"?: number,"sprint_id"?: string,"summary"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprint_stages_sprint_id_fkey"
      columns: ["sprint_id"]
isOneToOne: false
      referencedRelation: "sprints"
      referencedColumns: ["id"]
    }
                  ]
                },"sprints": {
                  Row: {
                    "created_at": string,"created_by": string | null,"description": string | null,"ends_on": string,"id": string,"is_demo": boolean,"join_mode": "assigned" | "open","outro": string | null,"starts_on": string,"tagline": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string | null,"ends_on": string,"id"?: string,"is_demo"?: boolean,"join_mode"?: "assigned" | "open","outro"?: string | null,"starts_on": string,"tagline"?: string | null,"title": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"description"?: string | null,"ends_on"?: string,"id"?: string,"is_demo"?: boolean,"join_mode"?: "assigned" | "open","outro"?: string | null,"starts_on"?: string,"tagline"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sprints_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"system_checks": {
                  Row: {
                    "alerted_at": string | null,"checked_at": string,"detail": string | null,"last_ok_at": string | null,"name": string,"ok": boolean | null,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alerted_at"?: string | null,"checked_at"?: string,"detail"?: string | null,"last_ok_at"?: string | null,"name": string,"ok"?: boolean | null,"url"?: string | null
                  }
                  Update: {
                    "alerted_at"?: string | null,"checked_at"?: string,"detail"?: string | null,"last_ok_at"?: string | null,"name"?: string,"ok"?: boolean | null,"url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"team_decisions": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string | null,"decided_on": string,"id": string,"meeting_id": string | null,"poll_id": string | null,"reason": string | null,"removed_at": string | null,"replaces_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by"?: string | null,"decided_on": string,"id"?: string,"meeting_id"?: string | null,"poll_id"?: string | null,"reason"?: string | null,"removed_at"?: string | null,"replaces_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string | null,"decided_on"?: string,"id"?: string,"meeting_id"?: string | null,"poll_id"?: string | null,"reason"?: string | null,"removed_at"?: string | null,"replaces_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_decisions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_decisions_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "team_meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_decisions_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: true
      referencedRelation: "team_polls"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_decisions_replaces_id_fkey"
      columns: ["replaces_id"]
isOneToOne: true
      referencedRelation: "team_decisions"
      referencedColumns: ["id"]
    }
                  ]
                },"team_item_events": {
                  Row: {
                    "actor_id": string | null,"created_at": string,"from_on": string | null,"id": number,"item_id": string,"kind": "given" | "confirmed" | "suggested" | "accepted" | "kept" | "moved" | "done" | "reopened" | "removed","to_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"created_at"?: string,"from_on"?: string | null,"id"?: never,"item_id": string,"kind": "given" | "confirmed" | "suggested" | "accepted" | "kept" | "moved" | "done" | "reopened" | "removed","to_on"?: string | null
                  }
                  Update: {
                    "actor_id"?: string | null,"created_at"?: string,"from_on"?: string | null,"id"?: never,"item_id"?: string,"kind"?: "given" | "confirmed" | "suggested" | "accepted" | "kept" | "moved" | "done" | "reopened" | "removed","to_on"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_item_events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_item_events_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "team_items"
      referencedColumns: ["id"]
    }
                  ]
                },"team_items": {
                  Row: {
                    "created_at": string,"done_at": string | null,"done_when": string | null,"due_on": string,"given_by": string | null,"id": string,"kind": "todo" | "goal","meeting_id": string | null,"owner_id": string,"project_id": string | null,"removed_at": string | null,"reply": "waiting" | "confirmed" | "suggested","suggested_note": string | null,"suggested_on": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"done_at"?: string | null,"done_when"?: string | null,"due_on": string,"given_by"?: string | null,"id"?: string,"kind"?: "todo" | "goal","meeting_id"?: string | null,"owner_id": string,"project_id"?: string | null,"removed_at"?: string | null,"reply"?: "waiting" | "confirmed" | "suggested","suggested_note"?: string | null,"suggested_on"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"done_at"?: string | null,"done_when"?: string | null,"due_on"?: string,"given_by"?: string | null,"id"?: string,"kind"?: "todo" | "goal","meeting_id"?: string | null,"owner_id"?: string,"project_id"?: string | null,"removed_at"?: string | null,"reply"?: "waiting" | "confirmed" | "suggested","suggested_note"?: string | null,"suggested_on"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_items_given_by_fkey"
      columns: ["given_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_items_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "team_meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_items_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_items_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"team_meetings": {
                  Row: {
                    "attendees": (string)[],"closed_at": string | null,"comms_meeting_id": string | null,"created_at": string,"created_by": string | null,"held_on": string,"id": string,"notes": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attendees"?: (string)[],"closed_at"?: string | null,"comms_meeting_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"held_on": string,"id"?: string,"notes"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "attendees"?: (string)[],"closed_at"?: string | null,"comms_meeting_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"held_on"?: string,"id"?: string,"notes"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_meetings_comms_meeting_id_fkey"
      columns: ["comms_meeting_id"]
isOneToOne: true
      referencedRelation: "comms_meetings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_meetings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"team_members": {
                  Row: {
                    "created_at": string,"position": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"position"?: number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"position"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"team_poll_options": {
                  Row: {
                    "id": string,"label": string,"poll_id": string,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"label": string,"poll_id": string,"position"?: number
                  }
                  Update: {
                    "id"?: string,"label"?: string,"poll_id"?: string,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_poll_options_poll_id_fkey"
      columns: ["poll_id"]
isOneToOne: false
      referencedRelation: "team_polls"
      referencedColumns: ["id"]
    }
                  ]
                },"team_poll_votes": {
                  Row: {
                    "option_id": string,"poll_id": string,"user_id": string,"voted_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "option_id": string,"poll_id": string,"user_id": string,"voted_at"?: string
                  }
                  Update: {
                    "option_id"?: string,"poll_id"?: string,"user_id"?: string,"voted_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_poll_votes_poll_id_option_id_fkey"
      columns: ["poll_id","option_id"]
isOneToOne: false
      referencedRelation: "team_poll_options"
      referencedColumns: ["poll_id","id"]
    },{
      foreignKeyName: "team_poll_votes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"team_polls": {
                  Row: {
                    "closed_at": string | null,"created_at": string,"created_by": string | null,"id": string,"meeting_id": string | null,"question": string,"removed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"meeting_id"?: string | null,"question": string,"removed_at"?: string | null
                  }
                  Update: {
                    "closed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"meeting_id"?: string | null,"question"?: string,"removed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_polls_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_polls_meeting_id_fkey"
      columns: ["meeting_id"]
isOneToOne: false
      referencedRelation: "team_meetings"
      referencedColumns: ["id"]
    }
                  ]
                },"team_projects": {
                  Row: {
                    "created_at": string,"owner_id": string,"project_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"owner_id": string,"project_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"owner_id"?: string,"project_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_projects_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_projects_project_id_fkey"
      columns: ["project_id"]
isOneToOne: true
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"team_seen": {
                  Row: {
                    "seen_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "seen_at"?: string,"user_id": string
                  }
                  Update: {
                    "seen_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_seen_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"test_cases": {
                  Row: {
                    "area": string | null,"created_at": string,"created_by": string | null,"debug_task_id": string | null,"expected": string | null,"id": string,"is_demo": boolean,"last_environment": "prod" | "staging" | "local" | null,"last_tested_at": string | null,"last_tested_by": string | null,"position": number,"project_id": string,"status": "untested" | "pass" | "fail" | "blocked" | "retest","steps": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area"?: string | null,"created_at"?: string,"created_by"?: string | null,"debug_task_id"?: string | null,"expected"?: string | null,"id"?: string,"is_demo"?: boolean,"last_environment"?: "prod" | "staging" | "local" | null,"last_tested_at"?: string | null,"last_tested_by"?: string | null,"position"?: number,"project_id": string,"status"?: "untested" | "pass" | "fail" | "blocked" | "retest","steps"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "area"?: string | null,"created_at"?: string,"created_by"?: string | null,"debug_task_id"?: string | null,"expected"?: string | null,"id"?: string,"is_demo"?: boolean,"last_environment"?: "prod" | "staging" | "local" | null,"last_tested_at"?: string | null,"last_tested_by"?: string | null,"position"?: number,"project_id"?: string,"status"?: "untested" | "pass" | "fail" | "blocked" | "retest","steps"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_cases_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_cases_debug_task_id_fkey"
      columns: ["debug_task_id"]
isOneToOne: false
      referencedRelation: "debug_tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_cases_last_tested_by_fkey"
      columns: ["last_tested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_cases_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"test_result_images": {
                  Row: {
                    "created_at": string,"created_by": string | null,"file_path": string,"height": number | null,"id": string,"is_demo": boolean,"result_id": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"file_path": string,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"result_id": string,"width"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"file_path"?: string,"height"?: number | null,"id"?: string,"is_demo"?: boolean,"result_id"?: string,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_result_images_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_result_images_result_id_fkey"
      columns: ["result_id"]
isOneToOne: false
      referencedRelation: "test_results"
      referencedColumns: ["id"]
    }
                  ]
                },"test_results": {
                  Row: {
                    "case_id": string,"created_at": string,"environment": "prod" | "staging" | "local","id": string,"is_demo": boolean,"note": string | null,"status": "pass" | "fail" | "blocked","tester_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "case_id": string,"created_at"?: string,"environment"?: "prod" | "staging" | "local","id"?: string,"is_demo"?: boolean,"note"?: string | null,"status": "pass" | "fail" | "blocked","tester_id"?: string | null
                  }
                  Update: {
                    "case_id"?: string,"created_at"?: string,"environment"?: "prod" | "staging" | "local","id"?: string,"is_demo"?: boolean,"note"?: string | null,"status"?: "pass" | "fail" | "blocked","tester_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_results_case_id_fkey"
      columns: ["case_id"]
isOneToOne: false
      referencedRelation: "test_cases"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_results_tester_id_fkey"
      columns: ["tester_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "amount": number,"campaign_id": string | null,"category": string | null,"client": string | null,"created_at": string,"created_by": string | null,"currency": "TRY" | "USD" | "EUR","id": string,"is_demo": boolean,"marketing_client_id": string | null,"notes": string | null,"occurred_on": string,"project_id": string | null,"status": "pending" | "paid","type": "income" | "expense"
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"campaign_id"?: string | null,"category"?: string | null,"client"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","id"?: string,"is_demo"?: boolean,"marketing_client_id"?: string | null,"notes"?: string | null,"occurred_on": string,"project_id"?: string | null,"status"?: "pending" | "paid","type": "income" | "expense"
                  }
                  Update: {
                    "amount"?: number,"campaign_id"?: string | null,"category"?: string | null,"client"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: "TRY" | "USD" | "EUR","id"?: string,"is_demo"?: boolean,"marketing_client_id"?: string | null,"notes"?: string | null,"occurred_on"?: string,"project_id"?: string | null,"status"?: "pending" | "paid","type"?: "income" | "expense"
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "marketing_campaigns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_marketing_client_id_fkey"
      columns: ["marketing_client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_project_id_fkey"
      columns: ["project_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id"]
    }
                  ]
                },"user_blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"weekly_digests": {
                  Row: {
                    "created_at": string,"week_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"week_start": string
                  }
                  Update: {
                    "created_at"?: string,"week_start"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "api_run":
{ Args: { "p_args"?: Json,"p_key": string,"p_op": string,"p_target"?: string }; Returns: Json
                           },
"assistant_is_owner":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"assistant_mark_urgent":
{ Args: { "p_entity": string,"p_entity_id": string }; Returns: string
                           },
"assistant_push_to_owner":
{ Args: { "p_body"?: string,"p_title": string,"p_url"?: string }; Returns: string
                           },
"assistant_recent_alerts":
{ Args: { "p_limit"?: number }; Returns: {
              "body": string,"created_at": string,"devices": number,"id": string,"sender_id": string,"source": string,"title": string,"url": string
            }[]
                           },
"assistant_send_urgent":
{ Args: { "p_message": string,"p_url"?: string }; Returns: string
                           },
"assistant_unmark_urgent":
{ Args: { "p_mark_id": string }; Returns: undefined
                           },
"assistant_urgent_marks":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"entity": string,"entity_id": string,"id": string,"label": string,"url": string
            }[]
                           },
"my_client_projects":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"intake_pack": string,"name": string
            }[]
                           },
"record_test_result":
{ Args: { "p_case_id": string,"p_environment": string,"p_image_paths"?: (string)[],"p_image_sizes"?: Json,"p_note"?: string,"p_priority"?: string,"p_status": string }; Returns: Json
                           },
"report_check":
{ Args: { "p_detail"?: string,"p_name": string,"p_ok": boolean,"p_url"?: string }; Returns: string
                           },
"session_context":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"storage_objects_owned_by":
{ Args: { "uid": string }; Returns: {
              "bucket_id": string,"name": string
            }[]
                           },
"team_ask":
{ Args: { "p_meeting"?: string,"p_options": (string)[],"p_question": string }; Returns: string
                           },
"team_close_poll":
{ Args: { "p_option"?: string,"p_poll": string,"p_reason"?: string }; Returns: string
                           },
"team_decide":
{ Args: { "p_body": string,"p_decided_on"?: string,"p_meeting"?: string,"p_reason"?: string,"p_replaces"?: string }; Returns: string
                           },
"team_edit_decision":
{ Args: { "p_body": string,"p_id": string,"p_reason": string }; Returns: undefined
                           },
"team_edit_item":
{ Args: { "p_done_when": string,"p_due": string,"p_item": string,"p_title": string }; Returns: undefined
                           },
"team_finish":
{ Args: { "p_done"?: boolean,"p_item": string }; Returns: undefined
                           },
"team_give":
{ Args: { "p_done_when"?: string,"p_due": string,"p_kind"?: string,"p_meeting"?: string,"p_owner": string,"p_project"?: string,"p_title": string }; Returns: string
                           },
"team_mark_seen":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"team_remove":
{ Args: { "p_id": string,"p_what": string }; Returns: undefined
                           },
"team_reply":
{ Args: { "p_item": string,"p_note"?: string,"p_suggest"?: string }; Returns: undefined
                           },
"team_set_project":
{ Args: { "p_owner": string,"p_project": string }; Returns: undefined
                           },
"team_set_project_status":
{ Args: { "p_project": string,"p_status": string }; Returns: undefined
                           },
"team_settle":
{ Args: { "p_accept": boolean,"p_item": string }; Returns: undefined
                           },
"team_vote":
{ Args: { "p_option": string }; Returns: undefined
                           },
"work_access_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           }
          }
          Enums: {
            [_ in never]: never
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
            
          }
        }
} as const
