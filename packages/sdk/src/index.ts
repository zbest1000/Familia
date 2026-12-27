// Typed FAMILIA API client. Used by apps/web and apps/mobile.
// Built on ky for HTTP. Hand-rolled until the OpenAPI generation pipeline lands.

import { normalizeSignInCode, secondStepCodeKind } from "@familia/domain";
import ky, { HTTPError, type KyInstance } from "ky";

import type {
  AccountConsent,
  Allergy,
  CheckIn,
  Condition,
  CountryCode,
  Encounter,
  Immunization,
  Medication,
  RelationshipType,
  User,
} from "@familia/domain";

// ─── Auth payloads ──────────────────────────────────────────────────────

export type StartChallengeResponse = { challengeId: string };

export type SessionTokens = {
  userId: string;
  accessToken: string;
  refreshToken: string;
  accessTtlSeconds: number;
};

/** The emailed code was right. Next, ask for a code from the authenticator app. */
export type SecondStepNeeded = { secondStep: true; challengeId: string };

export type SecondStepStatus = {
  on: boolean;
  turnedOnAt: string | null;
  recoveryCodesLeft: number;
  /** The `setupId` or `setId` of the recovery codes that work. */
  codeSetId: string | null;
};

export type SecondStepSetup = {
  setupId: string;
  secret: string;
  uri: string;
  recoveryCodes: string[];
};

/** How a signed-in person confirms that it is them. `totp` also takes a recovery code. */
export type FreshAuthMethod = "totp" | "email";
export type FreshAuthInput =
  | { method: "totp"; code: string }
  | { method: "email"; challengeId: string; code: string };

/** A document of the person, without the text that was read from it. */
export interface StoredDocument {
  id: string;
  kind: string;
  title: string;
  contentType: string;
  sizeBytes: number;
  extractionState: string;
  createdAt: string;
  sensitivity: string;
  /**
   * How many pages were read completely, and how many there are. They are not always the
   * first ones. Both are null if it is not known.
   */
  pagesRead: number | null;
  pageCount: number | null;
  /** Whether it had more text than is kept. Null if it is not known. */
  isTextCut: boolean | null;
}

/** The largest document that the API accepts. */
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

/** One place where the user is signed in. */
export type SessionSummary = {
  id: string;
  kind: "web" | "app";
  browser: string | null;
  system: string | null;
  signedInAt: string;
  lastSeenAt: string;
  /** The session that asked for the list. */
  current: boolean;
};

/** The versions of the texts that the person was shown and agreed to. */
export type Agreements = { terms: string; health_data: string };

export type SignupDetails = {
  /** The address that the page shows. The API refuses if another one was confirmed since. */
  email: string;
  firstName: string;
  lastName?: string | undefined;
  dateOfBirth: string; // YYYY-MM-DD
  country: CountryCode;
  timezone?: string | undefined;
  accept: Agreements;
};

/** What the API returns for a record: in a list, and after adding or changing it. */
export type Listed<T> = T & {
  /** The person changed it, and it did not come from them. */
  changedByUser: boolean;
};

/** One record, with what its changed fields said before the person first changed them. */
export type Opened<T> = Listed<T> & { originalValues: Partial<T> | null };

type AboutAccount = { consents: AccountConsent[]; familyEnabled: boolean };
type WhoTheyAre = Pick<User, "id" | "email" | "firstName" | "lastName">;
type HasDetails = { dateOfBirth: string; country: CountryCode };

/** The signed-in person. Only a finished account has all of `User`. */
export type Me = AboutAccount &
  (
    | ({ accountState: "ready" } & User &
        HasDetails & {
          /** Set if records were marked as sensitive for them. See `endSensitiveNotice`. */
          sensitiveNoticeAt: string | null;
        })
    | ({ accountState: "needs_consent" | "consent_withdrawn" } & WhoTheyAre & HasDetails)
    | ({ accountState: "needs_details" | "restricted" } & WhoTheyAre &
        Pick<User, "dateOfBirth" | "country">)
  );

