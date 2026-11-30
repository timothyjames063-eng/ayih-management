import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileUp,
  KeyRound,
  LogOut,
  MailCheck,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  apiFetch,
  candidateApiFetch,
  formatDateFr,
  getCandidateAuthHeaders,
  getCandidateToken,
  readFileAsBase64,
  setCandidateToken,
} from '../lib/api';
import type {
  CandidateAccount,
  CandidateApplicationSummary,
  RecruitmentCampaign,
} from '../types';
import {
  AyihLogo,
  Button,
  Input,
  StatusLabel,
  Textarea,
} from '../components/ui/Primitives';

interface PublicTemplateSummary {
  id: string;
  name: string;
  organizationName: string;
  headerText: string;
  footerText: string;
  contactInfo: string;
  primaryColor: string;
  letterheadFileId: string | null;
  bodyTemplate: string;
}

interface PublicCampaignListItem extends RecruitmentCampaign {
  departmentName: string;
}

type CandidateAuthTab = 'login' | 'register' | 'verify';
type CandidateWorkspaceTab = 'apply' | 'tracking';

const STAGE_LABEL: Record<
  CandidateApplicationSummary['stage'],
  { label: string; tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  received: { label: 'Candidature reçue', tone: 'info' },
  preselected: { label: 'Dossier présélectionné', tone: 'info' },
  interview: { label: 'Entretien programmé', tone: 'warning' },
  selected: { label: 'Candidature retenue', tone: 'success' },
  waitlist: { label: "Liste d'attente", tone: 'warning' },
  rejected: { label: 'Non retenue', tone: 'danger' },
  transferred_onboarding: { label: 'Intégration en cours', tone: 'success' },
};

