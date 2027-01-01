"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Mail, Laptop, Smartphone, ShieldCheck } from "lucide-react";
import { NexoraLogo } from "@/components/NexoraLogo";
import { useAuth } from "@/hooks/useAuth";

export default function LoginPage() {
  const router = useRouter();
  const { admin, login } = useAuth();

  const [email, setEmail] = useState("admin@nexora.local");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (admin) {
      router.replace("/");
    }
  }, [admin, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/");
    } catch (err: any) {
      setError(err.message || "Invalid administrator credentials");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-4 lg:p-8">
      <div className="w-full max-w-5xl nexora-card overflow-hidden grid grid-cols-1 lg:grid-cols-2">
        {/* Left Branding Panel */}
        <div className="p-8 lg:p-12 bg-[#F8F7F4] border-b-2 lg:border-b-0 lg:border-r-2 border-[#111111] flex flex-col justify-between gap-8">
          <div>
            <NexoraLogo size="lg" />
            <h1 className="mt-8 text-3xl lg:text-4xl font-black tracking-tight leading-tight text-[#111111]">
              Connect, Share and Collaborate Locally
            </h1>
            <p className="mt-4 text-sm lg:text-base font-medium text-zinc-700 leading-relaxed">
              A secure, real-time communication platform for your local Wi-Fi and LAN network. No internet or cloud services required.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="nexora-card-sm px-4 py-3 flex items-center gap-2.5 bg-white">
                <Laptop className="w-6 h-6 text-[#1D5CE5]" />
                <div>
                  <div className="text-xs font-black">Central Server</div>
                  <div className="text-[11px] text-zinc-500">Admin &amp; LAN Hub</div>
                </div>
              </div>
              <div className="nexora-card-sm px-4 py-3 flex items-center gap-2.5 bg-white">
                <Smartphone className="w-6 h-6 text-green-600" />
                <div>
                  <div className="text-xs font-black">Mobile Clients</div>
                  <div className="text-[11px] text-zinc-500">QR &amp; Radar Ready</div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-600">
              <ShieldCheck className="w-4 h-4 text-[#1D5CE5]" />
              <span>Local MongoDB persistence • Authenticated Socket.IO</span>
            </div>
          </div>
        </div>

        {/* Right Login Form */}
        <div className="p-8 lg:p-12 bg-white flex flex-col justify-center">
          <div className="max-w-sm w-full mx-auto">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-8 h-8 rounded-lg bg-blue-50 border-2 border-[#111111] flex items-center justify-center">
                <Lock className="w-4 h-4 text-[#1D5CE5]" />
              </div>
              <h2 className="text-2xl font-black text-[#111111]">Admin Login</h2>
            </div>
            <p className="text-xs font-medium text-zinc-600 mb-6">
              Sign in to manage devices, users, messages, and local network services.
            </p>

            {error && (
              <div className="mb-4 p-3 rounded-lg border-2 border-[#111111] bg-red-50 text-red-700 text-xs font-bold">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@nexora.local"
                    className="nexora-input w-full pl-9 pr-3 py-2.5 text-sm font-medium"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="nexora-input w-full pl-9 pr-10 py-2.5 text-sm font-medium"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-[#111111] cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 accent-[#1D5CE5]"
                  />
                  <span>Remember me</span>
                </label>
                <span className="text-zinc-500 font-medium">Local Admin Account</span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="nexora-btn-primary w-full py-2.5 text-sm font-bold flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <span>Login</span>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
