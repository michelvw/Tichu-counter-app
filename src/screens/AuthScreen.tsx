import React, { useState } from "react";
import { Cloud, Dices, LogIn, Trophy, User, Users } from "lucide-react";
import { PWAInstallButton } from "../components/PWAComponents";
import { useAppContext } from "../context/AppContext";

interface FeatureRowProps {
  icon: React.ReactNode;
  accentClass: string;
  title: string;
  subtitle: string;
}

function FeatureHighlightRow({
  icon,
  accentClass,
  title,
  subtitle,
}: FeatureRowProps) {
  return (
    <div className="flex items-start gap-3">
      <div
        className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center ${accentClass}`}
      >
        {icon}
      </div>
      <div className="min-w-0 space-y-0.5">
        <div className="text-sm font-semibold text-ink">{title}</div>
        <p className="text-xs text-ink-muted leading-relaxed">{subtitle}</p>
      </div>
    </div>
  );
}

export function AuthScreen() {
  const { signInWithGoogle, continueAsGuest } = useAppContext();
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    if (isLoading) return;
    setErrorMessage(null);
    setIsLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Google sign-in failed."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg text-ink flex items-center justify-center px-4 py-6 sm:p-8">
      <div className="w-full max-w-[540px] space-y-4">
        {/* Hero banner & features */}
        <section className="rounded-3xl bg-surface border border-line overflow-hidden shadow-sm">
          <div className="relative h-44 sm:h-48 w-full">
            <img
              src={`${import.meta.env.BASE_URL}images/welcome-hero.jpg`}
              alt="Tichu playing cards on an emerald tabletop"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/35 to-black/75" />
            <div className="absolute inset-x-0 bottom-0 px-5 py-4 space-y-1">
              <h1 className="text-2xl sm:text-[28px] font-extrabold text-white tracking-tight">
                Tichu Counter
              </h1>
              <p className="text-sm text-white/90">
                Fast tabletop scoring, session rotations &amp; player stats for
                Tichu nights.
              </p>
            </div>
          </div>

          <div className="px-5 py-4 sm:p-5 space-y-3">
            <div className="text-[11px] font-bold tracking-wider uppercase text-ink-faint">
              What&apos;s Inside
            </div>

            <FeatureHighlightRow
              icon={<Dices className="w-[18px] h-[18px] text-brand" />}
              accentClass="bg-brand/14"
              title="Effortless round scoring"
              subtitle="Auto-balancing 100-point tricks with one-tap Tichu, Grand Tichu, and Double Win calls."
            />
            <FeatureHighlightRow
              icon={<Users className="w-[18px] h-[18px] text-team-a" />}
              accentClass="bg-team-a/14"
              title="Built for 4, 5 & 6 players"
              subtitle="Play quick games or host multi-game evenings with fixed teams, 5-player rotation, and 3-team modes."
            />
            <FeatureHighlightRow
              icon={<Trophy className="w-[18px] h-[18px] text-team-b" />}
              accentClass="bg-team-b/14"
              title="Leaderboards & career stats"
              subtitle="Track win rates, point averages, and special-call records—or import backups from the web app."
            />
            <FeatureHighlightRow
              icon={<Cloud className="w-[18px] h-[18px] text-team-c" />}
              accentClass="bg-team-c/14"
              title="Sync or stay offline"
              subtitle="Sign in to back up and share live scores with friends, or jump straight in offline as a guest."
            />
          </div>
        </section>

        {/* Sign-in / Guest choice card */}
        <section className="rounded-3xl bg-surface border border-line p-5 sm:p-6 space-y-3 shadow-sm">
          <h2 className="text-base font-bold text-ink text-center">
            Choose how to get started
          </h2>

          {errorMessage && (
            <div className="rounded-xl bg-danger/12 px-3.5 py-2.5 text-sm text-danger font-medium">
              {errorMessage}
            </div>
          )}

          <button
            type="button"
            disabled={isLoading}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[52px] rounded-2xl bg-brand text-on-brand font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 hover:bg-brand-strong disabled:opacity-60 cursor-pointer transition-colors"
          >
            {isLoading ? (
              <>
                <span className="w-5 h-5 rounded-full border-2 border-on-brand/35 border-t-on-brand animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <LogIn className="w-5 h-5" />
                <span>Sign in with Google</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={continueAsGuest}
            className="w-full min-h-12 rounded-2xl border border-line-strong text-ink font-semibold text-sm sm:text-base flex items-center justify-center gap-2 hover:bg-surface2 disabled:opacity-60 cursor-pointer transition-colors"
          >
            <User className="w-5 h-5" />
            <span>Continue as guest</span>
          </button>

          <PWAInstallButton />

          <p className="text-xs text-ink-muted text-center leading-relaxed">
            Guest mode saves games on this device only. You can sign in from
            Settings anytime to back up and sync.
          </p>
        </section>
      </div>
    </div>
  );
}