/** What to change. Null takes an answer back. */
export type AccountChanges = {
  firstName?: string;
  lastName?: string | null;
  dateOfBirth?: string; // YYYY-MM-DD
  country?: CountryCode;
  preferredUnits?: User["preferredUnits"];
  sexAtBirth?: User["sexAtBirth"];
  genderIdentity?: string | null;
  /** They would rather not say. It takes genderIdentity out, and a new one takes this back. */
  genderDeclined?: boolean;
  timezone?: string;
};

export type SigninVerifyInput = {
  challengeId: string;
  code: string;
};

export type FamiliaClientOptions = {
  baseUrl: string;
  /** Provider for the current bearer token (callable so we read latest). */
  getAuthToken?: () => string | null;
  /** For phones: a random ID that stays the same, so that a new phone is noticed. */
  getDeviceId?: () => string | null;
  /** Sent with every request. */
  headers?: Record<string, string>;
  /**
   * For browsers: the ID of the person that the page was opened for, once it is known.
   * Tabs share a session, which may be someone else's by now. The API then refuses.
   */
  getPerson?: () => string | null;
  /** Called when the API refused a request because someone else is signed in now. */
  onOtherPerson?: () => void;
  /** Called when the API refused a request because the account is not ready, or not any more. */
  onNotReady?: () => void;
  /** Called for each 429 response, with the seconds until another try makes sense. */
  onTooMany?: (seconds: number) => void;
  /**
   * Called for each 401 response. `sessionEnded` is true if a web session was
   * revoked or expired, and false if there was none.
   */
  onUnauthorized?: (why: { sessionEnded: boolean }) => void;
  /** For tests / instrumentation. */
  fetch?: typeof fetch;
  /** Idempotency key generator for write endpoints. */
  newIdempotencyKey?: () => string;
  /** Per-request timeout in ms. */
  timeoutMs?: number;
  /** How many times to retry transient failures. */
  retry?: number;
};

const UPLOAD_TIMEOUT_MS = 5 * 60_000;

export class FamiliaClient {
  private readonly http: KyInstance;

  constructor(opts: FamiliaClientOptions) {
    // Build ky options without setting `fetch` when undefined — exactOptionalPropertyTypes
    // disallows passing undefined explicitly for optional fields.
    const kyOptions: Parameters<typeof ky.create>[0] = {
      prefixUrl: opts.baseUrl.replace(/\/$/, ""),
      timeout: opts.timeoutMs ?? 10_000,
      retry: {
        limit: opts.retry ?? 2,
        // Not 429: the API says to wait for up to a minute, and the person would only see
        // that something is loading. For the same reason, no long wait for a 503.
        statusCodes: [408, 500, 502, 503, 504],
        afterStatusCodes: [],
      },
      hooks: {
        beforeRequest: [
          (request) => {
            const token = opts.getAuthToken?.();
            if (token) request.headers.set("Authorization", `Bearer ${token}`);
            const deviceId = opts.getDeviceId?.();
            if (deviceId) request.headers.set("X-Device-Id", deviceId);
            const person = opts.getPerson?.();
            if (person) request.headers.set("x-familia-person", person);
            // Idempotency-Key on writes — see docs/13_API_STATE_MACHINES.md §6.
            const m = request.method.toUpperCase();
            if (m !== "GET" && m !== "HEAD") {
              const k = opts.newIdempotencyKey?.() ?? randomUuid();
              if (!request.headers.get("Idempotency-Key"))
                request.headers.set("Idempotency-Key", k);
            }
          },
        ],
        afterResponse: [
          async (_request, _options, response) => {
            if (response.status === 401 && opts.onUnauthorized) {
              const sessionEnded = (await errorCode(response)) === "session_ended";
              opts.onUnauthorized({ sessionEnded });
            }
            if (response.status === 429) opts.onTooMany?.(secondsToWait(response));
            if (response.status === 403 && opts.onNotReady) {
              if ((await errorCode(response)) === "account_not_ready") opts.onNotReady();
            }
            if (response.status === 409 && opts.onOtherPerson) {
              if ((await errorCode(response)) === "other_person") opts.onOtherPerson();
            }
          },
        ],
      },
    };
    if (opts.headers) kyOptions.headers = opts.headers;
    if (opts.fetch) kyOptions.fetch = opts.fetch;
    this.http = ky.create(kyOptions);
  }

