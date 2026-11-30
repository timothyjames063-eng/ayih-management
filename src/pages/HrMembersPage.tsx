import React, { useEffect, useState } from 'react';
import {
  Archive,
  Download,
  Eye,
  FilePlus2,
  Plus,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import {
  apiFetch,
  canPerformAction,
  formatDateFr,
  readFileAsBase64,
} from '../lib/api';
import { exportRowsToExcel } from '../lib/docGenerator';
import type { Department, MemberRecord, PdfViewerSource, PublicUser } from '../types';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusLabel,
} from '../components/ui/Primitives';

export function HrMembersPage({
  user,
  departments,
  onOpenPdf,
}: {
  user: PublicUser;
  departments: Department[];
  onOpenPdf: (src: PdfViewerSource) => void;
}) {
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<
    Array<{ id: string; fullName: string; username: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<MemberRecord | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [departmentId, setDepartmentId] = useState(departments[0]?.id || '');
  const [engagementType, setEngagementType] = useState<MemberRecord['engagementType']>('CDI');
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [managerName, setManagerName] = useState('');
  const [linkedUserId, setLinkedUserId] = useState('');

  const [docTitle, setDocTitle] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);

  const canCreate = canPerformAction(user, 'hr_members', 'create');
  const canEdit = canPerformAction(user, 'hr_members', 'edit');
  const canExport = canPerformAction(user, 'hr_members', 'export');
  const canDownload = canPerformAction(user, 'hr_members', 'download');

  async function load() {
    setLoading(true);
    try {
      const [mList, uList] = await Promise.all([
        apiFetch<MemberRecord[]>('/api/hr/members'),
        apiFetch<Array<{ id: string; fullName: string; username: string }>>('/api/directory/users'),
      ]);
      setMembers(mList);
      setDirectoryUsers(uList);
      if (selectedMember) {
        const refreshed = mList.find((m) => m.id === selectedMember.id) || null;
        setSelectedMember(refreshed);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreateMember(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/hr/members', {
      method: 'POST',
      body: JSON.stringify({
        fullName,
        email,
        phone,
        address,
        jobTitle,
        departmentId,
        engagementType,
        entryDate,
        managerName,
        userId: linkedUserId || null,
      }),
    });
    setCreateOpen(false);
    setFullName('');
    setEmail('');
    setPhone('');
    setJobTitle('');
    await load();
  }

  async function toggleArchive(member: MemberRecord) {
    const nextStatus = member.status === 'archived' ? 'active' : 'archived';
    await apiFetch(`/api/hr/members/${member.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await load();
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMember || !docFile) return;
    const base64Content = await readFileAsBase64(docFile);
    await apiFetch(`/api/hr/members/${selectedMember.id}/documents`, {
      method: 'POST',
      body: JSON.stringify({
        title: docTitle || docFile.name,
        fileName: docFile.name,
        mimeType: docFile.type || 'application/pdf',
        base64Content,
      }),
    });
    setDocTitle('');
    setDocFile(null);
    await load();
  }

  function handleExportExcel() {
    exportRowsToExcel(
      'Membres AYIH',
      `AYIH_Membres_${new Date().toISOString().slice(0, 10)}.xlsx`,
      filtered.map((m) => ({
        Code: m.memberCode,
        'Nom complet': m.fullName,
        Email: m.email,
        Téléphone: m.phone,
        Fonction: m.jobTitle,
        Département: departments.find((d) => d.id === m.departmentId)?.name || '',
        Engagement: m.engagementType,
        "Date d'entrée": m.entryDate,
        Statut: m.status,
      }))
    );
  }

  const filtered = members.filter((m) => {
    if (statusFilter === 'active' && m.status !== 'active') return false;
    if (statusFilter === 'archived' && m.status !== 'archived') return false;
    const q = search.toLowerCase();
    return (
      m.fullName.toLowerCase().includes(q) ||
      m.memberCode.toLowerCase().includes(q) ||
      m.jobTitle.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un membre..."
              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['all', 'Tous'],
                ['active', 'Actifs'],
                ['archived', 'Archivés'],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  statusFilter === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canExport && (
            <Button variant="secondary" onClick={handleExportExcel}>
              <Download className="h-4 w-4" />
              Exporter Excel
            </Button>
          )}
          {canCreate && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Enregistrer un membre
            </Button>
          )}
        </div>
      </div>

      {!loading && filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Aucun membre trouvé"
          description="Enregistrez manuellement un membre ou validez un dossier dans le module Intégration."
          action={
            canCreate && (
              <Button onClick={() => setCreateOpen(true)}>Enregistrer un membre</Button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Référence & Identité</th>
                  <th className="px-4 py-3 font-semibold">Fonction & Département</th>
                  <th className="px-4 py-3 font-semibold">Engagement</th>
                  <th className="px-4 py-3 font-semibold">Entrée</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 text-right font-semibold">Fiche</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => {
                  const dept = departments.find((d) => d.id === m.departmentId);
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{m.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono-num">{m.memberCode}</span> · {m.email}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{m.jobTitle}</div>
                        <div className="text-[11px] text-slate-500">{dept?.name || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{m.engagementType}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">{m.entryDate}</td>
                      <td className="px-4 py-3">
                        <StatusLabel
                          tone={m.status === 'active' ? 'success' : 'neutral'}
                          label={m.status === 'active' ? 'Actif' : 'Archivé'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSelectedMember(m)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Dossier
                          </Button>
                          {canEdit && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => toggleArchive(m)}
                              title={m.status === 'archived' ? 'Réactiver' : 'Archiver'}
                            >
                              {m.status === 'archived' ? (
                                <RotateCcw className="h-3.5 w-3.5" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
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
      )}

      {/* Manual Member Registration Modal (never auto-creates login account) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Enregistrement manuel d’un membre"
        subtitle="La création d’une fiche membre est indépendante des comptes de connexion."
      >
        <form onSubmit={handleCreateMember} className="space-y-4">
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
              label="Adresse / Localisation"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <Input
              label="Fonction"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
            />
            <Select
              label="Département"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
            <Select
              label="Type d'engagement"
              value={engagementType}
              onChange={(e) =>
                setEngagementType(e.target.value as MemberRecord['engagementType'])
              }
            >
              <option value="CDI">CDI</option>
              <option value="CDD">CDD</option>
              <option value="Volontariat">Volontariat</option>
              <option value="Stage">Stage</option>
              <option value="Consultation">Consultation</option>
              <option value="Mission">Mission</option>
            </Select>
            <Input
              label="Date d'entrée"
              type="date"
              required
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
            />
            <Input
              label="Responsable hiérarchique"
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
            />
            <Select
              label="Associer à un compte utilisateur existant (optionnel)"
              value={linkedUserId}
              onChange={(e) => setLinkedUserId(e.target.value)}
            >
              <option value="">Aucun compte associé</option>
              {directoryUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} (@{u.username})
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer le membre</Button>
          </div>
        </form>
      </Modal>

      {/* Member Detail Modal with PDF.js Documents & History */}
      <Modal
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        title={selectedMember ? `Fiche Membre · ${selectedMember.fullName}` : ''}
        subtitle={
          selectedMember
            ? `${selectedMember.memberCode} · ${selectedMember.jobTitle} · ${selectedMember.engagementType}`
            : ''
        }
        maxWidth="max-w-3xl"
      >
        {selectedMember && (
          <div className="space-y-6">
            <div className="grid gap-3 sm:grid-cols-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <span className="text-slate-500">E-mail :</span>{' '}
                <span className="font-medium text-slate-900">{selectedMember.email}</span>
              </div>
              <div>
                <span className="text-slate-500">Téléphone :</span>{' '}
                <span className="font-medium text-slate-900">{selectedMember.phone || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Solde congés :</span>{' '}
                <span className="font-semibold text-[#2B1B6F] tabular-nums">
                  {selectedMember.leaveBalanceDays} jours
                </span>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="font-display text-sm font-bold text-[#2B1B6F]">
                Documents administratifs
              </h4>
              {selectedMember.documents.length === 0 ? (
                <p className="text-xs text-slate-500">Aucun document administratif rattaché.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {selectedMember.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{doc.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {doc.fileName} · {formatDateFr(doc.uploadedAt)}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          onOpenPdf({
                            title: doc.title,
                            url: `/api/files/${doc.fileId}/content`,
                            fileName: doc.fileName,
                            canDownload,
                          })
                        }
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Consulter
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {canEdit && (
                <form
                  onSubmit={handleUploadDoc}
                  className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 p-3 bg-slate-50/50"
                >
                  <div className="flex-1 min-w-[180px]">
                    <Input
                      label="Intitulé du document"
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                      placeholder="Ex. : Pièce d’identité / Diplôme"
                    />
                  </div>
                  <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 cursor-pointer">
                    <FilePlus2 className="h-4 w-4 text-[#2B1B6F]" />
                    <span className="truncate max-w-[140px]">
                      {docFile ? docFile.name : 'Fichier PDF'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                    />
                  </label>
                  <Button type="submit" size="sm" disabled={!docFile}>
                    Ajouter
                  </Button>
                </form>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="font-display text-sm font-bold text-[#2B1B6F]">
                Historique du parcours
              </h4>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
                {selectedMember.history.map((h, i) => (
                  <div key={i} className="flex justify-between px-4 py-2 text-xs">
                    <span className="text-slate-800">{h.action}</span>
                    <span className="text-slate-500 tabular-nums">
                      {h.actor} · {formatDateFr(h.date)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
