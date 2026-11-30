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

export const ALL_OPERATIONAL_ACTIONS: OperationalAction[] = [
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

export type UserStatus = 'active' | 'suspended' | 'deactivated';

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

export interface UserAccount {
  id: string;
  username: string;
  email: string;
  fullName: string;
  jobTitle: string;
  departmentId: string;
  roleId: string;
  status: UserStatus;
  mustChangePassword: boolean;
  isMasterAdmin: boolean;
  aiEnabled: boolean;
  moduleAccess: string[];
  operationalPermissions: Record<string, OperationalAction[]>;
  passwordHash: string;
  passwordSalt: string;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<UserAccount, 'passwordHash' | 'passwordSalt'>;

export interface StoredFile {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  ownerId: string | null;
  moduleKey: string;
  createdAt: string;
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
  history: Array<{
    date: string;
    action: string;
    actor: string;
  }>;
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
  passwordHash: string;
  passwordSalt: string;
  isVerified: boolean;
  verificationCodeHash: string | null;
  verificationCodeSalt: string | null;
  verificationExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CampaignCriterion {
  id: string;
  label: string;
  weight: number;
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
  criteria: CampaignCriterion[];
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationAttachment {
  id: string;
  docType: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
}

export interface ApplicationAiAnalysis {
  summary: string;
  extractedSkills: string[];
  motivationScore: number;
  criteriaFitScore: number;
  strengths: string[];
  concerns: string[];
  recommendedRankNote: string;
  analyzedAt: string;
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
  attachments: ApplicationAttachment[];
  evaluations: Array<{
    id: string;
    evaluatorId: string;
    evaluatorName: string;
    criteriaScores: Record<string, number>;
    totalScore: number;
    comment: string;
    createdAt: string;
  }>;
  aiAnalysis: ApplicationAiAnalysis | null;
  customAnswers: Record<string, string>;
  history: Array<{
    date: string;
    action: string;
    actor: string;
  }>;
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

export interface OnboardingTask {
  id: string;
  title: string;
  category: string;
  dueDate: string;
  isCompleted: boolean;
  completedAt: string | null;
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
  tasks: OnboardingTask[];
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

export interface ConversationRecord {
  id: string;
  title: string;
  isGroup: boolean;
  participantIds: string[];
  createdAt: string;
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
  history: Array<{
    date: string;
    action: string;
    actor: string;
  }>;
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

export interface AiInteraction {
  id: string;
  userId: string;
  contextModule: string;
  prompt: string;
  response: string;
  createdAt: string;
}

export interface PlatformDatabase {
  departments: Department[];
  roles: Role[];
  users: UserAccount[];
  candidateAccounts: CandidateAccount[];
  files: StoredFile[];
  members: MemberRecord[];
  templates: DocumentTemplate[];
  campaigns: RecruitmentCampaign[];
  applications: ApplicationRecord[];
  interviews: InterviewRecord[];
  onboarding: OnboardingRecord[];
  contracts: ContractRecord[];
  leaveRequests: LeaveRequestRecord[];
  evaluations: EvaluationRecord[];
  trainingPrograms: TrainingProgram[];
  trainingSessions: TrainingSession[];
  notifications: NotificationRecord[];
  conversations: ConversationRecord[];
  messages: MessageRecord[];
  sharedDocuments: SharedDocumentRecord[];
  usefulLinks: UsefulLink[];
  departmentOperations: DepartmentOperation[];
  auditLogs: AuditLog[];
  aiInteractions: AiInteraction[];
}