  // ---- Health ----
  async health(): Promise<{ status: "ok" | "degraded"; checks: Record<string, string> }> {
    return this.http.get("health").json();
  }

  // ---- Auth ----
  async startSignup(email: string): Promise<StartChallengeResponse> {
    return this.http.post("auth/signup/start", { json: { email } }).json();
  }

  async startSignin(email: string): Promise<StartChallengeResponse> {
    return this.http.post("auth/signin/start", { json: { email } }).json();
  }

  async verifySignin(input: SigninVerifyInput): Promise<SessionTokens | SecondStepNeeded> {
    return this.http.post("auth/signin/verify", { json: withPlainCode(input) }).json();
  }

  /** The second step. `challengeId` is from SecondStepNeeded. */
  async finishSignin(input: SigninVerifyInput): Promise<SessionTokens> {
    return this.http.post("auth/signin/second-step", { json: withPlainCode(input) }).json();
  }

  async refresh(refreshToken: string): Promise<Omit<SessionTokens, "userId">> {
    return this.http.post("auth/refresh", { json: { refreshToken } }).json();
  }

  async signout(): Promise<void> {
    await this.http.delete("auth/signout");
  }

  // ---- Web sign-in: the session is an HttpOnly cookie, so no token is returned ----
  /** With the code from startSignup. 409 `account_exists` if there is an account. */
  async confirmSignup(input: SigninVerifyInput): Promise<void> {
    await this.http.post("web/auth/signup/confirm", { json: withPlainCode(input) });
  }

  /** The sign-up in this browser whose email is confirmed, or null. */
  async pendingSignup(): Promise<{ email: string } | null> {
    try {
      return await this.http.get("web/auth/signup").json();
    } catch (err) {
      if (err instanceof HTTPError && err.response.status === 404) return null;
      throw err;
    }
  }

  async forgetSignup(): Promise<void> {
    await this.http.delete("web/auth/signup");
  }

  /**
   * Makes the account and signs in. 409 `text_changed` if a text is newer, and
   * `signup_replaced` if this browser's sign-up is for another address now. After any other
   * 403, 404 or 409 the sign-up is gone, and the person needs a new code.
   */
  async completeSignup(details: SignupDetails): Promise<{ userId: string }> {
    return this.http.post("web/auth/signup/complete", { json: details }).json();
  }

  async webVerifySignin(input: SigninVerifyInput): Promise<{ userId: string } | SecondStepNeeded> {
    return this.http.post("web/auth/signin/verify", { json: withPlainCode(input) }).json();
  }

  async webFinishSignin(input: SigninVerifyInput): Promise<{ userId: string }> {
    return this.http.post("web/auth/signin/second-step", { json: withPlainCode(input) }).json();
  }

  async webSignout(): Promise<void> {
    await this.http.delete("web/auth/session");
  }

  // ---- Sessions: web and phones ----
  async listSessions(): Promise<SessionSummary[]> {
    return this.http.get("auth/sessions").json();
  }

  async revokeSession(id: string): Promise<void> {
    await this.http.delete(`auth/sessions/${id}`);
  }

  // ---- Second sign-in step ----
  async secondStepStatus(): Promise<SecondStepStatus> {
    return this.http.get("auth/totp").json();
  }

  /** Needs a fresh check. Does nothing until confirmSecondStep. */
  async setUpSecondStep(): Promise<SecondStepSetup> {
    return this.http.post("auth/totp/setup", { json: {} }).json();
  }

  /**
   * Turns it on, and signs out everywhere else. Only once the person has saved the
   * recovery codes. If the answer is lost, `codeSetId` in the status tells.
   */
  async confirmSecondStep(input: { setupId: string; code: string }): Promise<void> {
    await this.http.post("auth/totp/confirm", { json: withPlainCode(input) });
  }

