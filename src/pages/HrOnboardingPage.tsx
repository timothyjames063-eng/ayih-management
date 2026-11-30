import React, { useEffect, useState } from 'react';
import { CheckCircle2, CheckSquare, Plus, Square, UserCheck, UserPlus } from 'lucide-react';
import { apiFetch, canPerformAction } from '../lib/api';
import type { Department, OnboardingRecord, PublicUser } from '../types';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  StatusLabel,
  Textarea,
} from '../components/ui/Primitives';

export function HrOnboardingPage({
  user,
  departments,
  onNavigate,
}: {
  user: PublicUser;
  departments: Department[];
  onNavigate: (page: string) => void;
}) {
  const [records, setRecords] = useState<OnboardingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeRecord, setActiveRecord] = useState<OnboardingRecord | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [evalModal, setEvalModal] = useState<OnboardingRecord | null>(null);
  const [postEval, setPostEval] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const canEdit = canPerformAction(user, 'hr_onboarding', 'edit');
  const canValidate = canPerformAction(user, 'hr_onboarding', 'validate');
  const canCreateMember = canPerformAction(user, 'hr_members', 'create');

  async function load() {
    setLoading(true);
    try {
      const list = await apiFetch<OnboardingRecord[]>('/api/hr/onboarding');
      setRecords(list);
      if (activeRecord) {
        setActiveRecord(list.find((r) => r.id === activeRecord.id) || null);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function toggleTask(onboardingId: string, taskId: string) {
    await apiFetch(`/api/hr/onboarding/${onboardingId}/toggle-task`, {
      method: 'POST',
      body: JSON.stringify({ taskId }),
    });
    await load();
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRecord || !newTaskTitle.trim()) return;
    await apiFetch(`/api/hr/onboarding/${activeRecord.id}/add-task`, {
      method: 'POST',
      body: JSON.stringify({ title: newTaskTitle.trim(), category: 'Personnalisé' }),
    });
    setNewTaskTitle('');
    await load();
  }

  async function handleValidate(e: React.FormEvent) {
    e.preventDefault();
    if (!evalModal) return;
    await apiFetch(`/api/hr/onboarding/${evalModal.id}/validate`, {
      method: 'POST',
      body: JSON.stringify({ postIntegrationEval: postEval }),
    });
    setEvalModal(null);
    setPostEval('');
    await load();
  }

  async function handleCreateMember(rec: OnboardingRecord) {
    setFeedback(null);
    const res = await apiFetch<{ member: { memberCode: string; fullName: string } }>(
      `/api/hr/onboarding/${rec.id}/create-member`,
      { method: 'POST' }
    );
    setFeedback(
      `Fiche membre créée pour ${res.member.fullName} (${res.member.memberCode}).`
    );
    await load();
  }

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>{feedback}</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('hr_members')}>
            Voir dans Membres
          </Button>
        </div>
      )}

      {!loading && records.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="Aucun parcours d’intégration en cours"
          description="Les candidats définitivement retenus dans le module Recrutement apparaissent ici après transfert vers l’Intégration."
          action={
            <Button variant="secondary" onClick={() => onNavigate('hr_recruitment')}>
              Aller au Recrutement
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            {records.map((rec) => {
              const done = rec.tasks.filter((t) => t.isCompleted).length;
              const dept = departments.find((d) => d.id === rec.departmentId);
              const isSelected = activeRecord?.id === rec.id;
              return (
                <div
                  key={rec.id}
                  onClick={() => setActiveRecord(rec)}
                  className={`rounded-xl border p-4 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-[#0B2545] bg-white shadow-sm'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900">
                        {rec.candidateName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {rec.jobTitle} · {dept?.name || '—'} · {rec.engagementType}
                      </div>
                    </div>
                    <StatusLabel
                      tone={
                        rec.status === 'member_created' || rec.status === 'validated'
                          ? 'success'
                          : rec.status === 'ready_for_validation'
                          ? 'info'
                          : 'warning'
                      }
                      label={
                        rec.status === 'member_created'
                          ? 'Membre créé'
                          : rec.status === 'validated'
                          ? 'Validée'
                          : rec.status === 'ready_for_validation'
                          ? 'À valider'
                          : 'En cours'
                      }
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>
                      Checklist : {done}/{rec.tasks.length} étapes
                    </span>
                    <span>Début : {rec.startDate}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {activeRecord ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#0B2545]">
                      {activeRecord.candidateName}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {activeRecord.email} · Responsable d’accueil : {activeRecord.mentorName}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canValidate &&
                      activeRecord.status === 'ready_for_validation' && (
                        <Button
                          size="sm"
                          variant="teal"
                          onClick={() => {
                            setPostEval('');
                            setEvalModal(activeRecord);
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Valider l’intégration
                        </Button>
                      )}
                    {canCreateMember && activeRecord.status === 'validated' && (
                      <Button size="sm" onClick={() => handleCreateMember(activeRecord)}>
                        <UserPlus className="h-3.5 w-3.5" />
                        Créer la fiche membre
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Checklist d’intégration ({activeRecord.engagementType})
                  </h4>
                  <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {activeRecord.tasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        disabled={!canEdit || activeRecord.status === 'validated' || activeRecord.status === 'member_created'}
                        onClick={() => toggleTask(activeRecord.id, task.id)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs hover:bg-slate-50 cursor-pointer disabled:opacity-75"
                      >
                        <div className="flex items-center gap-3">
                          {task.isCompleted ? (
                            <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400 shrink-0" />
                          )}
                          <span
                            className={
                              task.isCompleted ? 'line-through text-slate-400' : 'text-slate-800 font-medium'
                            }
                          >
                            {task.title}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400">{task.category}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {canEdit &&
                  (activeRecord.status === 'in_progress' ||
                    activeRecord.status === 'ready_for_validation') && (
                    <form onSubmit={handleAddTask} className="flex gap-2">
                      <div className="flex-1">
                        <Input
                          value={newTaskTitle}
                          onChange={(e) => setNewTaskTitle(e.target.value)}
                          placeholder="Ajouter une étape personnalisée..."
                        />
                      </div>
                      <Button type="submit" variant="secondary">
                        <Plus className="h-4 w-4" />
                        Ajouter
                      </Button>
                    </form>
                  )}

                {activeRecord.postIntegrationEval && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-900">
                    <div className="font-semibold mb-1">Évaluation post-intégration</div>
                    <p>{activeRecord.postIntegrationEval}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                Sélectionnez un dossier d’intégration pour suivre et valider les étapes.
              </div>
            )}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(evalModal)}
        onClose={() => setEvalModal(null)}
        title="Validation finale de l’intégration"
        subtitle="Une fois validée, le système vous proposera la création de la fiche membre."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleValidate} className="space-y-4">
          <Textarea
            label="Évaluation post-intégration & observations"
            required
            rows={3}
            value={postEval}
            onChange={(e) => setPostEval(e.target.value)}
            placeholder="Bilan de la prise de poste, conformité du dossier..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEvalModal(null)}>
              Annuler
            </Button>
            <Button type="submit" variant="teal">
              Confirmer la validation
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
