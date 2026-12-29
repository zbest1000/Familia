// Typed FAMILIA API client. Used by apps/web and apps/mobile.
// Built on ky for HTTP. Hand-rolled until the OpenAPI generation pipeline lands.

import { ageGroup, normalizeSignInCode, secondStepCodeKind } from "@familia/domain";
import ky, { HTTPError, type KyInstance } from "ky";

import type {
  AccountConsent,
  Allergy,
  AnswerKey,
  AutomaticReminderKind,
  BroughtIn,
  CareTeamFields,
  CareTeamMember,
  CheckIn,
  CheckupChanges,
  Checkups,
  ComingDoses,
  Condition,
  CountryCode,
  CycleAnswers,
  CycleCalendar,
  CycleDay,
  CycleSettings,
  DoctorNote,
  DoctorNotes,
  DoctorShare,
  DoctorShareChoices,
  DoctorShareInput,
  DoctorShares,
  DoctorShareSecret,
  DoctorView,
  DoseHistory,
  DoseSchedule,
  DoseState,
  EmergencyCandidate,
  EmergencyCardInput,
  EmergencyChoice,
  EmergencyToCheck,
  EmergencyView,
  Encounter,
  EndsAnswers,
  FamilyHistoryEntry,
  FamilyHistoryInput,
  FamilySharingInput,
  GuardianNoticeKind,
  GuardianRelationship,
  HealthAnswersInput,
  HealthProfile,
  Immunization,
  ImportedMeasurement,
  InsurancePlan,
  LabResult,
  LateDose,
  LateMark,
  LateUndo,
  ListedPlan,
  Measurement,
  Medication,
  MedicationDay,
  NewCheckup,
  NewCheckupDate,
  NoneStatement,
  NoticeKind,
  PacketChoices,
  PacketInput,
  PersonSharing,
  PlanSide,
  Pregnancy,
  PregnancyBasis,
  PregnancyCheckIn,
  PregnancyCheckInInput,
  PregnancyEndReason,
  RefillInput,
  RelationshipAnswer,
  ReminderInput,
  ReminderPlan,
  Reminders,
  ReminderSwitches,
  SensitiveToShare,
  SexualHealthChanges,
  SharedBy,
  SharedContents,
  SharedKind,
  SharingChoices,
  SharingView,
  UnprintablePlace,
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

/**
 * What was said in a new record. `draftId` is a random UUID: sending the same one again gets
 * the record that is saved, instead of a second one. If that says something else, nothing is
 * changed: see `savedAlready`.
 */
export type NewRecord<T> = Partial<T> & { draftId?: string };

/**
 * What to change in a record. `ifUpdatedAt` is the `updatedAt` of the record that the person
 * looked at: if it was changed since, nothing is saved. See `changedSince`.
 */
export type RecordChange<T> = Partial<T> & { ifUpdatedAt?: string };

/** What a form says about a weight, blood pressure or heart rate. The kind can't change later. */
export type MeasurementInput = Pick<Measurement, "reading" | "measuredOn" | "notes">;
/** What to correct in a check-in. */
export type CheckInChange = RecordChange<
  Pick<CheckIn, "physical" | "mental" | "energy" | "pain" | "symptoms" | "freeText">
>;
/** What a form says about an insurance plan. `isPrimary` can only be given to another plan. */
export type InsurancePlanInput = Partial<
  Omit<
    InsurancePlan,
    | ("id" | "profileId" | "isPrimary" | "memberIdUnreadable")
    | ("source" | "createdAt" | "updatedAt")
  >
> & { isPrimary?: true };

/** The version of the text about showing a name and age, as the person was shown it. */
export type FamilyAgreement = { family_name_age: string };

/** Names only: the age comes once both have agreed. */
export type ProposedFamily = {
  id: string;
  name: string;
  userId: string;
  firstName: string;
  lastName: string | null;
  /** The other person has yet to answer. */
  iAgreed: boolean;
};

export type Family = {
  id: string;
  name: string;
  isCreator: boolean;
  creatorFirstName: string;
  /** How many people wait for an answer. Null for anyone but the creator. */
  openRequests: number | null;
  /** The creator asks this person to take over: for `answerFamilyOffer`. */
  offerId: string | null;
  /**
   * Whom the creator has asked to take over, until they answer or leave: one of `familyPeople`.
   * Null for anyone but the creator. After a no, the creator gets the notice `handover_declined`.
   */
  offeredToUserId: string | null;
};

export type FamilyPerson = {
  userId: string;
  firstName: string;
  lastName: string | null;
  /** In years. Null for someone who left, or if there is a block. */
  age: number | null;
  /** `ended` for 30 days after someone left or was removed, with the name that they had then. */
  state: "member" | "ended";
};

/** Someone who asks to join a family of this person. */
export type JoinRequest = Omit<FamilyPerson, "userId" | "state"> & {
  id: string;
  iBlockedThem: boolean;
};

/** What this person and someone in their families say about each other. */
export type FamilyAnswers = {
  mine: {
    type: RelationshipAnswer | null;
    /** The other person never learns this. */
    biologicalLink: boolean | null;
  };
  theirs: RelationshipAnswer | null;
  /** What `mine` would be, going by `theirs`. Never saved unless the person confirms it. */
  suggested: RelationshipAnswer | null;
  /** This person gets no alerts from them. They are not told. */
  muted: boolean;
};

/** Someone in one of this person's families, in the tree that this person sees. */
export type TreePerson = Pick<FamilyPerson, "userId" | "firstName" | "lastName"> &
  Pick<FamilyAnswers, "theirs" | "suggested"> & {
    age: number;
    /** What they are to this person, as this person said it. */
    mine: RelationshipAnswer | null;
  };

export type BlockedPerson = {
  userId: string;
  /** As this person saw it when they blocked them, or null if they could not see it. */
  firstName: string | null;
  lastName: string | null;
  blockedAt: string;
};

/** The address has a secret after the "#". Never log it or send it to a server. */
export type FamilyLink = { url: string; expiresAt: string };

export type Notice = {
  id: string;
  kind: NoticeKind;
  familyId: string | null;
  createdAt: string;
  seenAt: string | null;
};

type AboutAccount = {
  consents: AccountConsent[];
  familyEnabled: boolean;
  /** A test version. Only there may the app show what no doctor has reviewed yet. */
  testersOnly: boolean;
};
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
    | ({ accountState: "needs_consent" | "consent_withdrawn" | "needs_guardian" } & WhoTheyAre &
        HasDetails)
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

/**
 * Only what this page changes: anything else in it could undo what another tab saved.
 * An answer is "answered", "unknown" or "declined". To make it "not answered", clear it.
 */
export type HealthProfileChanges = {
  answers?: HealthAnswersInput;
  clear?: AnswerKey[];
  /** `at` of each answer that the page knows, or null. If one is another by now, nothing is saved. */
  since?: Partial<Record<AnswerKey, string | null>>;
  /** A screen of "Your health" that was shown, from 1 to 7. */
  seen?: number;
  dismissPrompt?: true;
  /** Which of `endedAnswers` the person has been told about. */
  endedSeen?: NoneStatement[];
};

/** `ageAtDiagnosis` left out is "not answered". */
export type NewFamilyHistory = Pick<FamilyHistoryInput, "relative" | "condition"> &
  Partial<Pick<FamilyHistoryInput, "ageAtDiagnosis">> & {
    /** A random ID that the form keeps, so that sending it again changes nothing. */
    draftId?: string;
  };

export type SigninVerifyInput = {
  challengeId: string;
  code: string;
};

/** The names of the kinds of record that come from other systems, as the website's pages. */
export type ConnectKind =
  | "allergies"
  | "medications"
  | "conditions"
  | "vaccines"
  | "visits"
  | "results";

/** Allergies are always the first. */
export type ConnectKindCounts = { kind: ConnectKind; count: number }[];
export type ConnectMissing = {
  unreadable: ConnectKindCounts;
  /** These, or some of them, could not be asked for. Not the same as "there are none". */
  notRead: ConnectKind[];
  cutOff: ConnectKind[];
};

/** The permission to read the person's records in one other system. */
export type HealthConnection = {
  id: string;
  /** Which of the `systems`. */
  system: string;
  /** Null if it is not offered any more. */
  name: string | null;
  /** Whose records they are, as that system says. Null if it can't be read any more. */
  patient: { name: string | null; birthDate: string | null } | null;
  isPersonConfirmed: boolean;
  /** Another birth date than in the account. Nothing can be brought in. */
  isOtherBirthDate: boolean;
  mustSignInAgain: boolean;
  lastImportAt: string | null;
  /** What the last import could not bring in. Null if nothing is missing, or before it. */
  missing: ConnectMissing | null;
};
export type HealthConnections = {
  /** What can be connected. */
  systems: { id: string; name: string }[];
  connections: HealthConnection[];
  /** How many records wait to be checked. */
  toCheck: number;
};

export type ConnectImport = ConnectMissing & {
  added: number;
  changed: number;
  unchanged: number;
  removedBefore: number;
  withdrawn: ConnectKindCounts;
  otherPerson: ConnectKindCounts;
  saysNoAllergies: boolean;
  endedAnswers: NoneStatement[];
};

type ImportedRecord = Listed<{
  id: string;
  source: string;
  status: string;
  sensitivity: string;
  createdAt: string;
  updatedAt: string;
}>;
/** A record that came from another system, and that the person has not checked yet. */
export type RecordToCheck = {
  kind: ConnectKind;
  record: ImportedRecord;
  /** Null if the system is not offered any more. */
  system: string | null;
  hasDoubts: boolean;
};
export type OpenedToCheck = Omit<RecordToCheck, "hasDoubts" | "record"> & {
  record: Opened<ImportedRecord>;
  /** The system says that it was entered by mistake. It can only be removed. */
  isWithdrawn: boolean;
  /** The system does not say whose record it is. */
  isOwnerMissing: boolean;
  hasDoubts: boolean;
  /** What the system sent, in words. */
  lines: { label: string; texts: string[]; isDoubtful: boolean }[];
  next: { kind: ConnectKind; id: string } | null;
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
  /** How many times to retry transient failures, when reading or signing out. */
  retry?: number;
};

const UPLOAD_TIMEOUT_MS = 5 * 60_000;
/** It may have to wait for the PDFs of others. */
const PACKET_TIMEOUT_MS = 90_000;
// The API asks another system for up to 40 seconds, and then saves.
const IMPORT_TIMEOUT_MS = 70_000;

/** For a DELETE that ends a session or a sign-up. A second one does no harm. */
const REPEATABLE = { retry: { methods: ["delete"] } };

/** Without this, the API refuses to delete a record. */
const FOR_GOOD = { searchParams: { permanent: "true" } };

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
        // Only what reads. A DELETE may have worked although its answer was lost, and the
        // second one would then say that there is nothing to remove. See also REPEATABLE.
        methods: ["get", "head"],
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
            // Too many PDFs doesn't mean too many requests: the rest of the app works.
            if (response.status === 429 && (await errorCode(response)) !== TOO_MANY_PACKETS) {
              opts.onTooMany?.(secondsToWait(response));
            }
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
    await this.http.delete("auth/signout", REPEATABLE);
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
    await this.http.delete("web/auth/signup", REPEATABLE);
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
    await this.http.delete("web/auth/session", REPEATABLE);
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

  /** Leaves all families, and ends all requests to join one. */
  async withdrawNameAndAge(): Promise<void> {
    await this.http.delete("account/consents/family_name_age");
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

  async addMedication(input: NewRecord<Medication>): Promise<Listed<Medication> & EndsAnswers> {
    return this.http.post("health/medications", { json: input }).json();
  }

  /** `timeZone` is where the person is now: a pause or a stop ends the dose times there. */
  async updateMedication(
    id: string,
    input: RecordChange<Medication> & { timeZone?: string },
  ): Promise<Listed<Medication> & EndsAnswers> {
    return this.http.patch(`health/medications/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteMedication(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/medications/${id}`, FOR_GOOD).json();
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

  async addCondition(input: NewRecord<Condition>): Promise<Listed<Condition> & EndsAnswers> {
    return this.http.post("health/conditions", { json: input }).json();
  }

  async updateCondition(
    id: string,
    input: RecordChange<Condition>,
  ): Promise<Listed<Condition> & EndsAnswers> {
    return this.http.patch(`health/conditions/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteCondition(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/conditions/${id}`, FOR_GOOD).json();
  }

  // ---- Health answers and family history ----
  /** All answers, the family history, and which screens were shown. */
  async getHealthProfile(): Promise<HealthProfile> {
    return this.http.get("health-profile").json();
  }

  /**
   * Saves all of it or nothing, and returns everything as it is now. 409 `has_records` for "I
   * have none" beside a record of one, which also counts if a tab doesn't show it yet.
   */
  async changeHealthProfile(changes: HealthProfileChanges): Promise<HealthProfile> {
    return this.http.patch("health-profile", { json: changes }).json();
  }

  /**
   * Sent again with the same `draftId`, it returns the entry as it is now, or 409 `draft_used`
   * if that was deleted since. 409 `too_many_entries` after 50.
   */
  async addFamilyHistory(input: NewFamilyHistory): Promise<FamilyHistoryEntry & EndsAnswers> {
    return this.http.post("family-history", { json: input }).json();
  }

  async updateFamilyHistory(
    id: string,
    input: Partial<FamilyHistoryInput>,
  ): Promise<FamilyHistoryEntry> {
    return this.http.patch(`family-history/${id}`, { json: input }).json();
  }

  /** For good. 404 if it is gone already. */
  async deleteFamilyHistory(id: string): Promise<{ ok: true }> {
    return this.http.delete(`family-history/${id}`).json();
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

  async addAllergy(input: NewRecord<Allergy>): Promise<Listed<Allergy> & EndsAnswers> {
    return this.http.post("health/allergies", { json: input }).json();
  }

  async updateAllergy(
    id: string,
    input: RecordChange<Allergy>,
  ): Promise<Listed<Allergy> & EndsAnswers> {
    return this.http.patch(`health/allergies/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteAllergy(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/allergies/${id}`, FOR_GOOD).json();
  }

  // ---- Weight, blood pressure and resting heart rate ----
  /** All of them, the newest day first. */
  async listMeasurements(): Promise<Measurement[]> {
    return this.http.get("health/measurements").json();
  }

  async getMeasurement(id: string): Promise<Measurement> {
    return this.http.get(`health/measurements/${id}`).json();
  }

  /** As with other records, `savedAlready` tells what became of a draft that was sent before. */
  async addMeasurement(input: MeasurementInput & { draftId?: string }): Promise<Measurement> {
    return this.http.post("health/measurements", { json: input }).json();
  }

  async updateMeasurement(
    id: string,
    input: Partial<MeasurementInput> & { ifUpdatedAt?: string },
  ): Promise<Measurement> {
    return this.http.patch(`health/measurements/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteMeasurement(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/measurements/${id}`, FOR_GOOD).json();
  }

  // ---- Insurance ----
  /** The main plan of each type first. Only the end of each member ID. */
  async listInsurancePlans(): Promise<ListedPlan[]> {
    return this.http.get("health/insurance-plans").json();
  }

  /** With the whole member ID. Never log it. */
  async getInsurancePlan(id: string): Promise<InsurancePlan> {
    return this.http.get(`health/insurance-plans/${id}`).json();
  }

  /** A side of the card, if the plan has a photo of it: `frontPhotoId` or `backPhotoId`. */
  async insurancePhoto(id: string, side: PlanSide): Promise<Blob> {
    const timeout = UPLOAD_TIMEOUT_MS;
    return this.http.get(`health/insurance-plans/${id}/photos/${side}`, { timeout }).blob();
  }

  /** As with other records, `savedAlready` tells what became of a draft that was sent before. */
  async addInsurancePlan(input: InsurancePlanInput & { draftId?: string }): Promise<InsurancePlan> {
    return this.http.post("health/insurance-plans", { json: input }).json();
  }

  async updateInsurancePlan(
    id: string,
    input: InsurancePlanInput & { ifUpdatedAt?: string },
  ): Promise<InsurancePlan> {
    return this.http.patch(`health/insurance-plans/${id}`, { json: input }).json();
  }

  /** For good. The photos stay in the vault. */
  async deleteInsurancePlan(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/insurance-plans/${id}`, FOR_GOOD).json();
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

  async addImmunization(input: NewRecord<Immunization>): Promise<Listed<Immunization>> {
    return this.http.post("health/immunizations", { json: input }).json();
  }

  async updateImmunization(
    id: string,
    input: RecordChange<Immunization>,
  ): Promise<Listed<Immunization>> {
    return this.http.patch(`health/immunizations/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteImmunization(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/immunizations/${id}`, FOR_GOOD).json();
  }

  // ---- Visits ----
  async listVisits(userId?: string): Promise<Listed<Encounter>[]> {
    const path = userId ? `health/visits?userId=${encodeURIComponent(userId)}` : "health/visits";
    return this.http.get(path).json();
  }

  async getVisit(id: string): Promise<Opened<Encounter>> {
    return this.http.get(`health/visits/${id}`).json();
  }

  async addVisit(input: NewRecord<Encounter>): Promise<Listed<Encounter>> {
    return this.http.post("health/visits", { json: input }).json();
  }

  async updateVisit(id: string, input: RecordChange<Encounter>): Promise<Listed<Encounter>> {
    return this.http.patch(`health/visits/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteVisit(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/visits/${id}`, FOR_GOOD).json();
  }

  // ---- Lab results ----
  async listLabResults(userId?: string): Promise<Listed<LabResult>[]> {
    const path = userId
      ? `health/lab-results?userId=${encodeURIComponent(userId)}`
      : "health/lab-results";
    return this.http.get(path).json();
  }

  async getLabResult(id: string): Promise<Opened<LabResult>> {
    return this.http.get(`health/lab-results/${id}`).json();
  }

  async addLabResult(input: NewRecord<LabResult>): Promise<Listed<LabResult>> {
    return this.http.post("health/lab-results", { json: input }).json();
  }

  async updateLabResult(id: string, input: RecordChange<LabResult>): Promise<Listed<LabResult>> {
    return this.http.patch(`health/lab-results/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteLabResult(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/lab-results/${id}`, FOR_GOOD).json();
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
    /**
     * A random UUID. Sending the same one again changes that check-in instead of adding one. If
     * it was corrected by its ID, it is refused instead: see `changedSince`.
     */
    draftId?: string;
    /**
     * Which try with this `draftId` it is, from 1. An earlier one that arrives after a later
     * one changes nothing.
     */
    draftTry?: number;
    /**
     * When they answered, for one that is sent later. Only with a `draftId`, at most 8 days ago.
     * If that check-in was deleted since, it does not come back: 409 `was_removed`.
     */
    answeredAt?: string;
  }): Promise<CheckIn> {
    return this.http.post("health/check-ins", { json: input }).json();
  }

  /** The newest ones first, at most 200. `from` and `until` are moments, and both count. */
  async listCheckIns(
    limit?: number,
    period: { from?: string; until?: string } = {},
  ): Promise<CheckIn[]> {
    const searchParams = { ...(limit && { limit }), ...period };
    return this.http.get("health/check-ins", { searchParams }).json();
  }

  async getCheckIn(id: string): Promise<CheckIn> {
    return this.http.get(`health/check-ins/${id}`).json();
  }

  /** Null takes an answer back, and a missing one stays. When it was done never changes. */
  async updateCheckIn(id: string, input: CheckInChange): Promise<CheckIn> {
    return this.http.patch(`health/check-ins/${id}`, { json: input }).json();
  }

  /** For good. */
  async deleteCheckIn(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/check-ins/${id}`, FOR_GOOD).json();
  }

  async latestCheckIn(): Promise<CheckIn | null> {
    return this.http.get("health/check-ins/latest").json();
  }

  // ---- Families ----
  /**
   * `draftId`: a random UUID. With the same one again, the answer is the family that it made the
   * first time, and nothing else happens. If that one is over for this person, 409 `family_ended`.
   */
  async createFamily(
    name: string,
    accept: FamilyAgreement,
    draftId?: string,
  ): Promise<{ id: string }> {
    return this.http.post("families", { json: { name, accept, draftId } }).json();
  }

  async listFamilies(): Promise<Family[]> {
    return this.http.get("families").json();
  }

  /** Families of two that wait for both people to agree. Made from connections by invite. */
  async proposedFamilies(): Promise<ProposedFamily[]> {
    return this.http.get("families/proposed").json();
  }

  /**
   * `open` once both have. 409 `text_changed` for an older text, `too_many_families`, or
   * `already_open` if the other person has just agreed too.
   */
  async agreeToFamily(id: string, accept: FamilyAgreement): Promise<{ state: "open" | "waiting" }> {
    return this.http.post(`families/proposed/${id}/agree`, { json: { accept } }).json();
  }

  /** Also after agreeing, until it opens: then 409 `already_open`. The other isn't told. */
  async declineProposedFamily(id: string): Promise<void> {
    await this.http.delete(`families/proposed/${id}`);
  }

  /** Everyone but this person. */
  async familyPeople(id: string): Promise<FamilyPerson[]> {
    return this.http.get(`families/${id}/people`).json();
  }

  /** The link before it stops working. */
  async createFamilyLink(id: string): Promise<FamilyLink> {
    return this.http.post(`families/${id}/link`).json();
  }

  /** The link that works now. 404 if there is none. */
  async familyLink(id: string): Promise<FamilyLink> {
    return this.http.get(`families/${id}/link`).json();
  }

  async endFamilyLink(id: string): Promise<void> {
    await this.http.delete(`families/${id}/link`);
  }

  /**
   * What a link opens. Works before signing in, but then `someoneYouBlocked` and `wasMember`
   * are missing. `someoneYouBlocked` is false for a member, and can be if the other person
   * blocked this one too: never say that nobody they blocked is there. `wasMember`: they were
   * in this family, and are not now. Then it is only true for whoever manages the family, so
   * if it is false, show WAS_MEMBER_NOTE from @familia/copy.
   */
  async previewFamily(token: string): Promise<{
    name: string;
    creatorFirstName: string;
    members: number;
    someoneYouBlocked?: boolean;
    wasMember?: boolean;
  }> {
    return this.http.post("families/preview", { json: { token } }).json();
  }

  async askToJoin(
    token: string,
    accept: FamilyAgreement,
  ): Promise<{ state: "waiting"; requestId: string } | { state: "member"; familyId: string }> {
    return this.http.post("families/requests", { json: { token, accept } }).json();
  }

  /** The families that this person asked to join, and that have not answered. */
  async myJoinRequests(): Promise<Array<{ id: string; familyName: string; expiresAt: string }>> {
    return this.http.get("families/requests/mine").json();
  }

  async cancelJoinRequest(requestId: string): Promise<void> {
    await this.http.delete(`families/requests/${requestId}`);
  }

  /** Who asks to join a family of this person. */
  async joinRequests(id: string): Promise<JoinRequest[]> {
    return this.http.get(`families/${id}/requests`).json();
  }

  async answerJoinRequest(id: string, requestId: string, approve: boolean): Promise<void> {
    await this.http.post(`families/${id}/requests/${requestId}`, { json: { approve } });
  }

  async leaveFamily(id: string): Promise<void> {
    await this.http.delete(`families/${id}/me`);
  }

  /** If the family has a link, a new one replaces it. */
  async removeFamilyMember(id: string, userId: string): Promise<void> {
    await this.http.delete(`families/${id}/people/${userId}`);
  }

  /** Asks a member to take over. They see it as `offerId`. */
  async offerFamily(id: string, userId: string): Promise<void> {
    await this.http.post(`families/${id}/handover`, { json: { userId } });
  }

  /** Whoever was asked is not told. Again, it changes nothing. 404 once they have accepted. */
  async takeBackFamilyOffer(id: string): Promise<void> {
    await this.http.delete(`families/${id}/handover`);
  }

  async answerFamilyOffer(offerId: string, accept: boolean): Promise<void> {
    await this.http.post(`families/handovers/${offerId}`, { json: { accept } });
  }

  async closeFamily(id: string): Promise<void> {
    await this.http.delete(`families/${id}`);
  }

  /** What this person lets others see of their records. */
  async sharingChoices(): Promise<SharingChoices> {
    return this.http.get("sharing").json();
  }

  /** For everyone in a family that `people` names. Without kinds, it ends. */
  async shareWithFamily(input: FamilySharingInput): Promise<void> {
    await this.http.put("sharing/family", { json: input });
  }

  /**
   * For one member, instead of what the family gets. Null: they get what the family gets again.
   * 404 if the two are in no family together, or not any more. See also `haveItemsChanged`.
   */
  async shareWithPerson(userId: string, setting: PersonSharing | null): Promise<void> {
    await this.http.put("sharing/person", { json: { userId, setting } });
  }

  /** Everything, with everyone, at once. */
  async stopSharing(): Promise<void> {
    await this.http.post("sharing/stop");
  }

  /** This person's sensitive records, to choose from one by one. */
  async sensitiveToShare(): Promise<SensitiveToShare[]> {
    return this.http.get("sharing/sensitive").json();
  }

  /** One kind of this person's records as someone else sees them. 404 if they don't. */
  async previewShared(userId: string, kind: SharedKind): Promise<SharedContents> {
    return this.http.post("sharing/preview", { json: { userId, kind } }).json();
  }

  /** Who looked at what this person shares, newest first. */
  async sharingViews(): Promise<SharingView[]> {
    return this.http.get("sharing/views").json();
  }

  /** Who shares records with this person. */
  async sharedWithMe(): Promise<SharedBy[]> {
    return this.http.get("sharing/with-me").json();
  }

  /** One kind of what someone shares with this person, who is then in their log. */
  async readShared(userId: string, kind: SharedKind): Promise<SharedContents> {
    return this.http.post("sharing/read", { json: { userId, kind } }).json();
  }

  /** 404, as for all of these, for someone who is in none of this person's families. */
  async familyAnswers(userId: string): Promise<FamilyAnswers> {
    return this.http.get(`families/people/${userId}`).json();
  }

  /** The others in this family, with how they are related to this person and to nobody else. */
  async familyTree(id: string): Promise<TreePerson[]> {
    return this.http.get(`families/${id}/tree`).json();
  }

  /**
   * How they are related to this person. Null takes back all that was said. Leave out
   * `biologicalLink` to keep it as it is.
   */
  async setRelationship(
    userId: string,
    answer: { type: RelationshipAnswer | null; biologicalLink?: boolean | null },
  ): Promise<void> {
    await this.http.put(`families/people/${userId}/relationship`, { json: answer });
  }

  /** Whether this person gets no alerts from them. */
  async setMuted(userId: string, muted: boolean): Promise<void> {
    await this.http.put(`families/people/${userId}/mute`, { json: { muted } });
  }

  // ---- Blocks ----
  /** Also works for someone who has left. 404 for anyone they were never connected with. */
  async blockPerson(userId: string): Promise<void> {
    await this.http.post("blocks", { json: { userId } });
  }

  async listBlocks(): Promise<BlockedPerson[]> {
    return this.http.get("blocks").json();
  }

  async unblockPerson(userId: string): Promise<void> {
    await this.http.delete(`blocks/${userId}`);
  }

  // ---- Notices ----
  /** The newest ones. `unseen` counts all. */
  async listNotices(): Promise<{ unseen: number; notices: Notice[] }> {
    return this.http.get("notices").json();
  }

  async markNoticeSeen(id: string): Promise<void> {
    await this.http.post(`notices/${id}/seen`);
  }

  // ---- Family relationships + grants ----
  async listRelationships(): Promise<
    Array<{
      id: string;
      type: RelationshipAnswer;
      /** What this person said themselves, or null. */
      biologicalLink: boolean | null;
      visibility: string;
      doNotAlert: boolean;
      deceased: boolean;
      createdAt: string;
      relatedUser: { id: string; firstName: string; lastName: string | null };
    }>
  > {
    return this.http.get("family/relationships").json();
  }

  /** What this person said about others before there were families. It names nobody. */
  async listNotes(): Promise<
    Array<{
      id: string;
      type: RelationshipAnswer;
      biologicalLink: boolean | null;
      createdAt: string;
    }>
  > {
    return this.http.get("family/notes").json();
  }

  async deleteNote(id: string): Promise<void> {
    await this.http.delete(`family/notes/${id}`);
  }

  async listGrants(): Promise<unknown[]> {
    return this.http.get("family/grants").json();
  }

  async revokeGrant(id: string): Promise<{ ok: true }> {
    return this.http.delete(`family/grants/${id}`).json();
  }

  // ---- Alerts ----
  /** Always with the sender's name. 409 if they have sent too many: see `alertLimit`. */
  async sendAlert(input: {
    type: "hereditary_risk" | "general_health_update" | "wellness_trend" | "emergency";
    topic: string;
    recipientUserIds: string[];
    disclosureMode?: "identified";
    personalNote?: string;
    /**
     * A random UUID. With the same one again, the answer is that of the first time, with
     * `repeated`. Nothing is sent or changed, whatever else comes with it.
     */
    draftId?: string;
  }): Promise<{
    id: string;
    state: string;
    sentAt: string | null;
    recipients: Array<{ recipientUserId: string }>;
    skipped: Array<{ rid: string; error: string }>;
    /** This request sent nothing: the alert was already sent, at `sentAt`. */
    repeated: boolean;
  }> {
    return this.http.post("family/alerts", { json: input }).json();
  }

  async listSentAlerts(): Promise<unknown[]> {
    return this.http.get("family/alerts").json();
  }

  async listAlertInbox(): Promise<unknown[]> {
    return this.http.get("family/alerts/inbox").json();
  }

  /** How many alerts of the inbox are not marked as read, and whether one of them is urgent. */
  async unreadAlerts(): Promise<{ unread: number; urgent: boolean }> {
    return this.http.get("family/alerts/unread").json();
  }

  async acknowledgeAlert(id: string): Promise<{ ok: true }> {
    return this.http.post(`family/alerts/${id}/ack`, { json: {} }).json();
  }

  /** For a doctor packet: the sensitive items to choose from, and what is left out anyway. */
  async getPacketChoices(): Promise<PacketChoices> {
    return this.http.get("exports/doctor-packet/sensitive").json();
  }

  /**
   * A PDF. It has no sensitive item that isn't in `includeSensitive`. `leftOut` is exactly
   * what the person was told is missing. See `packetProblem`.
   */
  async generateDoctorPacket(input: PacketInput = {}): Promise<Blob> {
    const timeout = PACKET_TIMEOUT_MS;
    return this.http.post("exports/doctor-packet", { json: input, timeout }).blob();
  }

  // ---- Other health systems ----
  async listConnections(): Promise<HealthConnections> {
    return this.http.get("connections").json();
  }

  /** The address at which the person signs in at that system. Go there. */
  async startConnection(system: string): Promise<{ url: string }> {
    return this.http.post("connections/start", { json: { system } }).json();
  }

  /** With what that system put into the address when it sent the person back. */
  async finishConnection(input: { state: string; code: string }): Promise<{ id: string }> {
    const timeout = IMPORT_TIMEOUT_MS;
    return this.http.post("connections/finish", { json: input, timeout }).json();
  }

  /** The person says that the records there are their own. */
  async confirmConnectionPerson(id: string): Promise<{ ok: true }> {
    return this.http.post(`connections/${id}/person`).json();
  }

  /** Brings in the records. Each of them then waits to be checked. */
  async importRecords(id: string): Promise<ConnectImport> {
    return this.http.post(`connections/${id}/import`, { timeout: IMPORT_TIMEOUT_MS }).json();
  }

  async disconnect(id: string): Promise<{ ok: true }> {
    return this.http.delete(`connections/${id}`).json();
  }

  async listRecordsToCheck(): Promise<{ items: RecordToCheck[]; total: number }> {
    return this.http.get("connections/to-check").json();
  }

  async getRecordToCheck(kind: ConnectKind, id: string): Promise<OpenedToCheck> {
    return this.http.get(`connections/to-check/${kind}/${id}`).json();
  }

  /** The person says that it is right. `ifUpdatedAt` is of the one that they looked at. */
  async confirmRecord(kind: ConnectKind, id: string, ifUpdatedAt: string): Promise<{ ok: true }> {
    return this.http.post(`connections/to-check/${kind}/${id}`, { json: { ifUpdatedAt } }).json();
  }

  // ---- Vault ----
  async uploadDocument(args: {
    file: Blob | File;
    kind?: string;
    title?: string;
    sensitivity?: "standard" | "sensitive";
    /** "no": the server never reads the text in it. */
    read?: "no";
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
    if (args.read) fd.append("read", args.read);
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

  /**
   * Where the file can be fetched, for a few minutes. `url` is null if the server keeps files
   * on its own disk, as in development, where nothing serves them.
   */
  async documentLink(
    id: string,
  ): Promise<{ url: string | null; expiresAt: string | null; contentType: string }> {
    return this.http.get(`vault/documents/${id}/download`).json();
  }

  /** Whether lists hide its title. Refused with 409 for one that is always sensitive. */
  async setDocumentSensitivity(
    id: string,
    sensitivity: "standard" | "sensitive",
  ): Promise<StoredDocument> {
    return this.http.patch(`vault/documents/${id}`, { json: { sensitivity } }).json();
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
      /** For a number that is about a whole day. Sent again, it replaces the one before. */
      day?: string;
    }>,
  ): Promise<{ count: number }> {
    return this.http.post("wearables/samples", { json: { samples } }).json();
  }

  /** From a health app on the phone. The same one is saved once. At most 200. */
  async importMeasurements(measurements: ImportedMeasurement[]): Promise<{ count: number }> {
    return this.http.post("wearables/measurements", { json: { measurements } }).json();
  }

  /** What a health app on the phone brought in. */
  async broughtIn(): Promise<BroughtIn> {
    return this.http.get("wearables/imported").json();
  }

  /** Deletes all of it for good. */
  async deleteBroughtIn(): Promise<{ count: number }> {
    return this.http.delete("wearables/imported", FOR_GOOD).json();
  }

  /** `lastAt` is midnight UTC of the day for a number that is about a whole day. */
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

  // ---- Care team ----
  /** Whom they go to first, and then the others by name. */
  async listCareTeam(): Promise<CareTeamMember[]> {
    return this.http.get("health/care-team").json();
  }

  async getCareTeamMember(id: string): Promise<CareTeamMember> {
    return this.http.get(`health/care-team/${id}`).json();
  }

  /** The API needs a name. One that is saved as the primary one takes that from another. */
  async addCareTeamMember(input: NewRecord<CareTeamFields>): Promise<CareTeamMember> {
    return this.http.post("health/care-team", { json: input }).json();
  }

  async updateCareTeamMember(
    id: string,
    input: RecordChange<CareTeamFields>,
  ): Promise<CareTeamMember> {
    return this.http.patch(`health/care-team/${id}`, { json: input }).json();
  }

  /** For good. Visits and medicines keep the name. */
  async deleteCareTeamMember(id: string): Promise<{ ok: true }> {
    return this.http.delete(`health/care-team/${id}`, FOR_GOOD).json();
  }

  // ---- Checkups ----
  /** Which are due and why, and what the person said about each. Every change returns it too. */
  async getCheckups(): Promise<Checkups> {
    return this.http.get("checkups").json();
  }

  /** One that is not among ours. `draftId` as for a record. */
  async addCheckup(input: Draft<NewCheckup>): Promise<Checkups> {
    return this.http.post("checkups", { json: input }).json();
  }

  /** What is left out stays, and null empties it. */
  async changeCheckup(changes: CheckupChanges): Promise<Checkups> {
    return this.http.patch("checkups", { json: changes }).json();
  }

  /** One that the person added, with its dates. */
  async deleteCheckup(id: string): Promise<Checkups> {
    return this.http.delete(`checkups/${id}`).json();
  }

  async addCheckupDate(input: Draft<NewCheckupDate>): Promise<Checkups> {
    return this.http.post("checkups/done", { json: input }).json();
  }

  async deleteCheckupDate(id: string): Promise<Checkups> {
    return this.http.delete(`checkups/done/${id}`).json();
  }

  async chooseCheckups(choices: SexualHealthChanges): Promise<Checkups> {
    return this.http.patch("checkups/choices", { json: choices }).json();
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

  // ---- Period calendar ----
  /** With every day, or with none while it is off. */
  async getCycle(): Promise<CycleCalendar> {
    return this.http.get("cycle").json();
  }

  /** Whether it is on, and nothing that was entered. */
  async getCycleSettings(): Promise<CycleSettings> {
    return this.http.get("cycle/settings").json();
  }

  /** Turning it off keeps the days, and takes it from Home. */
  async changeCycleSettings(change: Partial<CycleSettings>): Promise<CycleSettings> {
    return this.http.patch("cycle/settings", { json: change }).json();
  }

  /**
   * Replaces all that was saved for this day. `ifUpdatedAt` is the `updatedAt` that the person
   * saw, or null if there was nothing. See `changedSince`. 404 if it was deleted since.
   */
  async saveCycleDay(
    day: CycleAnswers & { date: string; ifUpdatedAt: string | null },
  ): Promise<CycleDay> {
    return this.http.post("cycle/days", { json: day }).json();
  }

  async deleteCycleDay(id: string): Promise<void> {
    await this.http.delete(`cycle/days/${id}`, FOR_GOOD);
  }

  async deleteAllCycleDays(): Promise<void> {
    await this.http.delete("cycle/days", FOR_GOOD);
  }

  // ---- Doses ----
  // `timeZone` is where the person is now, such as "America/New_York". Dose times are what the
  // clock shows there.

  /** What to take today, and the dose times and refills of all that they take now. */
  async getMedicationDay(timeZone: string): Promise<MedicationDay> {
    return this.http.get("medication-day", { searchParams: { timeZone } }).json();
  }

  /** The last days with doses. For older ones, `until` is the `olderUntil` of the answer. */
  async getDoseHistory(timeZone: string, until?: string): Promise<DoseHistory> {
    const searchParams = { timeZone, ...(until && { until }) };
    return this.http.get("medication-day/history", { searchParams }).json();
  }

  /**
   * One dose of a schedule. Again with the other state, it replaces the mark. Or, with a random
   * `draftId`, one that was taken as needed just now: the same ID again adds no other.
   */
  async markDose(
    mark: { medicationId: string; timeZone: string } & (
      | { dueAt: string; state: DoseState }
      | { draftId: string }
    ),
  ): Promise<{ id: string }> {
    return this.http.post("medication-day/marks", { json: mark }).json();
  }

  /** 404 if it is not marked any more. */
  async undoDoseMark(id: string): Promise<void> {
    await this.http.delete(`medication-day/marks/${id}`);
  }

  /**
   * The doses with a time, from yesterday on: `days` counts today and those after it. For what a
   * widget, a watch or Siri shows. It is not in the activity log.
   */
  async getComingDoses(timeZone: string, days = 3): Promise<ComingDoses> {
    return this.http.get("medication-day/coming", { searchParams: { timeZone, days } }).json();
  }

  /**
   * Marks all open doses of one time, together. For what was pressed somewhere else and can arrive
   * late: it never changes a mark that is there, and the same `id` again changes nothing.
   */
  async markLateDoses(mark: LateMark): Promise<{ doses: LateDose[] }> {
    return this.http.post("medication-day/actions", { json: mark }).json();
  }

  /**
   * Takes back what `markLateDoses` saved with this `id`, but nothing that was changed since. It
   * may come first: then that mark saves nothing any more. Also with `removed: true`, some of the
   * doses may still be marked: read `getComingDoses` before you say that the time is open.
   */
  async undoLateDoses(id: string): Promise<LateUndo> {
    return this.http.post("medication-day/actions/undo", { json: { id } }).json();
  }

  /** For the doses to come. Null: it has no dose times any more. */
  async setDoseTimes(input: {
    medicationId: string;
    schedule: DoseSchedule | null;
    timeZone: string;
  }): Promise<void> {
    await this.http.post("medication-day/dose-times", { json: input });
  }

  async setRefill(input: {
    medicationId: string;
    refill: RefillInput | null;
    timeZone: string;
  }): Promise<void> {
    await this.http.post("medication-day/refill", { json: input });
  }

  // ---- Pregnancy. Its addresses don't say so: addresses end up in logs. ----
  /** The one that is tracked now first, then those that ended. */
  async listPregnancies(): Promise<Pregnancy[]> {
    return this.http.get("weeks").json();
  }

  /** The due date of the one that the person wants to see on Home, or null. */
  async pregnancyOnHome(): Promise<{ dueDate: string } | null> {
    const { shown } = await this.http.get("weeks/home").json<{
      shown: { dueDate: string } | null;
    }>();
    return shown;
  }

  /** 409 if another one is tracked already. The very same one again changes nothing. */
  async startPregnancy(input: PregnancyDates): Promise<Pregnancy> {
    return this.http.post("weeks", { json: input }).json();
  }

  /** Send only what the person changed. `end: null` goes on with one that ended. */
  async updatePregnancy(id: string, input: PregnancyChange): Promise<Pregnancy> {
    return this.http.patch(`weeks/${id}`, { json: input }).json();
  }

  /** For good, with all its check-ins. */
  async deletePregnancy(id: string): Promise<{ ok: true }> {
    return this.http.delete(`weeks/${id}?permanent=true`).json();
  }

  /** The newest first. */
  async listPregnancyCheckIns(id: string): Promise<PregnancyCheckIn[]> {
    return this.http.get(`weeks/${id}/check-ins`).json();
  }

  /**
   * One for each day: saving again replaces that day's. If it was changed since the form was
   * opened, nothing is saved: see `changedSince`.
   */
  async savePregnancyCheckIn(id: string, input: PregnancyCheckInInput): Promise<PregnancyCheckIn> {
    return this.http.post(`weeks/${id}/check-ins`, { json: input }).json();
  }

  async markPregnancyCheckIn(
    id: string,
    checkInId: string,
    tellDoctor: boolean,
  ): Promise<PregnancyCheckIn> {
    return this.http.patch(`weeks/${id}/check-ins/${checkInId}`, { json: { tellDoctor } }).json();
  }

  async deletePregnancyCheckIn(id: string, checkInId: string): Promise<{ ok: true }> {
    return this.http.delete(`weeks/${id}/check-ins/${checkInId}?permanent=true`).json();
  }

  // ---- Emergency card ----
  /** What is on it, and the records that could be, with the names of sensitive ones. */
  async emergencyCard(): Promise<EmergencyCard> {
    return this.http.get("emergency/card").json();
  }

  /** What a stranger would see. 409 `changed_since` if a chosen record is not there any more. */
  async previewEmergencyCard(choice: EmergencyChoice): Promise<{ card: EmergencyView }> {
    return this.http.post("emergency/card/preview", { json: { choice } }).json();
  }

  /** 409 `changed_since` too if the card itself was changed after `since`. */
  async saveEmergencyCard(input: EmergencyCardInput): Promise<{ card: EmergencyView }> {
    return this.http.patch("emergency/card", { json: input }).json();
  }

  /**
   * The card as it is shown, or null. For a device that keeps a copy. With `hasSensitiveAllergy`,
   * name no allergy where others can look, such as on a widget.
   */
  async shownEmergencyCard(): Promise<{
    card: EmergencyView | null;
    hasSensitiveAllergy: boolean;
  }> {
    return this.http.get("emergency/shown").json();
  }

  /** The first copy for this device. Needs a fresh check. */
  async keepEmergencyCard(): Promise<{ card: EmergencyView }> {
    return this.http.post("emergency/device", { json: {} }).json();
  }

  async emergencyLink(): Promise<EmergencyLink> {
    return this.http.get("emergency/link").json();
  }

  /** Turns the code on, or replaces it. Needs a fresh check. The link can't be shown again. */
  async turnOnEmergencyLink(): Promise<{ url: string; createdAt: string }> {
    return this.http.post("emergency/link", { json: {} }).json();
  }

  async turnOffEmergencyLink(): Promise<void> {
    await this.http.delete("emergency/link", REPEATABLE);
  }

  /** For whoever has the code. Works signed out. 404 if it opens nothing. */
  async openEmergencyCard(token: string): Promise<{ card: EmergencyView }> {
    return this.http.post("emergency/open", { json: { token } }).json();
  }

  // ---- Reminders ----
  // Each change returns the whole list as it is then. `timeZone` is where the person is now,
  // such as "America/New_York". For the emails, the one that came with the first reminder
  // counts until `changeReminderSettings`.

  async getReminders(timeZone?: string): Promise<Reminders> {
    return this.http.get("reminders", { searchParams: { ...(timeZone && { timeZone }) } }).json();
  }

  /**
   * For an app that shows the reminders itself: what is due from now on, at most 64, in order.
   * Nothing else is due before `until`. Ask again before that, when the app opens, when the time
   * zone changes, and after a change of a reminder or a dose. Replace all that was planned.
   * `onceDays` is for checkups and visits, which are few and can be far ahead.
   */
  async getReminderPlan(input: {
    timeZone: string;
    days?: number;
    onceDays?: number;
  }): Promise<ReminderPlan> {
    return this.http.get("reminders/plan", { searchParams: input }).json();
  }

  /**
   * Sent again with the same `draftId`, it adds no other. 409 `already_saved` if it was saved
   * with other answers, `too_many` after 30. See `reminderProblem`.
   */
  async addReminder(input: {
    draftId: string;
    timeZone: string;
    reminder: ReminderInput;
  }): Promise<Reminders> {
    return this.http.post("reminders", { json: input }).json();
  }

  /** All of it, or only its switches. Of an automatic one, only the switches. */
  async changeReminder(id: string, input: ReminderInput | ReminderSwitches): Promise<Reminders> {
    return this.http.patch(`reminders/${id}`, { json: input }).json();
  }

  async deleteReminder(id: string): Promise<Reminders> {
    return this.http.delete(`reminders/${id}`).json();
  }

  /** One that takes its times from the records. It need not be there yet. */
  async switchAutomaticReminder(
    input: ReminderSwitches & { kind: AutomaticReminderKind; timeZone: string },
  ): Promise<Reminders> {
    return this.http.patch("reminders/automatic", { json: input }).json();
  }

  /** `emails: false` turns email off for all of them. */
  async changeReminderSettings(input: { timeZone?: string; emails?: false }): Promise<Reminders> {
    return this.http.patch("reminders/settings", { json: input }).json();
  }

  // ─── Teen accounts ──────────────────────────────────────────────────────

  /** My guardian, the teens whose guardian I am, and what happened to that. */
  async guardians(): Promise<Guardians> {
    return this.http.get("guardians").json();
  }

  async seeGuardianNotices(): Promise<void> {
    await this.http.delete("guardians/notices", REPEATABLE);
  }

  /** The link that works now. Only while the account waits for a guardian. */
  async guardianLink(): Promise<GuardianInvite | null> {
    return (await this.http.get("guardians/invite").json<{ link: GuardianInvite | null }>()).link;
  }

  /** Replaces the one before. */
  async createGuardianLink(): Promise<GuardianInvite> {
    return this.http.post("guardians/invite").json();
  }

  async endGuardianLink(): Promise<void> {
    await this.http.delete("guardians/invite", REPEATABLE);
  }

  /** Who asks for a guardian with this link. For an adult who is signed in. */
  async previewTeen(token: string): Promise<TeenPreview> {
    return this.http.post("guardians/preview", { json: { token } }).json();
  }

  /** `statement`: the version that they were shown, which is GUARDIAN_STATEMENT. */
  async confirmTeen(sent: {
    token: string;
    relationship: GuardianRelationship;
    statement: string;
  }): Promise<{ id: string }> {
    return this.http.post("guardians/confirm", { json: sent }).json();
  }

  /** The teen's account is then paused, and they are told. */
  async stopBeingGuardian(id: string): Promise<void> {
    await this.http.delete(`guardians/${id}`, REPEATABLE);
  }

  /** Null if they have none. The teen can see that it was opened. */
  async teenEmergencyCard(id: string): Promise<{ card: EmergencyView | null }> {
    return this.http.get(`guardians/${id}/emergency-card`).json();
  }

  // ---- Visit shares, for a doctor ----
  async doctorShares(): Promise<DoctorShares> {
    return this.http.get("doctor-shares").json();
  }

  /** The sensitive items to choose from, with their names. */
  async doctorShareChoices(): Promise<DoctorShareChoices> {
    return this.http.get("doctor-shares/choices").json();
  }

  /** Needs a fresh check. 409 as in `doctorShareProblem`. */
  async makeDoctorShare(
    input: DoctorShareInput,
  ): Promise<{ share: DoctorShare; secret: DoctorShareSecret }> {
    return this.http.post("doctor-shares", { json: input }).json();
  }

  /** The link and the code again. Needs a fresh check. 404 if it isn't open any more. */
  async showDoctorShare(id: string): Promise<DoctorShareSecret> {
    return this.http.post(`doctor-shares/${id}/show`, { json: {} }).json();
  }

  async endDoctorShare(id: string): Promise<void> {
    await this.http.delete(`doctor-shares/${id}`, REPEATABLE);
  }

  /** What doctors wrote, the newest first. */
  async doctorNotes(): Promise<DoctorNote[]> {
    return this.http.get("doctor-shares/notes").json();
  }

  /** Keeps a text, or adds a suggestion to the records. Again, it changes nothing. */
  async acceptDoctorNote(id: string, sensitive = false): Promise<DoctorNote> {
    return this.http.post(`doctor-shares/notes/${id}/accept`, { json: { sensitive } }).json();
  }

  async dismissDoctorNote(id: string): Promise<void> {
    await this.http.delete(`doctor-shares/notes/${id}`);
  }

  /** Who wrote a record with the source `clinician_reported`, or null if that is gone. */
  async doctorOfRecord(id: string): Promise<string | null> {
    try {
      const { doctorName } = await this.http
        .get(`doctor-shares/records/${id}`)
        .json<{ doctorName: string }>();
      return doctorName;
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  /** For the doctor, signed out. 404 if the link and the code open nothing. */
  async openDoctorShare(token: string, code: string): Promise<{ view: DoctorView }> {
    return this.http.post("doctor-shares/open", { json: { token, code } }).json();
  }

  /** For the doctor, signed out. 404 as above, and 409 as in `doctorShareProblem`. */
  async leaveDoctorNotes(token: string, code: string, notes: DoctorNotes): Promise<void> {
    await this.http.post("doctor-shares/notes", { json: { ...notes, token, code } });
  }

  /** The wallets that a card with the code can be made for. */
  async emergencyWallets(): Promise<{ google: boolean; apple: boolean }> {
    return this.http.get("emergency/wallet").json();
  }

  /**
   * A link that saves the card in Google Wallet. `token` is what the link of the code has after
   * its "#". 409 `code_changed` if it isn't the person's code any more.
   */
  async googleWalletCard(input: WalletCardInput): Promise<{ url: string }> {
    return this.http.post("emergency/wallet/google", { json: input }).json();
  }

  /** The file for Apple Wallet. Likewise. */
  async appleWalletCard(input: WalletCardInput): Promise<Blob> {
    return this.http.post("emergency/wallet/apple", { json: input }).blob();
  }
}

/** The address has a secret after the "#". Never log it or send it to a server. */
export type GuardianInvite = { url: string; expiresAt: string };

export type TeenPreview = { firstName: string; lastName: string | null; age: number };

export type MyGuardian = {
  firstName: string;
  lastName: string | null;
  relationship: GuardianRelationship;
  confirmedAt: string;
  /** When they last opened my emergency card. */
  cardOpenedAt: string | null;
};

export type MyTeen = TeenPreview & {
  id: string;
  relationship: GuardianRelationship;
  confirmedAt: string;
  /**
   * The kinds of records that the teen chose to share with me, which only people in a family
   * together can. Empty if there are none, and when families are off.
   */
  shares: SharedKind[];
};

export type Guardians = {
  guardian: MyGuardian | null;
  teens: MyTeen[];
  notices: {
    id: string;
    kind: GuardianNoticeKind;
    /** The other person's first name. Null if they deleted their account. */
    name: string | null;
    /** On an 18th birthday: that we also ask them both whether they want to be a family. */
    familyProposed: boolean;
    createdAt: string;
  }[];
};

/** Someone from 13 to 17. The API decides what they can do; this only decides what is said. */
export const isTeen = (user: Me): boolean =>
  !!user.dateOfBirth &&
  ageGroup(user.dateOfBirth.slice(0, 10), user.accountState === "ready" ? user.timezone : null) ===
    "teen";

/** Why the API refused a teen's link or a confirmation. Null for other failures. */
export async function guardianProblem(
  err: unknown,
): Promise<"link_over" | "text_changed" | "too_many_teens" | "no_guardian_needed" | null> {
  if (!hasStatus(err, 404) && !hasStatus(err, 409)) return null;
  const code = await errorCode(err.response);
  const problems = ["link_over", "text_changed", "too_many_teens", "no_guardian_needed"] as const;
  return problems.find((problem) => problem === code) ?? null;
}

export type EmergencyCard = {
  /** Null until a card was saved. */
  choice: EmergencyChoice | null;
  savedAt: string | null;
  /** Without those that the person has yet to check. */
  candidates: EmergencyCandidate[];
  toCheck: EmergencyToCheck;
  /** The one in their profile, for a first card. The card then has its own. */
  bloodType: string | null;
  card: EmergencyView | null;
};

export type EmergencyLink = {
  /** Null while the code is off. */
  link: { createdAt: string } | null;
  /** When the card was opened with a code: the last ones, newest first. */
  openings: string[];
};

export type DoctorShareProblem = "too_many_shares" | "share_choice_changed" | "too_many_notes";
const DOCTOR_SHARE_PROBLEMS: DoctorShareProblem[] = [
  "too_many_shares",
  "share_choice_changed",
  "too_many_notes",
];
/** Why a visit share, or something for one, was refused, if that is why. */
export async function doctorShareProblem(err: unknown): Promise<DoctorShareProblem | null> {
  if (!hasStatus(err, 409)) return null;
  const code = await errorCode(err.response);
  return DOCTOR_SHARE_PROBLEMS.find((one) => one === code) ?? null;
}

/** `withName`: with their first name on it. */
export type WalletCardInput = { token: string; withName: boolean };

/** True if the code was replaced or switched off since the page got it. */
export async function isCodeChanged(err: unknown): Promise<boolean> {
  return hasStatus(err, 409) && (await errorCode(err.response)) === "code_changed";
}

/** True if the card, or a record on it, is not as the person saw it. */
export async function isChangedSince(err: unknown): Promise<boolean> {
  return hasStatus(err, 409) && (await errorCode(err.response)) === "changed_since";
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
  /** Too young for an account of any kind. */
  "too_young",
  /** Someone under 18 can't change their date of birth. */
  "birth_date_locked",
  "country_closed",
  /** The sign-up in this browser has ended, or there never was one. */
  "no_signup",
  /** The sign-up in this browser is for another address now, and goes on. */
  "signup_replaced",
  /** In another tab or on another device. */
  "already_set_up",
  /** The proposed family: the other person has just agreed too. */
  "already_open",
] as const;
export type AccountProblem = (typeof ACCOUNT_PROBLEMS)[number];

/** Why the API refused to make, finish or change an account. Null for other failures. */
export async function accountProblem(err: unknown): Promise<AccountProblem | null> {
  if (!hasStatus(err, 403) && !hasStatus(err, 404) && !hasStatus(err, 409) && !hasStatus(err, 422))
    return null;
  const code = await errorCode(err.response);
  return ACCOUNT_PROBLEMS.find((problem) => problem === code) ?? null;
}

const HEALTH_PROBLEMS = [
  /** "I have none", beside a record that says otherwise. Nothing was saved. */
  "has_records",
  /** An answer is another one than the page knew. Nothing was saved. */
  "changed_since",
  /** This form about a relative was saved before, and its entry was deleted since. */
  "draft_used",
  "too_many_entries",
  /** More years of smoking than of life, or stopped before being born. Nothing was saved. */
  "impossible",
  /** Stopped smoking on a day that is still to come. Nothing was saved. */
  "not_yet",
] as const;
export type HealthProfileProblem = (typeof HEALTH_PROBLEMS)[number];

/** Why the API refused an answer about someone's health. Null for other failures. */
export async function healthProfileProblem(err: unknown): Promise<HealthProfileProblem | null> {
  if (hasStatus(err, 400)) {
    // The only thing in these answers that depends on the day, which a wrong clock can hide.
    const issues = (await errorBody(err.response))?.issues;
    const isDate =
      Array.isArray(issues) &&
      issues.some(
        ({ path }: { path?: unknown }) => Array.isArray(path) && path.includes("stopped"),
      );
    return isDate ? "not_yet" : null;
  }
  if (!hasStatus(err, 409) && !hasStatus(err, 422)) return null;
  const code = await errorCode(err.response);
  return HEALTH_PROBLEMS.find((problem) => problem === code) ?? null;
}

type Draft<T> = T & { draftId: string };

const CHECKUP_PROBLEMS = [
  /** The same draft with other content. */
  "already_saved",
  "too_many",
  /** The day that it was done is still to come. */
  "future",
  "before_birth",
  /** The day of the next one is over. */
  "past",
] as const;
export type CheckupProblem = (typeof CHECKUP_PROBLEMS)[number];

/** Why the API refused something about a checkup. Null for other failures. */
export async function checkupProblem(err: unknown): Promise<CheckupProblem | null> {
  if (!hasStatus(err, 409) && !hasStatus(err, 422)) return null;
  const code = await errorCode(err.response);
  return CHECKUP_PROBLEMS.find((problem) => problem === code) ?? null;
}

const FAMILY_PROBLEMS = [
  /** The text about names and ages is newer than the one that they agreed to. */
  "text_changed",
  "too_many_families",
  /** With its members, or with people who wait for an answer. */
  "family_full",
  /** The one that this draft made is closed, or this person has left it. */
  "family_ended",
  "request_declined",
  /** Answered or taken back meanwhile, or the family can't take them any more. */
  "request_ended",
  "creator_must_hand_over",
  /** Unknown, old, replaced or switched off. The API doesn't say which. */
  "link_not_working",
] as const;
export type FamilyProblem = (typeof FAMILY_PROBLEMS)[number];

/** Why the API refused something about a family. Null for other failures. */
export async function familyProblem(err: unknown): Promise<FamilyProblem | null> {
  if (!hasStatus(err, 404) && !hasStatus(err, 409)) return null;
  const code = await errorCode(err.response);
  return FAMILY_PROBLEMS.find((problem) => problem === code) ?? null;
}

export type AlertLimit = {
  /** In words for the person, with how long they have to wait. */
  message: string;
  /** When they can send this alert to everyone they chose. */
  nextAt: string;
  /** Leave these out to send it now. Empty if they have sent too many in all. */
  recipientUserIds: string[];
};

/** Whether an alert was refused because of how many they have sent. Null otherwise. */
export async function alertLimit(err: unknown): Promise<AlertLimit | null> {
  if (!hasStatus(err, 409)) return null;
  const body = await errorBody(err.response);
  return body?.error === "too_many_alerts" ? (body as unknown as AlertLimit) : null;
}

const TOO_MANY_PACKETS = "too_many_packets";

/** Why there is no doctor packet, if the API said so. */
export type PacketProblem =
  /** It can't show some letters, and these are the places. Never what is written there. */
  | { is: "unprintable"; places: UnprintablePlace[] }
  /**
   * A chosen item has changed or is gone, or the PDF would lack something else than
   * the `leftOut` of the request. Load the choices again, and let the person decide again.
   */
  | { is: "choiceChanged" }
  | { is: "tooLarge" }
  | { is: "tooMany"; seconds: number };

export async function packetProblem(err: unknown): Promise<PacketProblem | null> {
  if (!(err instanceof HTTPError)) return null;
  // From the API, or from a server in front of it, which has its own words for it.
  if (err.response.status === 413) return { is: "tooLarge" };
  const body = await errorBody(err.response);
  switch (body?.error) {
    case "packet_unprintable_text":
      return { is: "unprintable", places: (body.places ?? []) as UnprintablePlace[] };
    case "packet_choice_changed":
      return { is: "choiceChanged" };
    case "packet_too_large":
      return { is: "tooLarge" };
    case TOO_MANY_PACKETS:
      return { is: "tooMany", seconds: secondsToWait(err.response) };
    default:
      return null;
  }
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
 * The ID of the record that a draft was saved as already, if a new record was refused because
 * that one says something else. Null for any other failure.
 */
export async function savedAlready(err: unknown): Promise<string | null> {
  if (!hasStatus(err, 409)) return null;
  const body = await errorBody(err.response);
  return body?.error === "already_saved" && typeof body.id === "string" ? body.id : null;
}

/**
 * The record as it is now, if a change was refused because it was made from an older version, or
 * a check-in because the saved one was corrected. Null for any other failure.
 */
export async function changedSince(err: unknown): Promise<unknown> {
  if (!hasStatus(err, 409)) return null;
  const body = await errorBody(err.response);
  const isOther = body?.error === "changed_since" || body?.error === "already_saved";
  return isOther ? (body.current ?? null) : null;
}

/** True if a request was refused because the person's period calendar is off. */
export async function isCycleOff(err: unknown): Promise<boolean> {
  return hasStatus(err, 409) && (await errorBody(err.response))?.error === "cycle_off";
}

/** True if someone can't be added to the care team, because it has as many as it can have. */
export async function isCareTeamFull(err: unknown): Promise<boolean> {
  return hasStatus(err, 409) && (await errorCode(err.response)) === "too_many_entries";
}

/** Why the API refused an insurance plan, if it is one of these. */
export async function insurancePlanProblem(
  err: unknown,
): Promise<"photo_not_found" | "too_many_entries" | null> {
  if (!hasStatus(err, 400) && !hasStatus(err, 409)) return null;
  const code = await errorCode(err.response);
  return code === "photo_not_found" || code === "too_many_entries" ? code : null;
}

const CONNECT_PROBLEMS = [
  ...["attempt_over", "no_patient", "system_refused", "system_unreachable", "unknown_system"],
  ...["other_birth_date", "person_not_confirmed", "sign_in_again", "import_running"],
  ...["connection_ended", "withdrawn"],
] as const;

/** Why something about another health system was refused, or null for any other failure. */
export async function connectProblem(err: unknown): Promise<string | null> {
  if (!(err instanceof HTTPError)) return null;
  const code = await errorCode(err.response);
  return CONNECT_PROBLEMS.find((one) => one === code) ?? null;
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

/** True if a sensitive record that was chosen to be shared is gone, or not sensitive or current any more. */
export async function haveItemsChanged(err: unknown): Promise<boolean> {
  return hasStatus(err, 409) && (await errorCode(err.response)) === "items_changed";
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

type ErrorBody = {
  error?: unknown;
  methods?: unknown;
  message?: unknown;
  id?: unknown;
  current?: unknown;
  places?: unknown;
  issues?: unknown;
};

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

/** `date` is a calendar day, such as "2026-12-28". */
export type PregnancyDates = { basis: PregnancyBasis; date: string };
export type PregnancyChange = {
  dates?: PregnancyDates;
  showOnHome?: boolean;
  end?: { reason: PregnancyEndReason | null } | null;
};

const REMINDER_PROBLEMS = ["too_many", "already_saved"] as const;

/** Why a reminder was not added, or null for any other failure. */
export async function reminderProblem(
  err: unknown,
): Promise<(typeof REMINDER_PROBLEMS)[number] | null> {
  if (!hasStatus(err, 409)) return null;
  const code = await errorCode(err.response);
  return REMINDER_PROBLEMS.find((one) => one === code) ?? null;
}