  /** Needs a fresh check. The old codes work until useRecoveryCodes. */
  async newRecoveryCodes(): Promise<{ setId: string; recoveryCodes: string[] }> {
    return this.http.post("auth/totp/recovery-codes", { json: {} }).json();
  }

  /** Once the person has saved the new codes. Can be repeated. */
  async useRecoveryCodes(setId: string): Promise<void> {
    await this.http.post("auth/totp/recovery-codes/use", { json: { setId } });
  }

  /** The token is from the email that the second step is on. Works signed out. */
  async undoSecondStep(token: string): Promise<void> {
    await this.http.post("auth/totp/undo", { json: { token } });
  }

  /** Needs a fresh check. */
  async turnOffSecondStep(): Promise<void> {
    await this.http.delete("auth/totp");
  }

  // ---- Fresh checks: see freshAuthMethod ----
  /** Emails a code, for the method `email`. */
  async startFreshAuth(): Promise<StartChallengeResponse> {
    return this.http.post("auth/fresh/start", { json: {} }).json();
  }

  async confirmFreshAuth(input: FreshAuthInput): Promise<void> {
    await this.http.post("auth/fresh", { json: withPlainCode(input) });
  }

  // ---- Account ----
  /** For the states `needs_details` and `needs_consent`. */
  async setUpAccount(
    details: Omit<SignupDetails, "email" | "firstName" | "lastName"> & {
      firstName?: string;
      lastName?: string | null;
    },
  ): Promise<void> {
    await this.http.post("account/setup", { json: details });
  }

  async changeAccount(changes: AccountChanges): Promise<void> {
    await this.http.patch("account", { json: changes });
  }

  async acceptText(kind: keyof Agreements, version: string): Promise<void> {
    await this.http.post("account/consents", { json: { kind, version } });
  }

  async withdrawHealthData(): Promise<void> {
    await this.http.delete("account/consents/health_data");
  }

  /** The person has seen that some of their records were marked as sensitive. */
  async endSensitiveNotice(): Promise<void> {
    await this.http.delete("account/sensitive-notice");
  }

  // ---- Users ----
  async me(): Promise<Me> {
    return this.http.get("users/me").json();
  }

  // ---- Records ----
  // Null empties a field, and a missing one stays as it is. A new record needs its name
  // and status. An allergy also needs its type, and a visit has a type instead of a name.

  // ---- Medications ----
  async listMedications(userId?: string): Promise<Listed<Medication>[]> {
    const path = userId
      ? `health/medications?userId=${encodeURIComponent(userId)}`
      : "health/medications";
    return this.http.get(path).json();
  }

  async getMedication(id: string): Promise<Opened<Medication>> {
    return this.http.get(`health/medications/${id}`).json();
  }

  async addMedication(input: Partial<Medication>): Promise<Listed<Medication>> {
    return this.http.post("health/medications", { json: input }).json();
  }

  async updateMedication(id: string, input: Partial<Medication>): Promise<Listed<Medication>> {
    return this.http.patch(`health/medications/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteMedication(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/medications/${id}`).json();
  }

  // ---- Conditions ----
  async listConditions(userId?: string): Promise<Listed<Condition>[]> {
    const path = userId
      ? `health/conditions?userId=${encodeURIComponent(userId)}`
      : "health/conditions";
    return this.http.get(path).json();
  }

  async getCondition(id: string): Promise<Opened<Condition>> {
    return this.http.get(`health/conditions/${id}`).json();
  }

  async addCondition(input: Partial<Condition>): Promise<Listed<Condition>> {
    return this.http.post("health/conditions", { json: input }).json();
  }

  async updateCondition(id: string, input: Partial<Condition>): Promise<Listed<Condition>> {
    return this.http.patch(`health/conditions/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteCondition(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/conditions/${id}`).json();
  }

  // ---- Allergies ----
  async listAllergies(userId?: string): Promise<Listed<Allergy>[]> {
    const path = userId
      ? `health/allergies?userId=${encodeURIComponent(userId)}`
      : "health/allergies";
    return this.http.get(path).json();
  }

