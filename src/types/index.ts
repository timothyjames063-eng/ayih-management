export type OperationalAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'validate'
  | 'reject'
  | 'export'
  | 'download'
  | 'share';

export const ACTION_LABELS: Record<OperationalAction, string> = {
  view: 'Consulter',
  create: 'Ajouter',
  edit: 'Modifier',
  delete: 'Supprimer',
  validate: 'Valider',
  reject: 'Rejeter',
  export: 'Exporter',
  download: 'Télécharger',
  share: 'Partager',
};

export const ALL_ACTIONS: OperationalAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'validate',
  'reject',
  'export',
  'download',
  'share',
];

export interface ModuleDefinition {
  key: string;
  label: string;
  group: 'common' | 'admin' | 'hr' | 'department';
}

export const MODULE_CATALOG: ModuleDefinition[] = [
  { key: 'dashboard', label: 'Tableau de bord', group: 'common' },
  { key: 'messaging', label: 'Messagerie', group: 'common' },
  { key: 'notifications', label: 'Notifications', group: 'common' },
  { key: 'documents', label: 'Partage de documents', group: 'common' },
  { key: 'links', label: 'Liens utiles', group: 'common' },
  { key: 'ai_assistant', label: 'Assistant IA transversal', group: 'common' },
  { key: 'admin_users', label: 'Utilisateurs', group: 'admin' },
  { key: 'admin_departments', label: 'Départements', group: 'admin' },
  { key: 'admin_roles', label: 'Rôles & Gestion des accès', group: 'admin' },
  { key: 'admin_audit', label: "Journaux d'activité", group: 'admin' },
  { key: 'hr_members', label: 'Membres', group: 'hr' },
  { key: 'hr_recruitment', label: 'Recrutement', group: 'hr' },
  { key: 'hr_onboarding', label: 'Intégration', group: 'hr' },
  { key: 'hr_contracts', label: 'Contrats & engagements', group: 'hr' },
  { key: 'hr_leaves', label: 'Congés & absences', group: 'hr' },
  { key: 'hr_evaluations', label: 'Évaluations', group: 'hr' },
  { key: 'hr_trainings', label: 'Formation & développement', group: 'hr' },
  { key: 'hr_reports', label: 'Rapports RH', group: 'hr' },
  { key: 'dept_finance_budget', label: 'Budget & Dotations', group: 'department' },
  { key: 'dept_finance_expenses', label: 'Dépenses & Justificatifs', group: 'department' },
  { key: 'dept_finance_reports', label: 'Rapports Financiers', group: 'department' },
  { key: 'dept_prog_projects', label: 'Portefeuille Projets', group: 'department' },
  { key: 'dept_prog_impact', label: 'Suivi-Évaluation & Impact', group: 'department' },
  { key: 'dept_prog_reports', label: 'Rapports Programmes', group: 'department' },
  { key: 'dept_part_partners', label: 'Annuaire Partenaires', group: 'department' },
  { key: 'dept_part_conventions', label: 'Conventions & Accords', group: 'department' },
  { key: 'dept_comm_campaigns', label: 'Campagnes & Publications', group: 'department' },
  { key: 'dept_comm_media', label: 'Ressources Médias', group: 'department' },
  { key: 'dept_dig_systems', label: 'Systèmes & Sécurité', group: 'department' },
  { key: 'dept_dig_roadmap', label: 'Feuille de route Digitale', group: 'department' },
];

