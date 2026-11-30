import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileUp, Send } from 'lucide-react';
import { apiFetch, readFileAsBase64 } from '../lib/api';
import type { RecruitmentCampaign } from '../types';
import { AyihLogo, Button, Input, Textarea } from '../components/ui/Primitives';

export function PublicCampaignPage({
  slug,
  onExitPublic,
}: {
  slug: string;
  onExitPublic?: () => void;
}) {
  const [campaign, setCampaign] = useState<RecruitmentCampaign | null>(null);
  const [departmentName, setDepartmentName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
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

  useEffect(() => {
    setLoading(true);
    apiFetch<{ campaign: RecruitmentCampaign; departmentName: string }>(
      `/api/public/campaigns/${encodeURIComponent(slug)}`
    )
      .then((res) => {
        setCampaign(res.campaign);
        setDepartmentName(res.departmentName);
        setPositionApplied(res.campaign.positions);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Campagne introuvable.'))
      .finally(() => setLoading(false));
  }, [slug]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign) return;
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

      const res = await apiFetch<{ reference: string }>(
        `/api/public/campaigns/${encodeURIComponent(campaign.slug)}/apply`,
        {
          method: 'POST',
          body: JSON.stringify({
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
          }),
        }
      );
      setReceiptRef(res.reference);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec du dépôt de candidature.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <AyihLogo />
          {onExitPublic && (
            <Button variant="secondary" size="sm" onClick={onExitPublic}>
              Retour à la plateforme
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 space-y-6">
        {loading && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Chargement de l’appel à candidatures...
          </div>
        )}

        {!loading && error && !campaign && (
          <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
            <h2 className="font-display text-base font-bold text-slate-900">
              Campagne indisponible
            </h2>
            <p className="mt-1 text-xs text-slate-600">{error}</p>
          </div>
        )}

        {campaign && (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
              <div className="text-xs text-slate-500 flex flex-wrap gap-2">
                <span className="font-mono-num font-semibold text-[#0B2545]">
                  {campaign.reference}
                </span>
                <span>·</span>
                <span>{departmentName}</span>
                <span>·</span>
                <span>Clôture le {campaign.closeDate}</span>
                <span>·</span>
                <span>{campaign.slotsCount} poste(s)</span>
              </div>
              <h1 className="font-display text-2xl font-bold text-[#0B2545]">{campaign.title}</h1>
              <p className="text-sm text-slate-700 leading-relaxed">{campaign.presentation}</p>

              <div className="grid gap-4 pt-2 sm:grid-cols-2 text-xs text-slate-600 border-t border-slate-100">
                {campaign.missions && (
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">Missions principales</div>
                    <p className="leading-relaxed">{campaign.missions}</p>
                  </div>
                )}
                {campaign.profileRequired && (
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
            </section>

            {receiptRef ? (
              <section className="rounded-xl border border-emerald-200 bg-white p-8 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Candidature enregistrée avec succès
                </h2>
                <p className="text-xs text-slate-600">
                  Conservez votre référence unique de suivi :{' '}
                  <strong className="font-mono-num text-[#0B2545]">{receiptRef}</strong>
                </p>
              </section>
            ) : (
              <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
                <h2 className="font-display text-lg font-bold text-[#0B2545] mb-4">
                  Déposer votre candidature
                </h2>
                {error && (
                  <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    {error}
                  </div>
                )}
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Nom et prénoms"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                    <Input
                      label="Adresse e-mail"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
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
                        setCustomAnswers((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                    />
                  ))}

                  <div className="grid gap-4 sm:grid-cols-2 pt-2">
                    <label className="block rounded-lg border border-dashed border-slate-300 p-4 text-xs cursor-pointer hover:bg-slate-50">
                      <span className="flex items-center gap-2 font-semibold text-slate-700">
                        <FileUp className="h-4 w-4 text-[#0B2545]" />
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
                        <FileUp className="h-4 w-4 text-[#0B2545]" />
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
      </main>
    </div>
  );
}
