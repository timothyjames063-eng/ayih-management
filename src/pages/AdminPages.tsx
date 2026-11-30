import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  KeyRound,
  Plus,
  Search,
  Shield,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { apiFetch, formatDateFr } from '../lib/api';
import {
  ACTION_LABELS,
  ALL_ACTIONS,
  AuditLog,
  Department,
  MODULE_CATALOG,
  OperationalAction,
  PublicUser,
  Role,
} from '../types';
import {
  Button,
  Input,
  Modal,
  Select,
  StatusLabel,
  Textarea,
} from '../components/ui/Primitives';

export function AdminUsersPage({
  departments,
  roles,
}: {
  departments: Department[];
  roles: Role[];
}) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PublicUser | null>(null);
  const [resetModalUser, setResetModalUser] = useState<PublicUser | null>(null);
  const [tempResetPwd, setTempResetPwd] = useState('');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [departmentId, setDepartmentId] = useState(departments[0]?.id || '');
  const [jobTitle, setJobTitle] = useState('');
  const [roleId, setRoleId] = useState(roles[1]?.id || roles[0]?.id || '');
  const [status, setStatus] = useState<'active' | 'suspended' | 'deactivated'>('active');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [aiEnabled, setAiEnabled] = useState(true);
  const [moduleAccess, setModuleAccess] = useState<string[]>([]);
  const [operationalPermissions, setOperationalPermissions] = useState<
    Record<string, OperationalAction[]>
  >({});

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadUsers() {
    setLoading(true);
    try {
      const list = await apiFetch<PublicUser[]>('/api/admin/users');
      setUsers(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function generateProvisionalPwd() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
    let out = 'Ayih';
    for (let i = 0; i < 8; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  function applyRoleTemplate(rId: string) {
    setRoleId(rId);
    const r = roles.find((item) => item.id === rId);
    if (r) {
      setModuleAccess([...r.defaultModules]);
      setOperationalPermissions(JSON.parse(JSON.stringify(r.defaultPermissions)));
    }
  }

  function openCreate() {
    setEditingUser(null);
    setFullName('');
    setEmail('');
    setUsername('');
    setDepartmentId(departments.find((d) => d.code === 'RH')?.id || departments[0]?.id || '');
    setJobTitle('');
    const defaultRole = roles.find((r) => r.code === 'HR_OFFICER') || roles[0];
    setRoleId(defaultRole?.id || '');
    setStatus('active');
    setTemporaryPassword(generateProvisionalPwd());
    setAiEnabled(true);
    setModuleAccess(defaultRole ? [...defaultRole.defaultModules] : ['dashboard']);
    setOperationalPermissions(
      defaultRole ? JSON.parse(JSON.stringify(defaultRole.defaultPermissions)) : { dashboard: ['view'] }
    );
    setError(null);
    setModalOpen(true);
  }

  function openEdit(u: PublicUser) {
    setEditingUser(u);
    setFullName(u.fullName);
    setEmail(u.email);
    setUsername(u.username);
    setDepartmentId(u.departmentId);
    setJobTitle(u.jobTitle);
    setRoleId(u.roleId);
    setStatus(u.status);
    setAiEnabled(u.aiEnabled);
    setModuleAccess([...u.moduleAccess]);
    setOperationalPermissions(JSON.parse(JSON.stringify(u.operationalPermissions || {})));
    setError(null);
    setModalOpen(true);
  }

  function toggleModuleLevel1(moduleKey: string) {
    setModuleAccess((prev) => {
      if (prev.includes(moduleKey)) {
        return prev.filter((k) => k !== moduleKey);
      }
      if (!operationalPermissions[moduleKey]?.length) {
        setOperationalPermissions((op) => ({ ...op, [moduleKey]: ['view'] }));
      }
      return [...prev, moduleKey];
    });
  }

  function toggleActionLevel2(moduleKey: string, action: OperationalAction) {
    setOperationalPermissions((prev) => {
      const current = prev[moduleKey] || [];
      const next = current.includes(action)
        ? current.filter((a) => a !== action)
        : [...current, action];
      return { ...prev, [moduleKey]: next };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editingUser) {
        await apiFetch(`/api/admin/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName,
            email,
            username,
            departmentId,
            jobTitle,
            roleId,
            status,
            aiEnabled,
            moduleAccess,
            operationalPermissions,
          }),
        });
      } else {
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            email,
            username,
            departmentId,
            jobTitle,
            roleId,
            status,
            temporaryPassword,
            aiEnabled,
            moduleAccess,
            operationalPermissions,
          }),
        });
      }
      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetModalUser) return;
    await apiFetch(`/api/admin/users/${resetModalUser.id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ temporaryPassword: tempResetPwd }),
    });
    setResetModalUser(null);
    await loadUsers();
  }

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un utilisateur..."
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm focus:border-[#0B2545] focus:outline-none"
          />
        </div>
        <Button onClick={openCreate}>
          <UserPlus className="h-4 w-4" />
          Nouveau compte utilisateur
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des comptes...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Collaborateur</th>
                  <th className="px-4 py-3 font-semibold">Département & Fonction</th>
                  <th className="px-4 py-3 font-semibold">Rôle</th>
                  <th className="px-4 py-3 font-semibold">Modules autorisés</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((u) => {
                  const dept = departments.find((d) => d.id === u.departmentId);
                  const role = roles.find((r) => r.id === u.roleId);
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          @{u.username} · {u.email}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{dept?.name || '—'}</div>
                        <div className="text-[11px] text-slate-500">{u.jobTitle}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{role?.name || '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {u.isMasterAdmin ? 'Tous les modules' : `${u.moduleAccess.length} module(s)`}
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel
                          tone={
                            u.status === 'active'
                              ? 'success'
                              : u.status === 'suspended'
                              ? 'warning'
                              : 'danger'
                          }
                          label={
                            u.status === 'active'
                              ? u.mustChangePassword
                                ? 'Actif (MDP provisoire)'
                                : 'Actif'
                              : u.status === 'suspended'
                              ? 'Suspendu'
                              : 'Désactivé'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => openEdit(u)}>
                            <UserCog className="h-3.5 w-3.5" />
                            Accès & Profil
                          </Button>
                          {!u.isMasterAdmin && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setTempResetPwd(generateProvisionalPwd());
                                setResetModalUser(u);
                              }}
                              title="Réinitialiser mot de passe"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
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
        )}
      </div>

      {/* Create/Edit User + Two-Level Permissions Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingUser ? `Configurer : ${editingUser.fullName}` : 'Créer un compte utilisateur'}
        subtitle="Séparation stricte Niveau 1 (accès aux modules) et Niveau 2 (autorisations opérationnelles)."
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSave} className="space-y-6">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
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
              label="Identifiant utilisateur"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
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
            <Input
              label="Fonction"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
            />
            <Select label="Modèle de rôle" value={roleId} onChange={(e) => applyRoleTemplate(e.target.value)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-3 items-end">
            {!editingUser && (
              <div className="sm:col-span-2 flex gap-2 items-end">
                <div className="flex-1">
                  <Input
                    label="Mot de passe provisoire (changement exigé à la 1re connexion)"
                    required
                    value={temporaryPassword}
                    onChange={(e) => setTemporaryPassword(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setTemporaryPassword(generateProvisionalPwd())}
                >
                  Générer
                </Button>
              </div>
            )}
            {editingUser && !editingUser.isMasterAdmin && (
              <Select
                label="Statut du compte"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as 'active' | 'suspended' | 'deactivated')
                }
              >
                <option value="active">Actif</option>
                <option value="suspended">Suspendu</option>
                <option value="deactivated">Désactivé</option>
              </Select>
            )}
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 h-10">
              <input
                type="checkbox"
                checked={aiEnabled}
                onChange={(e) => setAiEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              Autoriser les fonctionnalités IA transversales
            </label>
          </div>

          {/* Two-Level Permissions Matrix */}
          <div className="space-y-3 border-t border-slate-200 pt-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B2545]">
                Matrice d’accès à deux niveaux
              </h3>
              <p className="text-xs text-slate-500">
                Cochez d’abord les modules accessibles (Niveau 1), puis définissez les actions
                autorisées à l’intérieur de chaque module (Niveau 2).
              </p>
            </div>

            <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {MODULE_CATALOG.map((mod) => {
                const hasAccess = moduleAccess.includes(mod.key);
                const actions = operationalPermissions[mod.key] || [];
                return (
                  <div key={mod.key} className="p-3 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={hasAccess}
                          onChange={() => toggleModuleLevel1(mod.key)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        <span>{mod.label}</span>
                        <span className="text-[11px] font-normal text-slate-400">
                          ({mod.group})
                        </span>
                      </label>
                    </div>
                    {hasAccess && (
                      <div className="mt-2.5 pl-6 flex flex-wrap gap-2">
                        {ALL_ACTIONS.map((act) => {
                          const checked = actions.includes(act);
                          return (
                            <label
                              key={act}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] cursor-pointer transition-colors ${
                                checked
                                  ? 'border-[#0B2545] bg-[#0B2545]/5 text-[#0B2545] font-semibold'
                                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleActionLevel2(mod.key, act)}
                                className="h-3 w-3"
                              />
                              {ACTION_LABELS[act]}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Enregistrement...' : 'Enregistrer le compte'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetModalUser)}
        onClose={() => setResetModalUser(null)}
        title={`Réinitialiser l’accès : ${resetModalUser?.fullName || ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <Input
            label="Nouveau mot de passe provisoire"
            required
            minLength={8}
            value={tempResetPwd}
            onChange={(e) => setTempResetPwd(e.target.value)}
          />
          <p className="text-xs text-slate-500">
            L’utilisateur devra obligatoirement remplacer ce mot de passe dès sa prochaine connexion.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setResetModalUser(null)}>
              Annuler
            </Button>
            <Button type="submit">Appliquer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminDepartmentsPage({
  onDepartmentsChanged,
}: {
  onDepartmentsChanged: (depts: Department[]) => void;
}) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [modules, setModules] = useState<string[]>([]);

  async function load() {
    const list = await apiFetch<Department[]>('/api/admin/departments');
    setDepartments(list);
    onDepartmentsChanged(list);
  }

  useEffect(() => {
    load();
  }, []);

  function openNew() {
    setEditing(null);
    setCode('');
    setName('');
    setDescription('');
    setModules([]);
    setModalOpen(true);
  }

  function openEdit(d: Department) {
    setEditing(d);
    setCode(d.code);
    setName(d.name);
    setDescription(d.description);
    setModules([...d.modules]);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (editing) {
      await apiFetch(`/api/admin/departments/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, description, modules }),
      });
    } else {
      await apiFetch('/api/admin/departments', {
        method: 'POST',
        body: JSON.stringify({ code, name, description, modules }),
      });
    }
    setModalOpen(false);
    await load();
  }

  async function toggleActive(d: Department) {
    await apiFetch(`/api/admin/departments/${d.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !d.isActive }),
    });
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600">
          Créez ou configurez les espaces départementaux sans reconstruction applicative.
        </p>
        <Button onClick={openNew}>
          <Plus className="h-4 w-4" />
          Nouveau département
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {departments.map((d) => (
          <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-xs font-semibold text-[#0B2545]">{d.code}</span>
                <StatusLabel
                  tone={d.isActive ? 'success' : 'neutral'}
                  label={d.isActive ? 'Actif' : 'Désactivé'}
                />
              </div>
              <h3 className="mt-2 font-display text-base font-bold text-slate-900">{d.name}</h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">{d.description}</p>
              <div className="mt-3 text-[11px] text-slate-500">
                {d.modules.length} module(s) associé(s)
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
              <Button size="sm" variant="secondary" onClick={() => openEdit(d)}>
                <Building2 className="h-3.5 w-3.5" />
                Configurer
              </Button>
              {d.code !== 'ADMIN' && (
                <Button size="sm" variant="ghost" onClick={() => toggleActive(d)}>
                  {d.isActive ? 'Désactiver' : 'Activer'}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Modifier : ${editing.name}` : 'Créer un département'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Code département"
              required
              disabled={Boolean(editing)}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="EX : LOGISTIQUE"
            />
            <Input
              label="Intitulé du département"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <Textarea
            label="Description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">Modules associés</div>
            <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto rounded-lg border border-slate-200 p-3">
              {MODULE_CATALOG.filter((m) => m.group !== 'common').map((m) => (
                <label key={m.key} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={modules.includes(m.key)}
                    onChange={() =>
                      setModules((prev) =>
                        prev.includes(m.key) ? prev.filter((k) => k !== m.key) : [...prev, m.key]
                      )
                    }
                  />
                  <span className="truncate">{m.label}</span>
                </label>
              ))}
            </div>
          </div>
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

export function AdminRolesPage({ onRolesChanged }: { onRolesChanged: (r: Role[]) => void }) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Role | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultModules, setDefaultModules] = useState<string[]>(['dashboard']);
  const [defaultPermissions, setDefaultPermissions] = useState<
    Record<string, OperationalAction[]>
  >({ dashboard: ['view'] });

  async function load() {
    const list = await apiFetch<Role[]>('/api/admin/roles');
    setRoles(list);
    onRolesChanged(list);
  }

  useEffect(() => {
    load();
  }, []);

  function openNew() {
    setEditing(null);
    setCode('');
    setName('');
    setDescription('');
    setDefaultModules(['dashboard']);
    setDefaultPermissions({ dashboard: ['view'] });
    setModalOpen(true);
  }

  function openEdit(r: Role) {
    setEditing(r);
    setCode(r.code);
    setName(r.name);
    setDescription(r.description);
    setDefaultModules([...r.defaultModules]);
    setDefaultPermissions(JSON.parse(JSON.stringify(r.defaultPermissions)));
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (editing) {
      await apiFetch(`/api/admin/roles/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, description, defaultModules, defaultPermissions }),
      });
    } else {
      await apiFetch('/api/admin/roles', {
        method: 'POST',
        body: JSON.stringify({ code, name, description, defaultModules, defaultPermissions }),
      });
    }
    setModalOpen(false);
    await load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600">
          Les rôles servent de modèles de permissions personnalisables par utilisateur.
        </p>
        <Button onClick={openNew}>
          <Shield className="h-4 w-4" />
          Nouveau rôle modèle
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {roles.map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono-num text-[11px] font-semibold text-slate-500">
                  {r.code}
                </span>
                <h3 className="font-display text-base font-bold text-[#0B2545]">{r.name}</h3>
              </div>
              <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>
                Modifier
              </Button>
            </div>
            <p className="text-xs text-slate-600">{r.description}</p>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {r.defaultModules.length} module(s) inclus dans ce modèle
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Modifier le rôle : ${editing.name}` : 'Créer un rôle modèle'}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Code rôle"
              required
              disabled={Boolean(editing)}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Input
              label="Intitulé du rôle"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <Textarea
            label="Description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
            {MODULE_CATALOG.map((mod) => {
              const has = defaultModules.includes(mod.key);
              const acts = defaultPermissions[mod.key] || [];
              return (
                <div key={mod.key} className="p-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={has}
                      onChange={() => {
                        setDefaultModules((prev) =>
                          prev.includes(mod.key)
                            ? prev.filter((k) => k !== mod.key)
                            : [...prev, mod.key]
                        );
                        if (!has && !acts.length) {
                          setDefaultPermissions((p) => ({ ...p, [mod.key]: ['view'] }));
                        }
                      }}
                    />
                    {mod.label}
                  </label>
                  {has && (
                    <div className="mt-2 pl-5 flex flex-wrap gap-1.5">
                      {ALL_ACTIONS.map((act) => {
                        const checked = acts.includes(act);
                        return (
                          <label
                            key={act}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setDefaultPermissions((prev) => {
                                  const curr = prev[mod.key] || [];
                                  const next = curr.includes(act)
                                    ? curr.filter((a) => a !== act)
                                    : [...curr, act];
                                  return { ...prev, [mod.key]: next };
                                });
                              }}
                            />
                            {ACTION_LABELS[act]}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit">Enregistrer le rôle</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [filter, setFilter] = useState<'all' | 'info' | 'warning' | 'security'>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    apiFetch<AuditLog[]>('/api/admin/audit-logs').then(setLogs);
  }, []);

  const filtered = logs.filter((l) => {
    if (filter !== 'all' && l.severity !== filter) return false;
    const q = search.toLowerCase();
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorName.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              ['all', 'Tous'],
              ['security', 'Sécurité'],
              ['info', 'Opérations'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                filter === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrer les journaux..."
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="divide-y divide-slate-100">
          {filtered.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="font-semibold text-slate-900">{l.action}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600">{l.actorName}</span>
                </div>
                <p className="mt-0.5 pl-5 text-slate-500">{l.details}</p>
              </div>
              <div className="text-right shrink-0">
                <StatusLabel
                  tone={l.severity === 'security' ? 'warning' : 'neutral'}
                  label={formatDateFr(l.createdAt)}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