  async getAllergy(id: string): Promise<Opened<Allergy>> {
    return this.http.get(`health/allergies/${id}`).json();
  }

  async addAllergy(input: Partial<Allergy>): Promise<Listed<Allergy>> {
    return this.http.post("health/allergies", { json: input }).json();
  }

  async updateAllergy(id: string, input: Partial<Allergy>): Promise<Listed<Allergy>> {
    return this.http.patch(`health/allergies/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteAllergy(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/allergies/${id}`).json();
  }

  // ---- Vaccines ----
  async listImmunizations(userId?: string): Promise<Listed<Immunization>[]> {
    const path = userId
      ? `health/immunizations?userId=${encodeURIComponent(userId)}`
      : "health/immunizations";
    return this.http.get(path).json();
  }

  async getImmunization(id: string): Promise<Opened<Immunization>> {
    return this.http.get(`health/immunizations/${id}`).json();
  }

  async addImmunization(input: Partial<Immunization>): Promise<Listed<Immunization>> {
    return this.http.post("health/immunizations", { json: input }).json();
  }

  async updateImmunization(
    id: string,
    input: Partial<Immunization>,
  ): Promise<Listed<Immunization>> {
    return this.http.patch(`health/immunizations/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteImmunization(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/immunizations/${id}`).json();
  }

  // ---- Visits ----
  async listVisits(userId?: string): Promise<Listed<Encounter>[]> {
    const path = userId ? `health/visits?userId=${encodeURIComponent(userId)}` : "health/visits";
    return this.http.get(path).json();
  }

  async getVisit(id: string): Promise<Opened<Encounter>> {
    return this.http.get(`health/visits/${id}`).json();
  }

  async addVisit(input: Partial<Encounter>): Promise<Listed<Encounter>> {
    return this.http.post("health/visits", { json: input }).json();
  }

  async updateVisit(id: string, input: Partial<Encounter>): Promise<Listed<Encounter>> {
    return this.http.patch(`health/visits/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteVisit(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/visits/${id}`).json();
  }

  // ---- Check-ins ----
  async submitCheckIn(input: {
    cadence?: "daily" | "weekly" | "monthly";
    physical?: number;
    mental?: number;
    energy?: number;
    /** From 0, no pain, to 10. The others start at 1. */
    pain?: number;
    symptoms?: string[];
    freeText?: string;
    /** A random UUID. Sending the same one again changes that check-in instead of adding one. */
    draftId?: string;
  }): Promise<CheckIn> {
    return this.http.post("health/check-ins", { json: input }).json();
  }

  async listCheckIns(limit?: number): Promise<CheckIn[]> {
    const path = limit ? `health/check-ins?limit=${limit}` : "health/check-ins";
    return this.http.get(path).json();
  }

  async latestCheckIn(): Promise<CheckIn | null> {
    return this.http.get("health/check-ins/latest").json();
  }

  // ---- Family invites ----
  async createInvite(input: {
    proposedRelationship: RelationshipType;
    proposedBiologicalLink?: boolean;
  }): Promise<{
    id: string;
    state: string;
    expiresAt: string;
    proposedRelationship: RelationshipType;
    token: string;
  }> {
    return this.http.post("family/invites", { json: input }).json();
  }

  /** The ones that this person made. */
  async listInvites(): Promise<Array<{ id: string }>> {
    return this.http.get("family/invites").json();
  }

  async revokeInvite(id: string): Promise<{ state: string }> {
    return this.http.delete(`family/invites/${id}`).json();
  }

  async previewInvite(token: string): Promise<{
    id: string;
    state: string;
    proposedRelationship: RelationshipType;
    /** Blank if they have none. */
    senderFirstName: string;
    expiresAt: string;
  }> {
    return this.http.get(`family/invites/by-token/${token}`).json();
  }

