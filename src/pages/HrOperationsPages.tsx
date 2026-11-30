import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Plus,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  canPerformAction,
  formatDateFr,
  readFileAsBase64,
} from '../lib/api';
import {
  buildContractPdfBytes,
  buildTabularReportPdfBytes,
  exportRowsToExcel,
  generateContractDocx,
} from '../lib/docGenerator';
import type {
  ContractRecord,
  EvaluationRecord,
  LeaveRequestRecord,
  MemberRecord,
  PdfViewerSource,
  PublicUser,
  TrainingProgram,
  TrainingSession,
} from '../types';
import {
  Button,
  Input,
  Modal,
  Select,
  StatusLabel,
  Textarea,
} from '../components/ui/Primitives';

// ----------------------------------------------------------------------------
// MODULE 4: CONTRATS & ENGAGEMENTS (hr_contracts)
// ----------------------------------------------------------------------------
export function HrContractsPage({
  user,
  onOpenPdf,
}: {
  user: PublicUser;
  onOpenPdf: (src: PdfViewerSource) => void;
}) {
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [memberId, setMemberId] = useState('');
  const [contractType, setContractType] =
    useState<ContractRecord['contractType']>('Contrat de travail');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const canCreate = canPerformAction(user, 'hr_contracts', 'create');
  const canEdit = canPerformAction(user, 'hr_contracts', 'edit');
  const canDownload = canPerformAction(user, 'hr_contracts', 'download');

  async function load() {
    const [cList, mList] = await Promise.all([
      apiFetch<ContractRecord[]>('/api/hr/contracts'),
      apiFetch<MemberRecord[]>('/api/hr/members').catch(() => [] as MemberRecord[]),
    ]);
    setContracts(cList);
    setMembers(mList);
    if (!memberId && mList[0]) setMemberId(mList[0].id);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    let attachment = undefined;
    if (file) {
      attachment = {
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Content: await readFileAsBase64(file),
      };
    }
    await apiFetch('/api/hr/contracts', {
      method: 'POST',
      body: JSON.stringify({
        memberId,
        contractType,
        title,
        startDate,
        endDate: endDate || null,
        notes,
        attachment,
      }),
    });
    setModalOpen(false);
    setTitle('');
    setNotes('');
    setFile(null);
    await load();
  }

  async function updateStatus(
    id: string,
    signatureStatus: ContractRecord['signatureStatus']
  ) {
    await apiFetch(`/api/hr/contracts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ signatureStatus }),
    });
    await load();
  }

  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400 * 1000).toISOString().slice(0, 10);
  const expiring = contracts.filter(
    (c) => c.endDate && c.endDate >= today && c.endDate <= in30 && c.signatureStatus !== 'archived'
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600">
          Contrats de travail, volontariat, stage, lettres d’engagement, nomination, mission et avenants liés aux membres.
        </p>
        {canCreate && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouveau contrat / engagement
          </Button>
        )}
      </div>

      {expiring.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
          <span>{expiring.length} contrat(s) arrivent à échéance dans les 30 jours.</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Référence & Titre</th>
                <th className="px-4 py-3 font-semibold">Membre associé</th>
                <th className="px-4 py-3 font-semibold">Type & Période</th>
                <th className="px-4 py-3 font-semibold">Signature</th>
                <th className="px-4 py-3 text-right font-semibold">Documents & Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {contracts.map((c) => {
                const m = members.find((mem) => mem.id === c.memberId);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{c.title}</div>
                      <div className="font-mono-num text-[11px] text-slate-500">{c.reference}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{m?.fullName || '—'}</div>
                      <div className="text-[11px] text-slate-500">{m?.memberCode || ''}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{c.contractType}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {c.startDate} → {c.endDate || 'Indéterminée'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel
                        tone={
                          c.signatureStatus === 'signed' || c.signatureStatus === 'renewed'
                            ? 'success'
                            : c.signatureStatus === 'expired'
                            ? 'danger'
                            : 'warning'
                        }
                        label={c.signatureStatus}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap gap-1.5 justify-end">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            onOpenPdf({
                              title: `${c.reference} — ${c.title}`,
                              url: c.fileId ? `/api/files/${c.fileId}/content` : undefined,
                              data: c.fileId ? undefined : buildContractPdfBytes(c, m),
                              fileName: c.fileName || `${c.reference}.pdf`,
                              canDownload,
                            })
                          }
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Lire PDF
                        </Button>
                        {canDownload && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => generateContractDocx(c, m)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Word
                          </Button>
                        )}
                        {canEdit && c.signatureStatus !== 'signed' && (
                          <Button size="sm" onClick={() => updateStatus(c.id, 'signed')}>
                            Marquer signé
                          </Button>
                        )}
                        {canEdit && c.signatureStatus === 'signed' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => updateStatus(c.id, 'renewed')}
                          >
                            Renouveler
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouveau contrat ou acte d’engagement">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Membre concerné" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </Select>
            <Select
              label="Type de document"
              value={contractType}
              onChange={(e) =>
                setContractType(e.target.value as ContractRecord['contractType'])
              }
            >
              <option value="Contrat de travail">Contrat de travail</option>
              <option value="Contrat de volontariat">Contrat de volontariat</option>
              <option value="Contrat de stage">Contrat de stage</option>
              <option value="Lettre d'engagement">Lettre d'engagement</option>
              <option value="Lettre de nomination">Lettre de nomination</option>
              <option value="Lettre de mission">Lettre de mission</option>
              <option value="Avenant">Avenant</option>
            </Select>
          </div>
          <Input label="Intitulé" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Date de début"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              label="Date de fin (optionnel)"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <Textarea
            label="Clauses particulières / Notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <label className="block text-xs font-medium text-slate-700">
            Joindre un document PDF signé/scanné (optionnel)
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ----------------------------------------------------------------------------
// MODULE 5: CONGÉS & ABSENCES (hr_leaves)
// ----------------------------------------------------------------------------
export function HrLeavesPage({
  user,
  onOpenPdf,
}: {
  user: PublicUser;
  onOpenPdf: (src: PdfViewerSource) => void;
}) {
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [memberId, setMemberId] = useState('');
  const [requestType, setRequestType] =
    useState<LeaveRequestRecord['requestType']>('Congé annuel');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [daysCount, setDaysCount] = useState(2);
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const canCreate = canPerformAction(user, 'hr_leaves', 'create');
  const canValidate = canPerformAction(user, 'hr_leaves', 'validate');
  const canReject = canPerformAction(user, 'hr_leaves', 'reject');
  const canDownload = canPerformAction(user, 'hr_leaves', 'download');

  async function load() {
    const [lList, mList] = await Promise.all([
      apiFetch<LeaveRequestRecord[]>('/api/hr/leaves'),
      apiFetch<MemberRecord[]>('/api/hr/members').catch(() => [] as MemberRecord[]),
    ]);
    setLeaves(lList);
    setMembers(mList);
    if (!memberId && mList[0]) setMemberId(mList[0].id);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    let attachment = undefined;
    if (file) {
      attachment = {
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Content: await readFileAsBase64(file),
      };
    }
    await apiFetch('/api/hr/leaves', {
      method: 'POST',
      body: JSON.stringify({
        memberId,
        requestType,
        startDate,
        endDate,
        daysCount,
        reason,
        attachment,
      }),
    });
    setModalOpen(false);
    setReason('');
    setFile(null);
    await load();
  }

  async function handleReview(id: string, decision: 'approved' | 'rejected') {
    await apiFetch(`/api/hr/leaves/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600">
          Demandes de congés, permissions, autorisations d’absence, soldes et circuits d’approbation.
        </p>
        {canCreate && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouvelle demande
          </Button>
        )}
      </div>

      {/* Soldes synthétiques */}
      {members.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {members.slice(0, 4).map((m) => (
            <div key={m.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-900 truncate">{m.fullName}</div>
              <div className="mt-1 text-xs text-slate-500">
                Solde disponible :{' '}
                <strong className="font-mono-num text-[#0B2545]">{m.leaveBalanceDays} j</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Collaborateur</th>
                <th className="px-4 py-3 font-semibold">Type & Motif</th>
                <th className="px-4 py-3 font-semibold">Période & Durée</th>
                <th className="px-4 py-3 font-semibold">Statut</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leaves.map((l) => {
                const m = members.find((mem) => mem.id === l.memberId);
                return (
                  <tr key={l.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {m?.fullName || 'Membre'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{l.requestType}</div>
                      <div className="text-[11px] text-slate-500">{l.reason}</div>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {l.startDate} au {l.endDate} ({l.daysCount} j)
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel
                        tone={
                          l.status === 'approved'
                            ? 'success'
                            : l.status === 'rejected'
                            ? 'danger'
                            : 'warning'
                        }
                        label={
                          l.status === 'approved'
                            ? 'Validée'
                            : l.status === 'rejected'
                            ? 'Rejetée'
                            : 'En attente'
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {l.attachmentFileId && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              onOpenPdf({
                                title: `Justificatif — ${m?.fullName || ''}`,
                                url: `/api/files/${l.attachmentFileId}/content`,
                                fileName: l.attachmentFileName || 'justificatif.pdf',
                                canDownload,
                              })
                            }
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Justificatif
                          </Button>
                        )}
                        {l.status === 'pending' && canValidate && (
                          <Button
                            size="sm"
                            variant="teal"
                            onClick={() => handleReview(l.id, 'approved')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Valider
                          </Button>
                        )}
                        {l.status === 'pending' && canReject && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleReview(l.id, 'rejected')}
                          >
                            <XCircle className="h-3.5 w-3.5 text-red-600" />
                            Rejeter
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouvelle demande de congé ou absence">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Membre" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} (Solde : {m.leaveBalanceDays} j)
                </option>
              ))}
            </Select>
            <Select
              label="Type de demande"
              value={requestType}
              onChange={(e) =>
                setRequestType(e.target.value as LeaveRequestRecord['requestType'])
              }
            >
              <option value="Congé annuel">Congé annuel</option>
              <option value="Autorisation d'absence">Autorisation d'absence</option>
              <option value="Permission">Permission</option>
              <option value="Congé maladie">Congé maladie</option>
              <option value="Congé exceptionnel">Congé exceptionnel</option>
            </Select>
            <Input
              label="Date de début"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              label="Date de fin"
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <Input
            label="Nombre de jours ouvrés"
            type="number"
            min={0.5}
            step={0.5}
            value={daysCount}
            onChange={(e) => setDaysCount(Number(e.target.value))}
          />
          <Textarea
            label="Motif"
            required
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <label className="block text-xs font-medium text-slate-700">
            Justificatif PDF (optionnel)
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Soumettre</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ----------------------------------------------------------------------------
// MODULE 6: ÉVALUATIONS (hr_evaluations)
// ----------------------------------------------------------------------------
export function HrEvaluationsPage({ user }: { user: PublicUser }) {
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [campaignTitle, setCampaignTitle] = useState('Évaluation annuelle 2026');
  const [memberId, setMemberId] = useState('');
  const [period, setPeriod] = useState('S2 2026');
  const [selfAssessment, setSelfAssessment] = useState('');
  const [managerAssessment, setManagerAssessment] = useState('');
  const [score, setScore] = useState(85);
  const [recommendations, setRecommendations] = useState('');
  const [improvementPlan, setImprovementPlan] = useState('');

  const canCreate = canPerformAction(user, 'hr_evaluations', 'create');

  async function load() {
    const [eList, mList] = await Promise.all([
      apiFetch<EvaluationRecord[]>('/api/hr/evaluations'),
      apiFetch<MemberRecord[]>('/api/hr/members').catch(() => [] as MemberRecord[]),
    ]);
    setEvaluations(eList);
    setMembers(mList);
    if (!memberId && mList[0]) setMemberId(mList[0].id);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/hr/evaluations', {
      method: 'POST',
      body: JSON.stringify({
        campaignTitle,
        memberId,
        period,
        selfAssessment,
        managerAssessment,
        score,
        recommendations,
        improvementPlan,
        status: 'completed',
      }),
    });
    setModalOpen(false);
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600">
          Campagnes d’évaluation, autoévaluation, appréciation du responsable et plans d’amélioration.
        </p>
        {canCreate && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouvelle évaluation
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {evaluations.map((ev) => {
          const m = members.find((mem) => mem.id === ev.memberId);
          return (
            <div key={ev.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs text-slate-500">
                    {ev.campaignTitle} · {ev.period}
                  </div>
                  <h3 className="font-display text-base font-bold text-[#0B2545]">
                    {m?.fullName || 'Membre'}
                  </h3>
                </div>
                <div className="font-mono-num text-lg font-bold text-[#0F766E]">
                  {ev.score !== null ? `${ev.score}/100` : '—'}
                </div>
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                {ev.selfAssessment && (
                  <p>
                    <strong>Autoévaluation :</strong> {ev.selfAssessment}
                  </p>
                )}
                {ev.managerAssessment && (
                  <p>
                    <strong>Responsable ({ev.evaluatorName}) :</strong> {ev.managerAssessment}
                  </p>
                )}
                {ev.improvementPlan && (
                  <p>
                    <strong>Plan d’amélioration :</strong> {ev.improvementPlan}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouvelle fiche d’évaluation">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Campagne"
              required
              value={campaignTitle}
              onChange={(e) => setCampaignTitle(e.target.value)}
            />
            <Select label="Membre évalué" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </Select>
            <Input label="Période" required value={period} onChange={(e) => setPeriod(e.target.value)} />
            <Input
              label="Note globale (/100)"
              type="number"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(Number(e.target.value))}
            />
          </div>
          <Textarea
            label="Autoévaluation du collaborateur"
            rows={2}
            value={selfAssessment}
            onChange={(e) => setSelfAssessment(e.target.value)}
          />
          <Textarea
            label="Évaluation par le responsable"
            rows={2}
            value={managerAssessment}
            onChange={(e) => setManagerAssessment(e.target.value)}
          />
          <Input
            label="Recommandations"
            value={recommendations}
            onChange={(e) => setRecommendations(e.target.value)}
          />
          <Input
            label="Plan d’amélioration"
            value={improvementPlan}
            onChange={(e) => setImprovementPlan(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ----------------------------------------------------------------------------
// MODULE 7: FORMATION & DÉVELOPPEMENT (hr_trainings)
// ----------------------------------------------------------------------------
export function HrTrainingsPage({ user }: { user: PublicUser }) {
  const [programs, setPrograms] = useState<TrainingProgram[]>([]);
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);

  const [progModal, setProgModal] = useState(false);
  const [progTitle, setProgTitle] = useState('');
  const [progCategory, setProgCategory] = useState('Leadership & Gestion');
  const [progDuration, setProgDuration] = useState(12);
  const [progTrainer, setProgTrainer] = useState('');

  const [sessModal, setSessModal] = useState(false);
  const [sessProgId, setSessProgId] = useState('');
  const [sessDate, setSessDate] = useState(new Date().toISOString().slice(0, 10));
  const [sessLocation, setSessLocation] = useState('Siège AYIH');

  const [enrollMemberId, setEnrollMemberId] = useState('');

  const canCreate = canPerformAction(user, 'hr_trainings', 'create');
  const canEdit = canPerformAction(user, 'hr_trainings', 'edit');

  async function load() {
    const [tRes, mList] = await Promise.all([
      apiFetch<{ programs: TrainingProgram[]; sessions: TrainingSession[] }>('/api/hr/trainings'),
      apiFetch<MemberRecord[]>('/api/hr/members').catch(() => [] as MemberRecord[]),
    ]);
    setPrograms(tRes.programs);
    setSessions(tRes.sessions);
    setMembers(mList);
    if (!sessProgId && tRes.programs[0]) setSessProgId(tRes.programs[0].id);
    if (!enrollMemberId && mList[0]) setEnrollMemberId(mList[0].id);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreateProgram(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/hr/trainings/programs', {
      method: 'POST',
      body: JSON.stringify({
        title: progTitle,
        category: progCategory,
        durationHours: progDuration,
        trainer: progTrainer,
      }),
    });
    setProgModal(false);
    setProgTitle('');
    await load();
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/hr/trainings/sessions', {
      method: 'POST',
      body: JSON.stringify({
        programId: sessProgId,
        sessionDate: sessDate,
        location: sessLocation,
      }),
    });
    setSessModal(false);
    await load();
  }

  async function enroll(sessionId: string) {
    if (!enrollMemberId) return;
    await apiFetch(`/api/hr/trainings/sessions/${sessionId}/enroll`, {
      method: 'POST',
      body: JSON.stringify({ memberId: enrollMemberId }),
    });
    await load();
  }

  async function issueCertificate(sessionId: string, memberId: string) {
    await apiFetch(`/api/hr/trainings/sessions/${sessionId}/participant`, {
      method: 'PATCH',
      body: JSON.stringify({ memberId, attendance: 'present', certificateIssued: true }),
    });
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          Catalogue des formations, sessions planifiées, inscriptions, présences et délivrance de certificats.
        </p>
        {canCreate && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setProgModal(true)}>
              <Plus className="h-4 w-4" />
              Programme
            </Button>
            <Button onClick={() => setSessModal(true)}>
              <CalendarDays className="h-4 w-4" />
              Programmer session
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {sessions.map((sess) => {
          const prog = programs.find((p) => p.id === sess.programId);
          return (
            <div key={sess.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <div className="text-xs text-slate-500">
                  {prog?.category || 'Formation'} · {sess.sessionDate} · {sess.location}
                </div>
                <h3 className="mt-1 font-display text-base font-bold text-[#0B2545]">
                  {prog?.title || 'Session de formation'}
                </h3>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Participants inscrits ({sess.participants.length}/{sess.capacity})
                </div>
                {sess.participants.length === 0 ? (
                  <p className="text-xs text-slate-400">Aucun participant inscrit.</p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {sess.participants.map((p) => {
                      const m = members.find((mem) => mem.id === p.memberId);
                      return (
                        <div
                          key={p.memberId}
                          className="flex items-center justify-between px-3 py-2 text-xs"
                        >
                          <span>
                            {m?.fullName || p.memberId}{' '}
                            <span className="text-slate-400">({p.attendance})</span>
                          </span>
                          {p.certificateIssued ? (
                            <StatusLabel tone="success" label="Certificat délivré" />
                          ) : (
                            canEdit && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => issueCertificate(sess.id, p.memberId)}
                              >
                                <Award className="h-3.5 w-3.5" />
                                Certifier
                              </Button>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {canEdit && members.length > 0 && (
                <div className="flex gap-2 pt-2 border-t border-slate-100">
                  <select
                    value={enrollMemberId}
                    onChange={(e) => setEnrollMemberId(e.target.value)}
                    className="flex-1 h-9 rounded-lg border border-slate-200 px-2.5 text-xs"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="secondary" onClick={() => enroll(sess.id)}>
                    Inscrire
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal open={progModal} onClose={() => setProgModal(false)} title="Nouveau programme au catalogue">
        <form onSubmit={handleCreateProgram} className="space-y-4">
          <Input
            label="Intitulé"
            required
            value={progTitle}
            onChange={(e) => setProgTitle(e.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Catégorie"
              value={progCategory}
              onChange={(e) => setProgCategory(e.target.value)}
            />
            <Input
              label="Durée (heures)"
              type="number"
              min={1}
              value={progDuration}
              onChange={(e) => setProgDuration(Number(e.target.value))}
            />
          </div>
          <Input
            label="Formateur / Organisme"
            value={progTrainer}
            onChange={(e) => setProgTrainer(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setProgModal(false)}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </Modal>

      <Modal open={sessModal} onClose={() => setSessModal(false)} title="Programmer une session">
        <form onSubmit={handleCreateSession} className="space-y-4">
          <Select label="Programme" value={sessProgId} onChange={(e) => setSessProgId(e.target.value)}>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
          <Input
            label="Date"
            type="date"
            required
            value={sessDate}
            onChange={(e) => setSessDate(e.target.value)}
          />
          <Input
            label="Lieu / Modalité"
            required
            value={sessLocation}
            onChange={(e) => setSessLocation(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSessModal(false)}>
              Annuler
            </Button>
            <Button type="submit">Planifier</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ----------------------------------------------------------------------------
// MODULE 8: RAPPORTS RH (hr_reports)
// ----------------------------------------------------------------------------
export function HrReportsPage({
  user,
  onOpenPdf,
}: {
  user: PublicUser;
  onOpenPdf: (src: PdfViewerSource) => void;
}) {
  const [summary, setSummary] = useState<{
    generatedAt: string;
    members: { total: number; active: number; byEngagement: Array<{ type: string; count: number }> };
    recruitment: { campaigns: number; published: number; applications: number; selected: number };
    onboarding: { total: number; inProgress: number; validated: number; convertedToMember: number };
    contracts: { total: number; signed: number; draft: number };
    leaves: { total: number; pending: number; approved: number; totalDaysApproved: number };
    evaluations: { total: number; completed: number; averageScore: number };
    trainings: { programs: number; sessions: number; enrollments: number; certificatesIssued: number };
  } | null>(null);
  const [aiSynthesis, setAiSynthesis] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const canExport = canPerformAction(user, 'hr_reports', 'export');
  const canDownload = canPerformAction(user, 'hr_reports', 'download');

  useEffect(() => {
    apiFetch<typeof summary>('/api/hr/reports/summary').then(setSummary);
  }, []);

  async function handleAiSynthesis() {
    if (!summary) return;
    setAiLoading(true);
    try {
      const res = await apiFetch<{ synthesis: string }>('/api/ai/hr-synthesis', {
        method: 'POST',
        body: JSON.stringify({
          topic: 'Rapport exécutif consolidé Ressources Humaines AYIH',
          dataSummary: JSON.stringify(summary),
        }),
      });
      setAiSynthesis(res.synthesis);
    } catch (err) {
      setAiSynthesis(err instanceof Error ? err.message : 'Erreur lors de la synthèse.');
    } finally {
      setAiLoading(false);
    }
  }

  if (!summary) {
    return <div className="p-8 text-center text-xs text-slate-500">Calcul des indicateurs RH...</div>;
  }

  const reportRows: Array<Array<string | number>> = [
    ['Membres actifs', summary.members.active, `${summary.members.total} total enregistrés`],
    ['Recrutement', summary.recruitment.applications, `${summary.recruitment.selected} retenu(s)`],
    ['Intégration', summary.onboarding.total, `${summary.onboarding.convertedToMember} converti(s) en membres`],
    ['Contrats', summary.contracts.total, `${summary.contracts.signed} signé(s)`],
    ['Congés validés', summary.leaves.approved, `${summary.leaves.totalDaysApproved} jours cumulés`],
    ['Évaluations', summary.evaluations.completed, `Moyenne ${summary.evaluations.averageScore}/100`],
    ['Formations certifiées', summary.trainings.certificatesIssued, `${summary.trainings.sessions} session(s)`],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-600">
          Consolidation temps réel des 8 modules RH · Mis à jour le {formatDateFr(summary.generatedAt)}
        </p>
        <div className="flex flex-wrap gap-2">
          {user.aiEnabled && (
            <Button variant="teal" size="sm" onClick={handleAiSynthesis} disabled={aiLoading}>
              <Sparkles className="h-3.5 w-3.5" />
              {aiLoading ? 'Synthèse en cours...' : 'Synthèse IA exécutive'}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onOpenPdf({
                title: 'Rapport Général des Ressources Humaines AYIH',
                data: buildTabularReportPdfBytes(
                  'Rapport Consolidé des Ressources Humaines',
                  `Généré le ${formatDateFr(summary.generatedAt)}`,
                  ['Domaine RH', 'Volume', 'Détail'],
                  reportRows
                ),
                fileName: 'AYIH_Rapport_RH.pdf',
                canDownload,
              })
            }
          >
            <Eye className="h-3.5 w-3.5" />
            Aperçu PDF
          </Button>
          {canExport && (
            <Button
              size="sm"
              onClick={() =>
                exportRowsToExcel(
                  'Rapport RH',
                  `AYIH_Rapport_RH_${new Date().toISOString().slice(0, 10)}.xlsx`,
                  reportRows.map(([Domaine, Volume, Detail]) => ({ Domaine, Volume, Detail }))
                )
              }
            >
              <Download className="h-3.5 w-3.5" />
              Exporter Excel
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {reportRows.map(([title, val, sub]) => (
          <div key={String(title)} className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">{title}</div>
            <div className="mt-1 font-display text-2xl font-bold text-[#0B2545] tabular-nums">
              {val}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{sub}</div>
          </div>
        ))}
      </div>

      {aiSynthesis && (
        <div className="rounded-xl border border-[#0F766E]/30 bg-white p-6 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F766E]">
            <Sparkles className="h-4 w-4" />
            Note de synthèse IA — Direction des Ressources Humaines
          </div>
          <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
            {aiSynthesis}
          </p>
        </div>
      )}
    </div>
  );
}
