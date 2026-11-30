import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "~/db/client.server";
import * as schema from "~/db/schema";
import { sendEmail } from "~/server/email.server";

type AuthEnv = Env & {
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL?: string;
  RESEND_API_KEY?: string;
  EMAIL_DEV?: string;
};

const authEnv = env as AuthEnv;
const baseURL = authEnv.BETTER_AUTH_URL ?? "https://openbingeboard.com";

export const emailEnabled =
  Boolean(authEnv.RESEND_API_KEY) || authEnv.EMAIL_DEV === "1";
export const emailVerificationRequired = emailEnabled;

const escapeAmp = (url: string) => url.replace(/&/g, "&amp;");

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), { provider: "sqlite", schema }),
  secret: authEnv.BETTER_AUTH_SECRET,
  baseURL,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: emailVerificationRequired,
    // A duplicate sign-up gets a success-shaped response with no email
    // (better-auth's anti-enumeration default), so the "Check your email"
    // screen would never be followed by a real email for users who already
    // have an unverified account.
    onExistingUserSignUp: async ({ user }) => {
      if (!user.emailVerified) {
        await auth.api.sendVerificationEmail({ body: { email: user.email } });
      }
    },
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your OpenBingeBoard password",
        text: "Reset your password: " + url,
        html:
          "<p>Reset your OpenBingeBoard password.</p>" +
          `<p><a href="${escapeAmp(url)}">Choose a new password</a></p>` +
          "<p>If you did not request this, ignore this email.</p>",
      });
    },
  },
  emailVerification: {
    sendOnSignUp: emailVerificationRequired,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Verify your OpenBingeBoard email",
        text: "Verify your email: " + url,
        html:
          "<p>Confirm your email for OpenBingeBoard.</p>" +
          `<p><a href="${escapeAmp(url)}">Verify email</a></p>`,
      });
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["cf-connecting-ip"],
    },
  },
  trustedOrigins: Array.from(new Set([baseURL, "http://localhost:5173"])),
});
