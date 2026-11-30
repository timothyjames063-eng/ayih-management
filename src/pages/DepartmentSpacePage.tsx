import React, { useEffect, useState } from 'react';
import { CheckCircle2, FolderKanban, Plus, XCircle } from 'lucide-react';
import { apiFetch, canPerformAction, formatDateFr } from '../lib/api';
import {
  Department,
  DepartmentOperation,
  MODULE_CATALOG,
  PublicUser,
} from '../types';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusLabel,
  Textarea,
} from '../components/ui/Primitives';

export function DepartmentSpacePage({
  user,
  department,
}: {
  user: PublicUser;
  department: Department;
}) {
  const [operations, setOperations] = useState<DepartmentOperation[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeModule, setActiveModule] = useState<string>(department.modules[0] || '');

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Opération courante');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('XOF');
  const [dueDate, setDueDate] = useState('');
  const [details, setDetails] = useState('');

  const accessibleModules = department.modules.filter(
    (m) => user.isMasterAdmin || user.moduleAccess.includes(m)
  );

  useEffect(() => {
    setActiveModule(accessibleModules[0] || department.modules[0] || '');
    load();
  }, [department.id]);

  async function load() {
    setLoading(true);
    try {
      const list = await apiFetch<DepartmentOperation[]>(
        `/api/departments/${department.id}/operations`
      );
      setOperations(list);
    } catch {
      setOperations([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch(`/api/departments/${department.id}/operations`, {
      method: 'POST',
      body: JSON.stringify({
        moduleKey: activeModule,
        title,
        category,
        amount: amount ? Number(amount) : null,
        currency,
        dueDate: dueDate || null,
        details,
      }),
    });
    setModalOpen(false);
    setTitle('');
    setAmount('');
    setDetails('');
    await load();
  }

  async function handleStatus(opId: string, status: 'validated' | 'rejected') {
    await apiFetch(`/api/departments/operations/${opId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
  }

  const canCreate = activeModule ? canPerformAction(user, activeModule, 'create') : false;

  const filteredOps = operations.filter(
    (op) => !activeModule || op.moduleKey === activeModule
  );

  function moduleLabel(key: string) {
    return MODULE_CATALOG.find((m) => m.key === key)?.label || key;
  }

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#0F766E]">{department.code}</div>
          <h2 className="font-display text-lg font-bold text-[#0B2545]">{department.name}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{department.description}</p>
        </div>
        {canCreate && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Nouvelle opération
          </Button>
        )}
      </div>

      {accessibleModules.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
          {accessibleModules.map((modKey) => (
            <button
              key={modKey}
              type="button"
              onClick={() => setActiveModule(modKey)}
              className={`rounded-lg px-3 py-2 text-xs font-medium cursor-pointer ${
                activeModule === modKey
                  ? 'bg-[#0B2545] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {moduleLabel(modKey)}
            </button>
          ))}
        </div>
      )}

      {!loading && filteredOps.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="Aucune opération enregistrée dans ce module"
          description="Créez votre première fiche opérationnelle départementale pour en assurer le suivi et la validation."
          action={
            canCreate && (
              <Button onClick={() => setModalOpen(true)}>Créer une opération</Button>
            )
          }
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Référence & Objet</th>
                  <th className="px-4 py-3 font-semibold">Catégorie</th>
                  <th className="px-4 py-3 font-semibold">Responsable</th>
                  <th className="px-4 py-3 font-semibold text-right">Montant / Échéance</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 text-right font-semibold">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOps.map((op) => {
                  const canVal = canPerformAction(user, op.moduleKey, 'validate');
                  const canRej = canPerformAction(user, op.moduleKey, 'reject');
                  return (
                    <tr key={op.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{op.title}</div>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono-num">{op.reference}</span> · {op.details}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{op.category}</td>
                      <td className="px-4 py-3 text-slate-700">{op.ownerName}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {op.amount !== null ? (
                          <div className="font-semibold text-[#0B2545]">
                            {op.amount.toLocaleString('fr-FR')} {op.currency}
                          </div>
                        ) : (
                          <div>—</div>
                        )}
                        <div className="text-[11px] text-slate-500">
                          {op.dueDate ? formatDateFr(op.dueDate) : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusLabel
                          tone={
                            op.status === 'validated' || op.status === 'completed'
                              ? 'success'
                              : op.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                          }
                          label={op.status}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {op.status === 'submitted' && (
                          <div className="inline-flex gap-1">
                            {canVal && (
                              <Button
                                size="sm"
                                variant="teal"
                                onClick={() => handleStatus(op.id, 'validated')}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Valider
                              </Button>
                            )}
                            {canRej && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleStatus(op.id, 'rejected')}
                              >
                                <XCircle className="h-3.5 w-3.5 text-red-600" />
                              </Button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`Nouvelle opération — ${department.name}`}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Select
            label="Module concerné"
            value={activeModule}
            onChange={(e) => setActiveModule(e.target.value)}
          >
            {accessibleModules.map((m) => (
              <option key={m} value={m}>
                {moduleLabel(m)}
              </option>
            ))}
          </Select>
          <Input label="Intitulé" required value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Catégorie"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <Input
              label="Montant (optionnel)"
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Input
              label="Échéance"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
          <Textarea
            label="Détails opérationnels"
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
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
