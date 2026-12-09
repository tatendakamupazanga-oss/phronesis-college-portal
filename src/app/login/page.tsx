'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { Lock, User, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';

export default function UnifiedLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.error) {
        setError(data.error || 'Invalid credentials. Please check your ID and password.');
        setLoading(false);
        return;
      }

      router.push('/portal');
      router.refresh();
    } catch {
      setError('Unable to reach the authentication server. Please try again.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#091322] flex flex-col justify-center items-center p-4 font-sans">
      <div className="w-full max-w-md space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Website</span>
        </Link>

        <div className="bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
          {/* Crest & Motto Header */}
          <div className="bg-[#0f1e36] text-white p-8 text-center space-y-3">
            <div className="h-16 w-16 rounded-2xl bg-white p-1.5 mx-auto flex items-center justify-center shadow-sm">
              <Image
                src="/logo.svg"
                alt="Phronesis College Crest"
                width={52}
                height={52}
                className="object-contain"
                priority
              />
            </div>
            <div>
              <h1 className="text-xl font-serif font-bold tracking-wide uppercase">
                Phronesis College
              </h1>
              <p className="text-xs italic text-slate-300 mt-1 tracking-wider">
                Knowledge and Wisdom
              </p>
            </div>
          </div>

          {/* Clean Login Form */}
          <form onSubmit={handleSubmit} className="p-8 space-y-5 text-xs">
            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span className="font-semibold">{error}</span>
              </div>
            )}

            <div>
              <label className="block font-bold uppercase text-[10px] tracking-wider text-slate-600 mb-1.5">
                Username / ID
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="Enter ID or username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl font-mono text-sm text-slate-900 focus:ring-2 focus:ring-[#0f1e36] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold uppercase text-[10px] tracking-wider text-slate-600 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-[#0f1e36] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#0f1e36] hover:bg-[#1a335c] text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Logging in...</span>
                </>
              ) : (
                <span>Login</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}