  async acceptInvite(
    token: string,
    input?: { acceptedRelationship?: RelationshipType; biologicalLink?: boolean },
  ): Promise<{ state: string; relationship: RelationshipType }> {
    return this.http.post(`family/invites/by-token/${token}/accept`, { json: input ?? {} }).json();
  }

  async declineInvite(token: string): Promise<{ state: string }> {
    return this.http.post(`family/invites/by-token/${token}/decline`, { json: {} }).json();
  }

  // ---- Family relationships + grants ----
  async listRelationships(): Promise<
    Array<{
      id: string;
      type: RelationshipType;
      /** What this person said themselves, or null. */
      biologicalLink: boolean | null;
      visibility: string;
      doNotAlert: boolean;
      deceased: boolean;
      createdAt: string;
      relatedUser: { id: string; firstName: string; lastName: string | null } | null;
    }>
  > {
    return this.http.get("family/relationships").json();
  }

  async removeRelationship(id: string): Promise<{ ok: true; revokedGrants: number }> {
    return this.http.delete(`family/relationships/${id}`).json();
  }

  async listGrants(): Promise<unknown[]> {
    return this.http.get("family/grants").json();
  }

  async revokeGrant(id: string): Promise<{ ok: true }> {
    return this.http.delete(`family/grants/${id}`).json();
  }

  // ---- Alerts ----
  async sendAlert(input: {
    type: "hereditary_risk" | "general_health_update" | "wellness_trend" | "emergency";
    topic: string;
    recipientUserIds: string[];
    disclosureMode?: "anonymous" | "relationship_only" | "partial" | "identified";
    personalNote?: string;
  }): Promise<{
    id: string;
    state: string;
    sentAt: string | null;
    recipients: Array<{ recipientUserId: string }>;
    skipped: Array<{ rid: string; error: string }>;
  }> {
    return this.http.post("family/alerts", { json: input }).json();
  }

  async listSentAlerts(): Promise<unknown[]> {
    return this.http.get("family/alerts").json();
  }

  async listAlertInbox(): Promise<unknown[]> {
    return this.http.get("family/alerts/inbox").json();
  }

  async acknowledgeAlert(id: string): Promise<{ ok: true }> {
    return this.http.post(`family/alerts/${id}/ack`, { json: {} }).json();
  }

  /** POST /exports/doctor-packet — returns a Blob (PDF). */
  async generateDoctorPacket(input?: {
    reason?: string;
    includeMedications?: boolean;
    includeConditions?: boolean;
  }): Promise<Blob> {
    return this.http.post("exports/doctor-packet", { json: input ?? {} }).blob();
  }

  // ---- Vault ----
  async uploadDocument(args: {
    file: Blob | File;
    kind?: string;
    title?: string;
    sensitivity?: "standard" | "sensitive";
  }): Promise<{
    id: string;
    kind: string;
    title: string;
    storageKey: string;
    contentType: string;
    sizeBytes: number;
    extractionState: string;
    createdAt: string;
  }> {
    const fd = new FormData();
    fd.append("file", args.file as Blob, (args.file as File).name ?? "upload");
    if (args.kind) fd.append("kind", args.kind);
    if (args.title) fd.append("title", args.title);
    if (args.sensitivity) fd.append("sensitivity", args.sensitivity);
    // On a slow connection this takes minutes. The server gives up on uploads that
    // stop moving.
    return this.http.post("vault/documents", { body: fd, timeout: UPLOAD_TIMEOUT_MS }).json();
  }

  async listDocuments(): Promise<StoredDocument[]> {
    return this.http.get("vault/documents").json();
  }

  async getDocument(id: string): Promise<StoredDocument> {
    return this.http.get(`vault/documents/${id}`).json();
  }

  async acceptDocumentExtraction(id: string): Promise<{ ok: true; extractionState: string }> {
    return this.http.post(`vault/documents/${id}/extraction/accept`, { json: {} }).json();
  }

  // ---- Wearables ----
  async ingestWearableSamples(
    samples: Array<{
      source: "apple_health" | "google_health_connect" | "fitbit" | "garmin" | "oura" | "manual";
      metric: string;
      value: number;
      unit?: string;
      capturedAt: string;
    }>,
  ): Promise<{ count: number }> {
    return this.http.post("wearables/samples", { json: { samples } }).json();
  }

