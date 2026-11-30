import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Award,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileBarChart2,
  FileCheck2,
  FolderKanban,
  FolderOpen,
  KeyRound,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Shield,
  Sparkles,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import type {
  ConversationSummary,
  Department,
  NotificationRecord,
  PublicUser,
  Role,
} from '../../types';
import { apiFetch, canAccessModule, formatDateFr } from '../../lib/api';
import { AyihLogo, Button } from '../ui/Primitives';

export interface NavItem {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const HR_NAV_ITEMS: NavItem[] = [
  { key: 'hr_members', label: 'Membres', icon: Users },
  { key: 'hr_recruitment', label: 'Recrutement', icon: Briefcase },
  { key: 'hr_onboarding', label: 'Intégration', icon: UserCheck },
  { key: 'hr_contracts', label: 'Contrats & engagements', icon: FileCheck2 },
  { key: 'hr_leaves', label: 'Congés & absences', icon: CalendarDays },
  { key: 'hr_evaluations', label: 'Évaluations', icon: ClipboardCheck },
  { key: 'hr_trainings', label: 'Formation & développement', icon: Award },
  { key: 'hr_reports', label: 'Rapports RH', icon: FileBarChart2 },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  { key: 'admin_users', label: 'Utilisateurs', icon: Users },
  { key: 'admin_departments', label: 'Départements', icon: Building2 },
  { key: 'admin_roles', label: 'Rôles & accès', icon: Shield },
  { key: 'admin_audit', label: "Journaux d'activité", icon: Activity },
];

export function AppShell({
  user,
  departments,
  roles,
  activePage,
  pageTitle,
  onNavigate,
  onLogout,
  children,
}: {
  user: PublicUser;
  departments: Department[];
  roles: Role[];
  activePage: string;
  pageTitle: string;
  onNavigate: (pageKey: string, targetId?: string | null) => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(activePage !== 'dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Automatic sidebar behavior: expanded on Dashboard, reduced to icons on other pages
  useEffect(() => {
    setSidebarCollapsed(activePage !== 'dashboard');
  }, [activePage]);

  const [notifOpen, setNotifOpen] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiMessages, setAiMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);
  const [aiLoading, setAiLoading] = useState(false);

  const topRightRef = useRef<HTMLDivElement | null>(null);

  const currentDept = departments.find((d) => d.id === user.departmentId);
  const currentRole = roles.find((r) => r.id === user.roleId);

  async function refreshHeaderBadges() {
    try {
      const notifs = await apiFetch<NotificationRecord[]>('/api/notifications');
      setNotifications(notifs);
    } catch {
      // Ignore transient errors
    }
    if (canAccessModule(user, 'messaging')) {
      try {
        const convs = await apiFetch<ConversationSummary[]>('/api/messaging/conversations');
        setConversations(convs);
      } catch {
        // Ignore
      }
    }
  }

  useEffect(() => {
    refreshHeaderBadges();
    const timer = setInterval(refreshHeaderBadges, 20000);
    return () => clearInterval(timer);
  }, [user.id]);

  // Close popovers automatically when clicking outside (§5.5)
  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (topRightRef.current && !topRightRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setMsgOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const unreadMsgCount = conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  async function markNotificationRead(notif: NotificationRecord, navigateToTarget = false) {
    if (!notif.isRead) {
      await apiFetch(`/api/notifications/${notif.id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n)));
    }
    if (navigateToTarget && notif.targetModule) {
      setNotifOpen(false);
      onNavigate(notif.targetModule, notif.targetId);
    }
  }

  async function handleAiSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!aiPrompt.trim() || aiLoading) return;
    const prompt = aiPrompt.trim();
    setAiPrompt('');
    setAiMessages((prev) => [...prev, { role: 'user', text: prompt }]);
    setAiLoading(true);
    try {
      const res = await apiFetch<{ answer: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ contextModule: activePage, prompt }),
      });
      setAiMessages((prev) => [...prev, { role: 'assistant', text: res.answer }]);
    } catch (err) {
      setAiMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Erreur lors de la réponse IA.',
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  }

  // Role-based menu visibility:
  // Master Admin ONLY sees Common Services + Administration Principale (no HR or department modules).
  // Non-admin users see Common Services + only modules matching their department, role & permissions.
  const visibleAdminItems = user.isMasterAdmin
    ? ADMIN_NAV_ITEMS
    : ADMIN_NAV_ITEMS.filter((item) => canAccessModule(user, item.key));
  const visibleHrItems = user.isMasterAdmin
    ? []
    : HR_NAV_ITEMS.filter((item) => canAccessModule(user, item.key));
  const otherDepartments = user.isMasterAdmin
    ? []
    : departments.filter(
        (d) =>
          d.isActive &&
          d.code !== 'ADMIN' &&
          d.code !== 'RH' &&
          d.modules.some((m) => canAccessModule(user, m))
      );

  const todayFormatted = new Date().toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const navLinkClass = (isActive: boolean, collapsedState = false) =>
    `flex w-full items-center ${
      collapsedState ? 'justify-center px-2' : 'gap-3 px-3'
    } rounded-lg py-2.5 text-sm font-medium transition-colors cursor-pointer ${
      isActive
        ? 'bg-[#2B1B6F] text-white'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  const renderSidebarContent = (isMobile = false) => {
    const isReduced = !isMobile && sidebarCollapsed;
    return (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* 1. Logo de l'organisation */}
      <div className={`flex h-16 items-center border-b border-slate-200 shrink-0 ${isReduced ? 'justify-center px-2' : 'justify-between px-4'}`}>
        <AyihLogo collapsed={isReduced} />
        {!isMobile ? (
          !isReduced && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              title="Réduire le menu"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )
        ) : (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className={`flex-1 overflow-y-auto py-4 space-y-5 ${isReduced ? 'px-2' : 'px-3'}`}>
        {/* 2. Tableau de bord · 3. Messagerie · 4. Notifications · 5. Partage de documents */}
        <nav className="space-y-1">
          <button
            type="button"
            title="Tableau de bord"
            onClick={() => {
              onNavigate('dashboard');
              setMobileMenuOpen(false);
            }}
            className={navLinkClass(activePage === 'dashboard', isReduced)}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            {!isReduced && <span className="truncate">Tableau de bord</span>}
          </button>

          {canAccessModule(user, 'messaging') && (
            <button
              type="button"
              title="Messagerie"
              onClick={() => {
                onNavigate('messaging');
                setMobileMenuOpen(false);
              }}
              className={navLinkClass(activePage === 'messaging', isReduced)}
            >
              <MessageSquare className="h-4 w-4 shrink-0" />
              {!isReduced && (
                <span className="flex flex-1 items-center justify-between truncate">
                  <span>Messagerie</span>
                  {unreadMsgCount > 0 && (
                    <span className="font-mono-num text-xs font-semibold text-[#0F8A4B]">
                      {unreadMsgCount}
                    </span>
                  )}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            title="Notifications"
            onClick={() => {
              onNavigate('notifications');
              setMobileMenuOpen(false);
            }}
            className={navLinkClass(activePage === 'notifications', isReduced)}
          >
            <Bell className="h-4 w-4 shrink-0" />
            {!isReduced && (
              <span className="flex flex-1 items-center justify-between truncate">
                <span>Notifications</span>
                {unreadNotifCount > 0 && (
                  <span className="font-mono-num text-xs font-semibold text-[#0F8A4B]">
                    {unreadNotifCount}
                  </span>
                )}
              </span>
            )}
          </button>

          {canAccessModule(user, 'documents') && (
            <button
              type="button"
              title="Partage de documents"
              onClick={() => {
                onNavigate('documents');
                setMobileMenuOpen(false);
              }}
              className={navLinkClass(activePage === 'documents', isReduced)}
            >
              <FolderOpen className="h-4 w-4 shrink-0" />
              {!isReduced && (
                <span className="truncate">Partage de documents</span>
              )}
            </button>
          )}
        </nav>

        {/* 6. Espace Administration / Départemental selon profil */}
        {visibleAdminItems.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            {!isReduced && (
              <div className="px-3 pb-2 text-[11px] font-semibold text-slate-400">
                Administration principale
              </div>
            )}
            <nav className="space-y-1">
              {visibleAdminItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={item.label}
                    onClick={() => {
                      onNavigate(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={navLinkClass(activePage === item.key, isReduced)}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!isReduced && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {visibleHrItems.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            {!isReduced && (
              <div className="px-3 pb-2 text-[11px] font-semibold text-slate-400">
                Ressources humaines
              </div>
            )}
            <nav className="space-y-1">
              {visibleHrItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={item.label}
                    onClick={() => {
                      onNavigate(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={navLinkClass(activePage === item.key, isReduced)}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!isReduced && (
                      <span className="truncate">{item.label}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {otherDepartments.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            {!isReduced && (
              <div className="px-3 pb-2 text-[11px] font-semibold text-slate-400">
                Espaces départementaux
              </div>
            )}
            <nav className="space-y-1">
              {otherDepartments.map((dept) => {
                const pageKey = `dept_space:${dept.id}`;
                return (
                  <button
                    key={dept.id}
                    type="button"
                    title={dept.name}
                    onClick={() => {
                      onNavigate(pageKey);
                      setMobileMenuOpen(false);
                    }}
                    className={navLinkClass(activePage === pageKey, isReduced)}
                  >
                    <FolderKanban className="h-4 w-4 shrink-0" />
                    {!isReduced && (
                      <span className="truncate">{dept.name}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </div>

      {/* 7. Liens utiles en bas de la barre */}
      <div className={`border-t border-slate-200 shrink-0 space-y-1 ${isReduced ? 'p-2' : 'p-3'}`}>
        {user.aiEnabled && canAccessModule(user, 'ai_assistant') && (
          <button
            type="button"
            title="Assistant IA AYIH"
            onClick={() => {
              setAiOpen(true);
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center ${isReduced ? 'justify-center px-2' : 'gap-3 px-3'} rounded-lg py-2 text-sm font-medium text-[#0F8A4B] hover:bg-[#0F8A4B]/10 transition-colors cursor-pointer`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            {!isReduced && <span className="truncate">Assistant IA AYIH</span>}
          </button>
        )}
        <button
          type="button"
          title="Liens utiles"
          onClick={() => {
            onNavigate('links');
            setMobileMenuOpen(false);
          }}
          className={navLinkClass(activePage === 'links', isReduced)}
        >
          <Link2 className="h-4 w-4 shrink-0" />
          {!isReduced && <span className="truncate">Liens utiles</span>}
        </button>
        {isReduced && (
          <button
            type="button"
            title="Développer la barre latérale"
            onClick={() => setSidebarCollapsed(false)}
            className="hidden lg:flex w-full items-center justify-center rounded-lg py-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
    );
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/45"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] h-full">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Right Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar (§5.3) */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-bold text-[#2B1B6F] truncate">
              {pageTitle}
            </h1>
          </div>

          {/* Right Top Bar Items: 1. Date · 2. Département · 3. Notifications · 4. Messagerie · 5. Profil utilisateur */}
          <div ref={topRightRef} className="relative flex items-center gap-2 sm:gap-4 shrink-0">
            <span className="hidden xl:inline text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {todayFormatted}
            </span>
            <span className="hidden md:inline text-xs font-medium text-slate-700 border-l border-slate-200 pl-3 whitespace-nowrap">
              {currentDept?.name || 'AYIH'}
            </span>

            {/* 3. Notifications icon -> contextual popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setMsgOpen(false);
                  setProfileOpen(false);
                }}
                className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0F8A4B] px-1 font-mono-num text-[10px] font-bold text-white">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                    <span className="font-display text-xs font-bold text-slate-900">
                      Notifications récentes
                    </span>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch('/api/notifications/read-all', { method: 'POST' });
                          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                        }}
                        className="text-xs font-medium text-[#2B1B6F] hover:underline cursor-pointer"
                      >
                        Tout marquer comme lu
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        Aucune notification récente.
                      </div>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <div
                          key={n.id}
                          onClick={() => markNotificationRead(n, true)}
                          className={`p-3.5 hover:bg-slate-50 cursor-pointer transition-colors ${
                            !n.isRead ? 'bg-slate-50/80' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                !n.isRead ? 'text-[#2B1B6F]' : 'text-slate-700'
                              }`}
                            >
                              {n.title}
                            </span>
                            <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                              {formatDateFr(n.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onNavigate('notifications');
                      }}
                      className="text-xs font-semibold text-[#2B1B6F] hover:underline cursor-pointer"
                    >
                      Consulter toutes les notifications
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 4. Messagerie icon -> quick access popover */}
            {canAccessModule(user, 'messaging') && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMsgOpen((o) => !o);
                    setNotifOpen(false);
                    setProfileOpen(false);
                  }}
                  className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                  aria-label="Messagerie rapide"
                >
                  <MessageSquare className="h-4 w-4" />
                  {unreadMsgCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2B1B6F] px-1 font-mono-num text-[10px] font-bold text-white">
                      {unreadMsgCount}
                    </span>
                  )}
                </button>

                {msgOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                      <span className="font-display text-xs font-bold text-slate-900">
                        Messagerie interne
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMsgOpen(false);
                          onNavigate('messaging');
                        }}
                        className="text-xs font-medium text-[#2B1B6F] hover:underline cursor-pointer"
                      >
                        Ouvrir
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {conversations.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          Aucune conversation active.
                        </div>
                      ) : (
                        conversations.slice(0, 5).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setMsgOpen(false);
                              onNavigate('messaging', c.id);
                            }}
                            className="flex w-full items-start justify-between gap-2 p-3.5 text-left hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {c.title}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500 truncate">
                                {c.lastMessage
                                  ? `${c.lastMessage.senderName} : ${c.lastMessage.content}`
                                  : 'Conversation ouverte'}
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
                )}
              </div>
            )}

            {/* 5. Profil utilisateur */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                  setMsgOpen(false);
                }}
                className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-left hover:bg-slate-50 cursor-pointer"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#2B1B6F] text-xs font-bold text-white">
                  {user.fullName
                    .split(' ')
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
                <span className="hidden sm:block max-w-[130px] truncate text-xs font-semibold text-slate-800">
                  {user.fullName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
                  <div className="border-b border-slate-200 bg-slate-50/70 p-4 space-y-1">
                    <div className="font-display text-sm font-bold text-slate-900">
                      {user.fullName}
                    </div>
                    <div className="text-xs text-slate-600">
                      @{user.username} · {user.email}
                    </div>
                    <div className="pt-1 text-[11px] text-slate-500">
                      {currentDept?.name || '—'} · {user.jobTitle} · {currentRole?.name || '—'}
                    </div>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onNavigate('profile');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <UserCircle2 className="h-4 w-4 text-slate-500" />
                      Mon profil
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onNavigate('change_password');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <KeyRound className="h-4 w-4 text-slate-500" />
                      Changer de mot de passe
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      Se déconnecter
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-[1360px]">{children}</div>
        </main>
      </div>

      {/* Transverse AI Assistant Drawer */}
      {aiOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35" onClick={() => setAiOpen(false)}>
          <div
            className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F8A4B]/10 text-[#0F8A4B]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-[#2B1B6F]">
                    Assistant IA AYIH
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Contexte respectant vos autorisations
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
              {aiMessages.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-2">
                  <p className="font-semibold text-slate-900">
                    Assistant transversal opérationnel
                  </p>
                  <p>
                    Posez une question sur vos dossiers autorisés, demandez une synthèse de rapport
                    ou la rédaction d’une note institutionnelle.
                  </p>
                  <div className="pt-2 space-y-1.5">
                    {[
                      'Résume les priorités actuelles de mon département.',
                      'Rédige une note de cadrage pour la prochaine réunion d’équipe.',
                    ].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setAiPrompt(s)}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <span>{s}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {aiMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-3.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'ml-8 bg-[#2B1B6F] text-white'
                      : 'mr-4 border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {aiLoading && (
                <div className="mr-8 rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-500">
                  Analyse en cours...
                </div>
              )}
            </div>

            <form onSubmit={handleAiSubmit} className="border-t border-slate-200 p-3 flex gap-2 bg-white">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Votre demande à l’assistant..."
                className="flex-1 h-10 rounded-lg border border-slate-200 px-3 text-xs focus:border-[#2B1B6F] focus:outline-none"
              />
              <Button type="submit" disabled={aiLoading || !aiPrompt.trim()}>
                <Send className="h-3.5 w-3.5" />
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
