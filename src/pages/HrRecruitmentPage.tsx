import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArrowRightCircle,
  Calendar,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  apiFetch,
  canPerformAction,
  formatDateFr,
  getAuthHeaders,
  readFileAsBase64,
} from '../lib/api';
import {
  buildCampaignCallPdfBytes,
  buildTabularReportPdfBytes,
  generateCampaignCallDocx,
  parseSpreadsheetFile,
} from '../lib/docGenerator';
import type {
  ApplicationRecord,
  Department,
  DocumentTemplate,
  InterviewRecord,
  PdfViewerSource,
  PublicUser,
  RecruitmentCampaign,
} from '../types';
import {
  Button,
  Input,
  Modal,
  Select,
  StatusLabel,
  Textarea,
} from '../components/ui/Primitives';

type SubTab =
  | 'overview'
  | 'campaigns'
  | 'templates'
  | 'applications'
  | 'imports'
  | 'preselection'
  | 'interviews'
  | 'results'
  | 'archives';

const SUBTABS: Array<{ key: SubTab; label: string }> = [
  { key: 'overview', label: "Vue d'ensemble" },
  { key: 'campaigns', label: 'Campagnes' },
  { key: 'templates', label: 'Modèles institutionnels' },
  { key: 'applications', label: 'Candidatures' },
  { key: 'imports', label: 'Importations Excel/CSV' },
  { key: 'preselection', label: 'Présélection & IA' },
  { key: 'interviews', label: 'Entretiens' },
  { key: 'results', label: 'Résultats & Transfert' },
  { key: 'archives', label: 'Archives' },
];