  async wearableSummary(daysBack = 7): Promise<{
    since: string;
    until: string;
    sampleCount: number;
    metrics: Record<
      string,
      { count: number; min: number; max: number; avg: number; lastValue: number; lastAt: string }
    >;
  }> {
    return this.http.get(`wearables/summary?days=${daysBack}`).json();
  }

  // ---- Audit ----
  async listAudit(opts?: {
    limit?: number;
    cursor?: string;
    eventType?: string;
    scope?: "mine" | "by_me";
  }): Promise<{
    items: Array<{
      eventId: string;
      eventType: string;
      subjectId: string;
      /** Whether the user did it. */
      byMe: boolean;
      targetUserId: string;
      fromState: string | null;
      toState: string | null;
      metadata: Record<string, unknown>;
      policyVersion: string;
      requestSource: string;
      clientIp: string | null;
      createdAt: string;
    }>;
    nextCursor: string | null;
  }> {
    const qs = new URLSearchParams();
    if (opts?.limit) qs.set("limit", String(opts.limit));
    if (opts?.cursor) qs.set("cursor", opts.cursor);
    if (opts?.eventType) qs.set("eventType", opts.eventType);
    if (opts?.scope) qs.set("scope", opts.scope);
    const path = qs.toString() ? `audit?${qs}` : "audit";
    return this.http.get(path).json();
  }
}

/** True if a sign-in or sign-up code could not be emailed, so none will arrive. */
export async function isEmailUnavailable(err: unknown): Promise<boolean> {
  return hasStatus(err, 503) && (await errorCode(err.response)) === "email_unavailable";
}

/**
 * How to confirm that it is them, if a request failed for lack of that. Then call
 * confirmFreshAuth and send the request again. Null for any other failure.
 */
export async function freshAuthMethod(err: unknown): Promise<FreshAuthMethod | null> {
  if (!hasStatus(err, 403)) return null;
  const body = await errorBody(err.response);
  if (body?.error !== "fresh_auth_required" || !Array.isArray(body.methods)) return null;
  return body.methods.includes("totp") ? "totp" : "email";
}

/** How long the API asks to wait. Its limits are per minute. */
function secondsToWait(response: Response): number {
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isInteger(seconds) && seconds > 0 ? seconds : 60;
}

/** The seconds until another try makes sense, if there were too many. Null otherwise. */
export function waitAfter(err: unknown): number | null {
  return hasStatus(err, 429) ? secondsToWait(err.response) : null;
}

/** Why signing in or up with an emailed code failed. */
export type CodeProblem =
  /** Wrong, used or too old. */
  | "wrong_code"
  | "account_exists"
  /** See `waitAfter`. */
  | "too_many"
  /** Something else that was sent, such as a name. The code can still be used. */
  | "refused"
  /** No answer, or none of the API's own: it may have worked. */
  | "unknown";

export async function codeProblem(err: unknown): Promise<CodeProblem> {
  if (hasStatus(err, 401)) return "wrong_code";
  if ((await accountProblem(err)) === "account_exists") return "account_exists";
  if (hasStatus(err, 429)) return "too_many";
  if (hasStatus(err, 400) || hasStatus(err, 403)) return "refused";
  return "unknown";
}

const ACCOUNT_PROBLEMS = [
  /** A text is newer than the one that they agreed to. Nothing was saved, and nothing ended. */
  "text_changed",
  "account_exists",
  "adults_only",
  "country_closed",
  /** The sign-up in this browser has ended, or there never was one. */
  "no_signup",
  /** The sign-up in this browser is for another address now, and goes on. */
  "signup_replaced",
  /** In another tab or on another device. */
  "already_set_up",
] as const;
export type AccountProblem = (typeof ACCOUNT_PROBLEMS)[number];