export function PublicCampaignPage({
  slug,
  mode,
  onSelectCampaignSlug,
  onExitPublic,
}: {
  slug: string | null;
  mode: 'hr_preview' | 'public_candidate';
  onSelectCampaignSlug?: (slug: string) => void;
  onExitPublic?: () => void;
}) {
  const [openCampaigns, setOpenCampaigns] = useState<PublicCampaignListItem[]>([]);
  const [campaign, setCampaign] = useState<RecruitmentCampaign | null>(null);
  const [departmentName, setDepartmentName] = useState('');
  const [template, setTemplate] = useState<PublicTemplateSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Isolated Candidate Space State
  const [candidate, setCandidate] = useState<CandidateAccount | null>(null);
  const [myApplications, setMyApplications] = useState<CandidateApplicationSummary[]>([]);
  const [authTab, setAuthTab] = useState<CandidateAuthTab>('login');
  const [workspaceTab, setWorkspaceTab] = useState<CandidateWorkspaceTab>('apply');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [devVerifyCode, setDevVerifyCode] = useState<string | null>(null);

  // Register form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regLocation, setRegLocation] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Verify form
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifyCode, setVerifyCode] = useState('');

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Application submission form (for verified candidates)
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [positionApplied, setPositionApplied] = useState('');
  const [education, setEducation] = useState('');
  const [experience, setExperience] = useState('');
  const [skills, setSkills] = useState('');
  const [motivation, setMotivation] = useState('');
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [receiptRef, setReceiptRef] = useState<string | null>(null);

  async function loadCandidateMe() {
    if (!getCandidateToken()) {
      setCandidate(null);
      setMyApplications([]);
      return;
    }
    try {
      const me = await candidateApiFetch<{
        candidate: CandidateAccount;
        applications: CandidateApplicationSummary[];
      }>('/api/candidate/me');
      setCandidate(me.candidate);
      setMyApplications(me.applications);
      setFullName((prev) => prev || me.candidate.fullName);
      setPhone((prev) => prev || me.candidate.phone);
      setLocation((prev) => prev || me.candidate.location);
    } catch {
      setCandidateToken(null);
      setCandidate(null);
      setMyApplications([]);
    }
  }

  useEffect(() => {
    if (mode === 'public_candidate') {
      loadCandidateMe();
    }
  }, [mode]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setReceiptRef(null);
    if (!slug) {
      setCampaign(null);
      setTemplate(null);
      apiFetch<PublicCampaignListItem[]>('/api/public/campaigns')
        .then((list) => {
          setOpenCampaigns(list);
          if (mode === 'public_candidate' && !candidate) {
            setWorkspaceTab('tracking');
          }
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Erreur de chargement.'))
        .finally(() => setLoading(false));
      return;
    }

    apiFetch<{
      campaign: RecruitmentCampaign;
      departmentName: string;
      template: PublicTemplateSummary | null;
    }>(`/api/public/campaigns/${encodeURIComponent(slug)}`)
      .then((res) => {
        setCampaign(res.campaign);
        setDepartmentName(res.departmentName);
        setTemplate(res.template);
        setPositionApplied(res.campaign.positions);
      })
      .catch((err) => {
        setCampaign(null);
        setError(err instanceof Error ? err.message : 'Campagne introuvable.');
      })
      .finally(() => setLoading(false));
  }, [slug]);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    setAuthMessage(null);
    setDevVerifyCode(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        email: string;
        deliveredByEmail: boolean;
        devCode?: string;
        message: string;
      }>('/api/candidate/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regName,
          email: regEmail,
          phone: regPhone,
          location: regLocation,
          password: regPassword,
          campaignSlug: slug || undefined,
        }),
      });
      setVerifyEmail(res.email);
      setDevVerifyCode(res.devCode || null);
      setAuthMessage(res.message);
      setAuthTab('verify');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Échec de l'inscription.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    setAuthMessage(null);
    try {
      const res = await apiFetch<{
        verified: boolean;
        token: string;
        candidate: CandidateAccount;
      }>('/api/candidate/verify', {
        method: 'POST',
        body: JSON.stringify({ email: verifyEmail, code: verifyCode }),
      });
      setCandidateToken(res.token);
      setDevVerifyCode(null);
      setVerifyCode('');
      await loadCandidateMe();
      setWorkspaceTab(campaign ? 'apply' : 'tracking');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Code de vérification invalide.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleResendCode() {
    if (!verifyEmail) {
      setAuthError('Saisissez votre adresse e-mail ci-dessus pour renvoyer le code.');
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    setAuthMessage(null);
    try {
      const res = await apiFetch<{
        success: boolean;
        devCode?: string;
        message: string;
      }>('/api/candidate/resend-code', {
        method: 'POST',
        body: JSON.stringify({ email: verifyEmail, campaignSlug: slug || undefined }),
      });
      setDevVerifyCode(res.devCode || null);
      setAuthMessage(res.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Impossible de renvoyer le code.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    setAuthMessage(null);
    try {
      const res = await apiFetch<{
        token: string;
        candidate: CandidateAccount;
      }>('/api/candidate/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setCandidateToken(res.token);
      await loadCandidateMe();
      setWorkspaceTab(campaign ? 'apply' : 'tracking');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connexion impossible.';
      setAuthError(msg);
      if (msg.toLowerCase().includes('vérifiée')) {
        setVerifyEmail(loginEmail);
        setAuthTab('verify');
      }
    } finally {
      setAuthBusy(false);
    }
  }

  function handleCandidateLogout() {
    setCandidateToken(null);
    setCandidate(null);
    setMyApplications([]);
    setReceiptRef(null);
    setAuthTab('login');
  }

  async function handleSubmitApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign || !candidate) return;
    setSubmitting(true);
    setError(null);
    try {
      const files: Array<{
        docType: string;
        fileName: string;
        mimeType: string;
        base64Content: string;
      }> = [];
      if (cvFile) {
        files.push({
          docType: 'CV',
          fileName: cvFile.name,
          mimeType: cvFile.type || 'application/pdf',
          base64Content: await readFileAsBase64(cvFile),
        });
      }
      if (coverFile) {
        files.push({
          docType: 'Lettre de motivation',
          fileName: coverFile.name,
          mimeType: coverFile.type || 'application/pdf',
          base64Content: await readFileAsBase64(coverFile),
        });
      }

      const res = await candidateApiFetch<{ reference: string }>(
        `/api/candidate/campaigns/${encodeURIComponent(campaign.slug)}/apply`,
        {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            phone,
            location,
            positionApplied,
            education,
            experience,
            motivation,
            skills,
            customAnswers,
            files,
          }),
        }
      );
      setReceiptRef(res.reference);
      setEducation('');
      setExperience('');
      setMotivation('');
      setCvFile(null);
      setCoverFile(null);
      await loadCandidateMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec du dépôt de candidature.');
    } finally {
      setSubmitting(false);
    }
  }

  async function downloadCandidateAttachment(fileId: string, fileName: string) {
    const res = await fetch(`/api/files/${fileId}/content?download=1`, {
      headers: getCandidateAuthHeaders(),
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

  const brandColor = template?.primaryColor || '#2B1B6F';
  const existingAppForCampaign = campaign
    ? myApplications.find((a) => a.campaignId === campaign.id)
    : undefined;

  return (
    <div className="min-h-screen bg-[#F8F9FC]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-4">
            <AyihLogo />
            {mode === 'hr_preview' && (
              <span className="hidden sm:inline-block text-xs font-semibold text-[#0F8A4B]">
                Aperçu page publique RH
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'hr_preview' && onExitPublic && (
              <Button variant="secondary" size="sm" onClick={onExitPublic}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Retour à la plateforme
              </Button>
            )}

            {mode === 'public_candidate' && (
              <>
                {slug && onSelectCampaignSlug && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      window.history.replaceState({}, '', '?portal=candidat');
                      onSelectCampaignSlug('');
                    }}
                  >
                    Toutes les campagnes ouvertes
                  </Button>
                )}
                {candidate ? (
                  <>
                    <span className="text-xs font-medium text-slate-700 hidden sm:inline">
                      {candidate.fullName}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setWorkspaceTab('tracking')}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Mes candidatures ({myApplications.length})
                    </Button>
                    <Button variant="ghost" size="sm" onClick={handleCandidateLogout}>
                      <LogOut className="h-3.5 w-3.5" />
                      Déconnexion
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant={authTab === 'login' ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => {
                        setAuthTab('login');
                        document
                          .getElementById('espace-candidat')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Espace Candidat
                    </Button>
                    <Button
                      variant={authTab === 'register' ? 'teal' : 'secondary'}
                      size="sm"
                      onClick={() => {
                        setAuthTab('register');
                        document
                          .getElementById('espace-candidat')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }}
                    >
                      Créer un compte
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 space-y-6">
        {mode === 'hr_preview' && (
          <div className="rounded-xl border border-[#2B1B6F]/25 bg-white px-5 py-3.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-3">
            <div>
              <strong className="text-[#2B1B6F]">Mode Aperçu RH :</strong> vous visualisez le rendu exact présenté aux candidats externes. Sur le lien public, ils devront créer et vérifier leur Espace Candidat avant de pouvoir soumettre leur dossier.
            </div>
            {onExitPublic && (
              <Button size="sm" variant="primary" onClick={onExitPublic}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Retour à la plateforme
              </Button>
            )}
          </div>
        )}

        {loading && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Chargement de l’espace recrutement...
          </div>
        )}

        {!loading && error && !campaign && slug && (
          <div className="rounded-xl border border-red-200 bg-white p-8 text-center space-y-3">
            <h2 className="font-display text-base font-bold text-slate-900">
              Campagne indisponible
            </h2>
            <p className="text-xs text-slate-600">{error}</p>
          </div>
        )}

        {/* List of open campaigns when accessed via ?portal=candidat without ?campaign=slug */}
        {!loading && !slug && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h1 className="font-display text-xl font-bold text-[#2B1B6F]">
                Portail Public de Recrutement & Espace Candidat
              </h1>
              <p className="mt-1 text-xs text-slate-600">
                Consultez les appels à candidatures ouverts et suivez vos dossiers depuis votre Espace Candidat personnel.
              </p>
            </div>
            {openCampaigns.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Aucune campagne de recrutement ouverte actuellement.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {openCampaigns.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 hover:border-[#2B1B6F]/40 transition-colors"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono-num font-semibold text-[#2B1B6F]">
                          {c.reference}
                        </span>
                        <span>·</span>
                        <span>{c.departmentName}</span>
                        <span>·</span>
                        <span>Clôture : {c.closeDate}</span>
                      </div>
                      <h2 className="mt-1 font-display text-base font-bold text-slate-900">
                        {c.title}
                      </h2>
                      <p className="mt-1.5 text-xs text-slate-600 line-clamp-3">
                        {c.presentation}
                      </p>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        onClick={() => {
                          window.history.replaceState({}, '', `?campaign=${c.slug}`);
                          onSelectCampaignSlug?.(c.slug);
                        }}
                      >
                        Consulter l’offre
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Selected Campaign Details with Institutional Template Branding */}
        {campaign && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {template?.letterheadFileId && (
              <div className="border-b border-slate-200 bg-white">
                <img
                  src={`/api/public/letterhead/${template.letterheadFileId}`}
                  alt={template.organizationName}
                  className="max-h-36 w-full object-contain p-4"
                />
              </div>
            )}
            <div className="h-1.5 w-full" style={{ backgroundColor: brandColor }} />
            <div className="p-6 sm:p-8 space-y-5">
              {template && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs">
                  <span className="font-bold uppercase tracking-wide" style={{ color: brandColor }}>
                    {template.headerText}
                  </span>
                  <span className="text-slate-500">{template.organizationName}</span>
                </div>
              )}

              <div>
                <div className="text-xs text-slate-500 flex flex-wrap gap-2">
                  <span className="font-mono-num font-semibold" style={{ color: brandColor }}>
                    {campaign.reference}
                  </span>
                  <span>·</span>
                  <span>{departmentName}</span>
                  <span>·</span>
                  <span className="tabular-nums">Ouverture : {campaign.openDate}</span>
                  <span>·</span>
                  <span className="tabular-nums">Clôture le {campaign.closeDate}</span>
                  <span>·</span>
                  <span>{campaign.slotsCount} poste(s)</span>
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold" style={{ color: brandColor }}>
                  {campaign.title}
                </h1>
              </div>

              {template?.bodyTemplate && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 leading-relaxed">
                  {template.bodyTemplate}
                </div>
              )}

              <p className="text-sm text-slate-700 leading-relaxed">{campaign.presentation}</p>

              <div className="grid gap-4 pt-2 sm:grid-cols-2 text-xs text-slate-600 border-t border-slate-100">
                {campaign.missions && (
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Missions principales</div>
                    <p className="leading-relaxed">{campaign.missions}</p>
                  </div>
                )}
                {(campaign.profileRequired || campaign.qualifications) && (
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Profil & Qualifications</div>
                    <p className="leading-relaxed">
                      {campaign.profileRequired} {campaign.qualifications}
                    </p>
                  </div>
                )}
                {campaign.skills && (
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Compétences attendues</div>
                    <p className="leading-relaxed">{campaign.skills}</p>
                  </div>
                )}
                {campaign.requiredDocuments.length > 0 && (
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Pièces à fournir</div>
                    <p className="leading-relaxed">{campaign.requiredDocuments.join(' · ')}</p>
                  </div>
                )}
              </div>

              {template && (
                <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>{template.footerText}</span>
                  <span>{template.contactInfo}</span>
                </div>
              )}
            </div>
          </section>
        )}

        {/* HR PREVIEW MODE: Static representation of application form */}
        {mode === 'hr_preview' && campaign && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#2B1B6F]">
                Formulaire de candidature (Aperçu du parcours externe)
              </h2>
              <span className="text-xs font-medium text-slate-500">
                Soumission désactivée en mode aperçu RH
              </span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 opacity-80 pointer-events-none">
              <Input label="Nom et prénoms" value="" readOnly placeholder="Pré-rempli depuis l'Espace Candidat" />
              <Input label="Adresse e-mail vérifiée" value="" readOnly placeholder="candidat@exemple.org" />
              <Input label="Téléphone" value="" readOnly placeholder="+221 ..." />
              <Input label="Ville / Pays" value="" readOnly placeholder="Dakar, Sénégal" />
              <Input label="Poste ou domaine visé" value={campaign.positions} readOnly />
              <Input label="Compétences clés" value="" readOnly placeholder="Gestion de projet, suivi-évaluation..." />
            </div>
            <Textarea label="Formation et diplômes" rows={2} readOnly value="" className="opacity-80" />
            <Textarea label="Expériences pertinentes" rows={2} readOnly value="" className="opacity-80" />
            <Textarea label="Motivation pour rejoindre AYIH" rows={2} readOnly value="" className="opacity-80" />
          </section>
        )}

        {/* EXTERNAL CANDIDATE MODE: Isolated Candidate Space (Register -> Email Code Verify -> Login -> Apply & Track) */}
        {mode === 'public_candidate' && (
          <section id="espace-candidat" className="space-y-6">
            {!candidate ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F8A4B]">
                      <ShieldCheck className="h-4 w-4" />
                      Espace Candidat Externe Indépendant
                    </div>
                    <h2 className="mt-1 font-display text-lg font-bold text-[#2B1B6F]">
                      {authTab === 'register'
                        ? 'Créer votre Espace Candidat'
                        : authTab === 'verify'
                        ? 'Vérifier votre adresse e-mail'
                        : 'Se connecter à votre Espace Candidat'}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      La création et la vérification par e-mail de votre Espace Candidat sont requises avant de déposer un dossier et vous permettent de suivre l’évolution de vos candidatures à tout moment.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('login');
                        setAuthError(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        authTab === 'login' ? 'bg-[#2B1B6F] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Connexion
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('register');
                        setAuthError(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        authTab === 'register' ? 'bg-[#2B1B6F] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Créer un espace
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('verify');
                        setAuthError(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        authTab === 'verify' ? 'bg-[#2B1B6F] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Vérifier code
                    </button>
                  </div>
                </div>

                {authError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
                    {authError}
                  </div>
                )}

                {authMessage && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 space-y-1">
                    <p>{authMessage}</p>
                    {devVerifyCode && (
                      <p className="font-mono-num font-bold text-sm text-[#2B1B6F]">
                        Code de vérification généré : {devVerifyCode}
                      </p>
                    )}
                  </div>
                )}

                {authTab === 'register' && (
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Input
                        label="Nom et prénoms"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                      />
                      <Input
                        label="Adresse e-mail"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                      />
                      <Input
                        label="Téléphone"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                      />
                      <Input
                        label="Ville / Pays"
                        required
                        value={regLocation}
                        onChange={(e) => setRegLocation(e.target.value)}
                      />
                      <Input
                        label="Mot de passe (8 caractères minimum)"
                        type="password"
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                      />
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" disabled={authBusy}>
                        <UserPlus className="h-4 w-4" />
                        {authBusy ? 'Envoi du code...' : 'Créer mon espace et recevoir le code'}
                      </Button>
                    </div>
                  </form>
                )}

                {authTab === 'verify' && (
                  <form onSubmit={handleVerify} className="space-y-4 max-w-lg">
                    <Input
                      label="Adresse e-mail inscrite"
                      type="email"
                      required
                      value={verifyEmail}
                      onChange={(e) => setVerifyEmail(e.target.value)}
                    />
                    <Input
                      label="Code de vérification à 6 chiffres"
                      required
                      maxLength={6}
                      placeholder="123456"
                      className="font-mono-num tracking-widest"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={authBusy}
                        onClick={handleResendCode}
                      >
                        Renvoyer un code
                      </Button>
                      <Button type="submit" disabled={authBusy}>
                        <MailCheck className="h-4 w-4" />
                        {authBusy ? 'Vérification...' : 'Valider mon adresse e-mail'}
                      </Button>
                    </div>
                  </form>
                )}

                {authTab === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4 max-w-lg">
                    <Input
                      label="Adresse e-mail"
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                    />
                    <Input
                      label="Mot de passe"
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setAuthTab('register')}
                        className="text-xs font-semibold text-[#0F8A4B] hover:underline cursor-pointer"
                      >
                        Pas encore d’espace candidat ? Créer mon compte
                      </button>
                      <Button type="submit" disabled={authBusy}>
                        <KeyRound className="h-4 w-4" />
                        {authBusy ? 'Connexion...' : 'Accéder à mon espace'}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              /* Authenticated Candidate Workspace */
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-200 bg-white p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#0F8A4B] font-semibold">
                      Espace Candidat vérifié
                    </div>
                    <div className="font-display text-sm font-bold text-[#2B1B6F]">
                      {candidate.fullName}{' '}
                      <span className="font-normal text-slate-500">· {candidate.email}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {campaign && (
                      <Button
                        size="sm"
                        variant={workspaceTab === 'apply' ? 'primary' : 'secondary'}
                        onClick={() => setWorkspaceTab('apply')}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Postuler à cette offre
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={workspaceTab === 'tracking' ? 'primary' : 'secondary'}
                      onClick={() => setWorkspaceTab('tracking')}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Suivi de mes candidatures ({myApplications.length})
                    </Button>
                  </div>
                </div>

                {/* Application form tab */}
                {campaign && workspaceTab === 'apply' && (
                  <>
                    {receiptRef || existingAppForCampaign ? (
                      <section className="rounded-xl border border-emerald-200 bg-white p-8 text-center space-y-3">
                        <CheckCircle2 className="mx-auto h-10 w-10 text-[#0F8A4B]" />
                        <h2 className="font-display text-lg font-bold text-slate-900">
                          {receiptRef
                            ? 'Candidature enregistrée avec succès'
                            : 'Vous avez déjà postulé à cette campagne'}
                        </h2>
                        <p className="text-xs text-slate-600">
                          Référence unique de suivi :{' '}
                          <strong className="font-mono-num text-[#2B1B6F]">
                            {receiptRef || existingAppForCampaign?.reference}
                          </strong>
                        </p>
                        <div className="pt-2">
                          <Button size="sm" onClick={() => setWorkspaceTab('tracking')}>
                            Suivre l’évolution de mon dossier
                          </Button>
                        </div>
                      </section>
                    ) : (
                      <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
                        <h2 className="font-display text-lg font-bold text-[#2B1B6F] mb-4">
                          Déposer votre candidature
                        </h2>
                        {error && (
                          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                            {error}
                          </div>
                        )}
                        <form onSubmit={handleSubmitApplication} className="space-y-4">
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Input
                              label="Nom et prénoms"
                              required
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                            />
                            <Input
                              label="Adresse e-mail vérifiée"
                              type="email"
                              readOnly
                              value={candidate.email}
                              className="bg-slate-50 text-slate-600"
                            />
                            <Input
                              label="Téléphone"
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                            />
                            <Input
                              label="Ville / Pays"
                              value={location}
                              onChange={(e) => setLocation(e.target.value)}
                            />
                            <Input
                              label="Poste ou domaine visé"
                              required
                              value={positionApplied}
                              onChange={(e) => setPositionApplied(e.target.value)}
                            />
                            <Input
                              label="Compétences clés (séparées par des virgules)"
                              value={skills}
                              onChange={(e) => setSkills(e.target.value)}
                            />
                          </div>

                          <Textarea
                            label="Formation et diplômes"
                            rows={2}
                            required
                            value={education}
                            onChange={(e) => setEducation(e.target.value)}
                          />
                          <Textarea
                            label="Expériences pertinentes"
                            rows={3}
                            required
                            value={experience}
                            onChange={(e) => setExperience(e.target.value)}
                          />
                          <Textarea
                            label="Motivation pour rejoindre AYIH"
                            rows={3}
                            required
                            value={motivation}
                            onChange={(e) => setMotivation(e.target.value)}
                          />

                          {campaign.customFormFields.map((field) => (
                            <Input
                              key={field.key}
                              label={field.label}
                              required={field.required}
                              value={customAnswers[field.key] || ''}
                              onChange={(e) =>
                                setCustomAnswers((prev) => ({
                                  ...prev,
                                  [field.key]: e.target.value,
                                }))
                              }
                            />
                          ))}

                          <div className="grid gap-4 sm:grid-cols-2 pt-2">
                            <label className="block rounded-lg border border-dashed border-slate-300 p-4 text-xs cursor-pointer hover:bg-slate-50">
                              <span className="flex items-center gap-2 font-semibold text-slate-700">
                                <FileUp className="h-4 w-4 text-[#2B1B6F]" />
                                CV (PDF recommandé)
                              </span>
                              <span className="mt-1 block text-slate-500 truncate">
                                {cvFile ? cvFile.name : 'Choisir un fichier'}
                              </span>
                              <input
                                type="file"
                                accept=".pdf,.doc,.docx"
                                className="hidden"
                                onChange={(e) => setCvFile(e.target.files?.[0] || null)}
                              />
                            </label>
                            <label className="block rounded-lg border border-dashed border-slate-300 p-4 text-xs cursor-pointer hover:bg-slate-50">
                              <span className="flex items-center gap-2 font-semibold text-slate-700">
                                <FileUp className="h-4 w-4 text-[#2B1B6F]" />
                                Lettre de motivation (PDF)
                              </span>
                              <span className="mt-1 block text-slate-500 truncate">
                                {coverFile ? coverFile.name : 'Choisir un fichier'}
                              </span>
                              <input
                                type="file"
                                accept=".pdf,.doc,.docx"
                                className="hidden"
                                onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                              />
                            </label>
                          </div>

                          <div className="flex justify-end pt-2">
                            <Button type="submit" disabled={submitting}>
                              <Send className="h-4 w-4" />
                              {submitting ? 'Envoi du dossier...' : 'Soumettre ma candidature'}
                            </Button>
                          </div>
                        </form>
                      </section>
                    )}
                  </>
                )}

                {/* Candidate Tracking Tab */}
                {(!campaign || workspaceTab === 'tracking') && (
                  <section className="space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-white p-6">
                      <h2 className="font-display text-lg font-bold text-[#2B1B6F] mb-1">
                        Suivi de mes candidatures
                      </h2>
                      <p className="text-xs text-slate-500 mb-5">
                        Consultez en temps réel l’avancement de vos dossiers, vos convocations aux entretiens et vos pièces transmises.
                      </p>

                      {myApplications.length === 0 ? (
                        <div className="rounded-lg border border-slate-100 bg-slate-50 p-6 text-center text-xs text-slate-500">
                          Vous n’avez encore soumis aucune candidature depuis cet espace.
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {myApplications.map((app) => {
                            const stageMeta = STAGE_LABEL[app.stage] || {
                              label: app.stage,
                              tone: 'neutral' as const,
                            };
                            return (
                              <div
                                key={app.id}
                                className="rounded-xl border border-slate-200 p-5 space-y-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                      <span className="font-mono-num font-semibold text-[#2B1B6F]">
                                        {app.reference}
                                      </span>
                                      <span>·</span>
                                      <span>{app.campaignReference}</span>
                                      <span>·</span>
                                      <span className="tabular-nums">
                                        Soumise le {formatDateFr(app.createdAt)}
                                      </span>
                                    </div>
                                    <h3 className="mt-1 font-display text-base font-bold text-slate-900">
                                      {app.campaignTitle}
                                    </h3>
                                    <div className="text-xs text-slate-600 mt-0.5">
                                      Poste visé : {app.positionApplied}
                                    </div>
                                  </div>
                                  <StatusLabel tone={stageMeta.tone} label={stageMeta.label} />
                                </div>

                                {app.interview && (
                                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex flex-wrap items-center gap-2">
                                    <Calendar className="h-4 w-4 text-amber-700 shrink-0" />
                                    <span>
                                      <strong>Entretien programmé :</strong>{' '}
                                      {formatDateFr(app.interview.scheduledAt)} ·{' '}
                                      {app.interview.locationOrLink}
                                    </span>
                                  </div>
                                )}

                                {app.attachments.length > 0 && (
                                  <div className="flex flex-wrap gap-2 pt-1">
                                    {app.attachments.map((att) => (
                                      <Button
                                        key={att.id}
                                        size="sm"
                                        variant="secondary"
                                        onClick={() =>
                                          downloadCandidateAttachment(att.fileId, att.fileName)
                                        }
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                        {att.docType} ({att.fileName})
                                      </Button>
                                    ))}
                                  </div>
                                )}

                                {app.history.length > 0 && (
                                  <div className="border-t border-slate-100 pt-2.5 space-y-1 text-[11px] text-slate-500">
                                    {app.history.map((h, i) => (
                                      <div key={i} className="flex flex-wrap justify-between gap-2">
                                        <span className="text-slate-700">{h.action}</span>
                                        <span className="tabular-nums">{formatDateFr(h.date)}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
