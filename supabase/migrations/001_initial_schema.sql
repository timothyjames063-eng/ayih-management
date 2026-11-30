-- ============================================================================
-- AYIH MANAGEMENT - MIGRATION POSTGRESQL / SUPABASE INITIALE
-- Organisation : The African Youth Impact Hub (AYIH)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ADMINISTRATION & CONTRÔLE D'ACCÈS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  head_user_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT true,
  modules TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  default_modules TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  default_permissions JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_key TEXT NOT NULL,
  action_key TEXT NOT NULL CHECK (action_key IN ('view','create','edit','delete','validate','reject','export','download','share')),
  label TEXT NOT NULL,
  UNIQUE(module_key, action_key)
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  job_title TEXT NOT NULL,
  department_id UUID REFERENCES public.departments(id),
  role_id UUID REFERENCES public.roles(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deactivated')),
  must_change_password BOOLEAN NOT NULL DEFAULT true,
  is_master_admin BOOLEAN NOT NULL DEFAULT false,
  ai_enabled BOOLEAN NOT NULL DEFAULT true,
  module_access TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  operational_permissions JSONB NOT NULL DEFAULT '{}'::JSONB,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role_id)
);

CREATE TABLE IF NOT EXISTS public.user_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL,
  actions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  UNIQUE(user_id, module_key)
);

CREATE TABLE IF NOT EXISTS public.department_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT true,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, department_id)
);

