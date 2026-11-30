import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { Department, PublicUser, Role } from '../types';
import { AyihLogo, Button, Input, Modal } from '../components/ui/Primitives';

interface AuthSuccessPayload {
  token: string;
  user: PublicUser;
  departments: Department[];
  roles: Role[];
}

export function LoginPage({
  onAuthenticated,
}: {
  onAuthenticated: (payload: AuthSuccessPayload) => void;
}) {
  const [bootLoading, setBootLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [hasEnvPasscode, setHasEnvPasscode] = useState(false);
  const [supabaseReady, setSupabaseReady] = useState(false);

  // Setup state
  const [setupFullName, setSetupFullName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupUsername, setSetupUsername] = useState('admin.ayih');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupPasscode, setSetupPasscode] = useState('');

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Provisional password change state (§3.3)
  const [provisionalToken, setProvisionalToken] = useState<string | null>(null);
  const [provisionalUser, setProvisionalUser] = useState<PublicUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [provisionalSuccessMsg, setProvisionalSuccessMsg] = useState<string | null>(null);

  // Forgot password modal
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ needsSetup: boolean; supabaseConfigured: boolean; hasEnvPasscode: boolean }>(
      '/api/auth/bootstrap-status'
    )
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        setSupabaseReady(res.supabaseConfigured);
        setHasEnvPasscode(res.hasEnvPasscode);
      })
      .catch(() => {})
      .finally(() => setBootLoading(false));
  }, []);

  async function handleSetupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (setupPassword !== setupConfirm) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = await apiFetch<AuthSuccessPayload>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName: setupFullName,
          email: setupEmail,
          username: setupUsername,
          password: setupPassword,
          passcode: setupPasscode || undefined,
        }),
      });
      setAuthToken(payload.token);
      onAuthenticated(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de l’initialisation.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setProvisionalSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<
        | { provisional: true; provisionalToken: string; user: PublicUser }
        | ({ provisional: false } & AuthSuccessPayload)
      >('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });

      if (res.provisional) {
        setProvisionalToken(res.provisionalToken);
        setProvisionalUser(res.user);
        setPassword('');
        return;
      }

      setAuthToken(res.token);
      onAuthenticated({
        token: res.token,
        user: res.user,
        departments: res.departments,
        roles: res.roles,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de connexion.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleProvisionalPasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmNewPassword) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ success: boolean; message: string }>(
        '/api/auth/change-provisional-password',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${provisionalToken}`,
          },
          body: JSON.stringify({
            newPassword,
            confirmPassword: confirmNewPassword,
          }),
        }
      );
      // Close provisional session and return to login screen (§3.3 step 6-7)
      setProvisionalToken(null);
      setProvisionalUser(null);
      setNewPassword('');
      setConfirmNewPassword('');
      setProvisionalSuccessMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de mettre à jour le mot de passe.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setForgotMsg(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: forgotIdentifier }),
      });
      setForgotMsg(res.message);
    } catch (err) {
      setForgotMsg(err instanceof Error ? err.message : 'Erreur lors de la demande.');
    }
  }

  if (bootLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-500">
        Chargement de l’espace institutionnel AYIH...
      </div>
    );
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
      {/* Left Institutional Panel */}
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#0B2545] p-10 text-white">
        <AyihLogo light />

        <div className="space-y-6 max-w-md">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">
            The African Youth Impact Hub
          </p>
          <h1 className="font-display text-3xl font-bold leading-snug text-white">
            Plateforme de gestion organisationnelle, administrative et opérationnelle.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Un environnement unifié pour la gouvernance des départements, la gestion des ressources
            humaines, le pilotage des documents officiels et la collaboration sécurisée.
          </p>
          <div className="border-t border-white/15 pt-6 grid grid-cols-2 gap-4 text-xs text-slate-300">
            <div>
              <div className="font-semibold text-white">Contrôle d’accès à 2 niveaux</div>
              <div className="mt-0.5 text-slate-400">Modules & actions granulaires</div>
            </div>
            <div>
              <div className="font-semibold text-white">Traçabilité intégrale</div>
              <div className="mt-0.5 text-slate-400">Journalisation & conformité</div>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-400 flex items-center justify-between">
          <span>© {new Date().getFullYear()} The African Youth Impact Hub</span>
          <span>{supabaseReady ? 'Supabase connecté' : 'Stockage local actif'}</span>
        </div>
      </div>

      {/* Right Authentication Area */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 sm:p-8">
          <div className="mb-6 lg:hidden">
            <AyihLogo />
          </div>

          {needsSetup ? (
            <>
              <div className="mb-6">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F766E]">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Première mise en service</span>
                </div>
                <h2 className="mt-2 font-display text-xl font-bold text-[#0B2545]">
                  Initialiser l’Administrateur Principal
                </h2>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Créez le compte administrateur unique qui pilotera les départements, les rôles et
                  l’ouverture des accès collaborateurs.
                </p>
              </div>

              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <Input
                  label="Nom et prénoms"
                  required
                  value={setupFullName}
                  onChange={(e) => setSetupFullName(e.target.value)}
                  placeholder="Ex. : Aminata Sow"
                />
                <Input
                  label="Adresse e-mail institutionnelle"
                  type="email"
                  required
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="admin@ayih-hub.org"
                />
                <Input
                  label="Identifiant utilisateur"
                  required
                  value={setupUsername}
                  onChange={(e) => setSetupUsername(e.target.value)}
                  placeholder="admin.ayih"
                />
                {hasEnvPasscode && (
                  <Input
                    label="Code d’activation serveur"
                    type="password"
                    required
                    value={setupPasscode}
                    onChange={(e) => setSetupPasscode(e.target.value)}
                  />
                )}
                <Input
                  label="Mot de passe administrateur (8 car. min.)"
                  type="password"
                  required
                  minLength={8}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                />
                <Input
                  label="Confirmer le mot de passe"
                  type="password"
                  required
                  minLength={8}
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                />
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Initialisation en cours...' : 'Créer le compte administrateur'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </>
          ) : provisionalToken && provisionalUser ? (
            <>
              <div className="mb-6">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-700">
                  <KeyRound className="h-4 w-4" />
                  <span>Première connexion sécurisée</span>
                </div>
                <h2 className="mt-2 font-display text-xl font-bold text-[#0B2545]">
                  Définir votre mot de passe définitif
                </h2>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Bienvenue {provisionalUser.fullName}. Vous avez utilisé un mot de passe provisoire.
                  Vous devez définir un mot de passe personnel avant d’accéder à votre espace.
                </p>
              </div>

              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleProvisionalPasswordChange} className="space-y-4">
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
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                />
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Enregistrement...' : 'Enregistrer et fermer la session provisoire'}
                </Button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-6">
                <h2 className="font-display text-xl font-bold text-[#0B2545]">
                  Connexion à l’espace de travail
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Utilisez votre identifiant collaborateur ou votre adresse e-mail institutionnelle.
                </p>
              </div>

              {provisionalSuccessMsg && (
                <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{provisionalSuccessMsg}</span>
                </div>
              )}

              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <Input
                  label="Identifiant ou adresse e-mail"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="prenom.nom ou email@ayih-hub.org"
                />

                <label className="block space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700">Mot de passe</span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Votre mot de passe"
                      className="w-full h-10 rounded-lg border border-slate-200 bg-white pl-3 pr-10 text-sm text-slate-900 focus:border-[#0B2545] focus:outline-none focus:ring-2 focus:ring-[#0B2545]/10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotIdentifier(identifier);
                      setForgotMsg(null);
                      setForgotOpen(true);
                    }}
                    className="text-xs font-medium text-[#0B2545] hover:underline cursor-pointer"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>

                <Button type="submit" className="w-full" disabled={submitting}>
                  <Lock className="h-4 w-4" />
                  {submitting ? 'Vérification...' : 'Se connecter'}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Réinitialisation des accès"
        subtitle="La demande sera transmise à l’administrateur principal AYIH."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleForgotSubmit} className="space-y-4">
          <Input
            label="Votre identifiant ou adresse e-mail"
            required
            value={forgotIdentifier}
            onChange={(e) => setForgotIdentifier(e.target.value)}
            placeholder="prenom.nom ou email@ayih-hub.org"
          />
          {forgotMsg && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              {forgotMsg}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setForgotOpen(false)}>
              Fermer
            </Button>
            <Button type="submit">Envoyer la demande</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
