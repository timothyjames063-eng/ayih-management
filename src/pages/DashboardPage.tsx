import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Building2,
  CalendarClock,
  FileCheck2,
  FolderKanban,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch, canAccessModule, formatDateFr } from '../lib/api';
import type { AuditLog, Department, DepartmentOperation, PublicUser } from '../types';
import { Button, StatusLabel } from '../components/ui/Primitives';

interface DashboardPayload {
  department: Department | null;
  adminStats: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    activeDepartments: number;
    deptDistribution: Array<{
      departmentId: string;
      departmentName: string;
      code: string;
      usersCount: number;
      membersCount: number;
    }>;
    securityEvents: AuditLog[];
    recentActivity: AuditLog[];
  } | null;
  hrStats: {
    activeMembers: number;
    publishedCampaigns: number;
    totalApplications: number;
    onboardingInProgress: number;
    expiringContracts: number;
    pendingLeaves: number;
    plannedTrainings: number;
  };
  departmentOperations: DepartmentOperation[];
  unreadNotifications: number;
}

export function DashboardPage({
  user,
  onNavigate,
}: {
  user: PublicUser;
  onNavigate: (page: string) => void;
}) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<DashboardPayload>('/api/dashboard')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user.id]);

  if (loading || !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-xl border border-slate-200 bg-white animate-pulse" />
        ))}
      </div>
    );
  }

  const deptCode = data.department?.code || 'GENERAL';
  const isHrWorkspace =
    deptCode === 'RH' ||
    (!user.isMasterAdmin && canAccessModule(user, 'hr_members')) ||
    (!user.isMasterAdmin && canAccessModule(user, 'hr_recruitment'));

  const dashboardSubtitle = user.isMasterAdmin
    ? 'Tableau de bord de l’Administration Principale · Centre de contrôle global'
    : `Tableau de bord ${data.department?.name || 'Départemental'} · Espace personnalisé`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-5">
        <div>
          <p className="text-xs font-medium text-slate-500">{dashboardSubtitle}</p>
          <h2 className="mt-1 font-display text-xl font-bold text-[#2B1B6F]">
            Bonjour, {user.fullName}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            {user.jobTitle} · {data.department?.name || 'AYIH'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.isMasterAdmin && (
            <Button size="sm" onClick={() => onNavigate('admin_users')}>
              Gérer les utilisateurs
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
          {!user.isMasterAdmin && canAccessModule(user, 'hr_recruitment') && (
            <Button size="sm" variant="secondary" onClick={() => onNavigate('hr_recruitment')}>
              Recrutement
            </Button>
          )}
          {canAccessModule(user, 'documents') && (
            <Button size="sm" variant="secondary" onClick={() => onNavigate('documents')}>
              Documents partagés
            </Button>
          )}
        </div>
      </div>

      {/* ADMIN MASTER DASHBOARD */}
      {data.adminStats && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              icon={Users}
              label="Comptes utilisateurs"
              value={data.adminStats.totalUsers}
              detail={`${data.adminStats.activeUsers} actifs · ${data.adminStats.suspendedUsers} suspendus`}
            />
            <KpiCard
              icon={Building2}
              label="Départements actifs"
              value={data.adminStats.activeDepartments}
              detail="Structure modulaire évolutive"
            />
            <KpiCard
              icon={ShieldAlert}
              label="Événements de sécurité"
              value={data.adminStats.securityEvents.length}
              detail="Journalisés et vérifiés"
            />
            <KpiCard
              icon={Briefcase}
              label="Candidatures en cours"
              value={data.hrStats.totalApplications}
              detail={`${data.hrStats.publishedCampaigns} campagne(s) publiée(s)`}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-[#2B1B6F] mb-4">
                Répartition par département
              </h3>
              <div className="divide-y divide-slate-100">
                {data.adminStats.deptDistribution.map((d) => (
                  <div
                    key={d.departmentId}
                    className="flex items-center justify-between py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{d.departmentName}</div>
                      <div className="text-[11px] text-slate-500">{d.code}</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-[#2B1B6F]">{d.usersCount} compte(s)</div>
                      <div className="text-[11px] text-slate-500">{d.membersCount} membre(s)</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-sm font-bold text-[#2B1B6F]">
                  Activités récentes & alertes sécurité
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('admin_audit')}
                  className="text-xs font-semibold text-[#2B1B6F] hover:underline cursor-pointer"
                >
                  Voir tout le journal
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {data.adminStats.recentActivity.slice(0, 7).map((log) => (
                  <div key={log.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800">{log.action}</div>
                      <div className="text-slate-500 truncate">
                        {log.actorName} · {log.details}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <StatusLabel
                        tone={
                          log.severity === 'security'
                            ? 'warning'
                            : log.severity === 'warning'
                            ? 'danger'
                            : 'neutral'
                        }
                        label={formatDateFr(log.createdAt)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* HR DASHBOARD (for HR Department or Admin overview) */}
      {(isHrWorkspace || user.isMasterAdmin) && (
        <section className="space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-800">
            Indicateurs Ressources Humaines
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              icon={Users}
              label="Membres actifs"
              value={data.hrStats.activeMembers}
              detail="Annuaire organisationnel"
            />
            <KpiCard
              icon={UserCheck}
              label="Intégrations en cours"
              value={data.hrStats.onboardingInProgress}
              detail="Parcours avant création membre"
            />
            <KpiCard
              icon={FileCheck2}
              label="Échéances contrats (30j)"
              value={data.hrStats.expiringContracts}
              detail="Alertes renouvellement"
            />
            <KpiCard
              icon={CalendarClock}
              label="Demandes de congés"
              value={data.hrStats.pendingLeaves}
              detail="En attente de validation"
            />
          </div>
        </section>
      )}

      {/* NON-HR DEPARTMENTAL DASHBOARD */}
      {!user.isMasterAdmin && !isHrWorkspace && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-[#2B1B6F]" />
              <h3 className="font-display text-sm font-bold text-[#2B1B6F]">
                Opérations du département {data.department?.name}
              </h3>
            </div>
            {data.department && (
              <Button
                size="sm"
                onClick={() => onNavigate(`dept_space:${data.department!.id}`)}
              >
                Ouvrir l’espace départemental
              </Button>
            )}
          </div>
          {data.departmentOperations.length === 0 ? (
            <p className="text-xs text-slate-500">
              Aucune opération enregistrée pour ce département actuellement.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.departmentOperations.slice(0, 6).map((op) => (
                <div key={op.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">
                      <span className="font-mono-num text-[#2B1B6F] mr-2">{op.reference}</span>
                      {op.title}
                    </div>
                    <div className="text-slate-500">
                      {op.category} · {op.ownerName}
                    </div>
                  </div>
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
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {!user.isMasterAdmin && data.hrStats.expiringContracts > 0 && canAccessModule(user, 'hr_contracts') && (
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-5 py-3.5 text-xs text-amber-900">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
            <span>
              {data.hrStats.expiringContracts} contrat(s) arrivent à échéance dans les 30
              prochains jours.
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('hr_contracts')}>
            Consulter les contrats
          </Button>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="font-medium">{label}</span>
        <Icon className="h-4 w-4 text-[#2B1B6F]" />
      </div>
      <div className="mt-2 font-display text-2xl font-bold text-[#2B1B6F] tabular-nums">
        {value}
      </div>
      <div className="mt-1 text-[11px] text-slate-500">{detail}</div>
    </div>
  );
}