-- 2. RESSOURCES HUMAINES (8 MODULES INTERCONNECTÉS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_code TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  onboarding_id UUID,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  job_title TEXT NOT NULL,
  department_id UUID REFERENCES public.departments(id),
  engagement_type TEXT NOT NULL CHECK (engagement_type IN ('CDI','CDD','Volontariat','Stage','Consultation','Mission')),
  entry_date DATE NOT NULL,
  manager_name TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived')),
  leave_balance_days NUMERIC(6,2) NOT NULL DEFAULT 24,
  documents JSONB NOT NULL DEFAULT '[]'::JSONB,
  history JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.document_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('recruitment_call','contract','letter')),
  organization_name TEXT NOT NULL DEFAULT 'The African Youth Impact Hub (AYIH)',
  header_text TEXT,
  footer_text TEXT,
  contact_info TEXT,
  primary_color TEXT NOT NULL DEFAULT '#0B2545',
  letterhead_file_id UUID,
  word_template_file_id UUID,
  body_template TEXT NOT NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.recruitment_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  presentation TEXT NOT NULL,
  objectives TEXT,
  positions TEXT NOT NULL,
  slots_count INTEGER NOT NULL DEFAULT 1,
  missions TEXT,
  responsibilities TEXT,
  profile_required TEXT,
  qualifications TEXT,
  skills TEXT,
  eligibility TEXT,
  required_documents TEXT[] NOT NULL DEFAULT ARRAY['CV','Lettre de motivation']::TEXT[],
  open_date DATE NOT NULL,
  close_date DATE NOT NULL,
  manager_id UUID REFERENCES public.profiles(id),
  department_id UUID REFERENCES public.departments(id),
  template_id UUID REFERENCES public.document_templates(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','suspended','closed','archived')),
  custom_form_fields JSONB NOT NULL DEFAULT '[]'::JSONB,
  criteria JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT UNIQUE NOT NULL,
  campaign_id UUID NOT NULL REFERENCES public.recruitment_campaigns(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'public_form' CHECK (source IN ('public_form','excel_import','csv_import','manual')),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  location TEXT,
  position_applied TEXT NOT NULL,
  education TEXT,
  experience TEXT,
  motivation TEXT,
  skills TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_complete BOOLEAN NOT NULL DEFAULT true,
  is_duplicate BOOLEAN NOT NULL DEFAULT false,
  stage TEXT NOT NULL DEFAULT 'received' CHECK (stage IN ('received','preselected','interview','selected','waitlist','rejected','transferred_onboarding')),
  ai_analysis JSONB,
  custom_answers JSONB NOT NULL DEFAULT '{}'::JSONB,
  history JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.application_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.recruitment_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  evaluator_id UUID REFERENCES public.profiles(id),
  criteria_scores JSONB NOT NULL DEFAULT '{}'::JSONB,
  total_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  comments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.interviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.recruitment_campaigns(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  location_or_link TEXT NOT NULL,
  evaluators TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  grid_scores JSONB NOT NULL DEFAULT '{}'::JSONB,
  final_score NUMERIC(5,2),
  notes TEXT,
  ai_synthesis TEXT,
  decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','favorable','waitlist','unfavorable')),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.recruitment_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.recruitment_campaigns(id) ON DELETE CASCADE,
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('selected','waitlist','rejected')),
  validated_by UUID REFERENCES public.profiles(id),
  validated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS public.onboarding_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID REFERENCES public.applications(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.recruitment_campaigns(id) ON DELETE SET NULL,
  candidate_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  job_title TEXT NOT NULL,
  department_id UUID REFERENCES public.departments(id),
  engagement_type TEXT NOT NULL,
  mentor_name TEXT,
  start_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','ready_for_validation','validated','member_created')),
  post_integration_eval TEXT,
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.onboarding_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  onboarding_id UUID NOT NULL REFERENCES public.onboarding_records(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  due_date DATE,
  is_completed BOOLEAN NOT NULL DEFAULT false,
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT UNIQUE NOT NULL,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  contract_type TEXT NOT NULL,
  title TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  signature_status TEXT NOT NULL DEFAULT 'draft' CHECK (signature_status IN ('draft','pending_signature','signed','renewed','amended','expired','archived')),
  file_id UUID,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('Congé annuel','Autorisation d''absence','Permission','Congé maladie','Congé exceptionnel')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  days_count NUMERIC(5,2) NOT NULL,
  reason TEXT NOT NULL,
  attachment_file_id UUID,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by UUID REFERENCES public.profiles(id),
  review_comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_title TEXT NOT NULL,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  evaluator_name TEXT NOT NULL,
  period TEXT NOT NULL,
  objectives JSONB NOT NULL DEFAULT '[]'::JSONB,
  self_assessment TEXT,
  manager_assessment TEXT,
  score NUMERIC(5,2),
  recommendations TEXT,
  improvement_plan TEXT,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('draft','self_eval_done','in_progress','completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.training_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  objectives TEXT,
  duration_hours INTEGER NOT NULL DEFAULT 8,
  trainer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.training_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.training_programs(id) ON DELETE CASCADE,
  session_date DATE NOT NULL,
  location TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','ongoing','completed','cancelled'))
);

CREATE TABLE IF NOT EXISTS public.training_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.training_sessions(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  attendance TEXT NOT NULL DEFAULT 'registered' CHECK (attendance IN ('registered','present','absent')),
  evaluation_score NUMERIC(4,2),
  certificate_issued BOOLEAN NOT NULL DEFAULT false,
  UNIQUE(session_id, member_id)
);

-- 3. SERVICES COMMUNS & DÉPARTEMENTS OPÉRATIONNELS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'system',
  target_module TEXT,
  target_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT,
  is_group BOOLEAN NOT NULL DEFAULT false,
  participant_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  attachment JSONB,
  read_by UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shared_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT 'Général',
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  owner_id UUID REFERENCES public.profiles(id),
  shared_with_departments UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  shared_with_users UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  is_archived BOOLEAN NOT NULL DEFAULT false,
  history JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.useful_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Institutionnel',
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.department_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL,
  reference TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount NUMERIC(14,2),
  currency TEXT DEFAULT 'XOF',
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'draft',
  owner_name TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  module_key TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  details TEXT,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','security')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  context_module TEXT NOT NULL,
  prompt TEXT NOT NULL,
  response TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shared_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_interactions ENABLE ROW LEVEL SECURITY;

-- Lecture publique contrôlée uniquement pour les campagnes de recrutement publiées
CREATE POLICY "public_read_published_campaigns" ON public.recruitment_campaigns
  FOR SELECT USING (status = 'published');

-- Dépôt public contrôlé sur les campagnes publiées
CREATE POLICY "public_insert_applications" ON public.applications
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.recruitment_campaigns c WHERE c.id = campaign_id AND c.status = 'published')
  );

-- Politique utilisateur pour profil, notifications, messages et interactions IA
CREATE POLICY "users_view_own_profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "users_manage_own_notifications" ON public.notifications
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "users_view_participating_conversations" ON public.conversations
  FOR SELECT USING (auth.uid() = ANY(participant_ids));

CREATE POLICY "users_view_conversation_messages" ON public.messages
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND auth.uid() = ANY(c.participant_ids))
  );

CREATE POLICY "users_view_own_ai_history" ON public.ai_interactions
  FOR SELECT USING (auth.uid() = user_id);

-- 5. BUCKETS SUPABASE STORAGE (À EXÉCUTER AVEC DROITS SERVICE ROLE)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('ayih-private-documents', 'ayih-private-documents', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('ayih-public-assets', 'ayih-public-assets', true)
ON CONFLICT (id) DO NOTHING;
