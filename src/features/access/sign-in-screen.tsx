"use client";

import Image from "next/image";
import Link from "next/link";
import { Building2, CircleHelp, KeyRound, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { PasswordSignInForm } from "./password-sign-in-form";
import "./sign-in-screen.css";

export function SignIn() {
  const [help, setHelp] = useState(false);
  return (
    <main className="access-page">
      <section className="access-story">
        <Image
          src="/brand/home-offer-365-logo.png"
          alt="Home Offer 365"
          width={210}
          height={95}
          priority
        />
        <div>
          <p className="eyebrow">Your people. Your possibilities.</p>
          <h1>
            A better place
            <br />
            to work.
          </h1>
          <p>
            One connected workspace for your people, time, growth, and
            opportunity.
          </p>
        </div>
        <span className="access-story-footer">
          <ShieldCheck size={19} aria-hidden="true" />
          Built around your team
        </span>
      </section>
      <section className="access-form" aria-labelledby="sign-in-title">
        <div className="access-inner">
          <span className="access-icon" aria-hidden="true">
            <Building2 size={27} />
          </span>
          <h2 id="sign-in-title">Welcome to your workspace</h2>
          <p className="muted">Sign in with your work email and password.</p>
          <PasswordSignInForm />
          <div className="signin-support-links" aria-label="Sign-in support">
            <Link className="text-button" href="/account/forgot-password">
              <KeyRound size={16} aria-hidden="true" />
              Forgot password?
            </Link>
            <button
              type="button"
              className="text-button"
              aria-expanded={help}
              aria-controls="sign-in-help"
              onClick={() => setHelp((value) => !value)}
            >
              <CircleHelp size={16} aria-hidden="true" />
              Need help signing in?
            </button>
          </div>
          {help && (
            <div id="sign-in-help" className="feedback" role="status">
              Contact HR if you need account access or a password reset. Use the
              password for your employee account.
            </div>
          )}
          <p className="access-footnote signin-access-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>
              HR manages employee accounts and access. Contact HR to get
              started.
            </span>
          </p>
        </div>
      </section>
    </main>
  );
}
