import React, { useState } from 'react';
import { setAuthToken } from './lib/api';
import {
  Department,
  MODULE_CATALOG,
  PdfViewerSource,
  PublicUser,
  Role,
} from './types';
import { AppShell } from './components/layout/AppShell';
import { PdfViewerModal } from './components/pdf/PdfViewerModal';
import { LoginPage } from './pages/LoginPage';
import { PublicCampaignPage } from './pages/PublicCampaignPage';
import { DashboardPage } from './pages/DashboardPage';
import {
  AdminAuditPage,
  AdminDepartmentsPage,
  AdminRolesPage,
  AdminUsersPage,
} from './pages/AdminPages';
import { HrMembersPage } from './pages/HrMembersPage';
import { HrRecruitmentPage } from './pages/HrRecruitmentPage';
import { HrOnboardingPage } from './pages/HrOnboardingPage';
import {
  HrContractsPage,
  HrEvaluationsPage,
  HrLeavesPage,
  HrReportsPage,
  HrTrainingsPage,
} from './pages/HrOperationsPages';
import { DepartmentSpacePage } from './pages/DepartmentSpacePage';
import {
  MessagingPage,
  NotificationsPage,
  ProfilePage,
  SharedDocumentsPage,
  UsefulLinksPage,
} from './pages/CommonServicesPages';

export default function App() {
  const initialCampaignSlug = new URLSearchParams(window.location.search).get('campaign');

  const [publicSlug, setPublicSlug] = useState<string | null>(initialCampaignSlug);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);

  const [activePage, setActivePage] = useState<string>('dashboard');
  const [targetEntityId, setTargetEntityId] = useState<string | null>(null);
  const [pdfSource, setPdfSource] = useState<PdfViewerSource | null>(null);

  if (publicSlug) {
    return (
      <PublicCampaignPage
        slug={publicSlug}
        onExitPublic={
          user
            ? () => {
                setPublicSlug(null);
                window.history.replaceState({}, '', window.location.pathname);
              }
            : undefined
        }
      />
    );
  }

  if (!user) {
    return (
      <LoginPage
        onAuthenticated={(payload) => {
          setUser(payload.user);
          setDepartments(payload.departments);
          setRoles(payload.roles);
          setActivePage('dashboard');
        }}
      />
    );
  }

  function handleNavigate(pageKey: string, targetId?: string | null) {
    setActivePage(pageKey);
    setTargetEntityId(targetId || null);
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setActivePage('dashboard');
  }

  function resolvePageTitle(): string {
    if (activePage === 'profile') return 'Mon profil';
    if (activePage === 'change_password') return 'Changer de mot de passe';
    if (activePage.startsWith('dept_space:')) {
      const id = activePage.replace('dept_space:', '');
      return departments.find((d) => d.id === id)?.name || 'Espace départemental';
    }
    return MODULE_CATALOG.find((m) => m.key === activePage)?.label || 'Tableau de bord';
  }

  function renderPageContent() {
    if (activePage === 'dashboard') {
      return <DashboardPage user={user!} onNavigate={(p) => handleNavigate(p)} />;
    }
    if (activePage === 'admin_users') {
      return <AdminUsersPage departments={departments} roles={roles} />;
    }
    if (activePage === 'admin_departments') {
      return <AdminDepartmentsPage onDepartmentsChanged={setDepartments} />;
    }
    if (activePage === 'admin_roles') {
      return <AdminRolesPage onRolesChanged={setRoles} />;
    }
    if (activePage === 'admin_audit') {
      return <AdminAuditPage />;
    }
    if (activePage === 'hr_members') {
      return (
        <HrMembersPage
          user={user!}
          departments={departments}
          onOpenPdf={setPdfSource}
        />
      );
    }
    if (activePage === 'hr_recruitment') {
      return (
        <HrRecruitmentPage
          user={user!}
          departments={departments}
          onOpenPdf={setPdfSource}
          onOpenPublicPreview={(slug) => setPublicSlug(slug)}
        />
      );
    }
    if (activePage === 'hr_onboarding') {
      return (
        <HrOnboardingPage
          user={user!}
          departments={departments}
          onNavigate={(p) => handleNavigate(p)}
        />
      );
    }
    if (activePage === 'hr_contracts') {
      return <HrContractsPage user={user!} onOpenPdf={setPdfSource} />;
    }
    if (activePage === 'hr_leaves') {
      return <HrLeavesPage user={user!} onOpenPdf={setPdfSource} />;
    }
    if (activePage === 'hr_evaluations') {
      return <HrEvaluationsPage user={user!} />;
    }
    if (activePage === 'hr_trainings') {
      return <HrTrainingsPage user={user!} />;
    }
    if (activePage === 'hr_reports') {
      return <HrReportsPage user={user!} onOpenPdf={setPdfSource} />;
    }
    if (activePage === 'messaging') {
      return (
        <MessagingPage
          user={user!}
          initialConvId={targetEntityId}
          onOpenPdf={setPdfSource}
        />
      );
    }
    if (activePage === 'notifications') {
      return <NotificationsPage onNavigate={handleNavigate} />;
    }
    if (activePage === 'documents') {
      return (
        <SharedDocumentsPage
          user={user!}
          departments={departments}
          onOpenPdf={setPdfSource}
        />
      );
    }
    if (activePage === 'links') {
      return <UsefulLinksPage user={user!} />;
    }
    if (activePage === 'profile') {
      return (
        <ProfilePage user={user!} departments={departments} roles={roles} initialMode="profile" />
      );
    }
    if (activePage === 'change_password') {
      return (
        <ProfilePage user={user!} departments={departments} roles={roles} initialMode="password" />
      );
    }
    if (activePage.startsWith('dept_space:')) {
      const deptId = activePage.replace('dept_space:', '');
      const dept = departments.find((d) => d.id === deptId);
      if (dept) {
        return <DepartmentSpacePage user={user!} department={dept} />;
      }
    }
    return <DashboardPage user={user!} onNavigate={(p) => handleNavigate(p)} />;
  }

  return (
    <>
      <AppShell
        user={user}
        departments={departments}
        roles={roles}
        activePage={activePage}
        pageTitle={resolvePageTitle()}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
      >
        {renderPageContent()}
      </AppShell>

      <PdfViewerModal source={pdfSource} onClose={() => setPdfSource(null)} />
    </>
  );
}
