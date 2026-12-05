import React, { useEffect, useState } from 'react';
import { ArrowRight, Building2, CircleAlert, LoaderCircle, LogOut, ShieldCheck, Store } from 'lucide-react';
import { useAuth } from '../client/AuthContext';
import { listDbks } from '../client/masterControlApi';
import type { DbkIdentity } from '../platform/types';
import { DbkShell } from './experience/DbkShell';

type RetailDbk = DbkIdentity & { dbkId: string };

export function SupermarketApp() {
  const { user, loading: authLoading, signIn, signOutUser, isFirebaseConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [dbks, setDbks] = useState<RetailDbk[]>([]);
  const [selectedDbkId, setSelectedDbkId] = useState<string | null>(null);
  const [isLoadingStores, setIsLoadingStores] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Supermarket Operations';
    return () => { document.title = previousTitle; };
  }, []);

  useEffect(() => {
    if (!user) {
      setDbks([]);
      setSelectedDbkId(null);
      return;
    }

    let active = true;
    const configuredDbkId = import.meta.env.VITE_SUPERMARKET_DBK_ID?.trim()
      || new URLSearchParams(window.location.search).get('dbk')?.trim();
    if (configuredDbkId) {
      setSelectedDbkId(configuredDbkId);
      setIsLoadingStores(false);
      return () => { active = false; };
    }
    setIsLoadingStores(true);
    setError(null);

    void (async () => {
      try {
        const token = await user.getIdToken();
        const organizations = await listDbks(token);
        const retailStores = organizations.filter((dbk): dbk is RetailDbk =>
          Boolean(dbk.dbkId) && dbk.blueprintId === 'retail_v1' && dbk.status === 'ACTIVE',
        );
        if (!active) return;

        setDbks(retailStores);
        const requestedDbkId = new URLSearchParams(window.location.search).get('dbk');
        const requestedStore = retailStores.find((dbk) => dbk.dbkId === requestedDbkId);
        if (requestedStore) setSelectedDbkId(requestedStore.dbkId);
        else if (retailStores.length === 1) setSelectedDbkId(retailStores[0].dbkId);
        else setSelectedDbkId(null);
      } catch (loadError) {
        if (active) {
          setDbks([]);
          setError(loadError instanceof Error ? loadError.message : 'We could not load your supermarket workspace.');
        }
      } finally {
        if (active) setIsLoadingStores(false);
      }
    })();

    return () => { active = false; };
  }, [user]);



  const handleSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSigningIn(true);
    try {
      await signIn(email.trim(), password);
      setPassword('');
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : 'Sign-in failed. Check your details and try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F6F2] text-sm text-neutral-500">
        <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Checking secure session…
      </div>
    );
  }

  if (!user) {
    return (
      <main className="grid min-h-screen bg-[#F5F6F2] text-neutral-950 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative hidden overflow-hidden bg-[#152A24] p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full border border-white/10" />
          <div className="absolute -bottom-32 -left-24 h-96 w-96 rounded-full border border-white/10" />
          <div className="relative flex items-center gap-3">
            <div className="rounded-2xl bg-white/10 p-3"><Store className="h-6 w-6" /></div>
            <div><p className="text-sm font-bold tracking-wide">SUPERMARKET OPERATIONS</p><p className="text-xs text-white/55">Retail management workspace</p></div>
          </div>
          <div className="relative max-w-xl">
            <p className="mb-5 text-xs font-bold uppercase tracking-[0.24em] text-emerald-300">One connected store</p>
            <h1 className="text-5xl font-semibold leading-[1.08] tracking-tight">Run the floor.<br />Know the numbers.</h1>
            <p className="mt-6 max-w-md text-base leading-7 text-white/65">A secure workspace for checkout, inventory, suppliers and daily store control.</p>
          </div>
          <p className="relative text-xs text-white/40">Secure staff access · Branch-aware operations · KES reporting</p>
        </section>

        <section className="flex items-center justify-center px-5 py-12 sm:px-8">
          <div className="w-full max-w-md">
            <div className="mb-9 flex items-center gap-3 lg:hidden">
              <div className="rounded-xl bg-[#152A24] p-3 text-white"><Store className="h-5 w-5" /></div>
              <div><p className="text-xs font-black tracking-wider">SUPERMARKET OPERATIONS</p><p className="text-xs text-neutral-500">Retail management workspace</p></div>
            </div>
            <div className="mb-8">
              <div className="mb-4 inline-flex rounded-2xl bg-white p-3 shadow-sm ring-1 ring-neutral-200"><Building2 className="h-6 w-6 text-[#152A24]" /></div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Staff and management access</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">Sign in to your store</h2>
              <p className="mt-2 text-sm leading-6 text-neutral-500">Use the account assigned to you by your store administrator.</p>
            </div>

            {error && <div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
            {!isFirebaseConfigured && <div role="alert" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Authentication is not configured for this deployment. The store administrator must configure the Firebase client environment before staff can sign in.</div>}

            <form onSubmit={handleSignIn} className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-7">
              <label className="block text-sm font-semibold text-neutral-700">Email address
                <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} disabled={!isFirebaseConfigured || isSigningIn} placeholder="staff@business.co.ke" className="mt-2 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm outline-none transition focus:border-emerald-700 focus:bg-white" />
              </label>
              <label className="block text-sm font-semibold text-neutral-700">Password
                <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} disabled={!isFirebaseConfigured || isSigningIn} placeholder="Enter your password" className="mt-2 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm outline-none transition focus:border-emerald-700 focus:bg-white" />
              </label>
              <button type="submit" disabled={!isFirebaseConfigured || isSigningIn} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#152A24] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#203D34] disabled:cursor-not-allowed disabled:opacity-50">
                {isSigningIn ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <>Continue securely <ArrowRight className="h-4 w-4" /></>}
              </button>
              <div className="flex items-center justify-center gap-2 border-t border-neutral-100 pt-4 text-xs text-neutral-500"><ShieldCheck className="h-4 w-4 text-emerald-700" /> Protected by your organization's access permissions</div>
            </form>
          </div>
        </section>
      </main>
    );
  }

  if (isLoadingStores) {
    return <div className="flex min-h-screen items-center justify-center bg-[#F5F6F2] text-sm text-neutral-500"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Loading your authorized store workspaces…</div>;
  }

  if (selectedDbkId) {
    return <DbkShell initialDbkId={selectedDbkId} initialViewMode="WORKSPACE" standaloneSupermarket onLogout={signOutUser} />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F6F2] px-5 py-12 text-neutral-950">
      <section className="w-full max-w-lg rounded-3xl border border-neutral-200 bg-white p-7 shadow-sm sm:p-9">
        <div className="mb-5 inline-flex rounded-2xl bg-[#152A24] p-3 text-white"><Store className="h-6 w-6" /></div>
        <h1 className="text-2xl font-bold tracking-tight">{dbks.length > 1 ? 'Choose your store' : 'No supermarket workspace assigned'}</h1>
        <p className="mt-2 text-sm leading-6 text-neutral-500">{dbks.length > 1 ? 'Select the retail location you are authorized to operate.' : 'This account does not currently have access to an active retail workspace. Ask the store administrator to assign your account.'}</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {dbks.length > 1 && <div className="mt-6 space-y-2">{dbks.map((dbk) => <button key={dbk.dbkId} type="button" onClick={() => setSelectedDbkId(dbk.dbkId)} className="flex w-full items-center justify-between rounded-xl border border-neutral-200 px-4 py-3 text-left hover:border-emerald-700 hover:bg-emerald-50"><span><span className="block text-sm font-bold">{dbk.displayName || dbk.legalName}</span><span className="text-xs text-neutral-500">{dbk.sector} · {dbk.status}</span></span><ArrowRight className="h-4 w-4" /></button>)}</div>}
        <button type="button" onClick={() => void signOutUser()} className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-neutral-600 hover:text-neutral-950"><LogOut className="h-4 w-4" /> Sign out</button>
      </section>
    </main>
  );
}
