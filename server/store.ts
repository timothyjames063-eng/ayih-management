import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  ALL_OPERATIONAL_ACTIONS,
  Department,
  OperationalAction,
  PlatformDatabase,
  Role,
  StoredFile,
} from './types.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabase.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'ayih_db.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export const HR_MODULE_KEYS = [
  'hr_members',
  'hr_recruitment',
  'hr_onboarding',
  'hr_contracts',
  'hr_leaves',
  'hr_evaluations',
  'hr_trainings',
  'hr_reports',
] as const;

export const ADMIN_MODULE_KEYS = [
  'admin_users',
  'admin_departments',
  'admin_roles',
  'admin_audit',
] as const;

export const COMMON_MODULE_KEYS = [
  'dashboard',
  'messaging',
  'notifications',
  'documents',
  'links',
  'ai_assistant',
] as const;

function fullPermissions(keys: readonly string[]): Record<string, OperationalAction[]> {
  const map: Record<string, OperationalAction[]> = {};
  for (const k of keys) {
    map[k] = [...ALL_OPERATIONAL_ACTIONS];
  }
  return map;
}

function createInitialDatabase(): PlatformDatabase {
  const now = new Date().toISOString();

  const departments: Department[] = [
    {
      id: 'dept-admin',
      code: 'ADMIN',
      name: 'Administration Générale',
      description: 'Gouvernance centrale, sécurité, accès et coordination institutionnelle.',
      headUserId: null,
      isActive: true,
      modules: [...ADMIN_MODULE_KEYS, ...HR_MODULE_KEYS, 'dept_operations'],
      createdAt: now,
    },
    {
      id: 'dept-rh',
      code: 'RH',
      name: 'Ressources humaines',
      description: 'Gestion du capital humain, recrutement, intégration, contrats, congés, évaluations et formation.',
      headUserId: null,
      isActive: true,
      modules: [...HR_MODULE_KEYS],
      createdAt: now,
    },
    {
      id: 'dept-fin',
      code: 'FIN',
      name: 'Comptabilité et finances',
      description: 'Suivi budgétaire, comptabilité analytique, justificatifs et décaissements.',
      headUserId: null,
      isActive: true,
      modules: ['dept_finance_budget', 'dept_finance_expenses', 'dept_finance_reports'],
      createdAt: now,
    },
    {
      id: 'dept-prog',
      code: 'PROG',
      name: 'Programmes',
      description: 'Conception, exécution et suivi-évaluation des programmes jeunesse AYIH.',
      headUserId: null,
      isActive: true,
      modules: ['dept_prog_projects', 'dept_prog_impact', 'dept_prog_reports'],
      createdAt: now,
    },
    {
      id: 'dept-part',
      code: 'PART',
      name: 'Partenariats',
      description: 'Relations bailleurs, conventions stratégiques et mobilisation des ressources.',
      headUserId: null,
      isActive: true,
      modules: ['dept_part_partners', 'dept_part_conventions'],
      createdAt: now,
    },
    {
      id: 'dept-comm',
      code: 'COMM',
      name: 'Communication et marketing',
      description: 'Image institutionnelle, campagnes médias, publications et rayonnement.',
      headUserId: null,
      isActive: true,
      modules: ['dept_comm_campaigns', 'dept_comm_media'],
      createdAt: now,
    },
    {
      id: 'dept-dig',
      code: 'DIG',
      name: 'Transformation digitale',
      description: 'Systèmes d’information, infrastructure numérique, innovation et sécurité.',
      headUserId: null,
      isActive: true,
      modules: ['dept_dig_systems', 'dept_dig_roadmap'],
      createdAt: now,
    },
  ];

  const roles: Role[] = [
    {
      id: 'role-master-admin',
      code: 'MASTER_ADMIN',
      name: 'Administrateur Principal',
      description: 'Contrôle complet de la plateforme, des accès, des départements et de la sécurité.',
      isSystem: true,
      defaultModules: [
        ...COMMON_MODULE_KEYS,
        ...ADMIN_MODULE_KEYS,
        ...HR_MODULE_KEYS,
        'dept_finance_budget',
        'dept_finance_expenses',
        'dept_finance_reports',
        'dept_prog_projects',
        'dept_prog_impact',
        'dept_prog_reports',
        'dept_part_partners',
        'dept_part_conventions',
        'dept_comm_campaigns',
        'dept_comm_media',
        'dept_dig_systems',
        'dept_dig_roadmap',
      ],
      defaultPermissions: fullPermissions([
        ...COMMON_MODULE_KEYS,
        ...ADMIN_MODULE_KEYS,
        ...HR_MODULE_KEYS,
        'dept_finance_budget',
        'dept_finance_expenses',
        'dept_finance_reports',
        'dept_prog_projects',
        'dept_prog_impact',
        'dept_prog_reports',
        'dept_part_partners',
        'dept_part_conventions',
        'dept_comm_campaigns',
        'dept_comm_media',
        'dept_dig_systems',
        'dept_dig_roadmap',
      ]),
      createdAt: now,
    },
    {
      id: 'role-hr-director',
      code: 'HR_DIRECTOR',
      name: 'Directeur / Responsable RH',
      description: 'Accès complet aux 8 modules RH avec droits de validation, exportation et partage.',
      isSystem: true,
      defaultModules: [...COMMON_MODULE_KEYS, ...HR_MODULE_KEYS],
      defaultPermissions: fullPermissions([...COMMON_MODULE_KEYS, ...HR_MODULE_KEYS]),
      createdAt: now,
    },
    {
      id: 'role-hr-officer',
      code: 'HR_OFFICER',
      name: 'Chargé(e) RH (Membres & Recrutement)',
      description: 'Accès ciblé aux modules Membres et Recrutement sans accès aux contrats ni aux rapports.',
      isSystem: false,
      defaultModules: [...COMMON_MODULE_KEYS, 'hr_members', 'hr_recruitment'],
      defaultPermissions: {
        dashboard: ['view'],
        messaging: ['view', 'create', 'share'],
        notifications: ['view', 'edit'],
        documents: ['view', 'create', 'download', 'share'],
        links: ['view'],
        ai_assistant: ['view', 'create'],
        hr_members: ['view', 'create', 'edit', 'export'],
        hr_recruitment: ['view', 'create', 'edit', 'validate', 'reject', 'export', 'download'],
      },
      createdAt: now,
    },
    {
      id: 'role-dept-manager',
      code: 'DEPT_MANAGER',
      name: 'Responsable de Département',
      description: 'Gestion opérationnelle du département et consultation des services communs.',
      isSystem: false,
      defaultModules: [
        ...COMMON_MODULE_KEYS,
        'dept_finance_budget',
        'dept_finance_expenses',
        'dept_finance_reports',
        'dept_prog_projects',
        'dept_prog_impact',
        'dept_prog_reports',
        'dept_part_partners',
        'dept_part_conventions',
        'dept_comm_campaigns',
        'dept_comm_media',
        'dept_dig_systems',
        'dept_dig_roadmap',
      ],
      defaultPermissions: fullPermissions([
        ...COMMON_MODULE_KEYS,
        'dept_finance_budget',
        'dept_finance_expenses',
        'dept_finance_reports',
        'dept_prog_projects',
        'dept_prog_impact',
        'dept_prog_reports',
        'dept_part_partners',
        'dept_part_conventions',
        'dept_comm_campaigns',
        'dept_comm_media',
        'dept_dig_systems',
        'dept_dig_roadmap',
      ]),
      createdAt: now,
    },
    {
      id: 'role-collaborator',
      code: 'COLLABORATOR',
      name: 'Collaborateur Standard',
      description: 'Accès aux services communs et consultation des opérations départementales.',
      isSystem: false,
      defaultModules: ['dashboard', 'messaging', 'notifications', 'documents', 'links'],
      defaultPermissions: {
        dashboard: ['view'],
        messaging: ['view', 'create', 'share'],
        notifications: ['view', 'edit'],
        documents: ['view', 'download'],
        links: ['view'],
      },
      createdAt: now,
    },
  ];

  return {
    departments,
    roles,
    users: [],
    files: [],
    members: [
      {
        id: 'mem-1',
        memberCode: 'AYIH-MEM-2026-001',
        userId: null,
        onboardingId: null,
        fullName: 'Aminata Diallo',
        email: 'aminata.diallo@ayih-hub.org',
        phone: '+221 77 450 18 90',
        address: 'Dakar, Plateau — Sénégal',
        jobTitle: 'Coordinatrice des Programmes Jeunesse',
        departmentId: 'dept-prog',
        engagementType: 'CDI',
        entryDate: '2025-03-10',
        managerName: 'Direction Exécutive AYIH',
        status: 'active',
        leaveBalanceDays: 22,
        documents: [],
        history: [
          {
            date: now,
            action: 'Enregistrement initial du dossier membre',
            actor: 'Système AYIH',
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'mem-2',
        memberCode: 'AYIH-MEM-2026-002',
        userId: null,
        onboardingId: null,
        fullName: 'Kwame Mensah',
        email: 'kwame.mensah@ayih-hub.org',
        phone: '+233 24 810 42 15',
        address: 'Accra, Airport Residential — Ghana',
        jobTitle: 'Analyste Financier & Conformité',
        departmentId: 'dept-fin',
        engagementType: 'CDI',
        entryDate: '2025-06-01',
        managerName: 'Direction Financière AYIH',
        status: 'active',
        leaveBalanceDays: 20,
        documents: [],
        history: [
          {
            date: now,
            action: 'Enregistrement initial du dossier membre',
            actor: 'Système AYIH',
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
    ],
    templates: [
      {
        id: 'tpl-call-official',
        name: 'Modèle Officiel AYIH — Appel à candidatures',
        category: 'recruitment_call',
        organizationName: 'The African Youth Impact Hub (AYIH)',
        headerText: 'DIRECTION DES RESSOURCES HUMAINES · APPEL OFFICIEL À CANDIDATURES',
        footerText:
          'The African Youth Impact Hub (AYIH) · Siège Institutionnel · www.ayih-hub.org · Document officiel',
        contactInfo: 'rh@ayih-hub.org | +221 33 800 00 00 | Dakar, Sénégal',
        primaryColor: '#0B2545',
        letterheadFileId: null,
        wordTemplateFileId: null,
        bodyTemplate:
          'Dans le cadre du déploiement de ses initiatives panafricaines, The African Youth Impact Hub (AYIH) lance le présent appel à candidatures.',
        createdAt: now,
      },
      {
        id: 'tpl-contract-official',
        name: 'Modèle Officiel AYIH — Contrat & Engagement',
        category: 'contract',
        organizationName: 'The African Youth Impact Hub (AYIH)',
        headerText: 'DIRECTION DES RESSOURCES HUMAINES · ACTE D’ENGAGEMENT INSTITUTIONNEL',
        footerText:
          'The African Youth Impact Hub (AYIH) · Document contractuel confidentiel établi en deux exemplaires originaux.',
        contactInfo: 'rh@ayih-hub.org | +221 33 800 00 00 | Dakar, Sénégal',
        primaryColor: '#0B2545',
        letterheadFileId: null,
        wordTemplateFileId: null,
        bodyTemplate:
          'Entre The African Youth Impact Hub (AYIH), ci-après désigné l’Organisation, et le/la collaborateur(trice) désigné(e) ci-dessous, il est convenu ce qui suit.',
        createdAt: now,
      },
    ],
    campaigns: [
      {
        id: 'camp-2026-01',
        reference: 'REC-AYIH-2026-01',
        slug: 'charge-suivi-evaluation-programmes-2026',
        title: 'Chargé(e) de Suivi-Évaluation et Impact des Programmes',
        presentation:
          'The African Youth Impact Hub recherche un(e) spécialiste en suivi-évaluation pour structurer la mesure d’impact de ses programmes d’entrepreneuriat et de leadership des jeunes en Afrique de l’Ouest et Centrale.',
        objectives:
          'Fiabiliser les indicateurs d’impact, piloter les collectes de données terrain et produire les rapports destinés aux partenaires institutionnels.',
        positions: 'Suivi-Évaluation / Programmes',
        slotsCount: 2,
        missions:
          'Concevoir les cadres logiques, superviser les enquêtes d’impact et animer les revues trimestrielles de performance.',
        responsibilities:
          'Gestion des bases d’indicateurs, appui méthodologique aux chefs de projets, rédaction des notes de capitalisation.',
        profileRequired: 'Master en économie du développement, statistiques, gestion de projets ou équivalent.',
        qualifications: 'Minimum 3 années d’expérience en suivi-évaluation au sein d’ONG ou institutions panafricaines.',
        skills: 'Gestion axée sur les résultats, KoboToolbox, Excel avancé, analyse statistique, rédaction institutionnelle.',
        eligibility: 'Maîtrise du français et niveau professionnel en anglais.',
        requiredDocuments: ['CV détaillé (PDF)', 'Lettre de motivation (PDF)', 'Copies des diplômes'],
        openDate: '2026-11-01',
        closeDate: '2026-12-31',
        managerId: '',
        departmentId: 'dept-prog',
        templateId: 'tpl-call-official',
        status: 'published',
        customFormFields: [
          { key: 'disponibilite', label: 'Disponibilité immédiate ou préavis', type: 'text', required: true },
          { key: 'langues', label: 'Langues parlées et niveau', type: 'text', required: false },
        ],
        criteria: [
          { id: 'crit-1', label: 'Expérience en suivi-évaluation', weight: 40 },
          { id: 'crit-2', label: 'Maîtrise des outils d’analyse & données', weight: 30 },
          { id: 'crit-3', label: 'Adéquation mission & motivation', weight: 30 },
        ],
        createdAt: now,
        updatedAt: now,
      },
    ],
    applications: [
      {
        id: 'app-2026-001',
        reference: 'CAND-2026-001',
        campaignId: 'camp-2026-01',
        source: 'public_form',
        fullName: 'Fatoumata Bâ',
        email: 'fatoumata.ba@exemple.org',
        phone: '+221 78 112 34 56',
        location: 'Dakar, Sénégal',
        positionApplied: 'Chargé(e) de Suivi-Évaluation',
        education: 'Master 2 en Économie du Développement et Évaluation de Projets (UCAD)',
        experience: '4 ans comme chargée M&E sur des programmes jeunesse multi-pays en Afrique de l’Ouest.',
        motivation:
          'Je souhaite mettre mon expertise méthodologique au service de la jeunesse africaine au sein de l’écosystème structuré de The African Youth Impact Hub.',
        skills: ['Suivi-Évaluation', 'KoboToolbox', 'Excel avancé', 'Power BI', 'Rédaction de rapports'],
        isComplete: true,
        isDuplicate: false,
        stage: 'preselected',
        attachments: [],
        evaluations: [],
        aiAnalysis: null,
        customAnswers: { disponibilite: 'Immédiate', langues: 'Français (natif), Anglais (C1)' },
        history: [{ date: now, action: 'Candidature déposée via formulaire public', actor: 'Portail Public' }],
        createdAt: now,
        updatedAt: now,
      },
    ],
    interviews: [],
    onboarding: [],
    contracts: [
      {
        id: 'ctr-2026-001',
        reference: 'CTR-AYIH-2025-014',
        memberId: 'mem-1',
        contractType: 'Contrat de travail',
        title: 'Contrat à Durée Indéterminée — Coordinatrice des Programmes',
        startDate: '2025-03-10',
        endDate: null,
        signatureStatus: 'signed',
        fileId: null,
        fileName: null,
        notes: 'Contrat initial signé et archivé au dossier administratif.',
        createdAt: now,
        updatedAt: now,
      },
    ],
    leaveRequests: [
      {
        id: 'leave-2026-001',
        memberId: 'mem-2',
        requestType: 'Congé annuel',
        startDate: '2026-12-14',
        endDate: '2026-12-18',
        daysCount: 5,
        reason: 'Congé annuel planifié de fin d’exercice.',
        attachmentFileId: null,
        attachmentFileName: null,
        status: 'pending',
        reviewedBy: null,
        reviewerName: null,
        reviewComment: '',
        createdAt: now,
      },
    ],
    evaluations: [
      {
        id: 'eval-2026-001',
        campaignTitle: 'Campagne d’évaluation annuelle 2026',
        memberId: 'mem-1',
        evaluatorName: 'Direction Exécutive AYIH',
        period: 'S2 2026',
        objectives: [
          {
            id: 'obj-1',
            title: 'Déploiement de la cohorte Leadership Jeunesse',
            target: '150 bénéficiaires formés',
            achievement: '164 bénéficiaires certifiés',
            score: 92,
          },
        ],
        selfAssessment: 'Atteinte des objectifs de cohorte et coordination fluide avec les partenaires pays.',
        managerAssessment: 'Excellente rigueur opérationnelle et leadership collaboratif.',
        score: 91,
        recommendations: 'Poursuivre l’harmonisation des indicateurs transversaux.',
        improvementPlan: 'Certification complémentaire en pilotage de portefeuille multi-bailleurs.',
        status: 'completed',
        createdAt: now,
      },
    ],
    trainingPrograms: [
      {
        id: 'trn-prog-1',
        title: 'Gouvernance associative & gestion axée sur les résultats',
        category: 'Management & Impact',
        description: 'Renforcement des capacités de pilotage stratégique et d’évaluation des projets.',
        objectives: 'Maîtriser les cadres logiques et le reporting institutionnel.',
        durationHours: 16,
        trainer: 'Cabinet Impact Afrique',
        createdAt: now,
      },
    ],
    trainingSessions: [
      {
        id: 'trn-sess-1',
        programId: 'trn-prog-1',
        sessionDate: '2026-12-10',
        location: 'Siège AYIH Dakar & Hybride',
        capacity: 25,
        status: 'planned',
        participants: [
          { memberId: 'mem-1', attendance: 'registered', evaluationScore: null, certificateIssued: false },
        ],
      },
    ],
    notifications: [],
    conversations: [],
    messages: [],
    sharedDocuments: [],
    usefulLinks: [
      {
        id: 'link-1',
        title: 'Portail Institutionnel AYIH',
        url: 'https://www.ayih-hub.org',
        category: 'Institutionnel',
        description: 'Site officiel de The African Youth Impact Hub.',
        createdAt: now,
      },
      {
        id: 'link-2',
        title: 'Charte Éthique & Procédures Internes',
        url: 'https://www.ayih-hub.org/governance',
        category: 'Gouvernance',
        description: 'Référentiel des procédures administratives et de conformité.',
        createdAt: now,
      },
    ],
    departmentOperations: [
      {
        id: 'op-fin-1',
        departmentId: 'dept-fin',
        moduleKey: 'dept_finance_budget',
        reference: 'BUD-2026-Q4',
        title: 'Dotation trimestrielle Programmes Jeunesse',
        category: 'Allocation budgétaire',
        amount: 24500000,
        currency: 'XOF',
        dueDate: '2026-12-20',
        status: 'validated',
        ownerName: 'Kwame Mensah',
        details: 'Enveloppe validée pour les activités de terrain et bourses d’incubation Q4.',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'op-prog-1',
        departmentId: 'dept-prog',
        moduleKey: 'dept_prog_projects',
        reference: 'PRG-2026-04',
        title: 'Cohorte Innovation Civique Afrique de l’Ouest',
        category: 'Programme phare',
        amount: null,
        currency: 'XOF',
        dueDate: '2026-12-15',
        status: 'submitted',
        ownerName: 'Aminata Diallo',
        details: 'Suivi des 120 jeunes porteurs de projets accompagnés sur 6 mois.',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'op-part-1',
        departmentId: 'dept-part',
        moduleKey: 'dept_part_conventions',
        reference: 'PART-2026-09',
        title: 'Convention cadre Alliance Panafricaine pour l’Emploi',
        category: 'Convention stratégique',
        amount: 50000000,
        currency: 'XOF',
        dueDate: '2027-01-30',
        status: 'validated',
        ownerName: 'Direction Partenariats',
        details: 'Renouvellement de la convention annuelle de cofinancement.',
        createdAt: now,
        updatedAt: now,
      },
    ],
    auditLogs: [
      {
        id: 'audit-init-1',
        actorId: null,
        actorName: 'Système AYIH',
        action: 'Initialisation du socle institutionnel',
        moduleKey: 'admin_audit',
        entityType: 'system',
        entityId: null,
        details: 'Départements, rôles modèles et référentiels initiaux chargés.',
        severity: 'info',
        createdAt: now,
      },
    ],
    aiInteractions: [],
  };
}

let cachedDb: PlatformDatabase | null = null;
let persistenceQueue: Promise<void> = Promise.resolve();
let persistenceError: Error | null = null;

export function getDb(): PlatformDatabase {
  ensureDirs();
  if (cachedDb) {
    return cachedDb;
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    cachedDb = initial;
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    cachedDb = JSON.parse(raw) as PlatformDatabase;
    return cachedDb;
  } catch {
    const fallback = createInitialDatabase();
    cachedDb = fallback;
    return cachedDb;
  }
}

export function saveDb(db: PlatformDatabase): void {
  ensureDirs();
  cachedDb = db;
  const tmpFile = DB_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const snapshot = JSON.parse(JSON.stringify(db)) as PlatformDatabase;
    for (const user of snapshot.users) {
      delete (user as Partial<typeof user>).passwordHash;
      delete (user as Partial<typeof user>).passwordSalt;
    }

    persistenceQueue = persistenceQueue
      .then(async () => {
        const { error } = await supabase
          .from('platform_state')
          .upsert({ id: 'primary', state: snapshot, updated_at: new Date().toISOString() });
        if (error) {
          throw new Error(`Échec de la sauvegarde Supabase : ${error.message}`);
        }
        persistenceError = null;
      })
      .catch((err: unknown) => {
        persistenceError = err instanceof Error ? err : new Error(String(err));
        console.error(persistenceError.message);
      });
  }
}

export async function waitForDbPersistence(): Promise<void> {
  await persistenceQueue;
  if (persistenceError) {
    throw persistenceError;
  }
}

export async function initializeDb(): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    getDb();
    return;
  }

  const { data, error } = await supabase
    .from('platform_state')
    .select('state')
    .eq('id', 'primary')
    .maybeSingle();
  if (error) {
    throw new Error(`Impossible de charger les données Supabase (vérifiez la migration) : ${error.message}`);
  }

  if (data?.state) {
    const restored = data.state as PlatformDatabase;
    for (const user of restored.users) {
      user.passwordHash = '';
      user.passwordSalt = '';
    }
    cachedDb = restored;
    ensureDirs();
    fs.writeFileSync(DB_FILE, JSON.stringify(restored, null, 2), 'utf8');
    return;
  }

  const initial = getDb();
  saveDb(initial);
  await waitForDbPersistence();
}

export function addAuditLog(
  db: PlatformDatabase,
  entry: {
    actorId: string | null;
    actorName: string;
    action: string;
    moduleKey: string;
    entityType: string;
    entityId?: string | null;
    details: string;
    severity?: 'info' | 'warning' | 'security';
  }
): void {
  db.auditLogs.unshift({
    id: crypto.randomUUID(),
    actorId: entry.actorId,
    actorName: entry.actorName,
    action: entry.action,
    moduleKey: entry.moduleKey,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    details: entry.details,
    severity: entry.severity ?? 'info',
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

export function pushNotification(
  db: PlatformDatabase,
  entry: {
    userId: string;
    title: string;
    message: string;
    category: 'hr' | 'security' | 'system' | 'message' | 'document';
    targetModule?: string | null;
    targetId?: string | null;
  }
): void {
  db.notifications.unshift({
    id: crypto.randomUUID(),
    userId: entry.userId,
    title: entry.title,
    message: entry.message,
    category: entry.category,
    targetModule: entry.targetModule ?? null,
    targetId: entry.targetId ?? null,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 1000) {
    db.notifications = db.notifications.slice(0, 1000);
  }
}

export async function saveUploadedFile(params: {
  fileName: string;
  mimeType: string;
  base64Content: string;
  ownerId: string | null;
  moduleKey: string;
}): Promise<StoredFile> {
  ensureDirs();
  const safeBaseName = path.basename(params.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const fileId = crypto.randomUUID();
  const storageKey = `${fileId}_${safeBaseName}`;
  const cleanBase64 = params.base64Content.includes(',')
    ? params.base64Content.split(',')[1]
    : params.base64Content;
  const buffer = Buffer.from(cleanBase64, 'base64');

  const supabase = getSupabaseAdmin();
  if (supabase && isSupabaseConfigured()) {
    const { error } = await supabase.storage
      .from('ayih-private-documents')
      .upload(storageKey, buffer, { contentType: params.mimeType, upsert: false });
    if (error) {
      throw new Error(`Échec du dépôt du fichier dans Supabase Storage : ${error.message}`);
    }
  }

  const resolvedPath = path.resolve(UPLOADS_DIR, storageKey);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Chemin de stockage invalide.');
  }
  fs.writeFileSync(resolvedPath, buffer);

  const db = getDb();
  const record: StoredFile = {
    id: fileId,
    fileName: safeBaseName,
    mimeType: params.mimeType || 'application/octet-stream',
    size: buffer.length,
    storageKey,
    ownerId: params.ownerId,
    moduleKey: params.moduleKey,
    createdAt: new Date().toISOString(),
  };
  db.files.push(record);
  saveDb(db);
  return record;
}

export async function readStoredFileBuffer(
  fileId: string
): Promise<{ record: StoredFile; buffer: Buffer } | null> {
  ensureDirs();
  const db = getDb();
  const record = db.files.find((f) => f.id === fileId);
  if (!record) return null;

  const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(record.storageKey));
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }

  if (fs.existsSync(resolvedPath)) {
    return { record, buffer: fs.readFileSync(resolvedPath) };
  }

  const supabase = getSupabaseAdmin();
  if (supabase && isSupabaseConfigured()) {
    const { data, error } = await supabase.storage
      .from('ayih-private-documents')
      .download(record.storageKey);
    if (!error && data) {
      const arrayBuf = await data.arrayBuffer();
      return { record, buffer: Buffer.from(arrayBuf) };
    }
  }
  return null;
}