export function HrRecruitmentPage({
  user,
  departments,
  onOpenPdf,
  onOpenPublicPreview,
}: {
  user: PublicUser;
  departments: Department[];
  onOpenPdf: (src: PdfViewerSource) => void;
  onOpenPublicPreview: (slug: string) => void;
}) {
  const [tab, setTab] = useState<SubTab>('overview');
  const [campaigns, setCampaigns] = useState<RecruitmentCampaign[]>([]);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [interviews, setInterviews] = useState<InterviewRecord[]>([]);
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Campaign create modal
  const [campModalOpen, setCampModalOpen] = useState(false);
  const [campTitle, setCampTitle] = useState('');
  const [campPositions, setCampPositions] = useState('');
  const [campSlots, setCampSlots] = useState(1);
  const [campDept, setCampDept] = useState(departments[0]?.id || '');
  const [campTpl, setCampTpl] = useState('');
  const [campOpenDate, setCampOpenDate] = useState(new Date().toISOString().slice(0, 10));
  const [campCloseDate, setCampCloseDate] = useState('2026-12-31');
  const [campPresentation, setCampPresentation] = useState('');
  const [campObjectives, setCampObjectives] = useState('');
  const [campMissions, setCampMissions] = useState('');
  const [campProfile, setCampProfile] = useState('');
  const [campSkills, setCampSkills] = useState('');

  // Template create modal
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplOrg, setTplOrg] = useState('The African Youth Impact Hub (AYIH)');
  const [tplHeader, setTplHeader] = useState('APPEL OFFICIEL À CANDIDATURES');
  const [tplContact, setTplContact] = useState('rh@ayih-hub.org · Dakar, Sénégal');
  const [tplFooter, setTplFooter] = useState('Document institutionnel AYIH MANAGEMENT');
  const [tplColor, setTplColor] = useState('#2B1B6F');
  const [tplBody, setTplBody] = useState('');
  const [tplLetterheadFile, setTplLetterheadFile] = useState<File | null>(null);
  const [tplWordFile, setTplWordFile] = useState<File | null>(null);

  // Manual application modal
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [appCampId, setAppCampId] = useState('');
  const [appName, setAppName] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [appEducation, setAppEducation] = useState('');
  const [appExperience, setAppExperience] = useState('');
  const [appMotivation, setAppMotivation] = useState('');
  const [appSkills, setAppSkills] = useState('');
  const [appCvFile, setAppCvFile] = useState<File | null>(null);

  // Application detail & evaluation modal
  const [detailApp, setDetailApp] = useState<ApplicationRecord | null>(null);
  const [evalScores, setEvalScores] = useState<Record<string, number>>({});
  const [evalComment, setEvalComment] = useState('');
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);

  // Import Excel/CSV state
  const [importCampId, setImportCampId] = useState('');
  const [importSource, setImportSource] = useState<'excel_import' | 'csv_import'>('excel_import');
  const [importColumns, setImportColumns] = useState<string[]>([]);
  const [importRawRows, setImportRawRows] = useState<Array<Record<string, string>>>([]);
  const [colMap, setColMap] = useState<Record<string, string>>({
    fullName: '',
    email: '',
    phone: '',
    location: '',
    positionApplied: '',
    education: '',
    experience: '',
    motivation: '',
    skills: '',
  });
  const [importReport, setImportReport] = useState<{
    importedCount: number;
    duplicateCount: number;
    incompleteCount: number;
  } | null>(null);

  // Interview modal
  const [intModalOpen, setIntModalOpen] = useState(false);
  const [intAppId, setIntAppId] = useState('');
  const [intDate, setIntDate] = useState('');
  const [intLocation, setIntLocation] = useState('Visioconférence AYIH');
  const [intNotesEdit, setIntNotesEdit] = useState<{ id: string; notes: string; score: string; decision: InterviewRecord['decision'] } | null>(null);

  const canCreate = canPerformAction(user, 'hr_recruitment', 'create');
  const canEdit = canPerformAction(user, 'hr_recruitment', 'edit');
  const canValidate = canPerformAction(user, 'hr_recruitment', 'validate');
  const canReject = canPerformAction(user, 'hr_recruitment', 'reject');
  const canDelete = canPerformAction(user, 'hr_recruitment', 'delete');
  const canDownload = canPerformAction(user, 'hr_recruitment', 'download');

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch<{
        campaigns: RecruitmentCampaign[];
        applications: ApplicationRecord[];
        interviews: InterviewRecord[];
        templates: DocumentTemplate[];
      }>('/api/hr/campaigns');
      const recTemplates = res.templates.filter((t) => t.category === 'recruitment_call');
      setCampaigns(res.campaigns);
      setApplications(res.applications);
      setInterviews(res.interviews);
      setTemplates(recTemplates);
      if (!appCampId && res.campaigns[0]) setAppCampId(res.campaigns[0].id);
      if (!importCampId && res.campaigns[0]) setImportCampId(res.campaigns[0].id);
      if (!campTpl && recTemplates[0]) setCampTpl(recTemplates[0].id);
      if (detailApp) {
        setDetailApp(res.applications.find((a) => a.id === detailApp.id) || null);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/hr/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        title: campTitle,
        positions: campPositions,
        slotsCount: campSlots,
        departmentId: campDept,
        templateId: campTpl || null,
        openDate: campOpenDate,
        closeDate: campCloseDate,
        presentation: campPresentation,
        objectives: campObjectives,
        missions: campMissions,
        profileRequired: campProfile,
        skills: campSkills,
      }),
    });
    setCampModalOpen(false);
    setCampTitle('');
    setCampPositions('');
    notify('Campagne créée.');
    await load();
  }

  async function updateCampaignStatus(c: RecruitmentCampaign, status: RecruitmentCampaign['status']) {
    await apiFetch(`/api/hr/campaigns/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    notify(`Campagne passée en statut "${status}".`);
    await load();
  }

  async function duplicateCampaign(c: RecruitmentCampaign) {
    await apiFetch(`/api/hr/campaigns/${c.id}/duplicate`, { method: 'POST' });
    notify('Campagne dupliquée.');
    await load();
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault();
    let letterheadFile = undefined;
    if (tplLetterheadFile) {
      letterheadFile = {
        fileName: tplLetterheadFile.name,
        mimeType: tplLetterheadFile.type || 'image/png',
        base64Content: await readFileAsBase64(tplLetterheadFile),
      };
    }
    let wordFile = undefined;
    if (tplWordFile) {
      wordFile = {
        fileName: tplWordFile.name,
        mimeType:
          tplWordFile.type ||
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        base64Content: await readFileAsBase64(tplWordFile),
      };
    }
    const created = await apiFetch<DocumentTemplate>('/api/hr/templates', {
      method: 'POST',
      body: JSON.stringify({
        name: tplName,
        category: 'recruitment_call',
        organizationName: tplOrg,
        headerText: tplHeader,
        contactInfo: tplContact,
        footerText: tplFooter,
        primaryColor: tplColor,
        bodyTemplate: tplBody,
        letterheadFile,
        wordFile,
      }),
    });
    setTplModalOpen(false);
    setTplName('');
    setTplBody('');
    setTplLetterheadFile(null);
    setTplWordFile(null);
    setCampTpl(created.id);
    notify('Modèle institutionnel importé et prêt pour vos campagnes.');
    await load();
  }

  async function handleDeleteTemplate(id: string) {
    await apiFetch(`/api/hr/templates/${id}`, { method: 'DELETE' });
    notify('Modèle institutionnel supprimé.');
    await load();
  }

  async function updateCampaignTemplate(c: RecruitmentCampaign, templateId: string) {
    await apiFetch(`/api/hr/campaigns/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ templateId: templateId || null }),
    });
    notify('Modèle institutionnel appliqué à la campagne.');
    await load();
  }

  async function downloadProtectedFile(fileId: string, fileName: string) {
    const res = await fetch(`/api/files/${fileId}/content?download=1`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreateApplication(e: React.FormEvent) {
    e.preventDefault();
    let attachment = undefined;
    if (appCvFile) {
      attachment = {
        fileName: appCvFile.name,
        mimeType: appCvFile.type || 'application/pdf',
        base64Content: await readFileAsBase64(appCvFile),
      };
    }
    await apiFetch('/api/hr/applications', {
      method: 'POST',
      body: JSON.stringify({
        campaignId: appCampId,
        fullName: appName,
        email: appEmail,
        phone: appPhone,
        education: appEducation,
        experience: appExperience,
        motivation: appMotivation,
        skills: appSkills.split(',').map((s) => s.trim()).filter(Boolean),
        attachment,
      }),
    });
    setAppModalOpen(false);
    setAppName('');
    setAppEmail('');
    setAppCvFile(null);
    notify('Candidature enregistrée.');
    await load();
  }

  async function handleSpreadsheetUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportSource(file.name.toLowerCase().endsWith('.csv') ? 'csv_import' : 'excel_import');
    const parsed = await parseSpreadsheetFile(file);
    setImportColumns(parsed.columns);
    setImportRawRows(parsed.rows);
    setImportReport(null);

    const guess = (candidates: string[]) =>
      parsed.columns.find((col) =>
        candidates.some((k) => col.toLowerCase().includes(k))
      ) || '';

    setColMap({
      fullName: guess(['nom', 'name', 'candidat']),
      email: guess(['mail', 'email', 'courriel']),
      phone: guess(['tel', 'phone', 'téléphone']),
      location: guess(['ville', 'pays', 'lieu', 'location']),
      positionApplied: guess(['poste', 'domaine', 'position']),
      education: guess(['formation', 'diplome', 'education']),
      experience: guess(['experience', 'expérience']),
      motivation: guess(['motivation', 'lettre']),
      skills: guess(['competence', 'compétence', 'skills']),
    });
  }

  async function handleExecuteImport() {
    if (!importCampId || importRawRows.length === 0) return;
    const mappedRows = importRawRows.map((r) => ({
      fullName: r[colMap.fullName] || '',
      email: r[colMap.email] || '',
      phone: r[colMap.phone] || '',
      location: r[colMap.location] || '',
      positionApplied: r[colMap.positionApplied] || '',
      education: r[colMap.education] || '',
      experience: r[colMap.experience] || '',
      motivation: r[colMap.motivation] || '',
      skills: r[colMap.skills] || '',
    }));

    const report = await apiFetch<{
      importedCount: number;
      duplicateCount: number;
      incompleteCount: number;
    }>('/api/hr/applications/bulk-import', {
      method: 'POST',
      body: JSON.stringify({
        campaignId: importCampId,
        source: importSource,
        rows: mappedRows,
      }),
    });
    setImportReport(report);
    await load();
  }

  async function runAiAnalysis(appId: string) {
    setAiBusyId(appId);
    try {
      await apiFetch('/api/ai/analyze-application', {
        method: 'POST',
        body: JSON.stringify({ applicationId: appId }),
      });
      notify('Analyse IA générée (validation humaine requise).');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erreur IA.');
    } finally {
      setAiBusyId(null);
    }
  }

  async function handleEvaluate(e: React.FormEvent) {
    e.preventDefault();
    if (!detailApp) return;
    await apiFetch(`/api/hr/applications/${detailApp.id}/evaluate`, {
      method: 'POST',
      body: JSON.stringify({
        criteriaScores: evalScores,
        comment: evalComment,
        stage: 'preselected',
      }),
    });
    setEvalComment('');
    notify('Évaluation de présélection enregistrée.');
    await load();
  }

  async function handleScheduleInterview(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/hr/interviews', {
      method: 'POST',
      body: JSON.stringify({
        applicationId: intAppId,
        scheduledAt: intDate,
        locationOrLink: intLocation,
      }),
    });
    setIntModalOpen(false);
    notify('Entretien programmé.');
    await load();
  }

  async function handleSaveInterviewEval(e: React.FormEvent) {
    e.preventDefault();
    if (!intNotesEdit) return;
    await apiFetch(`/api/hr/interviews/${intNotesEdit.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        notes: intNotesEdit.notes,
        finalScore: Number(intNotesEdit.score || 0),
        decision: intNotesEdit.decision,
        status: 'completed',
      }),
    });
    setIntNotesEdit(null);
    notify('Grille d’entretien enregistrée.');
    await load();
  }

  async function handleDecision(appId: string, decision: 'selected' | 'waitlist' | 'rejected') {
    await apiFetch(`/api/hr/applications/${appId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    notify('Décision validée.');
    await load();
  }

  async function handleTransferOnboarding(appId: string) {
    await apiFetch(`/api/hr/applications/${appId}/transfer-onboarding`, {
      method: 'POST',
      body: JSON.stringify({ engagementType: 'CDD' }),
    });
    notify('Candidat transféré vers le module Intégration.');
    await load();
  }

  const activeCampaigns = campaigns.filter((c) => c.status !== 'archived');
  const archivedCampaigns = campaigns.filter((c) => c.status === 'archived');

  const filteredApps = applications.filter((a) => {
    if (selectedCampaignId !== 'all' && a.campaignId !== selectedCampaignId) return false;
    const q = search.toLowerCase();
    return (
      a.fullName.toLowerCase().includes(q) ||
      a.reference.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {toast && (
        <div className="rounded-xl border border-[#0F8A4B]/30 bg-[#0F8A4B]/10 px-4 py-2.5 text-xs font-medium text-[#0F8A4B]">
          {toast}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5">
        {SUBTABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.key
                ? 'bg-[#2B1B6F] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* A. VUE D'ENSEMBLE */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatBox label="Campagnes actives" value={activeCampaigns.length} />
            <StatBox label="Candidatures reçues" value={applications.length} />
            <StatBox
              label="Présélection & Entretiens"
              value={applications.filter((a) => a.stage === 'preselected' || a.stage === 'interview').length}
            />
            <StatBox
              label="Retenus / En intégration"
              value={applications.filter((a) => a.stage === 'selected' || a.stage === 'transferred_onboarding').length}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-sm font-bold text-[#2B1B6F] mb-3">
              Suivi des campagnes de recrutement
            </h3>
            <div className="divide-y divide-slate-100">
              {activeCampaigns.map((c) => {
                const campApps = applications.filter((a) => a.campaignId === c.id);
                const complete = campApps.filter((a) => a.isComplete).length;
                return (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">
                        <span className="font-mono-num text-[#2B1B6F] mr-2">{c.reference}</span>
                        {c.title}
                      </div>
                      <div className="text-slate-500 mt-0.5 tabular-nums">
                        {c.openDate} au {c.closeDate} · {campApps.length} candidature(s) ({complete} complète(s))
                      </div>
                    </div>
                    <StatusLabel
                      tone={c.status === 'published' ? 'success' : c.status === 'suspended' ? 'warning' : 'neutral'}
                      label={c.status}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* B1. GESTION DES CAMPAGNES */}
      {tab === 'campaigns' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600">
              Créez vos campagnes, associez un modèle institutionnel et générez automatiquement les appels à candidatures officiels.
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setTab('templates')}>
                <Layers className="h-4 w-4" />
                Gérer les modèles ({templates.length})
              </Button>
              {canCreate && (
                <Button onClick={() => setCampModalOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Nouvelle campagne
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-4">
            {activeCampaigns.map((c) => {
              const tpl = templates.find((t) => t.id === c.templateId) || templates[0];
              const publicUrl = `${window.location.origin}/?campaign=${c.slug}`;
              return (
                <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-num font-semibold text-[#2B1B6F]">
                          {c.reference}
                        </span>
                        <span>·</span>
                        <span>{c.positions}</span>
                        <span>·</span>
                        <span>Clôture : {c.closeDate}</span>
                        {tpl && (
                          <>
                            <span>·</span>
                            <span className="font-medium text-[#0F8A4B]">
                              Modèle : {tpl.name}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                        {c.title}
                      </h3>
                    </div>
                    <StatusLabel
                      tone={c.status === 'published' ? 'success' : c.status === 'suspended' ? 'warning' : 'neutral'}
                      label={c.status}
                    />
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{c.presentation}</p>

                  {canEdit && templates.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-slate-500">Modèle officiel appliqué :</span>
                      <select
                        value={c.templateId || tpl?.id || ''}
                        onChange={(e) => updateCampaignTemplate(c, e.target.value)}
                        className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800"
                      >
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        onOpenPdf({
                          title: `Appel à candidatures · ${c.reference}`,
                          data: buildCampaignCallPdfBytes(c, tpl),
                          fileName: `${c.reference}_Appel_Candidatures.pdf`,
                          canDownload,
                        })
                      }
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Aperçu PDF
                    </Button>
                    {canDownload && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => generateCampaignCallDocx(c, tpl)}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Exporter Word (.docx)
                      </Button>
                    )}

                    {c.status === 'published' && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            navigator.clipboard?.writeText(publicUrl);
                            notify('Lien public copié dans le presse-papiers.');
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copier le lien public
                        </Button>
                        <Button
                          size="sm"
                          variant="teal"
                          onClick={() => onOpenPublicPreview(c.slug)}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Ouvrir la page publique
                        </Button>
                      </>
                    )}

                    {canEdit && (
                      <>
                        {c.status === 'draft' || c.status === 'suspended' || c.status === 'closed' ? (
                          <Button
                            size="sm"
                            onClick={() => updateCampaignStatus(c, 'published')}
                          >
                            {c.status === 'closed' ? 'Réouvrir' : 'Publier'}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => updateCampaignStatus(c, 'suspended')}
                          >
                            Suspendre
                          </Button>
                        )}
                        {c.status !== 'closed' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => updateCampaignStatus(c, 'closed')}
                          >
                            Clôturer
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => updateCampaignStatus(c, 'archived')}
                        >
                          <Archive className="h-3.5 w-3.5" />
                          Archiver
                        </Button>
                      </>
                    )}
                    {canCreate && (
                      <Button size="sm" variant="ghost" onClick={() => duplicateCampaign(c)}>
                        Dupliquer
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* B2. MODÈLES INSTITUTIONNELS D'APPELS À CANDIDATURES */}
      {tab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 max-w-2xl">
              Importez ou configurez plusieurs modèles institutionnels (en-tête officiel, papier à en-tête image, trame Word .docx, charte couleur et mentions). Lors de la création d’une campagne, le modèle sélectionné est appliqué automatiquement à l’appel à candidatures et à la page publique.
            </div>
            {canCreate && (
              <Button onClick={() => setTplModalOpen(true)}>
                <Plus className="h-4 w-4" />
                Ajouter / Importer un modèle
              </Button>
            )}
          </div>

          {templates.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Aucun modèle institutionnel enregistré. Cliquez sur « Ajouter / Importer un modèle » pour commencer.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {templates.map((tpl) => (
                <div key={tpl.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-1 h-4 w-4 shrink-0 rounded border border-slate-200"
                        style={{ backgroundColor: tpl.primaryColor || '#2B1B6F' }}
                      />
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#2B1B6F]">
                          {tpl.name}
                        </h3>
                        <div className="text-[11px] text-slate-500">{tpl.organizationName}</div>
                      </div>
                    </div>
                    {(canDelete || canEdit) && templates.length > 1 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteTemplate(tpl.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        Supprimer
                      </Button>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                    <div>
                      <span className="font-semibold text-slate-700">En-tête :</span>{' '}
                      <span className="text-slate-600">{tpl.headerText}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700">Coordonnées :</span>{' '}
                      <span className="text-slate-600">{tpl.contactInfo}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-700">Pied de page :</span>{' '}
                      <span className="text-slate-600">{tpl.footerText}</span>
                    </div>
                    {tpl.bodyTemplate && (
                      <div className="pt-1 text-[11px] text-slate-500 line-clamp-2">
                        {tpl.bodyTemplate}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                    <div className="flex flex-wrap gap-3">
                      <span>
                        Papier en-tête :{' '}
                        <strong className="text-slate-800">
                          {tpl.letterheadFileId ? 'Image importée' : 'Standard AYIH'}
                        </strong>
                      </span>
                      <span>
                        Trame Word :{' '}
                        <strong className="text-slate-800">
                          {tpl.wordTemplateFileId ? '.docx importé' : 'Génération auto'}
                        </strong>
                      </span>
                    </div>
                    {tpl.wordTemplateFileId && canDownload && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          downloadProtectedFile(
                            tpl.wordTemplateFileId!,
                            `${tpl.name.replace(/\s+/g, '_')}.docx`
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        Télécharger .docx
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* C. CANDIDATURES */}
      {tab === 'applications' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nom, référence, e-mail..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm"
                />
              </div>
              <select
                value={selectedCampaignId}
                onChange={(e) => setSelectedCampaignId(e.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700"
              >
                <option value="all">Toutes les campagnes</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.reference} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            {canCreate && (
              <Button onClick={() => setAppModalOpen(true)}>
                <Plus className="h-4 w-4" />
                Saisie manuelle
              </Button>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Candidat</th>
                    <th className="px-4 py-3 font-semibold">Campagne & Source</th>
                    <th className="px-4 py-3 font-semibold">Dossier</th>
                    <th className="px-4 py-3 font-semibold">Étape</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredApps.map((a) => {
                    const camp = campaigns.find((c) => c.id === a.campaignId);
                    return (
                      <tr key={a.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{a.fullName}</div>
                          <div className="text-[11px] text-slate-500">
                            <span className="font-mono-num">{a.reference}</span> · {a.email}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{camp?.reference || '—'}</div>
                          <div className="text-[11px] text-slate-500">{a.source}</div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusLabel
                            tone={a.isDuplicate ? 'danger' : a.isComplete ? 'success' : 'warning'}
                            label={
                              a.isDuplicate
                                ? 'Doublon détecté'
                                : a.isComplete
                                ? 'Complet'
                                : 'Incomplet'
                            }
                          />
                        </td>
                        <td className="px-4 py-3 text-slate-700">{a.stage}</td>
                        <td className="px-4 py-3 text-right">
                          <Button size="sm" variant="secondary" onClick={() => setDetailApp(a)}>
                            <Eye className="h-3.5 w-3.5" />
                            Ouvrir dossier
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* D. IMPORTATIONS EXCEL / CSV */}
      {tab === 'imports' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-[#2B1B6F]">
              Importation en masse Excel (.xlsx) ou CSV
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Prévisualisez le fichier, associez les colonnes, vérifiez les doublons et importez des
              volumes variables de candidatures.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 items-end">
            <Select
              label="Campagne de destination"
              value={importCampId}
              onChange={(e) => setImportCampId(e.target.value)}
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.reference} — {c.title}
                </option>
              ))}
            </Select>
            <label className="flex h-10 items-center justify-center gap-2 rounded-lg border border-dashed border-[#2B1B6F]/40 bg-slate-50 px-4 text-xs font-semibold text-[#2B1B6F] cursor-pointer hover:bg-slate-100">
              <Upload className="h-4 w-4" />
              Sélectionner un fichier .xlsx ou .csv
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleSpreadsheetUpload}
              />
            </label>
          </div>

          {importColumns.length > 0 && (
            <div className="space-y-4 border-t border-slate-200 pt-4">
              <h4 className="text-xs font-bold text-slate-800">
                Correspondance des colonnes ({importRawRows.length} ligne(s) détectée(s))
              </h4>
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    ['fullName', 'Nom complet *'],
                    ['email', 'Adresse e-mail *'],
                    ['phone', 'Téléphone'],
                    ['positionApplied', 'Poste visé'],
                    ['education', 'Formation'],
                    ['experience', 'Expérience'],
                    ['skills', 'Compétences'],
                    ['motivation', 'Motivation'],
                    ['location', 'Localisation'],
                  ] as const
                ).map(([fieldKey, label]) => (
                  <Select
                    key={fieldKey}
                    label={label}
                    value={colMap[fieldKey]}
                    onChange={(e) => setColMap((m) => ({ ...m, [fieldKey]: e.target.value }))}
                  >
                    <option value="">— Ignorer —</option>
                    {importColumns.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </Select>
                ))}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Nom</th>
                      <th className="px-3 py-2">E-mail</th>
                      <th className="px-3 py-2">Formation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRawRows.slice(0, 5).map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2">{r[colMap.fullName] || '—'}</td>
                        <td className="px-3 py-2">{r[colMap.email] || '—'}</td>
                        <td className="px-3 py-2">{r[colMap.education] || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleExecuteImport}>
                  <FileSpreadsheet className="h-4 w-4" />
                  Valider et importer {importRawRows.length} candidature(s)
                </Button>
              </div>
            </div>
          )}

          {importReport && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
              Rapport d’importation : <strong>{importReport.importedCount}</strong> importée(s),{' '}
              <strong>{importReport.duplicateCount}</strong> doublon(s) signalé(s),{' '}
              <strong>{importReport.incompleteCount}</strong> dossier(s) incomplet(s).
            </div>
          )}
        </div>
      )}

      {/* E. PRÉSÉLECTION & ASSISTANCE IA */}
      {tab === 'preselection' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 flex items-center justify-between">
            <span>
              L’IA analyse les CV, motivations et compétences par rapport aux critères pondérés.
              La validation finale demeure exclusivement humaine.
            </span>
          </div>

          <div className="space-y-3">
            {filteredApps
              .slice()
              .sort((a, b) => {
                const scoreA = a.evaluations[0]?.totalScore ?? a.aiAnalysis?.criteriaFitScore ?? 0;
                const scoreB = b.evaluations[0]?.totalScore ?? b.aiAnalysis?.criteriaFitScore ?? 0;
                return scoreB - scoreA;
              })
              .map((a) => (
                <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        {a.fullName}{' '}
                        <span className="font-mono-num text-xs font-normal text-slate-500">
                          ({a.reference})
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {a.education} · Note jury :{' '}
                        <strong className="text-[#2B1B6F] tabular-nums">
                          {a.evaluations[0]?.totalScore !== undefined
                            ? `${a.evaluations[0].totalScore}/20`
                            : 'Non noté'}
                        </strong>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {user.aiEnabled && canEdit && (
                        <Button
                          size="sm"
                          variant="teal"
                          disabled={aiBusyId === a.id}
                          onClick={() => runAiAnalysis(a.id)}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {aiBusyId === a.id ? 'Analyse IA...' : 'Analyser avec l’IA'}
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => setDetailApp(a)}>
                        Noter / Voir dossier
                      </Button>
                      {canEdit && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setIntAppId(a.id);
                            setIntDate(new Date().toISOString().slice(0, 16));
                            setIntModalOpen(true);
                          }}
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          Convoquer entretien
                        </Button>
                      )}
                    </div>
                  </div>

                  {a.aiAnalysis && (
                    <div className="rounded-lg border border-[#0F8A4B]/25 bg-[#0F8A4B]/5 p-4 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F8A4B]">
                          Synthèse IA (aide à la décision humaine)
                        </span>
                        <span className="font-mono-num text-slate-700">
                          Adéquation critères : {a.aiAnalysis.criteriaFitScore}/20 · Motivation :{' '}
                          {a.aiAnalysis.motivationScore}/20
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">{a.aiAnalysis.summary}</p>
                      <div className="text-slate-600">
                        <strong>Compétences identifiées :</strong>{' '}
                        {a.aiAnalysis.extractedSkills.join(' · ')}
                      </div>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* F. ENTRETIENS ET ÉVALUATIONS */}
      {tab === 'interviews' && (
        <div className="space-y-4">
          {interviews.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Aucun entretien programmé pour le moment. Convoquez des candidats depuis la présélection.
            </div>
          ) : (
            <div className="space-y-3">
              {interviews.map((iv) => {
                const appRec = applications.find((a) => a.id === iv.applicationId);
                return (
                  <div key={iv.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="font-display text-sm font-bold text-[#2B1B6F]">
                        {appRec?.fullName || 'Candidat'} · {iv.locationOrLink}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Date : {formatDateFr(iv.scheduledAt)} · Note :{' '}
                        {iv.finalScore !== null ? `${iv.finalScore}/20` : 'En attente'} · Avis :{' '}
                        {iv.decision}
                      </div>
                      {iv.notes && <p className="mt-2 text-xs text-slate-700">{iv.notes}</p>}
                    </div>
                    {canEdit && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setIntNotesEdit({
                            id: iv.id,
                            notes: iv.notes,
                            score: String(iv.finalScore ?? 15),
                            decision: iv.decision,
                          })
                        }
                      >
                        Saisir grille & décision
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* G. RÉSULTATS ET SÉLECTION -> TRANSFERT VERS INTÉGRATION */}
      {tab === 'results' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            {canDownload && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  onOpenPdf({
                    title: 'Procès-verbal des résultats de sélection',
                    data: buildTabularReportPdfBytes(
                      'Résultats et Sélection des Candidats',
                      'Direction des Ressources Humaines AYIH',
                      ['Référence', 'Candidat', 'Poste', 'Décision'],
                      applications.map((a) => [a.reference, a.fullName, a.positionApplied, a.stage])
                    ),
                    fileName: 'AYIH_Resultats_Recrutement.pdf',
                    canDownload,
                  })
                }
              >
                <Download className="h-3.5 w-3.5" />
                PV Résultats (PDF)
              </Button>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Candidat</th>
                    <th className="px-4 py-3 font-semibold">Statut sélection</th>
                    <th className="px-4 py-3 text-right font-semibold">Validation & Transfert</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {applications.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{a.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {a.reference} · {a.positionApplied}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel
                          tone={
                            a.stage === 'selected' || a.stage === 'transferred_onboarding'
                              ? 'success'
                              : a.stage === 'rejected'
                              ? 'danger'
                              : 'warning'
                          }
                          label={a.stage}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap gap-1.5">
                          {canValidate && a.stage !== 'transferred_onboarding' && (
                            <>
                              <Button
                                size="sm"
                                variant="teal"
                                onClick={() => handleDecision(a.id, 'selected')}
                              >
                                Retenir
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => handleDecision(a.id, 'waitlist')}
                              >
                                Attente
                              </Button>
                            </>
                          )}
                          {canReject && a.stage !== 'transferred_onboarding' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDecision(a.id, 'rejected')}
                            >
                              Non retenu
                            </Button>
                          )}
                          {canValidate && a.stage === 'selected' && (
                            <Button size="sm" onClick={() => handleTransferOnboarding(a.id)}>
                              <ArrowRightCircle className="h-3.5 w-3.5" />
                              Transférer vers Intégration
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* H. ARCHIVES */}
      {tab === 'archives' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          {archivedCampaigns.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              Aucune campagne archivée pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {archivedCampaigns.map((c) => (
                <div key={c.id} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {c.reference} — {c.title}
                    </div>
                    <div className="text-slate-500">Clôturée le {c.closeDate}</div>
                  </div>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => updateCampaignStatus(c, 'closed')}
                    >
                      Restaurer
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <Modal
        open={campModalOpen}
        onClose={() => setCampModalOpen(false)}
        title="Nouvelle campagne de recrutement"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreateCampaign} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Intitulé de la campagne"
              required
              value={campTitle}
              onChange={(e) => setCampTitle(e.target.value)}
            />
            <Input
              label="Postes ou domaines"
              required
              value={campPositions}
              onChange={(e) => setCampPositions(e.target.value)}
            />
            <Input
              label="Nombre de places"
              type="number"
              min={1}
              value={campSlots}
              onChange={(e) => setCampSlots(Number(e.target.value))}
            />
            <Select label="Département" value={campDept} onChange={(e) => setCampDept(e.target.value)}>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Select
              label="Modèle institutionnel appliqué"
              value={campTpl}
              onChange={(e) => setCampTpl(e.target.value)}
            >
              {templates.length === 0 && <option value="">Modèle institutionnel par défaut</option>}
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Input
              label="Date d'ouverture"
              type="date"
              required
              value={campOpenDate}
              onChange={(e) => setCampOpenDate(e.target.value)}
            />
            <Input
              label="Date de clôture"
              type="date"
              required
              value={campCloseDate}
              onChange={(e) => setCampCloseDate(e.target.value)}
            />
          </div>
          <Textarea
            label="Présentation générale"
            rows={2}
            value={campPresentation}
            onChange={(e) => setCampPresentation(e.target.value)}
          />
          <Textarea
            label="Missions et responsabilités"
            rows={2}
            value={campMissions}
            onChange={(e) => setCampMissions(e.target.value)}
          />
          <Textarea
            label="Profil recherché & Qualifications"
            rows={2}
            value={campProfile}
            onChange={(e) => setCampProfile(e.target.value)}
          />
          <Input
            label="Compétences requises"
            value={campSkills}
            onChange={(e) => setCampSkills(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCampModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Créer la campagne</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={tplModalOpen}
        onClose={() => setTplModalOpen(false)}
        title="Importer ou créer un modèle institutionnel"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nom du modèle"
              required
              placeholder="Ex. Appel à candidatures Programme Jeunesse"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
            />
            <Input
              label="Organisation"
              value={tplOrg}
              onChange={(e) => setTplOrg(e.target.value)}
            />
            <Input
              label="En-tête institutionnel"
              value={tplHeader}
              onChange={(e) => setTplHeader(e.target.value)}
            />
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-700">
                Couleur institutionnelle
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={tplColor}
                  onChange={(e) => setTplColor(e.target.value)}
                  className="h-10 w-12 cursor-pointer rounded border border-slate-200 bg-white p-1"
                />
                <input
                  type="text"
                  value={tplColor}
                  onChange={(e) => setTplColor(e.target.value)}
                  className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-xs font-mono-num"
                />
              </div>
            </div>
            <Input
              label="Coordonnées officielles"
              value={tplContact}
              onChange={(e) => setTplContact(e.target.value)}
            />
            <Input
              label="Pied de page"
              value={tplFooter}
              onChange={(e) => setTplFooter(e.target.value)}
            />
          </div>

          <Textarea
            label="Texte ou clauses d’introduction officielles (optionnel)"
            rows={3}
            placeholder="Texte standard repris en en-tête de l’appel à candidatures..."
            value={tplBody}
            onChange={(e) => setTplBody(e.target.value)}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs cursor-pointer hover:bg-slate-100">
              <span className="font-semibold text-slate-800 block">
                Image papier à en-tête (PNG/JPG, optionnel)
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block truncate">
                {tplLetterheadFile ? tplLetterheadFile.name : 'Choisir un visuel d’en-tête'}
              </span>
              <input
                type="file"
                accept=".png,.jpg,.jpeg"
                className="hidden"
                onChange={(e) => setTplLetterheadFile(e.target.files?.[0] || null)}
              />
            </label>
            <label className="block rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs cursor-pointer hover:bg-slate-100">
              <span className="font-semibold text-slate-800 block">
                Modèle Word institutionnel (.docx, optionnel)
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block truncate">
                {tplWordFile ? tplWordFile.name : 'Importer un fichier .docx officiel'}
              </span>
              <input
                type="file"
                accept=".docx"
                className="hidden"
                onChange={(e) => setTplWordFile(e.target.files?.[0] || null)}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTplModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer le modèle</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={appModalOpen}
        onClose={() => setAppModalOpen(false)}
        title="Saisie manuelle d’une candidature"
      >
        <form onSubmit={handleCreateApplication} className="space-y-4">
          <Select label="Campagne" value={appCampId} onChange={(e) => setAppCampId(e.target.value)}>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.reference} — {c.title}
              </option>
            ))}
          </Select>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nom et prénoms"
              required
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
            />
            <Input
              label="E-mail"
              type="email"
              required
              value={appEmail}
              onChange={(e) => setAppEmail(e.target.value)}
            />
            <Input label="Téléphone" value={appPhone} onChange={(e) => setAppPhone(e.target.value)} />
            <Input
              label="Compétences (virgules)"
              value={appSkills}
              onChange={(e) => setAppSkills(e.target.value)}
            />
          </div>
          <Textarea
            label="Formation"
            rows={2}
            value={appEducation}
            onChange={(e) => setAppEducation(e.target.value)}
          />
          <Textarea
            label="Expérience"
            rows={2}
            value={appExperience}
            onChange={(e) => setAppExperience(e.target.value)}
          />
          <Textarea
            label="Motivation"
            rows={2}
            value={appMotivation}
            onChange={(e) => setAppMotivation(e.target.value)}
          />
          <label className="block text-xs font-medium text-slate-700">
            CV (PDF)
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => setAppCvFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAppModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailApp)}
        onClose={() => setDetailApp(null)}
        title={detailApp ? `Dossier · ${detailApp.fullName}` : ''}
        subtitle={detailApp ? `${detailApp.reference} · ${detailApp.email}` : ''}
        maxWidth="max-w-3xl"
      >
        {detailApp && (
          <div className="space-y-5 text-xs">
            <div className="grid gap-3 sm:grid-cols-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <strong>Formation :</strong> {detailApp.education || '—'}
              </div>
              <div>
                <strong>Expérience :</strong> {detailApp.experience || '—'}
              </div>
              <div className="sm:col-span-2">
                <strong>Motivation :</strong> {detailApp.motivation || '—'}
              </div>
            </div>

            {detailApp.attachments.length > 0 && (
              <div className="space-y-2">
                <div className="font-bold text-[#2B1B6F]">Pièces jointes</div>
                {detailApp.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <span>
                      {att.docType} · {att.fileName}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        onOpenPdf({
                          title: `${detailApp.fullName} — ${att.docType}`,
                          url: `/api/files/${att.fileId}/content`,
                          fileName: att.fileName,
                          canDownload,
                        })
                      }
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Lire PDF
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {canEdit && (
              <form
                onSubmit={handleEvaluate}
                className="space-y-3 rounded-lg border border-slate-200 p-4"
              >
                <div className="font-bold text-[#2B1B6F]">Grille de notation (sur 20)</div>
                {(
                  campaigns.find((c) => c.id === detailApp.campaignId)?.criteria || []
                ).map((crit) => (
                  <div key={crit.id} className="flex items-center justify-between gap-4">
                    <span>
                      {crit.label} ({crit.weight}%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.5}
                      value={evalScores[crit.id] ?? 14}
                      onChange={(e) =>
                        setEvalScores((s) => ({ ...s, [crit.id]: Number(e.target.value) }))
                      }
                      className="h-8 w-20 rounded border border-slate-200 px-2 text-right tabular-nums"
                    />
                  </div>
                ))}
                <Textarea
                  label="Commentaires de l'évaluateur"
                  rows={2}
                  value={evalComment}
                  onChange={(e) => setEvalComment(e.target.value)}
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm">
                    Enregistrer la note de présélection
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={intModalOpen}
        onClose={() => setIntModalOpen(false)}
        title="Programmer un entretien"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleScheduleInterview} className="space-y-4">
          <Input
            label="Date et heure"
            type="datetime-local"
            required
            value={intDate}
            onChange={(e) => setIntDate(e.target.value)}
          />
          <Input
            label="Lieu ou lien de visioconférence"
            required
            value={intLocation}
            onChange={(e) => setIntLocation(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIntModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Confirmer la convocation</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(intNotesEdit)}
        onClose={() => setIntNotesEdit(null)}
        title="Évaluation d'entretien"
        maxWidth="max-w-md"
      >
        {intNotesEdit && (
          <form onSubmit={handleSaveInterviewEval} className="space-y-4">
            <Input
              label="Note finale (/20)"
              type="number"
              min={0}
              max={20}
              step={0.5}
              value={intNotesEdit.score}
              onChange={(e) =>
                setIntNotesEdit((s) => (s ? { ...s, score: e.target.value } : null))
              }
            />
            <Select
              label="Avis du jury"
              value={intNotesEdit.decision}
              onChange={(e) =>
                setIntNotesEdit((s) =>
                  s ? { ...s, decision: e.target.value as InterviewRecord['decision'] } : null
                )
              }
            >
              <option value="favorable">Favorable</option>
              <option value="waitlist">Liste d'attente</option>
              <option value="unfavorable">Défavorable</option>
            </Select>
            <Textarea
              label="Synthèse d'entretien"
              rows={3}
              value={intNotesEdit.notes}
              onChange={(e) =>
                setIntNotesEdit((s) => (s ? { ...s, notes: e.target.value } : null))
              }
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setIntNotesEdit(null)}>
                Annuler
              </Button>
              <Button type="submit">Enregistrer</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold text-[#2B1B6F] tabular-nums">
        {value}
      </div>
    </div>
  );
}