export interface Department {
  id: string;
  code: string;
  name: string;
  description: string;
  headUserId: string | null;
  isActive: boolean;
  modules: string[];
  createdAt: string;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  defaultModules: string[];
  defaultPermissions: Record<string, OperationalAction[]>;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  jobTitle: string;
  departmentId: string;
  roleId: string;
  status: 'active' | 'suspended' | 'deactivated';
  mustChangePassword: boolean;
  isMasterAdmin: boolean;
  aiEnabled: boolean;
  moduleAccess: string[];
  operationalPermissions: Record<string, OperationalAction[]>;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemberRecord {
  id: string;
  memberCode: string;
  userId: string | null;
  onboardingId: string | null;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  jobTitle: string;
  departmentId: string;
  engagementType: 'CDI' | 'CDD' | 'Volontariat' | 'Stage' | 'Consultation' | 'Mission';
  entryDate: string;
  managerName: string;
  status: 'active' | 'inactive' | 'archived';
  leaveBalanceDays: number;
  documents: Array<{
    id: string;
    title: string;
    fileId: string;
    fileName: string;
    mimeType: string;
    uploadedAt: string;
  }>;
  history: Array<{ date: string; action: string; actor: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentTemplate {
  id: string;
  name: string;
  category: 'recruitment_call' | 'contract' | 'letter';
  contractType?: string | null;
  organizationName: string;
  headerText: string;
  footerText: string;
  contactInfo: string;
  primaryColor: string;
  letterheadFileId: string | null;
  wordTemplateFileId: string | null;
  detectedVariables?: string[];
  extractedTextPreview?: string;
  bodyTemplate: string;
  createdAt: string;
}

export interface CandidateAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
}

export interface CandidateApplicationSummary {
  id: string;
  reference: string;
  campaignId: string;
  campaignSlug: string;
  campaignTitle: string;
  campaignReference: string;
  positionApplied: string;
  stage:
    | 'received'
    | 'preselected'
    | 'interview'
    | 'selected'
    | 'waitlist'
    | 'rejected'
    | 'transferred_onboarding';
  attachments: Array<{
    id: string;
    docType: string;
    fileId: string;
    fileName: string;
    mimeType: string;
    size: number;
    uploadedAt: string;
  }>;
  history: Array<{ date: string; action: string; actor: string }>;
  interview: {
    scheduledAt: string;
    locationOrLink: string;
    status: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecruitmentCampaign {
  id: string;
  reference: string;
  slug: string;
  title: string;
  presentation: string;
  objectives: string;
  positions: string;
  slotsCount: number;
  missions: string;
  responsibilities: string;
  profileRequired: string;
  qualifications: string;
  skills: string;
  eligibility: string;
  requiredDocuments: string[];
  openDate: string;
  closeDate: string;
  managerId: string;
  departmentId: string;
  templateId: string | null;
  status: 'draft' | 'published' | 'suspended' | 'closed' | 'archived';
  customFormFields: Array<{
    key: string;
    label: string;
    type: 'text' | 'textarea' | 'file';
    required: boolean;
  }>;
  criteria: Array<{ id: string; label: string; weight: number }>;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationRecord {
  id: string;
  reference: string;
  campaignId: string;
  candidateAccountId?: string | null;
  source: 'public_form' | 'excel_import' | 'csv_import' | 'manual';
  fullName: string;
  email: string;
  phone: string;
  location: string;
  positionApplied: string;
  education: string;
  experience: string;
  motivation: string;
  skills: string[];
  isComplete: boolean;
  isDuplicate: boolean;
  stage:
    | 'received'
    | 'preselected'
    | 'interview'
    | 'selected'
    | 'waitlist'
    | 'rejected'
    | 'transferred_onboarding';
  attachments: Array<{
    id: string;
    docType: string;
    fileId: string;
    fileName: string;
    mimeType: string;
    size: number;
    uploadedAt: string;
  }>;
  evaluations: Array<{
    id: string;
    evaluatorId: string;
    evaluatorName: string;
    criteriaScores: Record<string, number>;
    totalScore: number;
    comment: string;
    createdAt: string;
  }>;
  aiAnalysis: {
    summary: string;
    extractedSkills: string[];
    motivationScore: number;
    criteriaFitScore: number;
    strengths: string[];
    concerns: string[];
    recommendedRankNote: string;
    analyzedAt: string;
  } | null;
  customAnswers: Record<string, string>;
  history: Array<{ date: string; action: string; actor: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewRecord {
  id: string;
  applicationId: string;
  campaignId: string;
  scheduledAt: string;
  locationOrLink: string;
  evaluators: string[];
  gridScores: Record<string, number>;
  finalScore: number | null;
  notes: string;
  aiSynthesis: string | null;
  decision: 'pending' | 'favorable' | 'waitlist' | 'unfavorable';
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt: string;
}

export interface OnboardingRecord {
  id: string;
  applicationId: string | null;
  campaignId: string | null;
  candidateName: string;
  email: string;
  phone: string;
  jobTitle: string;
  departmentId: string;
  engagementType: 'CDI' | 'CDD' | 'Volontariat' | 'Stage' | 'Consultation' | 'Mission';
  mentorName: string;
  startDate: string;
  status: 'in_progress' | 'ready_for_validation' | 'validated' | 'member_created';
  tasks: Array<{
    id: string;
    title: string;
    category: string;
    dueDate: string;
    isCompleted: boolean;
    completedAt: string | null;
  }>;
  documents: Array<{
    id: string;
    title: string;
    fileId: string;
    fileName: string;
    mimeType: string;
    uploadedAt: string;
  }>;
  postIntegrationEval: string;
  memberId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContractRecord {
  id: string;
  reference: string;
  memberId: string;
  templateId?: string | null;
  contractType:
    | 'Contrat de travail'
    | 'Contrat de volontariat'
    | 'Contrat de stage'
    | "Lettre d'engagement"
    | 'Lettre de nomination'
    | 'Lettre de mission'
    | 'Avenant';
  title: string;
  startDate: string;
  endDate: string | null;
  signatureStatus: 'draft' | 'pending_signature' | 'signed' | 'renewed' | 'amended' | 'expired' | 'archived';
  fileId: string | null;
  fileName: string | null;
  generatedDocxFileId?: string | null;
  generatedDocxFileName?: string | null;
  generatedText?: string | null;
  mergedVariables?: Record<string, string>;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequestRecord {
  id: string;
  memberId: string;
  requestType:
    | 'Congé annuel'
    | "Autorisation d'absence"
    | 'Permission'
    | 'Congé maladie'
    | 'Congé exceptionnel';
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  attachmentFileId: string | null;
  attachmentFileName: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy: string | null;
  reviewerName: string | null;
  reviewComment: string;
  createdAt: string;
}

export interface EvaluationRecord {
  id: string;
  campaignTitle: string;
  memberId: string;
  evaluatorName: string;
  period: string;
  objectives: Array<{
    id: string;
    title: string;
    target: string;
    achievement: string;
    score: number;
  }>;
  selfAssessment: string;
  managerAssessment: string;
  score: number | null;
  recommendations: string;
  improvementPlan: string;
  status: 'draft' | 'self_eval_done' | 'in_progress' | 'completed';
  createdAt: string;
}

export interface TrainingProgram {
  id: string;
  title: string;
  category: string;
  description: string;
  objectives: string;
  durationHours: number;
  trainer: string;
  createdAt: string;
}

export interface TrainingSession {
  id: string;
  programId: string;
  sessionDate: string;
  location: string;
  capacity: number;
  status: 'planned' | 'ongoing' | 'completed' | 'cancelled';
  participants: Array<{
    memberId: string;
    attendance: 'registered' | 'present' | 'absent';
    evaluationScore: number | null;
    certificateIssued: boolean;
  }>;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'hr' | 'security' | 'system' | 'message' | 'document';
  targetModule: string | null;
  targetId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  isGroup: boolean;
  participantIds: string[];
  createdAt: string;
  unreadCount: number;
  lastMessage: {
    content: string;
    senderName: string;
    createdAt: string;
  } | null;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  attachment: {
    fileId: string;
    fileName: string;
    mimeType: string;
  } | null;
  readBy: string[];
  createdAt: string;
}

export interface SharedDocumentRecord {
  id: string;
  title: string;
  folder: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
  ownerId: string;
  ownerName: string;
  sharedWithDepartments: string[];
  sharedWithUsers: string[];
  isArchived: boolean;
  history: Array<{ date: string; action: string; actor: string }>;
  createdAt: string;
}

export interface UsefulLink {
  id: string;
  title: string;
  url: string;
  category: string;
  description: string;
  createdAt: string;
}

export interface DepartmentOperation {
  id: string;
  departmentId: string;
  moduleKey: string;
  reference: string;
  title: string;
  category: string;
  amount: number | null;
  currency: string;
  dueDate: string | null;
  status: 'draft' | 'submitted' | 'validated' | 'rejected' | 'completed';
  ownerName: string;
  details: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorName: string;
  action: string;
  moduleKey: string;
  entityType: string;
  entityId: string | null;
  details: string;
  severity: 'info' | 'warning' | 'security';
  createdAt: string;
}

export interface PdfViewerSource {
  title: string;
  url?: string;
  data?: Uint8Array;
  fileName?: string;
  canDownload: boolean;
}
