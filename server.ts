import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  addAuditLog,
  ADMIN_MODULE_KEYS,
  COMMON_MODULE_KEYS,
  getDb,
  HR_MODULE_KEYS,
  initializeDb,
  pushNotification,
  readStoredFileBuffer,
  saveDb,
  saveUploadedFile,
  waitForDbPersistence,
} from './server/store.ts';
import {
  AuthenticatedRequest,
  hashPassword,
  requireAuth,
  requireMasterAdmin,
  requirePermission,
  resolveUserByIdentifier,
  signSessionToken,
  toPublicUser,
  touchUserLogin,
  userHasPermission,
  verifyPassword,
} from './server/auth.ts';
import {
  createSupabaseAccount,
  getSupabasePublic,
  isSupabaseConfigured,
  syncSupabaseAccount,
  updateSupabasePassword,
} from './server/supabase.ts';
import {
  analyzeApplicationWithAi,
  generateHrSynthesis,
  runCentralAssistant,
} from './server/ai.ts';
import {
  ALL_OPERATIONAL_ACTIONS,
  ApplicationRecord,
  ContractRecord,
  Department,
  DepartmentOperation,
  DocumentTemplate,
  EvaluationRecord,
  InterviewRecord,
  LeaveRequestRecord,
  MemberRecord,
  OnboardingRecord,
  OperationalAction,
  RecruitmentCampaign,
  Role,
  SharedDocumentRecord,
  TrainingProgram,
  TrainingSession,
  UserAccount,
} from './server/types.ts';

const PORT = 3000;

