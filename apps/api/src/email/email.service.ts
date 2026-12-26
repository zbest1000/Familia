// Sends transactional email through SES v2.
//
// Nothing here may log an address, a code or a message. The one exception is
// DEV_PRINT_OTP=1, for local development without SES: codes are printed instead
// of sent. The app does not start in production with it.

import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { APP_NAME, t } from "@familia/copy";
import { Injectable, Logger, ServiceUnavailableException, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { mustBeSafe } from "../common/environment";

import { fromHeader } from "./from-header";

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

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const live = mustBeSafe(this.config);
    this.printCodes = this.config.get<string>("DEV_PRINT_OTP") === "1";
    if (live && this.printCodes) {
      throw new Error("Refusing to start: DEV_PRINT_OTP=1 writes sign-in codes to the logs");
    }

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

  async sendOtp(args: { to: string; code: string; purpose: "signup" | "signin" }): Promise<void> {
    if (this.printCodes) {
      this.log.warn(`[dev-otp] purpose=${args.purpose} code=${args.code}`);
      return;
    }
    const subject =
      args.purpose === "signup" ? "email.signupCode.subject" : "email.signinCode.subject";
    await this.send({
      to: args.to,
      subject: t("en", subject),
      // In groups of four, which are easier to copy.
      text: t("en", "email.code.body", { code: args.code.replace(/(.{4})(?=.{4})/g, "$1-") }),
    });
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
