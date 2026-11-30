import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  canPerformAction,
  formatDateFr,
  getAuthHeaders,
  readFileAsBase64,
} from '../lib/api';
import {
  buildContractPdfBytes,
  buildTabularReportPdfBytes,
  exportRowsToExcel,
  generateContractDocx,
  generateSampleContractTemplateDocx,
} from '../lib/docGenerator';
import type {
  ContractRecord,
  DocumentTemplate,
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

const STANDARD_CONTRACT_VARS = new Set([
  'reference_contrat',
  'reference',
  'titre_contrat',
  'type_engagement',
  'contrat_type',
  'nom_complet',
  'nom',
  'prenoms',
  'email',
  'telephone',
  'adresse',
  'matricule',
  'fonction',
  'poste',
  'departement',
  'manager',
  'date_debut',
  'date_fin',
  'date_entree',
  'date_jour',
  'organisation',
  'notes',
]);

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
  const [subTab, setSubTab] = useState<'list' | 'templates'>('list');
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Create contract modal
  const [modalOpen, setModalOpen] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [contractType, setContractType] =
    useState<ContractRecord['contractType']>('Contrat de travail');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [customVars, setCustomVars] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);

  // Edit / Regenerate modal
  const [editCtr, setEditCtr] = useState<ContractRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editGeneratedText, setEditGeneratedText] = useState('');
  const [editTplId, setEditTplId] = useState('');
  const [editCustomVars, setEditCustomVars] = useState<Record<string, string>>({});

  // Upload contract Word template modal
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplContractType, setTplContractType] =
    useState<ContractRecord['contractType']>('Contrat de travail');
  const [tplBody, setTplBody] = useState('');
  const [tplWordFile, setTplWordFile] = useState<File | null>(null);

  const canCreate = canPerformAction(user, 'hr_contracts', 'create');
  const canEdit = canPerformAction(user, 'hr_contracts', 'edit');
  const canDelete = canPerformAction(user, 'hr_contracts', 'delete');
  const canDownload = canPerformAction(user, 'hr_contracts', 'download');

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  async function load() {
    const [cRes, mList] = await Promise.all([
      apiFetch<{ contracts: ContractRecord[]; templates: DocumentTemplate[] }>('/api/hr/contracts'),
      apiFetch<MemberRecord[]>('/api/hr/members').catch(() => [] as MemberRecord[]),
    ]);
    setContracts(cRes.contracts);
    setTemplates(cRes.templates);
    setMembers(mList);
    if (!memberId && mList[0]) setMemberId(mList[0].id);
    if (!selectedTemplateId && cRes.templates[0]) setSelectedTemplateId(cRes.templates[0].id);
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const matching =
      templates.find((t) => t.contractType === contractType) || templates[0];
    if (matching) {
      setSelectedTemplateId(matching.id);
    }
  }, [contractType, templates.length]);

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
        templateId: selectedTemplateId || undefined,
        title,
        startDate,
        endDate: endDate || null,
        notes,
        customVariables: customVars,
        attachment,
      }),
    });
    setModalOpen(false);
    setTitle('');
    setNotes('');
    setCustomVars({});
    setFile(null);
    notify('Contrat enregistré et généré avec les informations du membre.');
    await load();
  }

  async function handleUploadContractTemplate(e: React.FormEvent) {
    e.preventDefault();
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
        category: 'contract',
        contractType: tplContractType,
        bodyTemplate: tplBody,
        wordFile,
      }),
    });
    setTplModalOpen(false);
    setTplName('');
    setTplBody('');
    setTplWordFile(null);
    setSelectedTemplateId(created.id);
    notify('Modèle Word de contrat importé et variables extraites.');
    await load();
  }

  async function handleDeleteTemplate(id: string) {
    await apiFetch(`/api/hr/templates/${id}`, { method: 'DELETE' });
    notify('Modèle de contrat supprimé.');
    await load();
  }

  async function downloadProtectedDocx(fileId: string, fileName: string) {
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

  function openEditModal(c: ContractRecord) {
    setEditCtr(c);
    setEditTitle(c.title);
    setEditEndDate(c.endDate || '');
    setEditNotes(c.notes);
    setEditGeneratedText(c.generatedText || '');
    setEditTplId(c.templateId || templates[0]?.id || '');
    setEditCustomVars(c.mergedVariables || {});
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editCtr) return;
    await apiFetch(`/api/hr/contracts/${editCtr.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: editTitle,
        endDate: editEndDate || null,
        notes: editNotes,
        generatedText: editGeneratedText,
      }),
    });
    setEditCtr(null);
    notify('Contrat mis à jour.');
    await load();
  }

  async function handleRegenerateWord() {
    if (!editCtr) return;
    const updated = await apiFetch<ContractRecord>(
      `/api/hr/contracts/${editCtr.id}/regenerate`,
      {
        method: 'POST',
        body: JSON.stringify({
          templateId: editTplId || undefined,
          customVariables: editCustomVars,
        }),
      }
    );
    setEditGeneratedText(updated.generatedText || '');
    notify('Document Word (.docx) régénéré avec le modèle et les variables.');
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

  const chosenTemplate = templates.find((t) => t.id === selectedTemplateId);
  const selectedMember = members.find((m) => m.id === memberId);
  const extraCustomVars = (chosenTemplate?.detectedVariables || []).filter(
    (v) => !STANDARD_CONTRACT_VARS.has(v.toLowerCase())
  );

  const editTemplate = templates.find((t) => t.id === editTplId);
  const editExtraVars = (editTemplate?.detectedVariables || []).filter(
    (v) => !STANDARD_CONTRACT_VARS.has(v.toLowerCase())
  );

  return (
    <div className="space-y-5">
      {toast && (
        <div className="rounded-xl border border-[#0F8A4B]/30 bg-[#0F8A4B]/10 px-4 py-2.5 text-xs font-medium text-[#0F8A4B]">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              subTab === 'list' ? 'bg-[#2B1B6F] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Contrats & Engagements ({contracts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('templates')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              subTab === 'templates'
                ? 'bg-[#2B1B6F] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Modèles de contrats (.docx) ({templates.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {subTab === 'templates' && (
            <Button variant="secondary" size="sm" onClick={() => generateSampleContractTemplateDocx()}>
              <Download className="h-3.5 w-3.5" />
              Modèle Word type (.docx)
            </Button>
          )}
          {canCreate && subTab === 'templates' && (
            <Button size="sm" onClick={() => setTplModalOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Importer un modèle (.docx)
            </Button>
          )}
          {canCreate && subTab === 'list' && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Nouveau contrat / engagement
            </Button>
          )}
        </div>
      </div>

      {subTab === 'templates' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-600 space-y-2">
            <div className="font-bold text-[#2B1B6F]">
              Publipostage automatique depuis vos modèles Word (.docx)
            </div>
            <p>
              Importez un document Word contenant des variables entre accolades (ex.{' '}
              <code className="font-mono-num text-[#2B1B6F]">{'{{nom_complet}}'}</code>,{' '}
              <code className="font-mono-num text-[#2B1B6F]">{'{{fonction}}'}</code>,{' '}
              <code className="font-mono-num text-[#2B1B6F]">{'{{departement}}'}</code>,{' '}
              <code className="font-mono-num text-[#2B1B6F]">{'{{type_engagement}}'}</code>,{' '}
              <code className="font-mono-num text-[#2B1B6F]">{'{{date_debut}}'}</code>,{' '}
              <code className="font-mono-num text-[#2B1B6F]">{'{{date_fin}}'}</code>,{' '}
              <code className="font-mono-num text-[#2B1B6F]">{'{{reference_contrat}}'}</code>). Lors de la création d’un contrat, la plateforme renseigne ces champs automatiquement à partir de la fiche du membre en conservant la mise en page Word d’origine.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {templates.map((tpl) => (
              <div key={tpl.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-[#0F8A4B]">
                      {tpl.contractType || 'Contrat'}
                    </div>
                    <h3 className="font-display text-sm font-bold text-[#2B1B6F]">{tpl.name}</h3>
                  </div>
                  {(canEdit || canDelete) && templates.length > 1 && (
                    <Button size="sm" variant="ghost" onClick={() => handleDeleteTemplate(tpl.id)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      Supprimer
                    </Button>
                  )}
                </div>

                {tpl.detectedVariables && tpl.detectedVariables.length > 0 && (
                  <div className="text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">Variables détectées : </span>
                    <span className="font-mono-num text-[#2B1B6F]">
                      {tpl.detectedVariables.map((v) => `{{${v}}}`).join(' · ')}
                    </span>
                  </div>
                )}

                {(tpl.extractedTextPreview || tpl.bodyTemplate) && (
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-[11px] text-slate-600 line-clamp-3 whitespace-pre-wrap">
                    {tpl.extractedTextPreview || tpl.bodyTemplate}
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                  <span>
                    Source :{' '}
                    <strong className="text-slate-800">
                      {tpl.wordTemplateFileId ? 'Fichier Word (.docx) importé' : 'Texte structuré'}
                    </strong>
                  </span>
                  {tpl.wordTemplateFileId && canDownload && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        downloadProtectedDocx(
                          tpl.wordTemplateFileId!,
                          `${tpl.name.replace(/\s+/g, '_')}.docx`
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Télécharger trame
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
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
                    const usedTpl = templates.find((t) => t.id === c.templateId);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{c.title}</div>
                          <div className="font-mono-num text-[11px] text-slate-500">
                            {c.reference}
                            {usedTpl ? ` · Modèle : ${usedTpl.name}` : ''}
                          </div>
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
                                onClick={() =>
                                  c.generatedDocxFileId
                                    ? downloadProtectedDocx(
                                        c.generatedDocxFileId,
                                        c.generatedDocxFileName || `${c.reference}.docx`
                                      )
                                    : generateContractDocx(c, m)
                                }
                              >
                                <FileText className="h-3.5 w-3.5" />
                                Word (.docx)
                              </Button>
                            )}
                            {canEdit && (
                              <Button size="sm" variant="secondary" onClick={() => openEditModal(c)}>
                                <Edit3 className="h-3.5 w-3.5" />
                                Éditer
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
        </>
      )}

      {/* Modal: Nouveau contrat avec pré-remplissage auto depuis fiche membre & modèle .docx */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Nouveau contrat ou acte d’engagement"
        maxWidth="max-w-2xl"
      >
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

          <Select
            label="Modèle Word de contrat à utiliser"
            value={selectedTemplateId}
            onChange={(e) => setSelectedTemplateId(e.target.value)}
          >
            {templates.length === 0 && <option value="">Génération standard AYIH</option>}
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.contractType || 'Générique'})
                {t.wordTemplateFileId ? ' · .docx' : ''}
              </option>
            ))}
          </Select>

          {selectedMember && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
              <div className="font-semibold text-[#2B1B6F]">
                Données du membre injectées automatiquement dans le contrat :
              </div>
              <div>
                <strong>{selectedMember.fullName}</strong> · Matricule {selectedMember.memberCode} ·{' '}
                Fonction : {selectedMember.jobTitle} · E-mail : {selectedMember.email}
              </div>
            </div>
          )}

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

          {extraCustomVars.length > 0 && (
            <div className="rounded-lg border border-slate-200 p-3 space-y-3">
              <div className="text-xs font-semibold text-[#2B1B6F]">
                Variables complémentaires détectées dans le modèle Word :
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {extraCustomVars.map((varKey) => (
                  <Input
                    key={varKey}
                    label={`{{${varKey}}}`}
                    value={customVars[varKey] || ''}
                    onChange={(e) =>
                      setCustomVars((prev) => ({ ...prev, [varKey]: e.target.value }))
                    }
                  />
                ))}
              </div>
            </div>
          )}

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
            <Button type="submit">Générer & Enregistrer</Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Upload modèle de contrat Word */}
      <Modal
        open={tplModalOpen}
        onClose={() => setTplModalOpen(false)}
        title="Importer un modèle Word de contrat (.docx)"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleUploadContractTemplate} className="space-y-4">
          <Input
            label="Nom du modèle"
            required
            placeholder="Ex. Contrat de Volontariat Standard AYIH"
            value={tplName}
            onChange={(e) => setTplName(e.target.value)}
          />
          <Select
            label="Type d'engagement associé"
            value={tplContractType}
            onChange={(e) =>
              setTplContractType(e.target.value as ContractRecord['contractType'])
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
          <label className="block rounded-lg border border-dashed border-[#2B1B6F]/40 bg-slate-50 p-4 text-xs cursor-pointer hover:bg-slate-100">
            <span className="font-semibold text-[#2B1B6F] block">
              Fichier Word avec variables (.docx)
            </span>
            <span className="mt-1 block text-[11px] text-slate-500">
              {tplWordFile ? tplWordFile.name : 'Sélectionner un fichier .docx (ex. avec {{nom_complet}}, {{fonction}})'}
            </span>
            <input
              type="file"
              accept=".docx"
              className="hidden"
              onChange={(e) => setTplWordFile(e.target.files?.[0] || null)}
            />
          </label>
          <Textarea
            label="Contenu texte structuré (optionnel si fichier .docx fourni)"
            rows={4}
            value={tplBody}
            onChange={(e) => setTplBody(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTplModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Importer le modèle</Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Éditer ou régénérer un contrat */}
      <Modal
        open={Boolean(editCtr)}
        onClose={() => setEditCtr(null)}
        title={editCtr ? `Éditer · ${editCtr.reference}` : ''}
        maxWidth="max-w-2xl"
      >
        {editCtr && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Intitulé du contrat"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
              <Input
                label="Date de fin"
                type="date"
                value={editEndDate}
                onChange={(e) => setEditEndDate(e.target.value)}
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-48">
                  <Select
                    label="Modèle Word pour régénération"
                    value={editTplId}
                    onChange={(e) => setEditTplId(e.target.value)}
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button type="button" size="sm" variant="teal" onClick={handleRegenerateWord}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Régénérer le .docx
                </Button>
              </div>
              {editExtraVars.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {editExtraVars.map((k) => (
                    <Input
                      key={k}
                      label={`{{${k}}}`}
                      value={editCustomVars[k] || ''}
                      onChange={(e) =>
                        setEditCustomVars((prev) => ({ ...prev, [k]: e.target.value }))
                      }
                    />
                  ))}
                </div>
              )}
            </div>

            <Textarea
              label="Notes / Clauses particulières"
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
            <Textarea
              label="Texte fusionné du contrat (aperçu PDF)"
              rows={6}
              value={editGeneratedText}
              onChange={(e) => setEditGeneratedText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditCtr(null)}>
                Fermer
              </Button>
              <Button type="submit">Enregistrer les modifications</Button>
            </div>
          </form>
        )}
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
                <strong className="font-mono-num text-[#2B1B6F]">{m.leaveBalanceDays} j</strong>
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
                  <h3 className="font-display text-base font-bold text-[#2B1B6F]">
                    {m?.fullName || 'Membre'}
                  </h3>
                </div>
                <div className="font-mono-num text-lg font-bold text-[#0F8A4B]">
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
                <h3 className="mt-1 font-display text-base font-bold text-[#2B1B6F]">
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
            <div className="mt-1 font-display text-2xl font-bold text-[#2B1B6F] tabular-nums">
              {val}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{sub}</div>
          </div>
        ))}
      </div>

      {aiSynthesis && (
        <div className="rounded-xl border border-[#0F8A4B]/30 bg-white p-6 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F8A4B]">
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