async function startServer() {
  await initializeDb();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));
  app.use((_req, res, next) => {
    const sendJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      void waitForDbPersistence()
        .then(() => sendJson(body))
        .catch((err: unknown) => {
          console.error('Réponse suspendue : données non confirmées dans Supabase.', err);
          if (!res.headersSent) {
            res.status(503);
            sendJson({
              error: err instanceof Error ? err.message : 'Échec de la persistance dans Supabase.',
            });
          }
        });
      return res;
    }) as typeof res.json;
    next();
  });

  // --------------------------------------------------------------------------
  // HEALTH & BOOTSTRAP STATUS
  // --------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    const db = getDb();
    res.json({
      ok: true,
      supabaseConfigured: isSupabaseConfigured(),
      usersCount: db.users.length,
      departmentsCount: db.departments.length,
    });
  });

  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const db = getDb();
    const hasAdmin = db.users.some((u) => u.isMasterAdmin);
    res.json({
      needsSetup: !hasAdmin,
      supabaseConfigured: isSupabaseConfigured(),
      hasEnvPasscode: Boolean(process.env.AYIH_ADMIN_PASSCODE),
    });
  });

  app.post('/api/auth/bootstrap-admin', async (req, res) => {
    const db = getDb();
    const hasAdmin = db.users.some((u) => u.isMasterAdmin);
    if (hasAdmin) {
      res.status(403).json({ error: 'L’administrateur principal a déjà été configuré.' });
      return;
    }

    const { fullName, email, username, password } = req.body || {};
    if (!fullName || !email || !username || !password || String(password).length < 8) {
      res.status(400).json({
        error: 'Veuillez renseigner un nom complet, un e-mail, un identifiant et un mot de passe (8 caractères min.).',
      });
      return;
    }

    const expectedPasscode = process.env.AYIH_ADMIN_PASSCODE;
    if (expectedPasscode && req.body.passcode !== expectedPasscode) {
      res.status(403).json({ error: 'Code d’activation administrateur invalide.' });
      return;
    }

    const { hash, salt } = hashPassword(String(password));
    const now = new Date().toISOString();
    const masterRole = db.roles.find((r) => r.code === 'MASTER_ADMIN') || db.roles[0];
    const adminDept = db.departments.find((d) => d.code === 'ADMIN') || db.departments[0];

    const allModules = Array.from(
      new Set([
        ...COMMON_MODULE_KEYS,
        ...ADMIN_MODULE_KEYS,
        ...HR_MODULE_KEYS,
        ...db.departments.flatMap((d) => d.modules),
      ])
    );
    const allPerms: Record<string, OperationalAction[]> = {};
    for (const m of allModules) {
      allPerms[m] = [...ALL_OPERATIONAL_ACTIONS];
    }

    const adminUser: UserAccount = {
      id: crypto.randomUUID(),
      username: String(username).trim().toLowerCase(),
      email: String(email).trim().toLowerCase(),
      fullName: String(fullName).trim(),
      jobTitle: 'Administrateur Principal',
      departmentId: adminDept.id,
      roleId: masterRole.id,
      status: 'active',
      mustChangePassword: false,
      isMasterAdmin: true,
      aiEnabled: true,
      moduleAccess: allModules,
      operationalPermissions: allPerms,
      passwordHash: hash,
      passwordSalt: salt,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    };

    try {
      adminUser.id = await createSupabaseAccount(adminUser, String(password));
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Impossible de créer le compte dans Supabase.',
      });
      return;
    }

    db.users.push(adminUser);
    adminDept.headUserId = adminUser.id;

    addAuditLog(db, {
      actorId: adminUser.id,
      actorName: adminUser.fullName,
      action: 'Création initiale de l’administrateur principal',
      moduleKey: 'admin_users',
      entityType: 'user',
      entityId: adminUser.id,
      details: `Administrateur principal initialisé (${adminUser.username})`,
      severity: 'security',
    });

    saveDb(db);
    try {
      await waitForDbPersistence();
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Impossible de sauvegarder les données dans Supabase.',
      });
      return;
    }
    const token = signSessionToken(adminUser.id, 'full');
    res.status(201).json({
      token,
      user: toPublicUser(adminUser),
      departments: db.departments,
      roles: db.roles,
    });
  });

  // --------------------------------------------------------------------------
  // AUTHENTICATION & PROVISIONAL FIRST-LOGIN FLOW (§3.1 - §3.3)
  // --------------------------------------------------------------------------
  app.post('/api/auth/login', async (req, res) => {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      res.status(400).json({ error: 'Identifiant (ou e-mail) et mot de passe requis.' });
      return;
    }

    const user = resolveUserByIdentifier(String(identifier));
    if (!user) {
      res.status(401).json({ error: 'Identifiants incorrects.' });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Ce compte est actuellement suspendu. Contactez l’administrateur.' });
      return;
    }
    if (user.status === 'deactivated') {
      res.status(403).json({ error: 'Ce compte a été désactivé.' });
      return;
    }

    let valid = false;
    if (isSupabaseConfigured()) {
      const supabase = getSupabasePublic();
      if (!supabase) {
        res.status(503).json({ error: 'SUPABASE_ANON_KEY est requis pour vérifier les identifiants.' });
        return;
      }
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: user.email,
          password: String(password),
        });
        valid = !error;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de vérifier les identifiants avec Supabase.',
        });
        return;
      }
    } else {
      valid = verifyPassword(String(password), user.passwordHash, user.passwordSalt);
    }
    if (!valid) {
      const db = getDb();
      addAuditLog(db, {
        actorId: user.id,
        actorName: user.fullName,
        action: 'Tentative de connexion échouée',
        moduleKey: 'admin_audit',
        entityType: 'auth',
        entityId: user.id,
        details: `Mot de passe invalide pour ${user.username}`,
        severity: 'security',
      });
      saveDb(db);
      res.status(401).json({ error: 'Identifiants incorrects.' });
      return;
    }

    const db = getDb();
    if (user.mustChangePassword) {
      const provisionalToken = signSessionToken(user.id, 'provisional');
      addAuditLog(db, {
        actorId: user.id,
        actorName: user.fullName,
        action: 'Connexion provisoire (changement de mot de passe requis)',
        moduleKey: 'admin_audit',
        entityType: 'auth',
        entityId: user.id,
        details: `Première connexion détectée pour ${user.username}`,
        severity: 'info',
      });
      saveDb(db);
      res.json({
        provisional: true,
        provisionalToken,
        user: toPublicUser(user),
      });
      return;
    }

    touchUserLogin(user.id);
    const freshDb = getDb();
    addAuditLog(freshDb, {
      actorId: user.id,
      actorName: user.fullName,
      action: 'Connexion réussie',
      moduleKey: 'admin_audit',
      entityType: 'auth',
      entityId: user.id,
      details: `Session ouverte pour ${user.username}`,
      severity: 'info',
    });
    saveDb(freshDb);

    const token = signSessionToken(user.id, 'full');
    res.json({
      provisional: false,
      token,
      user: toPublicUser(user),
      departments: freshDb.departments,
      roles: freshDb.roles,
    });
  });

  app.post('/api/auth/change-provisional-password', requireAuth(true), async (req: AuthenticatedRequest, res) => {
    const { newPassword, confirmPassword } = req.body || {};
    if (!newPassword || String(newPassword).length < 8) {
      res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Les deux mots de passe ne correspondent pas.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'Compte introuvable.' });
      return;
    }

    const { hash, salt } = hashPassword(String(newPassword));
    if (isSupabaseConfigured()) {
      try {
        await updateSupabasePassword(user.id, String(newPassword));
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de mettre à jour le mot de passe Supabase.',
        });
        return;
      }
    }
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.mustChangePassword = false;
    user.updatedAt = new Date().toISOString();

    addAuditLog(db, {
      actorId: user.id,
      actorName: user.fullName,
      action: 'Définition du mot de passe définitif',
      moduleKey: 'admin_audit',
      entityType: 'auth',
      entityId: user.id,
      details: 'Mot de passe provisoire remplacé ; session provisoire fermée.',
      severity: 'security',
    });
    if (isSupabaseConfigured()) {
      try {
        await syncSupabaseAccount(user);
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de synchroniser le profil Supabase.',
        });
        return;
      }
    }
    saveDb(db);

    res.json({
      success: true,
      message:
        'Votre nouveau mot de passe a été enregistré. La session provisoire est fermée : veuillez vous reconnecter avec vos identifiants définitifs.',
    });
  });

  app.post('/api/auth/change-password', requireAuth(), async (req: AuthenticatedRequest, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 8) {
      res.status(400).json({ error: 'Mot de passe actuel et nouveau mot de passe (8 caractères min.) requis.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'La confirmation du mot de passe ne correspond pas.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(400).json({ error: 'Le mot de passe actuel est incorrect.' });
      return;
    }
    let currentPasswordValid = false;
    if (isSupabaseConfigured()) {
      const supabase = getSupabasePublic();
      if (!supabase) {
        res.status(503).json({ error: 'SUPABASE_ANON_KEY est requis pour vérifier le mot de passe actuel.' });
        return;
      }
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: user.email,
          password: String(currentPassword),
        });
        currentPasswordValid = !error;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de vérifier le mot de passe avec Supabase.',
        });
        return;
      }
    } else {
      currentPasswordValid = verifyPassword(String(currentPassword), user.passwordHash, user.passwordSalt);
    }
    if (!currentPasswordValid) {
      res.status(400).json({ error: 'Le mot de passe actuel est incorrect.' });
      return;
    }
    const { hash, salt } = hashPassword(String(newPassword));
    if (isSupabaseConfigured()) {
      try {
        await updateSupabasePassword(user.id, String(newPassword));
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de mettre à jour le mot de passe Supabase.',
        });
        return;
      }
    }
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.updatedAt = new Date().toISOString();
    addAuditLog(db, {
      actorId: user.id,
      actorName: user.fullName,
      action: 'Modification volontaire du mot de passe',
      moduleKey: 'admin_audit',
      entityType: 'auth',
      entityId: user.id,
      details: 'Mot de passe mis à jour depuis le profil utilisateur.',
      severity: 'security',
    });
    if (isSupabaseConfigured()) {
      try {
        await syncSupabaseAccount(user);
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de synchroniser le profil Supabase.',
        });
        return;
      }
    }
    saveDb(db);
    res.json({ success: true });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const { identifier } = req.body || {};
    if (!identifier) {
      res.status(400).json({ error: 'Veuillez indiquer votre identifiant ou adresse e-mail.' });
      return;
    }
    const user = resolveUserByIdentifier(String(identifier));
    const db = getDb();
    if (user) {
      const admins = db.users.filter((u) => u.isMasterAdmin);
      for (const admin of admins) {
        pushNotification(db, {
          userId: admin.id,
          title: 'Demande de réinitialisation d’accès',
          message: `${user.fullName} (${user.username}) a signalé un oubli de mot de passe.`,
          category: 'security',
          targetModule: 'admin_users',
          targetId: user.id,
        });
      }
      addAuditLog(db, {
        actorId: user.id,
        actorName: user.fullName,
        action: 'Demande de réinitialisation de mot de passe',
        moduleKey: 'admin_audit',
        entityType: 'auth',
        entityId: user.id,
        details: 'Notification transmise à l’administrateur principal.',
        severity: 'security',
      });
      saveDb(db);
    }
    res.json({
      success: true,
      message:
        'Si un compte correspond à cet identifiant, l’administrateur principal a été notifié pour réinitialiser vos accès en toute sécurité.',
    });
  });

  app.get('/api/auth/me', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    res.json({
      user: toPublicUser(req.user!),
      departments: db.departments,
      roles: db.roles,
    });
  });

  // --------------------------------------------------------------------------
  // PUBLIC RECRUITMENT PORTAL (NO AUTH REQUIRED FOR PUBLISHED CAMPAIGNS)
  // --------------------------------------------------------------------------
  app.get('/api/public/campaigns/:slug', (req, res) => {
    const db = getDb();
    const campaign = db.campaigns.find(
      (c) => c.slug === req.params.slug || c.id === req.params.slug || c.reference === req.params.slug
    );
    if (!campaign || campaign.status !== 'published') {
      res.status(404).json({ error: 'Cette campagne de recrutement est introuvable ou n’est plus ouverte.' });
      return;
    }
    const department = db.departments.find((d) => d.id === campaign.departmentId);
    res.json({ campaign, departmentName: department?.name || 'AYIH' });
  });

  app.post('/api/public/campaigns/:slug/apply', async (req, res) => {
    const db = getDb();
    const campaign = db.campaigns.find(
      (c) => c.slug === req.params.slug || c.id === req.params.slug
    );
    if (!campaign || campaign.status !== 'published') {
      res.status(404).json({ error: 'Campagne fermée ou introuvable.' });
      return;
    }

    const {
      fullName,
      email,
      phone,
      location,
      positionApplied,
      education,
      experience,
      motivation,
      skills,
      customAnswers,
      files,
    } = req.body || {};

    if (!fullName || !email) {
      res.status(400).json({ error: 'Le nom complet et l’adresse e-mail sont obligatoires.' });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const isDuplicate = db.applications.some(
      (a) => a.campaignId === campaign.id && a.email.toLowerCase() === normalizedEmail
    );

    const attachments: ApplicationRecord['attachments'] = [];
    if (Array.isArray(files)) {
      for (const f of files) {
        if (f?.fileName && f?.base64Content) {
          const saved = await saveUploadedFile({
            fileName: f.fileName,
            mimeType: f.mimeType || 'application/pdf',
            base64Content: f.base64Content,
            ownerId: null,
            moduleKey: 'hr_recruitment',
          });
          attachments.push({
            id: crypto.randomUUID(),
            docType: f.docType || 'Pièce jointe',
            fileId: saved.id,
            fileName: saved.fileName,
            mimeType: saved.mimeType,
            size: saved.size,
            uploadedAt: saved.createdAt,
          });
        }
      }
    }

    const freshDb = getDb();
    const seq = String(freshDb.applications.length + 1).padStart(3, '0');
    const now = new Date().toISOString();
    const newApp: ApplicationRecord = {
      id: crypto.randomUUID(),
      reference: `CAND-${new Date().getFullYear()}-${seq}`,
      campaignId: campaign.id,
      source: 'public_form',
      fullName: String(fullName).trim(),
      email: normalizedEmail,
      phone: String(phone || '').trim(),
      location: String(location || '').trim(),
      positionApplied: String(positionApplied || campaign.positions).trim(),
      education: String(education || '').trim(),
      experience: String(experience || '').trim(),
      motivation: String(motivation || '').trim(),
      skills: Array.isArray(skills)
        ? skills.map(String)
        : String(skills || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
      isComplete: Boolean(fullName && email && education && motivation),
      isDuplicate,
      stage: 'received',
      attachments,
      evaluations: [],
      aiAnalysis: null,
      customAnswers: customAnswers && typeof customAnswers === 'object' ? customAnswers : {},
      history: [{ date: now, action: 'Candidature soumise via le portail public', actor: String(fullName) }],
      createdAt: now,
      updatedAt: now,
    };

    freshDb.applications.unshift(newApp);

    // Notify HR recruitment users
    const hrUsers = freshDb.users.filter((u) => userHasPermission(u, 'hr_recruitment', 'view'));
    for (const u of hrUsers) {
      pushNotification(freshDb, {
        userId: u.id,
        title: 'Nouvelle candidature reçue',
        message: `${newApp.fullName} a postulé à "${campaign.title}" (${newApp.reference}).`,
        category: 'hr',
        targetModule: 'hr_recruitment',
        targetId: newApp.id,
      });
    }

    saveDb(freshDb);
    res.status(201).json({ reference: newApp.reference, application: newApp });
  });

  // --------------------------------------------------------------------------
  // FILES UPLOAD & AUTHENTICATED DOWNLOAD / PDF.JS STREAMING
  // --------------------------------------------------------------------------
  app.post('/api/files/upload', requireAuth(), async (req: AuthenticatedRequest, res) => {
    const { fileName, mimeType, base64Content, moduleKey } = req.body || {};
    if (!fileName || !base64Content) {
      res.status(400).json({ error: 'Fichier manquant.' });
      return;
    }
    const targetModule = String(moduleKey || 'documents');
    if (!userHasPermission(req.user!, targetModule, 'create') && !userHasPermission(req.user!, targetModule, 'edit')) {
      res.status(403).json({ error: 'Vous n’avez pas la permission de déposer des fichiers dans ce module.' });
      return;
    }
    try {
      const saved = await saveUploadedFile({
        fileName: String(fileName),
        mimeType: String(mimeType || 'application/octet-stream'),
        base64Content: String(base64Content),
        ownerId: req.user!.id,
        moduleKey: targetModule,
      });
      res.status(201).json(saved);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur lors du dépôt du fichier.' });
    }
  });

  app.get('/api/files/:id/content', requireAuth(), async (req: AuthenticatedRequest, res) => {
    const found = await readStoredFileBuffer(req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }

    const { record, buffer } = found;
    const isDownload = req.query.download === '1';
    const requiredAction: OperationalAction = isDownload ? 'download' : 'view';

    if (!userHasPermission(req.user!, record.moduleKey, requiredAction)) {
      res.status(403).json({
        error: isDownload
          ? 'Vous ne disposez pas de l’autorisation de téléchargement pour ce document.'
          : 'Accès non autorisé à ce document.',
      });
      return;
    }

    res.setHeader('Content-Type', record.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${record.fileName}"`
    );
    res.send(buffer);
  });

  // --------------------------------------------------------------------------
  // DASHBOARD & DIRECTORY
  // --------------------------------------------------------------------------
  app.get('/api/dashboard', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = req.user!;
    const dept = db.departments.find((d) => d.id === user.departmentId);

    const activeUsers = db.users.filter((u) => u.status === 'active').length;
    const suspendedUsers = db.users.filter((u) => u.status === 'suspended').length;
    const deptDistribution = db.departments.map((d) => ({
      departmentId: d.id,
      departmentName: d.name,
      code: d.code,
      usersCount: db.users.filter((u) => u.departmentId === d.id).length,
      membersCount: db.members.filter((m) => m.departmentId === d.id && m.status === 'active').length,
    }));

    const today = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10);
    const expiringContracts = db.contracts.filter(
      (c) => c.endDate && c.endDate >= today && c.endDate <= in30Days && c.signatureStatus !== 'archived'
    ).length;

    res.json({
      department: dept,
      adminStats: user.isMasterAdmin
        ? {
            totalUsers: db.users.length,
            activeUsers,
            suspendedUsers,
            activeDepartments: db.departments.filter((d) => d.isActive).length,
            deptDistribution,
            securityEvents: db.auditLogs.filter((l) => l.severity === 'security').slice(0, 8),
            recentActivity: db.auditLogs.slice(0, 10),
          }
        : null,
      hrStats: {
        activeMembers: db.members.filter((m) => m.status === 'active').length,
        publishedCampaigns: db.campaigns.filter((c) => c.status === 'published').length,
        totalApplications: db.applications.length,
        onboardingInProgress: db.onboarding.filter((o) => o.status !== 'member_created').length,
        expiringContracts,
        pendingLeaves: db.leaveRequests.filter((l) => l.status === 'pending').length,
        plannedTrainings: db.trainingSessions.filter((s) => s.status === 'planned').length,
      },
      departmentOperations: db.departmentOperations.filter(
        (op) => user.isMasterAdmin || op.departmentId === user.departmentId
      ),
      unreadNotifications: db.notifications.filter((n) => n.userId === user.id && !n.isRead).length,
    });
  });

  app.get('/api/directory/users', requireAuth(), (_req, res) => {
    const db = getDb();
    res.json(
      db.users
        .filter((u) => u.status === 'active')
        .map((u) => ({
          id: u.id,
          fullName: u.fullName,
          username: u.username,
          email: u.email,
          jobTitle: u.jobTitle,
          departmentId: u.departmentId,
        }))
    );
  });

  // --------------------------------------------------------------------------
  // ADMINISTRATION PRINCIPALE (USERS, DEPARTMENTS, ROLES, AUDIT)
  // --------------------------------------------------------------------------
  app.get('/api/admin/users', requireAuth(), requirePermission('admin_users', 'view'), (_req, res) => {
    const db = getDb();
    res.json(db.users.map(toPublicUser));
  });

  app.post('/api/admin/users', requireAuth(), requirePermission('admin_users', 'create'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const {
      fullName,
      email,
      username,
      departmentId,
      jobTitle,
      roleId,
      status,
      temporaryPassword,
      moduleAccess,
      operationalPermissions,
      aiEnabled,
    } = req.body || {};

    if (!fullName || !email || !username || !departmentId || !roleId || !temporaryPassword) {
      res.status(400).json({ error: 'Tous les champs obligatoires du compte doivent être renseignés.' });
      return;
    }

    const normEmail = String(email).trim().toLowerCase();
    const normUser = String(username).trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === normEmail || u.username.toLowerCase() === normUser)) {
      res.status(409).json({ error: 'Un compte existe déjà avec cet identifiant ou cette adresse e-mail.' });
      return;
    }

    const role = db.roles.find((r) => r.id === roleId);
    const { hash, salt } = hashPassword(String(temporaryPassword));
    const now = new Date().toISOString();

    const newUser: UserAccount = {
      id: crypto.randomUUID(),
      username: normUser,
      email: normEmail,
      fullName: String(fullName).trim(),
      jobTitle: String(jobTitle || 'Collaborateur').trim(),
      departmentId: String(departmentId),
      roleId: String(roleId),
      status: status === 'suspended' ? 'suspended' : 'active',
      mustChangePassword: true,
      isMasterAdmin: false,
      aiEnabled: aiEnabled !== false,
      moduleAccess: Array.isArray(moduleAccess) ? moduleAccess : role?.defaultModules || ['dashboard'],
      operationalPermissions:
        operationalPermissions && typeof operationalPermissions === 'object'
          ? operationalPermissions
          : role?.defaultPermissions || { dashboard: ['view'] },
      passwordHash: hash,
      passwordSalt: salt,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };

    try {
      newUser.id = await createSupabaseAccount(newUser, String(temporaryPassword));
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Impossible de créer le compte dans Supabase.',
      });
      return;
    }

    db.users.push(newUser);
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création d’un compte utilisateur',
      moduleKey: 'admin_users',
      entityType: 'user',
      entityId: newUser.id,
      details: `Compte créé pour ${newUser.fullName} (${newUser.username}) avec mot de passe provisoire.`,
      severity: 'security',
    });
    saveDb(db);
    try {
      await waitForDbPersistence();
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Impossible de sauvegarder les données dans Supabase.',
      });
      return;
    }
    res.status(201).json(toPublicUser(newUser));
  });

  app.patch('/api/admin/users/:id', requireAuth(), requirePermission('admin_users', 'edit'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    const {
      fullName,
      email,
      username,
      departmentId,
      jobTitle,
      roleId,
      status,
      moduleAccess,
      operationalPermissions,
      aiEnabled,
    } = req.body || {};

    if (fullName) user.fullName = String(fullName).trim();
    if (email) user.email = String(email).trim().toLowerCase();
    if (username) user.username = String(username).trim().toLowerCase();
    if (departmentId) user.departmentId = String(departmentId);
    if (jobTitle) user.jobTitle = String(jobTitle).trim();
    if (roleId) user.roleId = String(roleId);
    if (status && !user.isMasterAdmin) user.status = status;
    if (Array.isArray(moduleAccess)) user.moduleAccess = moduleAccess;
    if (operationalPermissions && typeof operationalPermissions === 'object') {
      user.operationalPermissions = operationalPermissions;
    }
    if (typeof aiEnabled === 'boolean') user.aiEnabled = aiEnabled;
    user.updatedAt = new Date().toISOString();

    if (isSupabaseConfigured()) {
      try {
        await syncSupabaseAccount(user);
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de synchroniser le compte Supabase.',
        });
        return;
      }
    }

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Mise à jour des accès et du profil utilisateur',
      moduleKey: 'admin_users',
      entityType: 'user',
      entityId: user.id,
      details: `Modification effectuée sur ${user.fullName} (${user.username})`,
      severity: 'security',
    });
    saveDb(db);
    res.json(toPublicUser(user));
  });

  app.post('/api/admin/users/:id/reset-password', requireAuth(), requirePermission('admin_users', 'edit'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }
    const { temporaryPassword } = req.body || {};
    if (!temporaryPassword || String(temporaryPassword).length < 8) {
      res.status(400).json({ error: 'Un mot de passe provisoire d’au moins 8 caractères est requis.' });
      return;
    }
    if (isSupabaseConfigured()) {
      try {
        await updateSupabasePassword(user.id, String(temporaryPassword));
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Impossible de réinitialiser le mot de passe Supabase.',
        });
        return;
      }
    }
    const { hash, salt } = hashPassword(String(temporaryPassword));
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.mustChangePassword = true;
    user.updatedAt = new Date().toISOString();

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Réinitialisation de mot de passe provisoire',
      moduleKey: 'admin_users',
      entityType: 'user',
      entityId: user.id,
      details: `Accès réinitialisés pour ${user.username}`,
      severity: 'security',
    });
    saveDb(db);
    res.json({ success: true });
  });

  app.get('/api/admin/departments', requireAuth(), (_req, res) => {
    const db = getDb();
    res.json(db.departments);
  });

  app.post('/api/admin/departments', requireAuth(), requirePermission('admin_departments', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { code, name, description, headUserId, modules } = req.body || {};
    if (!code || !name) {
      res.status(400).json({ error: 'Le code et le nom du département sont requis.' });
      return;
    }
    const cleanCode = String(code).trim().toUpperCase();
    const defaultOpKey = `dept_${cleanCode.toLowerCase()}_operations`;
    const newDept: Department = {
      id: `dept-${crypto.randomUUID().slice(0, 8)}`,
      code: cleanCode,
      name: String(name).trim(),
      description: String(description || '').trim(),
      headUserId: headUserId || null,
      isActive: true,
      modules: Array.isArray(modules) && modules.length > 0 ? modules : [defaultOpKey],
      createdAt: new Date().toISOString(),
    };
    db.departments.push(newDept);
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création de département',
      moduleKey: 'admin_departments',
      entityType: 'department',
      entityId: newDept.id,
      details: `Nouveau département créé : ${newDept.name} (${newDept.code})`,
    });
    saveDb(db);
    res.status(201).json(newDept);
  });

  app.patch('/api/admin/departments/:id', requireAuth(), requirePermission('admin_departments', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const dept = db.departments.find((d) => d.id === req.params.id);
    if (!dept) {
      res.status(404).json({ error: 'Département introuvable.' });
      return;
    }
    const { name, description, headUserId, isActive, modules } = req.body || {};
    if (name) dept.name = String(name).trim();
    if (description !== undefined) dept.description = String(description);
    if (headUserId !== undefined) dept.headUserId = headUserId || null;
    if (typeof isActive === 'boolean') dept.isActive = isActive;
    if (Array.isArray(modules)) dept.modules = modules;

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Modification de département',
      moduleKey: 'admin_departments',
      entityType: 'department',
      entityId: dept.id,
      details: `Département mis à jour : ${dept.name}`,
    });
    saveDb(db);
    res.json(dept);
  });

  app.get('/api/admin/roles', requireAuth(), (_req, res) => {
    const db = getDb();
    res.json(db.roles);
  });

  app.post('/api/admin/roles', requireAuth(), requirePermission('admin_roles', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { code, name, description, defaultModules, defaultPermissions } = req.body || {};
    if (!code || !name) {
      res.status(400).json({ error: 'Le code et le nom du rôle sont requis.' });
      return;
    }
    const newRole: Role = {
      id: `role-${crypto.randomUUID().slice(0, 8)}`,
      code: String(code).trim().toUpperCase(),
      name: String(name).trim(),
      description: String(description || '').trim(),
      isSystem: false,
      defaultModules: Array.isArray(defaultModules) ? defaultModules : ['dashboard'],
      defaultPermissions: defaultPermissions || { dashboard: ['view'] },
      createdAt: new Date().toISOString(),
    };
    db.roles.push(newRole);
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création d’un modèle de rôle',
      moduleKey: 'admin_roles',
      entityType: 'role',
      entityId: newRole.id,
      details: `Rôle créé : ${newRole.name}`,
      severity: 'security',
    });
    saveDb(db);
    res.status(201).json(newRole);
  });

  app.patch('/api/admin/roles/:id', requireAuth(), requirePermission('admin_roles', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const role = db.roles.find((r) => r.id === req.params.id);
    if (!role) {
      res.status(404).json({ error: 'Rôle introuvable.' });
      return;
    }
    const { name, description, defaultModules, defaultPermissions } = req.body || {};
    if (name) role.name = String(name).trim();
    if (description !== undefined) role.description = String(description);
    if (Array.isArray(defaultModules)) role.defaultModules = defaultModules;
    if (defaultPermissions && typeof defaultPermissions === 'object') {
      role.defaultPermissions = defaultPermissions;
    }
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Modification d’un modèle de rôle',
      moduleKey: 'admin_roles',
      entityType: 'role',
      entityId: role.id,
      details: `Permissions par défaut mises à jour pour ${role.name}`,
      severity: 'security',
    });
    saveDb(db);
    res.json(role);
  });

  app.get('/api/admin/audit-logs', requireAuth(), requirePermission('admin_audit', 'view'), (_req, res) => {
    const db = getDb();
    res.json(db.auditLogs);
  });

  // --------------------------------------------------------------------------
  // HR MODULE 1: MEMBRES (hr_members)
  // --------------------------------------------------------------------------
  app.get('/api/hr/members', requireAuth(), requirePermission('hr_members', 'view'), (_req, res) => {
    const db = getDb();
    res.json(db.members);
  });

  app.post('/api/hr/members', requireAuth(), requirePermission('hr_members', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const {
      fullName,
      email,
      phone,
      address,
      jobTitle,
      departmentId,
      engagementType,
      entryDate,
      managerName,
      userId,
      leaveBalanceDays,
    } = req.body || {};

    if (!fullName || !email || !jobTitle || !departmentId || !engagementType || !entryDate) {
      res.status(400).json({ error: 'Champs obligatoires manquants pour enregistrer le membre.' });
      return;
    }

    const now = new Date().toISOString();
    const seq = String(db.members.length + 1).padStart(3, '0');
    const newMember: MemberRecord = {
      id: crypto.randomUUID(),
      memberCode: `AYIH-MEM-${new Date().getFullYear()}-${seq}`,
      userId: userId || null,
      onboardingId: null,
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
      phone: String(phone || '').trim(),
      address: String(address || '').trim(),
      jobTitle: String(jobTitle).trim(),
      departmentId: String(departmentId),
      engagementType,
      entryDate: String(entryDate),
      managerName: String(managerName || '').trim(),
      status: 'active',
      leaveBalanceDays: Number(leaveBalanceDays ?? 24),
      documents: [],
      history: [
        {
          date: now,
          action: 'Création manuelle de la fiche membre',
          actor: req.user!.fullName,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    db.members.unshift(newMember);
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création fiche membre',
      moduleKey: 'hr_members',
      entityType: 'member',
      entityId: newMember.id,
      details: `${newMember.fullName} (${newMember.memberCode})`,
    });
    saveDb(db);
    res.status(201).json(newMember);
  });

  app.patch('/api/hr/members/:id', requireAuth(), requirePermission('hr_members', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Membre introuvable.' });
      return;
    }
    const fields = [
      'fullName',
      'email',
      'phone',
      'address',
      'jobTitle',
      'departmentId',
      'engagementType',
      'entryDate',
      'managerName',
      'status',
      'userId',
      'leaveBalanceDays',
    ] as const;

    for (const f of fields) {
      if (req.body[f] !== undefined) {
        (member as unknown as Record<string, unknown>)[f] = req.body[f];
      }
    }
    member.updatedAt = new Date().toISOString();
    member.history.unshift({
      date: member.updatedAt,
      action: 'Mise à jour des informations du membre',
      actor: req.user!.fullName,
    });
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Modification fiche membre',
      moduleKey: 'hr_members',
      entityType: 'member',
      entityId: member.id,
      details: `${member.fullName} (${member.status})`,
    });
    saveDb(db);
    res.json(member);
  });

  app.post('/api/hr/members/:id/documents', requireAuth(), requirePermission('hr_members', 'edit'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Membre introuvable.' });
      return;
    }
    const { title, fileName, mimeType, base64Content } = req.body || {};
    if (!fileName || !base64Content) {
      res.status(400).json({ error: 'Document manquant.' });
      return;
    }
    const stored = await saveUploadedFile({
      fileName: String(fileName),
      mimeType: String(mimeType || 'application/pdf'),
      base64Content: String(base64Content),
      ownerId: req.user!.id,
      moduleKey: 'hr_members',
    });

    const freshDb = getDb();
    const target = freshDb.members.find((m) => m.id === req.params.id)!;
    target.documents.unshift({
      id: crypto.randomUUID(),
      title: String(title || stored.fileName),
      fileId: stored.id,
      fileName: stored.fileName,
      mimeType: stored.mimeType,
      uploadedAt: stored.createdAt,
    });
    target.history.unshift({
      date: stored.createdAt,
      action: `Ajout document administratif : ${title || stored.fileName}`,
      actor: req.user!.fullName,
    });
    saveDb(freshDb);
    res.status(201).json(target);
  });

  // --------------------------------------------------------------------------
  // HR MODULE 2: RECRUTEMENT (hr_recruitment)
  // --------------------------------------------------------------------------
  app.get('/api/hr/templates', requireAuth(), requirePermission('hr_recruitment', 'view'), (_req, res) => {
    res.json(getDb().templates);
  });

  app.post('/api/hr/templates', requireAuth(), requirePermission('hr_recruitment', 'create'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const {
      name,
      category,
      organizationName,
      headerText,
      footerText,
      contactInfo,
      primaryColor,
      bodyTemplate,
      wordFile,
      letterheadFile,
    } = req.body || {};

    if (!name) {
      res.status(400).json({ error: 'Le nom du modèle est requis.' });
      return;
    }

    let letterheadFileId: string | null = null;
    if (letterheadFile?.base64Content && letterheadFile?.fileName) {
      const saved = await saveUploadedFile({
        fileName: letterheadFile.fileName,
        mimeType: letterheadFile.mimeType || 'image/png',
        base64Content: letterheadFile.base64Content,
        ownerId: req.user!.id,
        moduleKey: 'hr_recruitment',
      });
      letterheadFileId = saved.id;
    }

    let wordTemplateFileId: string | null = null;
    if (wordFile?.base64Content && wordFile?.fileName) {
      const saved = await saveUploadedFile({
        fileName: wordFile.fileName,
        mimeType:
          wordFile.mimeType ||
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        base64Content: wordFile.base64Content,
        ownerId: req.user!.id,
        moduleKey: 'hr_recruitment',
      });
      wordTemplateFileId = saved.id;
    }

    const freshDb = getDb();
    const newTpl: DocumentTemplate = {
      id: crypto.randomUUID(),
      name: String(name).trim(),
      category: category || 'recruitment_call',
      organizationName: String(organizationName || 'The African Youth Impact Hub (AYIH)'),
      headerText: String(headerText || 'APPEL OFFICIEL À CANDIDATURES'),
      footerText: String(footerText || 'The African Youth Impact Hub (AYIH)'),
      contactInfo: String(contactInfo || 'rh@ayih-hub.org'),
      primaryColor: String(primaryColor || '#0B2545'),
      letterheadFileId,
      wordTemplateFileId,
      bodyTemplate: String(bodyTemplate || ''),
      createdAt: new Date().toISOString(),
    };
    freshDb.templates.unshift(newTpl);
    saveDb(freshDb);
    res.status(201).json(newTpl);
  });

  app.get('/api/hr/campaigns', requireAuth(), requirePermission('hr_recruitment', 'view'), (_req, res) => {
    const db = getDb();
    res.json({
      campaigns: db.campaigns,
      applications: db.applications,
      interviews: db.interviews,
      templates: db.templates,
    });
  });

  app.post('/api/hr/campaigns', requireAuth(), requirePermission('hr_recruitment', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const {
      title,
      reference,
      presentation,
      objectives,
      positions,
      slotsCount,
      missions,
      responsibilities,
      profileRequired,
      qualifications,
      skills,
      eligibility,
      requiredDocuments,
      openDate,
      closeDate,
      departmentId,
      templateId,
      criteria,
      customFormFields,
    } = req.body || {};

    if (!title || !positions || !openDate || !closeDate) {
      res.status(400).json({ error: 'Intitulé, poste/domaine et dates d’ouverture/clôture requis.' });
      return;
    }

    const now = new Date().toISOString();
    const slugBase = String(title)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const seq = String(db.campaigns.length + 1).padStart(2, '0');

    const newCampaign: RecruitmentCampaign = {
      id: crypto.randomUUID(),
      reference: String(reference || `REC-AYIH-${new Date().getFullYear()}-${seq}`),
      slug: `${slugBase}-${Date.now().toString(36).slice(-4)}`,
      title: String(title).trim(),
      presentation: String(presentation || '').trim(),
      objectives: String(objectives || '').trim(),
      positions: String(positions).trim(),
      slotsCount: Number(slotsCount || 1),
      missions: String(missions || '').trim(),
      responsibilities: String(responsibilities || '').trim(),
      profileRequired: String(profileRequired || '').trim(),
      qualifications: String(qualifications || '').trim(),
      skills: String(skills || '').trim(),
      eligibility: String(eligibility || '').trim(),
      requiredDocuments: Array.isArray(requiredDocuments)
        ? requiredDocuments
        : ['CV détaillé (PDF)', 'Lettre de motivation (PDF)'],
      openDate: String(openDate),
      closeDate: String(closeDate),
      managerId: req.user!.id,
      departmentId: String(departmentId || req.user!.departmentId),
      templateId: templateId || db.templates[0]?.id || null,
      status: 'draft',
      customFormFields: Array.isArray(customFormFields) ? customFormFields : [],
      criteria: Array.isArray(criteria) && criteria.length > 0
        ? criteria
        : [
            { id: 'c1', label: 'Compétences techniques & profil', weight: 40 },
            { id: 'c2', label: 'Expérience pertinente', weight: 35 },
            { id: 'c3', label: 'Motivation & valeurs AYIH', weight: 25 },
          ],
      createdAt: now,
      updatedAt: now,
    };

    db.campaigns.unshift(newCampaign);
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création campagne de recrutement',
      moduleKey: 'hr_recruitment',
      entityType: 'campaign',
      entityId: newCampaign.id,
      details: `${newCampaign.title} (${newCampaign.reference})`,
    });
    saveDb(db);
    res.status(201).json(newCampaign);
  });

  app.patch('/api/hr/campaigns/:id', requireAuth(), requirePermission('hr_recruitment', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campagne introuvable.' });
      return;
    }

    const allowedKeys = [
      'title',
      'reference',
      'presentation',
      'objectives',
      'positions',
      'slotsCount',
      'missions',
      'responsibilities',
      'profileRequired',
      'qualifications',
      'skills',
      'eligibility',
      'requiredDocuments',
      'openDate',
      'closeDate',
      'departmentId',
      'templateId',
      'status',
      'customFormFields',
      'criteria',
    ] as const;

    for (const k of allowedKeys) {
      if (req.body[k] !== undefined) {
        (campaign as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    campaign.updatedAt = new Date().toISOString();

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: `Mise à jour campagne (${campaign.status})`,
      moduleKey: 'hr_recruitment',
      entityType: 'campaign',
      entityId: campaign.id,
      details: campaign.title,
    });
    saveDb(db);
    res.json(campaign);
  });

  app.post('/api/hr/campaigns/:id/duplicate', requireAuth(), requirePermission('hr_recruitment', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const source = db.campaigns.find((c) => c.id === req.params.id);
    if (!source) {
      res.status(404).json({ error: 'Campagne introuvable.' });
      return;
    }
    const now = new Date().toISOString();
    const seq = String(db.campaigns.length + 1).padStart(2, '0');
    const copy: RecruitmentCampaign = {
      ...JSON.parse(JSON.stringify(source)),
      id: crypto.randomUUID(),
      reference: `${source.reference}-COP-${seq}`,
      slug: `${source.slug}-copie-${Date.now().toString(36).slice(-3)}`,
      title: `${source.title} (Copie)`,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    db.campaigns.unshift(copy);
    saveDb(db);
    res.status(201).json(copy);
  });

  app.post('/api/hr/applications', requireAuth(), requirePermission('hr_recruitment', 'create'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const {
      campaignId,
      fullName,
      email,
      phone,
      location,
      positionApplied,
      education,
      experience,
      motivation,
      skills,
      attachment,
    } = req.body || {};
    if (!campaignId || !fullName || !email) {
      res.status(400).json({ error: 'Campagne, nom complet et e-mail requis.' });
      return;
    }

    const attachments: ApplicationRecord['attachments'] = [];
    if (attachment?.fileName && attachment?.base64Content) {
      const saved = await saveUploadedFile({
        fileName: attachment.fileName,
        mimeType: attachment.mimeType || 'application/pdf',
        base64Content: attachment.base64Content,
        ownerId: req.user!.id,
        moduleKey: 'hr_recruitment',
      });
      attachments.push({
        id: crypto.randomUUID(),
        docType: 'CV',
        fileId: saved.id,
        fileName: saved.fileName,
        mimeType: saved.mimeType,
        size: saved.size,
        uploadedAt: saved.createdAt,
      });
    }

    const freshDb = getDb();
    const normEmail = String(email).trim().toLowerCase();
    const isDuplicate = freshDb.applications.some(
      (a) => a.campaignId === campaignId && a.email.toLowerCase() === normEmail
    );
    const seq = String(freshDb.applications.length + 1).padStart(3, '0');
    const now = new Date().toISOString();
    const record: ApplicationRecord = {
      id: crypto.randomUUID(),
      reference: `CAND-${new Date().getFullYear()}-${seq}`,
      campaignId: String(campaignId),
      source: 'manual',
      fullName: String(fullName).trim(),
      email: normEmail,
      phone: String(phone || '').trim(),
      location: String(location || '').trim(),
      positionApplied: String(positionApplied || '').trim(),
      education: String(education || '').trim(),
      experience: String(experience || '').trim(),
      motivation: String(motivation || '').trim(),
      skills: Array.isArray(skills) ? skills : [],
      isComplete: Boolean(fullName && email && education),
      isDuplicate,
      stage: 'received',
      attachments,
      evaluations: [],
      aiAnalysis: null,
      customAnswers: {},
      history: [{ date: now, action: 'Saisie manuelle du dossier', actor: req.user!.fullName }],
      createdAt: now,
      updatedAt: now,
    };
    freshDb.applications.unshift(record);
    saveDb(freshDb);
    res.status(201).json(record);
  });

  app.post('/api/hr/applications/bulk-import', requireAuth(), requirePermission('hr_recruitment', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { campaignId, source, rows } = req.body || {};
    if (!campaignId || !Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Campagne et lignes à importer requises.' });
      return;
    }

    let importedCount = 0;
    let duplicateCount = 0;
    let incompleteCount = 0;
    const now = new Date().toISOString();

    for (const row of rows) {
      const email = String(row.email || '').trim().toLowerCase();
      const fullName = String(row.fullName || '').trim();
      if (!fullName || !email) {
        incompleteCount++;
        continue;
      }
      const isDuplicate = db.applications.some(
        (a) => a.campaignId === campaignId && a.email.toLowerCase() === email
      );
      if (isDuplicate) duplicateCount++;

      const seq = String(db.applications.length + 1).padStart(3, '0');
      const isComplete = Boolean(fullName && email && row.education && row.experience);
      if (!isComplete) incompleteCount++;

      db.applications.unshift({
        id: crypto.randomUUID(),
        reference: `CAND-${new Date().getFullYear()}-${seq}`,
        campaignId: String(campaignId),
        source: source === 'csv_import' ? 'csv_import' : 'excel_import',
        fullName,
        email,
        phone: String(row.phone || '').trim(),
        location: String(row.location || '').trim(),
        positionApplied: String(row.positionApplied || '').trim(),
        education: String(row.education || '').trim(),
        experience: String(row.experience || '').trim(),
        motivation: String(row.motivation || '').trim(),
        skills: String(row.skills || '')
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean),
        isComplete,
        isDuplicate,
        stage: 'received',
        attachments: [],
        evaluations: [],
        aiAnalysis: null,
        customAnswers: {},
        history: [{ date: now, action: `Importation (${source || 'excel'})`, actor: req.user!.fullName }],
        createdAt: now,
        updatedAt: now,
      });
      importedCount++;
    }

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Importation groupée de candidatures',
      moduleKey: 'hr_recruitment',
      entityType: 'application_batch',
      entityId: String(campaignId),
      details: `${importedCount} importées, ${duplicateCount} doublons détectés, ${incompleteCount} dossiers incomplets.`,
    });
    saveDb(db);
    res.status(201).json({ importedCount, duplicateCount, incompleteCount });
  });

  app.post('/api/hr/applications/:id/evaluate', requireAuth(), requirePermission('hr_recruitment', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const appRec = db.applications.find((a) => a.id === req.params.id);
    if (!appRec) {
      res.status(404).json({ error: 'Candidature introuvable.' });
      return;
    }
    const { criteriaScores, comment, stage } = req.body || {};
    const campaign = db.campaigns.find((c) => c.id === appRec.campaignId);
    let totalScore = 0;
    if (campaign && criteriaScores) {
      const totalWeight = campaign.criteria.reduce((acc, c) => acc + c.weight, 0) || 100;
      for (const crit of campaign.criteria) {
        const s = Number(criteriaScores[crit.id] || 0);
        totalScore += (s * crit.weight) / totalWeight;
      }
      totalScore = Math.round(totalScore * 10) / 10;
    }

    const now = new Date().toISOString();
    appRec.evaluations.unshift({
      id: crypto.randomUUID(),
      evaluatorId: req.user!.id,
      evaluatorName: req.user!.fullName,
      criteriaScores: criteriaScores || {},
      totalScore,
      comment: String(comment || ''),
      createdAt: now,
    });
    if (stage) {
      appRec.stage = stage;
    } else if (appRec.stage === 'received') {
      appRec.stage = 'preselected';
    }
    appRec.updatedAt = now;
    appRec.history.unshift({
      date: now,
      action: `Évaluation présélection (${totalScore}/20)`,
      actor: req.user!.fullName,
    });
    saveDb(db);
    res.json(appRec);
  });

  app.post('/api/hr/interviews', requireAuth(), requirePermission('hr_recruitment', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { applicationId, scheduledAt, locationOrLink, evaluators } = req.body || {};
    const appRec = db.applications.find((a) => a.id === applicationId);
    if (!appRec || !scheduledAt) {
      res.status(400).json({ error: 'Candidature et date d’entretien requises.' });
      return;
    }
    const interview: InterviewRecord = {
      id: crypto.randomUUID(),
      applicationId: appRec.id,
      campaignId: appRec.campaignId,
      scheduledAt: String(scheduledAt),
      locationOrLink: String(locationOrLink || 'Visioconférence AYIH'),
      evaluators: Array.isArray(evaluators) ? evaluators : [req.user!.fullName],
      gridScores: {},
      finalScore: null,
      notes: '',
      aiSynthesis: null,
      decision: 'pending',
      status: 'scheduled',
      createdAt: new Date().toISOString(),
    };
    db.interviews.unshift(interview);
    appRec.stage = 'interview';
    appRec.history.unshift({
      date: new Date().toISOString(),
      action: `Entretien programmé le ${scheduledAt}`,
      actor: req.user!.fullName,
    });
    saveDb(db);
    res.status(201).json(interview);
  });

  app.patch('/api/hr/interviews/:id', requireAuth(), requirePermission('hr_recruitment', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const interview = db.interviews.find((i) => i.id === req.params.id);
    if (!interview) {
      res.status(404).json({ error: 'Entretien introuvable.' });
      return;
    }
    const { gridScores, finalScore, notes, decision, status } = req.body || {};
    if (gridScores) interview.gridScores = gridScores;
    if (finalScore !== undefined) interview.finalScore = Number(finalScore);
    if (notes !== undefined) interview.notes = String(notes);
    if (decision) interview.decision = decision;
    if (status) interview.status = status;
    saveDb(db);
    res.json(interview);
  });

  app.post('/api/hr/applications/:id/decision', requireAuth(), requirePermission('hr_recruitment', 'validate'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const appRec = db.applications.find((a) => a.id === req.params.id);
    if (!appRec) {
      res.status(404).json({ error: 'Candidature introuvable.' });
      return;
    }
    const { decision } = req.body || {};
    if (!['selected', 'waitlist', 'rejected'].includes(decision)) {
      res.status(400).json({ error: 'Décision invalide.' });
      return;
    }
    const now = new Date().toISOString();
    appRec.stage = decision;
    appRec.updatedAt = now;
    appRec.history.unshift({
      date: now,
      action: `Décision finale validée : ${
        decision === 'selected' ? 'Retenu(e)' : decision === 'waitlist' ? "Liste d'attente" : 'Non retenu(e)'
      }`,
      actor: req.user!.fullName,
    });
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Validation décision de recrutement',
      moduleKey: 'hr_recruitment',
      entityType: 'application',
      entityId: appRec.id,
      details: `${appRec.fullName} -> ${decision}`,
    });
    saveDb(db);
    res.json(appRec);
  });

  // Transfer selected candidate -> Onboarding (NEVER directly to Member!)
  app.post('/api/hr/applications/:id/transfer-onboarding', requireAuth(), requirePermission('hr_recruitment', 'validate'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const appRec = db.applications.find((a) => a.id === req.params.id);
    if (!appRec) {
      res.status(404).json({ error: 'Candidature introuvable.' });
      return;
    }
    if (appRec.stage !== 'selected') {
      res.status(400).json({
        error: 'Seuls les candidats définitivement retenus peuvent être transférés vers l’Intégration.',
      });
      return;
    }
    if (db.onboarding.some((o) => o.applicationId === appRec.id)) {
      res.status(409).json({ error: 'Un dossier d’intégration existe déjà pour ce candidat.' });
      return;
    }

    const campaign = db.campaigns.find((c) => c.id === appRec.campaignId);
    const { engagementType, mentorName, startDate } = req.body || {};
    const now = new Date().toISOString();
    const start = String(startDate || now.slice(0, 10));

    const onboardingRec: OnboardingRecord = {
      id: crypto.randomUUID(),
      applicationId: appRec.id,
      campaignId: appRec.campaignId,
      candidateName: appRec.fullName,
      email: appRec.email,
      phone: appRec.phone,
      jobTitle: appRec.positionApplied || campaign?.positions || 'Collaborateur',
      departmentId: campaign?.departmentId || req.user!.departmentId,
      engagementType: engagementType || 'CDD',
      mentorName: String(mentorName || req.user!.fullName),
      startDate: start,
      status: 'in_progress',
      tasks: [
        { id: crypto.randomUUID(), title: 'Collecte des pièces administratives & identité', category: 'Administratif', dueDate: start, isCompleted: false, completedAt: null },
        { id: crypto.randomUUID(), title: 'Signature de la charte éthique AYIH', category: 'Conformité', dueDate: start, isCompleted: false, completedAt: null },
        { id: crypto.randomUUID(), title: 'Session d’accueil & présentation du département', category: 'Orientation', dueDate: start, isCompleted: false, completedAt: null },
        { id: crypto.randomUUID(), title: 'Mise en place poste de travail & outils numériques', category: 'Logistique', dueDate: start, isCompleted: false, completedAt: null },
      ],
      documents: [],
      postIntegrationEval: '',
      memberId: null,
      createdAt: now,
      updatedAt: now,
    };

    db.onboarding.unshift(onboardingRec);
    appRec.stage = 'transferred_onboarding';
    appRec.updatedAt = now;
    appRec.history.unshift({
      date: now,
      action: 'Transféré vers le module Intégration',
      actor: req.user!.fullName,
    });

    const onboardingUsers = db.users.filter((u) => userHasPermission(u, 'hr_onboarding', 'view'));
    for (const u of onboardingUsers) {
      pushNotification(db, {
        userId: u.id,
        title: 'Nouveau dossier d’intégration',
        message: `${onboardingRec.candidateName} a été transféré(e) suite à la sélection définitive.`,
        category: 'hr',
        targetModule: 'hr_onboarding',
        targetId: onboardingRec.id,
      });
    }

    saveDb(db);
    res.status(201).json(onboardingRec);
  });

  // --------------------------------------------------------------------------
  // HR MODULE 3: INTÉGRATION (hr_onboarding)
  // --------------------------------------------------------------------------
  app.get('/api/hr/onboarding', requireAuth(), requirePermission('hr_onboarding', 'view'), (_req, res) => {
    res.json(getDb().onboarding);
  });

  app.post('/api/hr/onboarding/:id/toggle-task', requireAuth(), requirePermission('hr_onboarding', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const rec = db.onboarding.find((o) => o.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Dossier d’intégration introuvable.' });
      return;
    }
    const task = rec.tasks.find((t) => t.id === req.body.taskId);
    if (!task) {
      res.status(404).json({ error: 'Étape introuvable.' });
      return;
    }
    task.isCompleted = !task.isCompleted;
    task.completedAt = task.isCompleted ? new Date().toISOString() : null;
    const allDone = rec.tasks.every((t) => t.isCompleted);
    if (rec.status === 'in_progress' && allDone) {
      rec.status = 'ready_for_validation';
    } else if (rec.status === 'ready_for_validation' && !allDone) {
      rec.status = 'in_progress';
    }
    rec.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(rec);
  });

  app.post('/api/hr/onboarding/:id/add-task', requireAuth(), requirePermission('hr_onboarding', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const rec = db.onboarding.find((o) => o.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Dossier introuvable.' });
      return;
    }
    const { title, category, dueDate } = req.body || {};
    if (!title) {
      res.status(400).json({ error: 'Intitulé de l’étape requis.' });
      return;
    }
    rec.tasks.push({
      id: crypto.randomUUID(),
      title: String(title),
      category: String(category || 'Personnalisé'),
      dueDate: String(dueDate || rec.startDate),
      isCompleted: false,
      completedAt: null,
    });
    rec.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(rec);
  });

  app.post('/api/hr/onboarding/:id/validate', requireAuth(), requirePermission('hr_onboarding', 'validate'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const rec = db.onboarding.find((o) => o.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Dossier introuvable.' });
      return;
    }
    if (!rec.tasks.every((t) => t.isCompleted)) {
      res.status(400).json({ error: 'Toutes les étapes de la checklist doivent être complétées avant validation finale.' });
      return;
    }
    rec.postIntegrationEval = String(req.body.postIntegrationEval || 'Intégration validée avec succès.');
    rec.status = 'validated';
    rec.updatedAt = new Date().toISOString();

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Validation finale du parcours d’intégration',
      moduleKey: 'hr_onboarding',
      entityType: 'onboarding',
      entityId: rec.id,
      details: `${rec.candidateName} prêt(e) pour création de fiche membre.`,
    });
    saveDb(db);
    res.json(rec);
  });

  app.post('/api/hr/onboarding/:id/create-member', requireAuth(), requirePermission('hr_members', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const rec = db.onboarding.find((o) => o.id === req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Dossier introuvable.' });
      return;
    }
    if (rec.status !== 'validated') {
      res.status(400).json({
        error: 'Le parcours d’intégration doit être entièrement validé avant la création de la fiche membre.',
      });
      return;
    }
    if (rec.memberId) {
      res.status(409).json({ error: 'Une fiche membre a déjà été générée depuis ce dossier.' });
      return;
    }

    const now = new Date().toISOString();
    const seq = String(db.members.length + 1).padStart(3, '0');
    const newMember: MemberRecord = {
      id: crypto.randomUUID(),
      memberCode: `AYIH-MEM-${new Date().getFullYear()}-${seq}`,
      userId: null,
      onboardingId: rec.id,
      fullName: rec.candidateName,
      email: rec.email,
      phone: rec.phone,
      address: '',
      jobTitle: rec.jobTitle,
      departmentId: rec.departmentId,
      engagementType: rec.engagementType,
      entryDate: rec.startDate,
      managerName: rec.mentorName,
      status: 'active',
      leaveBalanceDays: 24,
      documents: rec.documents,
      history: [
        {
          date: now,
          action: 'Fiche membre créée après validation complète de l’intégration',
          actor: req.user!.fullName,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    db.members.unshift(newMember);
    rec.memberId = newMember.id;
    rec.status = 'member_created';
    rec.updatedAt = now;

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création membre depuis intégration validée',
      moduleKey: 'hr_members',
      entityType: 'member',
      entityId: newMember.id,
      details: `${newMember.fullName} (${newMember.memberCode})`,
    });
    saveDb(db);
    res.status(201).json({ member: newMember, onboarding: rec });
  });

  // --------------------------------------------------------------------------
  // HR MODULE 4: CONTRATS & ENGAGEMENTS (hr_contracts)
  // --------------------------------------------------------------------------
  app.get('/api/hr/contracts', requireAuth(), requirePermission('hr_contracts', 'view'), (_req, res) => {
    res.json(getDb().contracts);
  });

  app.post('/api/hr/contracts', requireAuth(), requirePermission('hr_contracts', 'create'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { memberId, contractType, title, startDate, endDate, notes, attachment } = req.body || {};
    if (!memberId || !contractType || !title || !startDate) {
      res.status(400).json({ error: 'Membre, type, intitulé et date de début requis.' });
      return;
    }

    let fileId: string | null = null;
    let fileName: string | null = null;
    if (attachment?.fileName && attachment?.base64Content) {
      const saved = await saveUploadedFile({
        fileName: attachment.fileName,
        mimeType: attachment.mimeType || 'application/pdf',
        base64Content: attachment.base64Content,
        ownerId: req.user!.id,
        moduleKey: 'hr_contracts',
      });
      fileId = saved.id;
      fileName = saved.fileName;
    }

    const freshDb = getDb();
    const seq = String(freshDb.contracts.length + 1).padStart(3, '0');
    const now = new Date().toISOString();
    const contract: ContractRecord = {
      id: crypto.randomUUID(),
      reference: `CTR-AYIH-${new Date().getFullYear()}-${seq}`,
      memberId: String(memberId),
      contractType,
      title: String(title).trim(),
      startDate: String(startDate),
      endDate: endDate ? String(endDate) : null,
      signatureStatus: 'draft',
      fileId,
      fileName,
      notes: String(notes || ''),
      createdAt: now,
      updatedAt: now,
    };
    freshDb.contracts.unshift(contract);
    addAuditLog(freshDb, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création de contrat / engagement',
      moduleKey: 'hr_contracts',
      entityType: 'contract',
      entityId: contract.id,
      details: `${contract.reference} — ${contract.title}`,
    });
    saveDb(freshDb);
    res.status(201).json(contract);
  });

  app.patch('/api/hr/contracts/:id', requireAuth(), requirePermission('hr_contracts', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const ctr = db.contracts.find((c) => c.id === req.params.id);
    if (!ctr) {
      res.status(404).json({ error: 'Contrat introuvable.' });
      return;
    }
    const { signatureStatus, endDate, notes, title } = req.body || {};
    if (signatureStatus) ctr.signatureStatus = signatureStatus;
    if (endDate !== undefined) ctr.endDate = endDate;
    if (notes !== undefined) ctr.notes = String(notes);
    if (title) ctr.title = String(title);
    ctr.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(ctr);
  });

  // --------------------------------------------------------------------------
  // HR MODULE 5: CONGÉS & ABSENCES (hr_leaves)
  // --------------------------------------------------------------------------
  app.get('/api/hr/leaves', requireAuth(), requirePermission('hr_leaves', 'view'), (_req, res) => {
    res.json(getDb().leaveRequests);
  });

  app.post('/api/hr/leaves', requireAuth(), requirePermission('hr_leaves', 'create'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { memberId, requestType, startDate, endDate, daysCount, reason, attachment } = req.body || {};
    if (!memberId || !requestType || !startDate || !endDate) {
      res.status(400).json({ error: 'Membre, type et dates requis.' });
      return;
    }
    let attachmentFileId: string | null = null;
    let attachmentFileName: string | null = null;
    if (attachment?.fileName && attachment?.base64Content) {
      const saved = await saveUploadedFile({
        fileName: attachment.fileName,
        mimeType: attachment.mimeType || 'application/pdf',
        base64Content: attachment.base64Content,
        ownerId: req.user!.id,
        moduleKey: 'hr_leaves',
      });
      attachmentFileId = saved.id;
      attachmentFileName = saved.fileName;
    }

    const freshDb = getDb();
    const leave: LeaveRequestRecord = {
      id: crypto.randomUUID(),
      memberId: String(memberId),
      requestType,
      startDate: String(startDate),
      endDate: String(endDate),
      daysCount: Number(daysCount || 1),
      reason: String(reason || ''),
      attachmentFileId,
      attachmentFileName,
      status: 'pending',
      reviewedBy: null,
      reviewerName: null,
      reviewComment: '',
      createdAt: new Date().toISOString(),
    };
    freshDb.leaveRequests.unshift(leave);
    saveDb(freshDb);
    res.status(201).json(leave);
  });

  app.post('/api/hr/leaves/:id/review', requireAuth(), (req: AuthenticatedRequest, res) => {
    const { decision, reviewComment } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Décision invalide.' });
      return;
    }
    const action: OperationalAction = decision === 'approved' ? 'validate' : 'reject';
    if (!userHasPermission(req.user!, 'hr_leaves', action)) {
      res.status(403).json({ error: `Autorisation "${action}" requise pour traiter cette demande.` });
      return;
    }
    const db = getDb();
    const leave = db.leaveRequests.find((l) => l.id === req.params.id);
    if (!leave) {
      res.status(404).json({ error: 'Demande introuvable.' });
      return;
    }
    if (leave.status !== 'pending') {
      res.status(400).json({ error: 'Cette demande a déjà été traitée.' });
      return;
    }

    leave.status = decision;
    leave.reviewedBy = req.user!.id;
    leave.reviewerName = req.user!.fullName;
    leave.reviewComment = String(reviewComment || '');

    const member = db.members.find((m) => m.id === leave.memberId);
    if (member && decision === 'approved') {
      if (leave.requestType === 'Congé annuel') {
        member.leaveBalanceDays = Math.max(0, member.leaveBalanceDays - leave.daysCount);
      }
      member.history.unshift({
        date: new Date().toISOString(),
        action: `${leave.requestType} validé (${leave.startDate} au ${leave.endDate}, ${leave.daysCount} j)`,
        actor: req.user!.fullName,
      });
    }

    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: decision === 'approved' ? 'Validation de congé' : 'Rejet de congé',
      moduleKey: 'hr_leaves',
      entityType: 'leave_request',
      entityId: leave.id,
      details: `${member?.fullName || leave.memberId} (${leave.daysCount} jours)`,
    });
    saveDb(db);
    res.json(leave);
  });

  // --------------------------------------------------------------------------
  // HR MODULE 6: ÉVALUATIONS (hr_evaluations)
  // --------------------------------------------------------------------------
  app.get('/api/hr/evaluations', requireAuth(), requirePermission('hr_evaluations', 'view'), (_req, res) => {
    res.json(getDb().evaluations);
  });

  app.post('/api/hr/evaluations', requireAuth(), requirePermission('hr_evaluations', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const {
      campaignTitle,
      memberId,
      evaluatorName,
      period,
      objectives,
      selfAssessment,
      managerAssessment,
      score,
      recommendations,
      improvementPlan,
      status,
    } = req.body || {};
    if (!campaignTitle || !memberId || !period) {
      res.status(400).json({ error: 'Campagne, membre et période requis.' });
      return;
    }
    const evalRec: EvaluationRecord = {
      id: crypto.randomUUID(),
      campaignTitle: String(campaignTitle),
      memberId: String(memberId),
      evaluatorName: String(evaluatorName || req.user!.fullName),
      period: String(period),
      objectives: Array.isArray(objectives) ? objectives : [],
      selfAssessment: String(selfAssessment || ''),
      managerAssessment: String(managerAssessment || ''),
      score: score !== undefined && score !== null ? Number(score) : null,
      recommendations: String(recommendations || ''),
      improvementPlan: String(improvementPlan || ''),
      status: status || 'in_progress',
      createdAt: new Date().toISOString(),
    };
    db.evaluations.unshift(evalRec);
    const member = db.members.find((m) => m.id === memberId);
    if (member) {
      member.history.unshift({
        date: evalRec.createdAt,
        action: `Évaluation enregistrée (${period}${evalRec.score !== null ? ` — ${evalRec.score}/100` : ''})`,
        actor: req.user!.fullName,
      });
    }
    saveDb(db);
    res.status(201).json(evalRec);
  });

  // --------------------------------------------------------------------------
  // HR MODULE 7: FORMATION & DÉVELOPPEMENT (hr_trainings)
  // --------------------------------------------------------------------------
  app.get('/api/hr/trainings', requireAuth(), requirePermission('hr_trainings', 'view'), (_req, res) => {
    const db = getDb();
    res.json({
      programs: db.trainingPrograms,
      sessions: db.trainingSessions,
    });
  });

  app.post('/api/hr/trainings/programs', requireAuth(), requirePermission('hr_trainings', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { title, category, description, objectives, durationHours, trainer } = req.body || {};
    if (!title) {
      res.status(400).json({ error: 'Intitulé du programme requis.' });
      return;
    }
    const prog: TrainingProgram = {
      id: crypto.randomUUID(),
      title: String(title),
      category: String(category || 'Développement professionnel'),
      description: String(description || ''),
      objectives: String(objectives || ''),
      durationHours: Number(durationHours || 8),
      trainer: String(trainer || 'Interne AYIH'),
      createdAt: new Date().toISOString(),
    };
    db.trainingPrograms.unshift(prog);
    saveDb(db);
    res.status(201).json(prog);
  });

  app.post('/api/hr/trainings/sessions', requireAuth(), requirePermission('hr_trainings', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { programId, sessionDate, location, capacity } = req.body || {};
    if (!programId || !sessionDate) {
      res.status(400).json({ error: 'Programme et date requis.' });
      return;
    }
    const sess: TrainingSession = {
      id: crypto.randomUUID(),
      programId: String(programId),
      sessionDate: String(sessionDate),
      location: String(location || 'Siège AYIH'),
      capacity: Number(capacity || 20),
      status: 'planned',
      participants: [],
    };
    db.trainingSessions.unshift(sess);
    saveDb(db);
    res.status(201).json(sess);
  });

  app.post('/api/hr/trainings/sessions/:id/enroll', requireAuth(), requirePermission('hr_trainings', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const sess = db.trainingSessions.find((s) => s.id === req.params.id);
    if (!sess) {
      res.status(404).json({ error: 'Session introuvable.' });
      return;
    }
    const { memberId } = req.body || {};
    if (!memberId) {
      res.status(400).json({ error: 'Membre requis.' });
      return;
    }
    if (!sess.participants.some((p) => p.memberId === memberId)) {
      sess.participants.push({
        memberId: String(memberId),
        attendance: 'registered',
        evaluationScore: null,
        certificateIssued: false,
      });
    }
    saveDb(db);
    res.json(sess);
  });

  app.patch('/api/hr/trainings/sessions/:id/participant', requireAuth(), requirePermission('hr_trainings', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const sess = db.trainingSessions.find((s) => s.id === req.params.id);
    if (!sess) {
      res.status(404).json({ error: 'Session introuvable.' });
      return;
    }
    const { memberId, attendance, evaluationScore, certificateIssued } = req.body || {};
    const participant = sess.participants.find((p) => p.memberId === memberId);
    if (!participant) {
      res.status(404).json({ error: 'Participant introuvable.' });
      return;
    }
    if (attendance) participant.attendance = attendance;
    if (evaluationScore !== undefined) participant.evaluationScore = evaluationScore;
    if (typeof certificateIssued === 'boolean') {
      participant.certificateIssued = certificateIssued;
      if (certificateIssued) {
        const prog = db.trainingPrograms.find((p) => p.id === sess.programId);
        const member = db.members.find((m) => m.id === memberId);
        if (member) {
          member.history.unshift({
            date: new Date().toISOString(),
            action: `Formation certifiée : ${prog?.title || 'Session AYIH'}`,
            actor: req.user!.fullName,
          });
        }
      }
    }
    saveDb(db);
    res.json(sess);
  });

  // --------------------------------------------------------------------------
  // HR MODULE 8: RAPPORTS RH (hr_reports)
  // --------------------------------------------------------------------------
  app.get('/api/hr/reports/summary', requireAuth(), requirePermission('hr_reports', 'view'), (_req, res) => {
    const db = getDb();
    res.json({
      generatedAt: new Date().toISOString(),
      members: {
        total: db.members.length,
        active: db.members.filter((m) => m.status === 'active').length,
        byEngagement: ['CDI', 'CDD', 'Volontariat', 'Stage', 'Consultation', 'Mission'].map((t) => ({
          type: t,
          count: db.members.filter((m) => m.engagementType === t && m.status === 'active').length,
        })),
      },
      recruitment: {
        campaigns: db.campaigns.length,
        published: db.campaigns.filter((c) => c.status === 'published').length,
        applications: db.applications.length,
        selected: db.applications.filter(
          (a) => a.stage === 'selected' || a.stage === 'transferred_onboarding'
        ).length,
      },
      onboarding: {
        total: db.onboarding.length,
        inProgress: db.onboarding.filter((o) => o.status === 'in_progress').length,
        validated: db.onboarding.filter((o) => o.status === 'validated').length,
        convertedToMember: db.onboarding.filter((o) => o.status === 'member_created').length,
      },
      contracts: {
        total: db.contracts.length,
        signed: db.contracts.filter((c) => c.signatureStatus === 'signed').length,
        draft: db.contracts.filter((c) => c.signatureStatus === 'draft').length,
      },
      leaves: {
        total: db.leaveRequests.length,
        pending: db.leaveRequests.filter((l) => l.status === 'pending').length,
        approved: db.leaveRequests.filter((l) => l.status === 'approved').length,
        totalDaysApproved: db.leaveRequests
          .filter((l) => l.status === 'approved')
          .reduce((acc, l) => acc + l.daysCount, 0),
      },
      evaluations: {
        total: db.evaluations.length,
        completed: db.evaluations.filter((e) => e.status === 'completed').length,
        averageScore:
          db.evaluations.filter((e) => e.score !== null).length > 0
            ? Math.round(
                (db.evaluations
                  .filter((e) => e.score !== null)
                  .reduce((acc, e) => acc + (e.score || 0), 0) /
                  db.evaluations.filter((e) => e.score !== null).length) *
                  10
              ) / 10
            : 0,
      },
      trainings: {
        programs: db.trainingPrograms.length,
        sessions: db.trainingSessions.length,
        enrollments: db.trainingSessions.reduce((acc, s) => acc + s.participants.length, 0),
        certificatesIssued: db.trainingSessions.reduce(
          (acc, s) => acc + s.participants.filter((p) => p.certificateIssued).length,
          0
        ),
      },
    });
  });

  // --------------------------------------------------------------------------
  // DEPARTMENTAL OPERATIONS (FINANCE, PROGRAMMES, PARTENARIATS, COMM, DIGITAL...)
  // --------------------------------------------------------------------------
  app.get('/api/departments/:deptId/operations', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const dept = db.departments.find((d) => d.id === req.params.deptId);
    if (!dept) {
      res.status(404).json({ error: 'Département introuvable.' });
      return;
    }
    const allowedModules = dept.modules.filter((m) => userHasPermission(req.user!, m, 'view'));
    if (!req.user!.isMasterAdmin && allowedModules.length === 0) {
      res.status(403).json({ error: 'Accès non autorisé aux opérations de ce département.' });
      return;
    }
    const ops = db.departmentOperations.filter(
      (op) => op.departmentId === dept.id && (req.user!.isMasterAdmin || allowedModules.includes(op.moduleKey))
    );
    res.json(ops);
  });

  app.post('/api/departments/:deptId/operations', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { moduleKey, title, category, amount, currency, dueDate, details } = req.body || {};
    if (!moduleKey || !title) {
      res.status(400).json({ error: 'Module et titre requis.' });
      return;
    }
    if (!userHasPermission(req.user!, String(moduleKey), 'create')) {
      res.status(403).json({ error: 'Autorisation de création requise sur ce module.' });
      return;
    }
    const now = new Date().toISOString();
    const seq = String(db.departmentOperations.length + 1).padStart(3, '0');
    const op: DepartmentOperation = {
      id: crypto.randomUUID(),
      departmentId: req.params.deptId,
      moduleKey: String(moduleKey),
      reference: `OP-${new Date().getFullYear()}-${seq}`,
      title: String(title).trim(),
      category: String(category || 'Opération'),
      amount: amount !== undefined && amount !== null && amount !== '' ? Number(amount) : null,
      currency: String(currency || 'XOF'),
      dueDate: dueDate ? String(dueDate) : null,
      status: 'submitted',
      ownerName: req.user!.fullName,
      details: String(details || ''),
      createdAt: now,
      updatedAt: now,
    };
    db.departmentOperations.unshift(op);
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Création opération départementale',
      moduleKey: op.moduleKey,
      entityType: 'department_operation',
      entityId: op.id,
      details: `${op.reference} — ${op.title}`,
    });
    saveDb(db);
    res.status(201).json(op);
  });

  app.patch('/api/departments/operations/:opId', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const op = db.departmentOperations.find((o) => o.id === req.params.opId);
    if (!op) {
      res.status(404).json({ error: 'Opération introuvable.' });
      return;
    }
    const { status, title, details } = req.body || {};
    const neededAction: OperationalAction =
      status === 'validated' ? 'validate' : status === 'rejected' ? 'reject' : 'edit';
    if (!userHasPermission(req.user!, op.moduleKey, neededAction)) {
      res.status(403).json({ error: `Autorisation "${neededAction}" requise.` });
      return;
    }
    if (status) op.status = status;
    if (title) op.title = String(title);
    if (details !== undefined) op.details = String(details);
    op.updatedAt = new Date().toISOString();
    saveDb(db);
    res.json(op);
  });

  // --------------------------------------------------------------------------
  // COMMON SERVICES: NOTIFICATIONS, MESSAGING, SHARED DOCUMENTS, LINKS
  // --------------------------------------------------------------------------
  app.get('/api/notifications', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    res.json(db.notifications.filter((n) => n.userId === req.user!.id));
  });

  app.post('/api/notifications/:id/read', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const notif = db.notifications.find((n) => n.id === req.params.id && n.userId === req.user!.id);
    if (notif) {
      notif.isRead = true;
      saveDb(db);
    }
    res.json({ success: true });
  });

  app.post('/api/notifications/read-all', requireAuth(), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    for (const n of db.notifications) {
      if (n.userId === req.user!.id) n.isRead = true;
    }
    saveDb(db);
    res.json({ success: true });
  });

  app.get('/api/messaging/conversations', requireAuth(), requirePermission('messaging', 'view'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const userConvs = db.conversations.filter((c) => c.participantIds.includes(req.user!.id));
    const enriched = userConvs.map((c) => {
      const msgs = db.messages.filter((m) => m.conversationId === c.id);
      const lastMessage = msgs[msgs.length - 1] || null;
      const unreadCount = msgs.filter((m) => !m.readBy.includes(req.user!.id)).length;
      return { ...c, lastMessage, unreadCount };
    });
    res.json(enriched);
  });

  app.post('/api/messaging/conversations', requireAuth(), requirePermission('messaging', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { title, participantIds, isGroup } = req.body || {};
    const ids = Array.from(new Set([req.user!.id, ...(Array.isArray(participantIds) ? participantIds : [])]));
    if (ids.length < 2) {
      res.status(400).json({ error: 'Sélectionnez au moins un destinataire.' });
      return;
    }

    if (!isGroup && ids.length === 2) {
      const existing = db.conversations.find(
        (c) => !c.isGroup && c.participantIds.length === 2 && ids.every((id) => c.participantIds.includes(id))
      );
      if (existing) {
        res.json(existing);
        return;
      }
    }

    const otherNames = ids
      .filter((id) => id !== req.user!.id)
      .map((id) => db.users.find((u) => u.id === id)?.fullName || 'Collaborateur');

    const conv = {
      id: crypto.randomUUID(),
      title: String(title || otherNames.join(', ')),
      isGroup: Boolean(isGroup || ids.length > 2),
      participantIds: ids,
      createdAt: new Date().toISOString(),
    };
    db.conversations.unshift(conv);
    saveDb(db);
    res.status(201).json(conv);
  });

  app.get('/api/messaging/conversations/:id/messages', requireAuth(), requirePermission('messaging', 'view'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const conv = db.conversations.find(
      (c) => c.id === req.params.id && c.participantIds.includes(req.user!.id)
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation introuvable.' });
      return;
    }
    const msgs = db.messages.filter((m) => m.conversationId === conv.id);
    let updated = false;
    for (const m of msgs) {
      if (!m.readBy.includes(req.user!.id)) {
        m.readBy.push(req.user!.id);
        updated = true;
      }
    }
    if (updated) saveDb(db);
    res.json(msgs);
  });

  app.post('/api/messaging/conversations/:id/messages', requireAuth(), requirePermission('messaging', 'create'), async (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const conv = db.conversations.find(
      (c) => c.id === req.params.id && c.participantIds.includes(req.user!.id)
    );
    if (!conv) {
      res.status(404).json({ error: 'Conversation introuvable.' });
      return;
    }
    const { content, attachment } = req.body || {};
    if (!content && !attachment) {
      res.status(400).json({ error: 'Message vide.' });
      return;
    }

    let savedAtt = null;
    if (attachment?.fileName && attachment?.base64Content) {
      const saved = await saveUploadedFile({
        fileName: attachment.fileName,
        mimeType: attachment.mimeType || 'application/pdf',
        base64Content: attachment.base64Content,
        ownerId: req.user!.id,
        moduleKey: 'messaging',
      });
      savedAtt = { fileId: saved.id, fileName: saved.fileName, mimeType: saved.mimeType };
    }

    const freshDb = getDb();
    const msg = {
      id: crypto.randomUUID(),
      conversationId: conv.id,
      senderId: req.user!.id,
      senderName: req.user!.fullName,
      content: String(content || ''),
      attachment: savedAtt,
      readBy: [req.user!.id],
      createdAt: new Date().toISOString(),
    };
    freshDb.messages.push(msg);

    for (const pid of conv.participantIds) {
      if (pid !== req.user!.id) {
        pushNotification(freshDb, {
          userId: pid,
          title: `Nouveau message de ${req.user!.fullName}`,
          message: msg.content.slice(0, 90) || `Pièce jointe : ${savedAtt?.fileName}`,
          category: 'message',
          targetModule: 'messaging',
          targetId: conv.id,
        });
      }
    }

    saveDb(freshDb);
    res.status(201).json(msg);
  });

  app.get('/api/documents', requireAuth(), requirePermission('documents', 'view'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const docs = db.sharedDocuments.filter(
      (d) =>
        req.user!.isMasterAdmin ||
        d.ownerId === req.user!.id ||
        d.sharedWithDepartments.length === 0 ||
        d.sharedWithDepartments.includes(req.user!.departmentId) ||
        d.sharedWithUsers.includes(req.user!.id)
    );
    res.json(docs);
  });

  app.post('/api/documents', requireAuth(), requirePermission('documents', 'create'), async (req: AuthenticatedRequest, res) => {
    const { title, folder, fileName, mimeType, base64Content, sharedWithDepartments, sharedWithUsers } =
      req.body || {};
    if (!title || !fileName || !base64Content) {
      res.status(400).json({ error: 'Titre et fichier requis.' });
      return;
    }
    const saved = await saveUploadedFile({
      fileName: String(fileName),
      mimeType: String(mimeType || 'application/pdf'),
      base64Content: String(base64Content),
      ownerId: req.user!.id,
      moduleKey: 'documents',
    });

    const db = getDb();
    const now = new Date().toISOString();
    const doc: SharedDocumentRecord = {
      id: crypto.randomUUID(),
      title: String(title).trim(),
      folder: String(folder || 'Général').trim(),
      fileId: saved.id,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      size: saved.size,
      ownerId: req.user!.id,
      ownerName: req.user!.fullName,
      sharedWithDepartments: Array.isArray(sharedWithDepartments) ? sharedWithDepartments : [],
      sharedWithUsers: Array.isArray(sharedWithUsers) ? sharedWithUsers : [],
      isArchived: false,
      history: [{ date: now, action: 'Document déposé et partagé', actor: req.user!.fullName }],
      createdAt: now,
    };
    db.sharedDocuments.unshift(doc);
    addAuditLog(db, {
      actorId: req.user!.id,
      actorName: req.user!.fullName,
      action: 'Partage de document',
      moduleKey: 'documents',
      entityType: 'shared_document',
      entityId: doc.id,
      details: `${doc.title} (${doc.folder})`,
    });
    saveDb(db);
    res.status(201).json(doc);
  });

  app.post('/api/documents/:id/archive', requireAuth(), requirePermission('documents', 'edit'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const doc = db.sharedDocuments.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }
    doc.isArchived = !doc.isArchived;
    doc.history.unshift({
      date: new Date().toISOString(),
      action: doc.isArchived ? 'Archivage du document' : 'Désarchivage du document',
      actor: req.user!.fullName,
    });
    saveDb(db);
    res.json(doc);
  });

  app.get('/api/links', requireAuth(), (_req, res) => {
    res.json(getDb().usefulLinks);
  });

  app.post('/api/links', requireAuth(), requirePermission('links', 'create'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const { title, url, category, description } = req.body || {};
    if (!title || !url) {
      res.status(400).json({ error: 'Titre et URL requis.' });
      return;
    }
    const cleanUrl = String(url).trim();
    if (!cleanUrl.startsWith('https://') && !cleanUrl.startsWith('http://')) {
      res.status(400).json({ error: 'L’URL doit commencer par https:// ou http://' });
      return;
    }
    const link = {
      id: crypto.randomUUID(),
      title: String(title).trim(),
      url: cleanUrl,
      category: String(category || 'Institutionnel').trim(),
      description: String(description || '').trim(),
      createdAt: new Date().toISOString(),
    };
    db.usefulLinks.unshift(link);
    saveDb(db);
    res.status(201).json(link);
  });

  app.delete('/api/links/:id', requireAuth(), requirePermission('links', 'delete'), (req, res) => {
    const db = getDb();
    db.usefulLinks = db.usefulLinks.filter((l) => l.id !== req.params.id);
    saveDb(db);
    res.json({ success: true });
  });

  // --------------------------------------------------------------------------
  // ARTIFICIAL INTELLIGENCE (GEMINI SERVER-SIDE)
  // --------------------------------------------------------------------------
  app.post('/api/ai/assistant', requireAuth(), async (req: AuthenticatedRequest, res) => {
    if (!req.user!.aiEnabled || !userHasPermission(req.user!, 'ai_assistant', 'view')) {
      res.status(403).json({ error: 'Accès à l’assistant IA non activé pour votre compte.' });
      return;
    }
    const { contextModule, prompt } = req.body || {};
    if (!prompt) {
      res.status(400).json({ error: 'Veuillez saisir une demande.' });
      return;
    }
    try {
      const answer = await runCentralAssistant({
        user: req.user!,
        contextModule: String(contextModule || 'dashboard'),
        prompt: String(prompt),
      });
      const db = getDb();
      db.aiInteractions.unshift({
        id: crypto.randomUUID(),
        userId: req.user!.id,
        contextModule: String(contextModule || 'dashboard'),
        prompt: String(prompt),
        response: answer,
        createdAt: new Date().toISOString(),
      });
      if (db.aiInteractions.length > 200) db.aiInteractions = db.aiInteractions.slice(0, 200);
      saveDb(db);
      res.json({ answer });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur lors de la requête vers Gemini.',
      });
    }
  });

  app.post('/api/ai/analyze-application', requireAuth(), requirePermission('hr_recruitment', 'edit'), async (req: AuthenticatedRequest, res) => {
    if (!req.user!.aiEnabled) {
      res.status(403).json({ error: 'Fonctionnalités IA désactivées pour cet utilisateur.' });
      return;
    }
    const db = getDb();
    const appRec = db.applications.find((a) => a.id === req.body.applicationId);
    if (!appRec) {
      res.status(404).json({ error: 'Candidature introuvable.' });
      return;
    }
    const campaign = db.campaigns.find((c) => c.id === appRec.campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Campagne associée introuvable.' });
      return;
    }
    try {
      const analysis = await analyzeApplicationWithAi({ campaign, application: appRec });
      appRec.aiAnalysis = analysis;
      appRec.updatedAt = new Date().toISOString();
      appRec.history.unshift({
        date: appRec.updatedAt,
        action: 'Analyse IA générée (aide à la présélection)',
        actor: req.user!.fullName,
      });
      saveDb(db);
      res.json({ analysis, application: appRec });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Impossible d’analyser le dossier avec Gemini.',
      });
    }
  });

  app.post('/api/ai/hr-synthesis', requireAuth(), requirePermission('hr_reports', 'view'), async (req: AuthenticatedRequest, res) => {
    if (!req.user!.aiEnabled) {
      res.status(403).json({ error: 'Fonctionnalités IA désactivées pour cet utilisateur.' });
      return;
    }
    try {
      const synthesis = await generateHrSynthesis({
        topic: String(req.body.topic || 'Synthèse générale RH'),
        dataSummary: String(req.body.dataSummary || ''),
      });
      res.json({ synthesis });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Erreur lors de la génération de synthèse IA.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // VITE DEV MIDDLEWARE OR PRODUCTION STATIC SERVING
  // --------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AYIH MANAGEMENT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AYIH MANAGEMENT server:', err);
  process.exit(1);
});