/** Why the API refused to make, finish or change an account. Null for other failures. */
export async function accountProblem(err: unknown): Promise<AccountProblem | null> {
  if (!hasStatus(err, 403) && !hasStatus(err, 404) && !hasStatus(err, 409) && !hasStatus(err, 422))
    return null;
  const code = await errorCode(err.response);
  return ACCOUNT_PROBLEMS.find((problem) => problem === code) ?? null;
}

/** What the doctor packet can't show, in words for the person. Null for other failures. */
export async function packetProblem(err: unknown): Promise<string | null> {
  if (!hasStatus(err, 422)) return null;
  const body = await errorBody(err.response);
  const known = body?.error === "packet_unprintable_text" && typeof body.message === "string";
  return known ? (body.message as string) : null;
}

/** Why a code from the authenticator app was refused. */
export type SecondStepProblem =
  | "wrong_code"
  | "wrong_recovery_code"
  | "two_codes_needed"
  | "sign_in_again"
  | "setup_ended"
  /** The request failed for another reason, such as no connection. */
  | "unknown";

/** For the texts `secondStep.problem.*` in @familia/copy. `entered` is what was sent. */
export async function secondStepProblem(err: unknown, entered: string): Promise<SecondStepProblem> {
  if (!hasStatus(err, 400) && !hasStatus(err, 401)) return "unknown";
  const known = ["wrong_code", "two_codes_needed", "sign_in_again", "setup_ended"] as const;
  const code = await errorCode(err.response);
  const problem = known.find((one) => one === code) ?? "unknown";
  const recovery = secondStepCodeKind(normalizeSignInCode(entered)) === "recovery";
  return problem === "wrong_code" && recovery ? "wrong_recovery_code" : problem;
}

/** True if a request was refused with this `error`. */
export async function isProblem(err: unknown, error: "codes_ended" | "link_ended") {
  return hasStatus(err, 400) && (await errorCode(err.response)) === error;
}

/** True if a request was refused because the person may not do that, or not any more. */
export function isForbidden(err: unknown): boolean {
  return hasStatus(err, 403);
}

/** True if a request failed because something changed meanwhile, on another device. */
export function isConflict(err: unknown): boolean {
  return hasStatus(err, 409);
}

/**
 * True if a request that failed may have done its work all the same: no answer came, or one that
 * says nothing about that, such as from a load balancer. Only a refusal by the API is a clear no.
 */
export function mayHaveWorked(err: unknown): boolean {
  if (!(err instanceof HTTPError)) return true;
  const { status } = err.response;
  return status >= 500 || status === 408;
}

/** True if a request failed because nobody is signed in. */
export function isUnauthorized(err: unknown): boolean {
  return hasStatus(err, 401);
}

/** True if a request failed because the thing does not exist, or not any more. */
export function isNotFound(err: unknown): boolean {
  return hasStatus(err, 404);
}

/** True if a request failed because a file was too large, whichever server said so. */
export function isTooLarge(err: unknown): boolean {
  return hasStatus(err, 413);
}

function hasStatus(err: unknown, status: number): err is HTTPError {
  return err instanceof HTTPError && err.response.status === status;
}

/** The API's `error` code, or undefined if something else answered, such as a load balancer. */
async function errorCode(response: Response): Promise<unknown> {
  return (await errorBody(response))?.error;
}

type ErrorBody = { error?: unknown; methods?: unknown; message?: unknown };

async function errorBody(response: Response): Promise<ErrorBody | null> {
  try {
    return (await response.clone().json()) as ErrorBody | null;
  } catch {
    return null;
  }
}

/** People may type a code with spaces, hyphens or lower case letters. */
function withPlainCode<T extends { code: string }>(input: T): T {
  return { ...input, code: normalizeSignInCode(input.code) };
}

function randomUuid(): string {
  // SDK runs in browser + React Native; both expose crypto.randomUUID under modern targets.
  // RN < 0.74 may need an explicit polyfill (e.g., react-native-get-random-values + uuid).
  const c =
    typeof globalThis !== "undefined"
      ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
      : undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  // Fallback — unique enough for idempotency keys, not RFC 4122.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
