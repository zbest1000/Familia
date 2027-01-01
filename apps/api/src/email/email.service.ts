// Sends transactional email through SES v2.
//
// Nothing here may log an address, a code or a message. The one exception is
// DEV_PRINT_OTP=1, for local development without SES: codes are printed instead
// of sent. The app does not start in production with it.

import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { APP_NAME, type CopyKey, t } from "@familia/copy";
import { familyEnabled } from "@familia/domain";
import { Injectable, Logger, ServiceUnavailableException, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { mustBeSafe } from "../common/environment";
import { webOrigins } from "../common/web-origins";

export type SecondStepChange = "off" | "codes" | "undone" | "guessed";

const CODE_COPY = {
  signup: ["email.signupCode.subject", "email.code.body"],
  signin: ["email.signinCode.subject", "email.code.body"],
  fresh: ["email.freshCode.subject", "email.freshCode.body"],
} as const;

const SECOND_STEP_COPY = {
  off: ["email.secondStepOff.subject", "email.secondStepOff.body"],
  codes: ["email.recoveryCodes.subject", "email.recoveryCodes.body"],
  undone: ["email.secondStepUndone.subject", "email.secondStepUndone.body"],
  guessed: ["email.secondStepGuessed.subject", "email.secondStepGuessed.body"],
} as const;

import { fromHeader } from "./from-header";

import type { ReminderKind } from "@familia/domain";

type SendInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

// All attempts together. Shorter than the 10 seconds our own clients wait, so
// that the user is told, and does not just see a request that timed out.
const SEND_TIMEOUT_MS = 8_000;

// The SES mailbox simulator: accepted like any other address, then thrown away.
const DISCARD_ADDRESS = "success@simulator.amazonses.com";

/** The message was not sent. Reaches the client as 503 `email_unavailable`. */
export class EmailUnavailableError extends ServiceUnavailableException {
  constructor() {
    super({ error: "email_unavailable" });
  }
}

@Injectable()
export class EmailService implements OnModuleInit {
  private readonly log = new Logger("EmailService");
  private ses: SESv2Client | null = null;
  private fromAddress = "";
  private printCodes = false;
  private website = "";
  private sessionsLink = "";

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const live = mustBeSafe(this.config);
    this.printCodes = this.config.get<string>("DEV_PRINT_OTP") === "1";
    if (live && this.printCodes) {
      throw new Error("Refusing to start: DEV_PRINT_OTP=1 writes sign-in codes to the logs");
    }

    this.website = webOrigins(this.config)[0] ?? "";
    this.sessionsLink = `${this.website}/me/sessions`;

    const region = this.config.get<string>("SES_REGION", "");
    const accessKeyId = this.config.get<string>("AWS_ACCESS_KEY_ID", "");
    const secretAccessKey = this.config.get<string>("AWS_SECRET_ACCESS_KEY", "");
    this.fromAddress = this.config.get<string>("SES_FROM_ADDRESS", "");

    // The dummy credentials are for LocalStack, which has no SES here.
    const isDummy = accessKeyId === "test" && secretAccessKey === "test";
    if (region && accessKeyId && secretAccessKey && !isDummy && this.fromAddress) {
      this.ses = new SESv2Client({ region, credentials: { accessKeyId, secretAccessKey } });
    } else if (live) {
      throw new Error(
        "Refusing to start: email is not configured, so nobody could sign in. Set SES_REGION, SES_FROM_ADDRESS, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY",
      );
    }

    if (this.printCodes) this.log.warn("email: printing codes here instead (DEV_PRINT_OTP=1)");
    else if (this.ses) this.log.log(`email: sending through SES (region=${region})`);
    else
      this.log.warn("email: not configured, so sign-in fails. See DEV_PRINT_OTP in .env.example");
  }

  /** Throws EmailUnavailableError if the message could not be handed over. */
  async send(input: SendInput): Promise<void> {
    if (!this.ses) throw new EmailUnavailableError();
    try {
      await this.ses.send(
        new SendEmailCommand({
          FromEmailAddress: fromHeader(this.fromAddress, APP_NAME),
          Destination: { ToAddresses: [input.to] },
          Content: {
            Simple: {
              Subject: { Data: input.subject, Charset: "UTF-8" },
              Body: {
                Text: { Data: input.text, Charset: "UTF-8" },
                ...(input.html ? { Html: { Data: input.html, Charset: "UTF-8" } } : {}),
              },
            },
          },
        }),
        { abortSignal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
      );
    } catch (err) {
      // The name only: SES puts the address in the message.
      this.log.error(`email not sent: ${(err as Error).name}`);
      throw new EmailUnavailableError();
    }
  }

  async sendOtp(args: {
    to: string;
    code: string;
    purpose: "signup" | "signin" | "fresh";
  }): Promise<void> {
    if (this.printCodes) {
      this.log.warn(`[dev-otp] purpose=${args.purpose} code=${args.code}`);
      return;
    }
    const [subject, body] = CODE_COPY[args.purpose];
    await this.send({
      to: args.to,
      subject: t("en", subject),
      // In groups of four, which are easier to copy.
      text: t("en", body, {
        code: args.code.replace(/(.{4})(?=.{4})/g, "$1-"),
        link: this.sessionsLink,
      }),
    });
  }

  /** Someone signed in on a device that this person has not used. Never throws. */
  async notifyNewDevice(args: {
    to: string;
    timezone: string | null;
    app: boolean;
    browser: string | null;
    system: string | null;
  }): Promise<void> {
    const what = args.app ? t("en", "sessions.app") : (args.browser ?? t("en", "sessions.browser"));
    const device = args.system ? t("en", "sessions.deviceOn", { what, system: args.system }) : what;
    await this.notify(args.to, "email.newDevice.subject", "email.newDevice.body", {
      time: timeIn(args.timezone),
      device,
    });
  }

  /**
   * The second step was turned on. The token is in the fragment, which browsers
   * send to nobody: not in the request, and not in a Referer. Never throws.
   */
  async notifySecondStepOn(args: { to: string; undoToken: string }): Promise<void> {
    await this.notify(args.to, "email.secondStepOn.subject", "email.secondStepOn.body", {
      undoLink: `${this.website}/undo-second-step#${args.undoToken}`,
    });
  }

  /** Something else about the second step that the owner needs to know. Never throws. */
  async notifySecondStep(args: { to: string; change: SecondStepChange }): Promise<void> {
    const [subject, body] = SECOND_STEP_COPY[args.change];
    await this.notify(args.to, subject, body, {});
  }

  /** To the creator of a family, when someone asks to join. Never throws. */
  async sendReviewNotice({ to }: { to: string }): Promise<void> {
    await this.notify(to, "email.review.subject", "email.review.body", {
      home: `${this.website}/home`,
    });
  }

  /** To someone who was approved. The same email, which says neither. Never throws. */
  async sendJoinedNotice({ to }: { to: string }): Promise<void> {
    await this.sendReviewNotice({ to });
  }

  /** Someone opened the emergency card with its code. Never throws. */
  async notifyEmergencyCardOpened({ to }: { to: string }): Promise<void> {
    await this.notify(to, "email.emergencyOpened.subject", "email.emergencyOpened.body", {
      page: `${this.website}/me/emergency/code`,
    });
  }

  /**
   * What someone asked to be reminded of. It names only the kinds, and never a medication, a
   * checkup, a visit or what the person wrote. Never throws. True if it was handed over.
   */
  async sendReminder({ to, kinds }: { to: string; kinds: ReminderKind[] }): Promise<boolean> {
    if (this.printCodes) return false;
    const lines = kinds.map((kind) => t("en", `email.reminder.${kind}`)).join("\n");
    const page = `${this.website}/me/reminders`;
    const subject = t("en", "email.reminder.subject");
    const text = t("en", "email.reminder.body", { lines, page });
    // `send` has logged why, without the address.
    return this.send({ to, subject, text }).then(
      () => true,
      () => false,
    );
  }

  /** To a teen whose guardian ended it, or can't be one any more. Never throws. */
  async notifyGuardianEnded({ to }: { to: string }): Promise<void> {
    await this.notify(to, "email.guardianEnded.subject", "email.guardianEnded.body", {
      page: `${this.website}/setup/guardian`,
      families: familyEnabled(process.env.FAMILY_ENABLED)
        ? t("en", "email.guardianEnded.families")
        : "",
    });
  }

  private async notify(
    to: string,
    subject: CopyKey,
    body: CopyKey,
    vars: Record<string, string>,
  ): Promise<void> {
    if (this.printCodes) return;
    const text = t("en", body, { ...vars, link: this.sessionsLink });
    // Already logged. What the message is about has happened, sent or not.
    await this.send({ to, subject: t("en", subject), text }).catch(() => undefined);
  }

  /**
   * Answers a sign-in request for an address without an account. With `to` null
   * the message is sent but reaches nobody, so that the caller takes as long, and
   * fails in the same way, as for an address that gets one.
   */
  async sendNoAccount(args: { to: string | null }): Promise<void> {
    if (this.printCodes) {
      this.log.warn("[dev-otp] purpose=signin no account for this email, so no code");
      return;
    }
    await this.send({
      to: args.to ?? DISCARD_ADDRESS,
      subject: t("en", "email.noAccount.subject"),
      text: t("en", "email.noAccount.body"),
    });
  }
}

/** Now, on the person's clock if we know it, and always with the zone's name. */
function timeIn(timezone: string | null): string {
  const format = (timeZone: string) =>
    new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
      timeZone,
    }).format(new Date());
  try {
    return format(timezone ?? "UTC");
  } catch {
    return format("UTC"); // sign-up accepts any text as a time zone
  }
}
