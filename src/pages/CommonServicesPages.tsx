import React, { useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  CheckCheck,
  ExternalLink,
  Eye,
  FilePlus2,
  FolderOpen,
  Link2,
  MessageSquarePlus,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  apiFetch,
  canPerformAction,
  formatDateFr,
  formatFileSize,
  readFileAsBase64,
} from '../lib/api';
import type {
  ConversationSummary,
  Department,
  MessageRecord,
  NotificationRecord,
  PdfViewerSource,
  PublicUser,
  Role,
  SharedDocumentRecord,
  UsefulLink,
} from '../types';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  StatusLabel,
} from '../components/ui/Primitives';

// ----------------------------------------------------------------------------
// MESSAGERIE INTERNE
// ----------------------------------------------------------------------------
export function MessagingPage({
  user,
  initialConvId,
  onOpenPdf,
}: {
  user: PublicUser;
  initialConvId?: string | null;
  onOpenPdf: (src: PdfViewerSource) => void;
}) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConvId || null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [directory, setDirectory] = useState<Array<{ id: string; fullName: string; jobTitle: string }>>([]);
  const [search, setSearch] = useState('');

  const [newConvOpen, setNewConvOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [msgText, setMsgText] = useState('');
  const [msgFile, setMsgFile] = useState<File | null>(null);

  const canDownload = canPerformAction(user, 'messaging', 'download');

  async function loadConversations() {
    const [convs, users] = await Promise.all([
      apiFetch<ConversationSummary[]>('/api/messaging/conversations'),
      apiFetch<Array<{ id: string; fullName: string; jobTitle: string }>>('/api/directory/users'),
    ]);
    setConversations(convs);
    setDirectory(users.filter((u) => u.id !== user.id));
    if (!activeConvId && convs[0]) {
      setActiveConvId(convs[0].id);
    }
  }

  async function loadMessages(convId: string) {
    const list = await apiFetch<MessageRecord[]>(
      `/api/messaging/conversations/${convId}/messages`
    );
    setMessages(list);
  }

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    if (activeConvId) {
      loadMessages(activeConvId);
    }
  }, [activeConvId]);

  async function handleCreateConversation(e: React.FormEvent) {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    const conv = await apiFetch<ConversationSummary>('/api/messaging/conversations', {
      method: 'POST',
      body: JSON.stringify({
        title: selectedIds.length > 1 ? groupTitle : undefined,
        isGroup: selectedIds.length > 1,
        participantIds: selectedIds,
      }),
    });
    setNewConvOpen(false);
    setGroupTitle('');
    setSelectedIds([]);
    await loadConversations();
    setActiveConvId(conv.id);
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConvId || (!msgText.trim() && !msgFile)) return;
    let attachment = undefined;
    if (msgFile) {
      attachment = {
        fileName: msgFile.name,
        mimeType: msgFile.type || 'application/pdf',
        base64Content: await readFileAsBase64(msgFile),
      };
    }
    await apiFetch(`/api/messaging/conversations/${activeConvId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content: msgText.trim(), attachment }),
    });
    setMsgText('');
    setMsgFile(null);
    await loadMessages(activeConvId);
    await loadConversations();
  }

  const filteredConvs = conversations.filter((c) =>
    c.title.toLowerCase().includes(search.toLowerCase())
  );
  const activeConv = conversations.find((c) => c.id === activeConvId);

  return (
    <div className="grid h-[calc(100vh-140px)] min-h-[480px] gap-4 lg:grid-cols-12">
      <div className="lg:col-span-4 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher..."
              className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-2 text-xs"
            />
          </div>
          <Button size="sm" onClick={() => setNewConvOpen(true)}>
            <MessageSquarePlus className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredConvs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Aucune conversation. Démarrez un échange avec un collègue.
            </div>
          ) : (
            filteredConvs.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setActiveConvId(c.id)}
                className={`flex w-full items-start justify-between p-3.5 text-left cursor-pointer ${
                  activeConvId === c.id ? 'bg-[#2B1B6F]/5' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{c.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                    {c.lastMessage?.content || 'Conversation ouverte'}
                  </div>
                </div>
                {c.unreadCount > 0 && (
                  <span className="font-mono-num text-xs font-bold text-[#0F8A4B]">
                    {c.unreadCount}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        {activeConv ? (
          <>
            <div className="border-b border-slate-200 px-5 py-3.5">
              <div className="font-display text-sm font-bold text-[#2B1B6F]">{activeConv.title}</div>
              <div className="text-[11px] text-slate-500">
                {activeConv.isGroup ? 'Conversation de groupe' : 'Conversation individuelle'}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
              {messages.map((m) => {
                const mine = m.senderId === user.id;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[78%] rounded-xl px-4 py-2.5 text-xs ${
                        mine
                          ? 'bg-[#2B1B6F] text-white'
                          : 'border border-slate-200 bg-white text-slate-800'
                      }`}
                    >
                      {!mine && (
                        <div className="font-semibold text-[#0F8A4B] mb-0.5">{m.senderName}</div>
                      )}
                      {m.content && <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>}
                      {m.attachment && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPdf({
                              title: m.attachment!.fileName,
                              url: `/api/files/${m.attachment!.fileId}/content`,
                              fileName: m.attachment!.fileName,
                              canDownload,
                            })
                          }
                          className={`mt-2 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] cursor-pointer ${
                            mine
                              ? 'border-white/25 bg-white/10 text-white'
                              : 'border-slate-200 bg-slate-50 text-[#2B1B6F]'
                          }`}
                        >
                          <Paperclip className="h-3 w-3" />
                          {m.attachment.fileName}
                        </button>
                      )}
                    </div>
                    <span className="mt-1 text-[10px] text-slate-400 tabular-nums">
                      {formatDateFr(m.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>
            <form onSubmit={handleSendMessage} className="border-t border-slate-200 p-3 flex items-center gap-2">
              <label className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Paperclip className="h-4 w-4" />
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.png,.jpg"
                  className="hidden"
                  onChange={(e) => setMsgFile(e.target.files?.[0] || null)}
                />
              </label>
              <input
                type="text"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder={msgFile ? `Pièce jointe : ${msgFile.name}` : 'Écrire un message...'}
                className="flex-1 h-10 rounded-lg border border-slate-200 px-3 text-xs focus:border-[#2B1B6F] focus:outline-none"
              />
              <Button type="submit">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </>
        ) : (
          <div className="my-auto p-8 text-center text-xs text-slate-500">
            Sélectionnez ou démarrez une conversation.
          </div>
        )}
      </div>

      <Modal open={newConvOpen} onClose={() => setNewConvOpen(false)} title="Nouvelle conversation">
        <form onSubmit={handleCreateConversation} className="space-y-4">
          {selectedIds.length > 1 && (
            <Input
              label="Nom du groupe"
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Ex. : Comité Recrutement"
            />
          )}
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200">
            {directory.map((u) => (
              <label
                key={u.id}
                className="flex items-center justify-between px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50"
              >
                <div>
                  <div className="font-semibold text-slate-900">{u.fullName}</div>
                  <div className="text-[11px] text-slate-500">{u.jobTitle}</div>
                </div>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(u.id)}
                  onChange={() =>
                    setSelectedIds((prev) =>
                      prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                    )
                  }
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewConvOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={selectedIds.length === 0}>
              Démarrer
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ----------------------------------------------------------------------------
// NOTIFICATIONS COMPLETES
// ----------------------------------------------------------------------------
export function NotificationsPage({
  onNavigate,
}: {
  onNavigate: (moduleKey: string, targetId?: string | null) => void;
}) {
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  async function load() {
    setNotifications(await apiFetch<NotificationRecord[]>('/api/notifications'));
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600">Centre complet des notifications et alertes opérationnelles.</p>
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            await apiFetch('/api/notifications/read-all', { method: 'POST' });
            await load();
          }}
        >
          <CheckCheck className="h-4 w-4" />
          Tout marquer comme lu
        </Button>
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Aucune notification"
          description="Vos alertes de recrutement, congés, messagerie et sécurité s’afficheront ici."
        />
      ) : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-center justify-between gap-3 p-4 ${
                !n.isRead ? 'bg-slate-50/80' : ''
              }`}
            >
              <div>
                <div className="text-xs font-bold text-[#2B1B6F]">{n.title}</div>
                <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                  {formatDateFr(n.createdAt)} · {n.category}
                </div>
              </div>
              <div className="flex gap-2">
                {!n.isRead && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' });
                      await load();
                    }}
                  >
                    Marquer lu
                  </Button>
                )}
                {n.targetModule && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onNavigate(n.targetModule!, n.targetId)}
                  >
                    Ouvrir l’opération
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
// PARTAGE DE DOCUMENTS
// ----------------------------------------------------------------------------
export function SharedDocumentsPage({
  user,
  departments,
  onOpenPdf,
}: {
  user: PublicUser;
  departments: Department[];
  onOpenPdf: (src: PdfViewerSource) => void;
}) {
  const [docs, setDocs] = useState<SharedDocumentRecord[]>([]);
  const [folderFilter, setFolderFilter] = useState('Tous');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState('Gouvernance');
  const [sharedDepts, setSharedDepts] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);

  const canCreate = canPerformAction(user, 'documents', 'create');
  const canEdit = canPerformAction(user, 'documents', 'edit');
  const canDownload = canPerformAction(user, 'documents', 'download');

  async function load() {
    setDocs(await apiFetch<SharedDocumentRecord[]>('/api/documents'));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    const base64Content = await readFileAsBase64(file);
    await apiFetch('/api/documents', {
      method: 'POST',
      body: JSON.stringify({
        title,
        folder,
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Content,
        sharedWithDepartments: sharedDepts,
      }),
    });
    setModalOpen(false);
    setTitle('');
    setFile(null);
    await load();
  }

  const folders = ['Tous', ...Array.from(new Set(docs.map((d) => d.folder)))];
  const visible = docs.filter((d) => {
    if (!showArchived && d.isArchived) return false;
    if (showArchived && !d.isArchived) return false;
    if (folderFilter !== 'Tous' && d.folder !== folderFilter) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
          >
            {folders.map((f) => (
              <option key={f} value={f}>
                Dossier : {f}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowArchived((s) => !s)}
            className={`h-10 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
              showArchived
                ? 'border-[#2B1B6F] bg-[#2B1B6F] text-white'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {showArchived ? 'Voir actifs' : 'Voir archives'}
          </button>
        </div>

        {canCreate && (
          <Button onClick={() => setModalOpen(true)}>
            <FilePlus2 className="h-4 w-4" />
            Déposer un document
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="Aucun document dans cette vue"
          description="Déposez et partagez des documents PDF avec les départements autorisés."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((d) => (
            <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div>
                <div className="text-[11px] font-medium text-[#0F8A4B]">
                  {d.folder} · {formatFileSize(d.size)}
                </div>
                <h3 className="mt-1 font-display text-sm font-bold text-[#2B1B6F]">{d.title}</h3>
                <div className="mt-1 text-[11px] text-slate-500">
                  Par {d.ownerName} · {formatDateFr(d.createdAt)}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    onOpenPdf({
                      title: d.title,
                      url: `/api/files/${d.fileId}/content`,
                      fileName: d.fileName,
                      canDownload,
                    })
                  }
                >
                  <Eye className="h-3.5 w-3.5" />
                  Consulter
                </Button>
                {canEdit && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await apiFetch(`/api/documents/${d.id}/archive`, { method: 'POST' });
                      await load();
                    }}
                  >
                    <Archive className="h-3.5 w-3.5" />
                    {d.isArchived ? 'Restaurer' : 'Archiver'}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Déposer et partager un document">
        <form onSubmit={handleUpload} className="space-y-4">
          <Input label="Titre du document" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input label="Dossier de classement" required value={folder} onChange={(e) => setFolder(e.target.value)} />
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-1.5">
              Départements autorisés (vide = toute l’organisation)
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 p-3">
              {departments.map((dept) => (
                <label key={dept.id} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sharedDepts.includes(dept.id)}
                    onChange={() =>
                      setSharedDepts((prev) =>
                        prev.includes(dept.id)
                          ? prev.filter((id) => id !== dept.id)
                          : [...prev, dept.id]
                      )
                    }
                  />
                  <span>{dept.name}</span>
                </label>
              ))}
            </div>
          </div>
          <label className="block text-xs font-medium text-slate-700">
            Fichier PDF
            <input
              type="file"
              required
              accept=".pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="mt-1 block w-full text-xs"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={!file}>
              Partager
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ----------------------------------------------------------------------------
// LIENS UTILES
// ----------------------------------------------------------------------------
export function UsefulLinksPage({ user }: { user: PublicUser }) {
  const [links, setLinks] = useState<UsefulLink[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('Institutionnel');
  const [description, setDescription] = useState('');

  const canCreate = canPerformAction(user, 'links', 'create');
  const canDelete = canPerformAction(user, 'links', 'delete');

  async function load() {
    setLinks(await apiFetch<UsefulLink[]>('/api/links'));
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/links', {
      method: 'POST',
      body: JSON.stringify({ title, url, category, description }),
    });
    setModalOpen(false);
    setTitle('');
    setUrl('');
    setDescription('');
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600">
          Référentiel des outils externes et ressources institutionnelles AYIH.
        </p>
        {canCreate && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Ajouter un lien
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((l) => (
          <div key={l.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
            <div>
              <div className="text-[11px] font-semibold text-[#0F8A4B]">{l.category}</div>
              <h3 className="mt-1 font-display text-sm font-bold text-[#2B1B6F]">{l.title}</h3>
              <p className="mt-1 text-xs text-slate-500">{l.description}</p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B1B6F] hover:underline"
              >
                <Link2 className="h-3.5 w-3.5" />
                Ouvrir le lien
                <ExternalLink className="h-3 w-3" />
              </a>
              {canDelete && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/links/${l.id}`, { method: 'DELETE' });
                    await load();
                  }}
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nouveau lien utile">
        <form onSubmit={handleCreate} className="space-y-4">
          <Input label="Intitulé" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <Input
            label="URL (https://...)"
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Input label="Catégorie" value={category} onChange={(e) => setCategory(e.target.value)} />
          <Input
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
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
// MON PROFIL & CHANGEMENT DE MOT DE PASSE
// ----------------------------------------------------------------------------
export function ProfilePage({
  user,
  departments,
  roles,
  initialMode = 'profile',
}: {
  user: PublicUser;
  departments: Department[];
  roles: Role[];
  initialMode?: 'profile' | 'password';
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const dept = departments.find((d) => d.id === user.departmentId);
  const role = roles.find((r) => r.id === user.roleId);

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMsg('Votre mot de passe a été modifié avec succès.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Erreur lors de la mise à jour.');
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {initialMode === 'profile' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-[#2B1B6F]">
            Informations du compte collaborateur
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {[
              ['Nom et prénoms', user.fullName],
              ['Identifiant', `@${user.username}`],
              ['Adresse e-mail', user.email],
              ['Département', dept?.name || '—'],
              ['Fonction', user.jobTitle],
              ['Rôle', role?.name || '—'],
              ['Dernière connexion', formatDateFr(user.lastLoginAt)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2.5">
                <span className="text-slate-500">{k}</span>
                <span className="font-semibold text-slate-900">{v}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-display text-base font-bold text-[#2B1B6F]">
          Changer mon mot de passe
        </h3>
        {msg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {msg}
          </div>
        )}
        {err && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {err}
          </div>
        )}
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <Input
            label="Mot de passe actuel"
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            label="Nouveau mot de passe (8 caractères min.)"
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Input
            label="Confirmer le nouveau mot de passe"
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <Button type="submit">Mettre à jour le mot de passe</Button>
        </form>
      </div>
    </div>
  );
}
