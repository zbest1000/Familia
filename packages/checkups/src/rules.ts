// The rules as data. Each says who it is for, how often, and where we have it from.
//
// No doctor has reviewed any of them yet, so `review` is null everywhere. The API shows such
// a rule only in a test version. When you change what a rule says, raise its `version` and
// empty its `review`.
//
// The ages and the US recommendations were compared with the abstracts of the statements in
// JAMA on 2026-12-28. What an abstract doesn't say is marked "Not in the abstract" here, and
// has to be compared with the full text.

import type {
  CheckupInterval,
  CheckupRuleId,
  CheckupSource,
  CheckupTest,
  FamilyCondition,
} from "@familia/domain";

/** From and to, both included, in whole years. */
export type Ages = { from: number; to?: number };

/** What must be true of the person, besides their age. */
export type Need =
  | "female_at_birth"
  | "male_at_birth"
  | "cervix"
  | "breasts"
  | "prostate"
  | "ever_smoked"
  | "pack_years"
  | "smokes_or_stopped"
  | "bmi"
  | "sexually_active"
  | "higher_chance";

/** The time between two, for people of these ages. */
export type Band = {
  ages: Ages;
  /** For any test, and if nobody knows which it was: the shortest and the longest time. */
  every: CheckupInterval;
  byTest?: Partial<Record<CheckupTest, CheckupInterval>>;
};

export type Rule = {
  id: CheckupRuleId;
  version: number;
  section: "general" | "sexual";
  ages: Ages;
  needs: readonly Need[];
  /**
   * `once`: one is enough. `not_set`: one is recommended, and the source gives no time for the
   * next. `discuss`: the source leaves it to a talk with a doctor, so it is never due.
   */
  every: readonly Band[] | "once" | "not_set" | "discuss";
  /**
   * The source is only for people with an average risk. Someone who had cancer, has a gene that
   * raises the risk, or has a close relative with one of these is told to ask their doctor.
   */
  averageRiskOnly?: { relatives: readonly FamilyCondition[] };
  sources: readonly CheckupSource[];
  review: { by: string; on: string } | null;
};

/** 20 pack-years: a pack of 20 cigarettes a day for 20 years, or the same in another way. */
export const LUNG_PACK_YEARS = 20;
export const LUNG_YEARS_SINCE_STOPPED = 15;
export const DIABETES_BMI = 25;

const always = (months: number): CheckupInterval => ({ from: months, to: months });

const uspstf = (title: string, doi: string, date: string): CheckupSource => ({
  organization: "US Preventive Services Task Force",
  title,
  url: `https://doi.org/${doi}`,
  date,
});
const CDC: CheckupSource = {
  organization: "US Centers for Disease Control and Prevention",
  title: "STI Screening Recommendations",
  url: "https://www.cdc.gov/std/treatment-guidelines/screening-recommendations.htm",
  date: "2021",
};

export const RULES: readonly Rule[] = [
  {
    id: "blood_pressure",
    version: 1,
    section: "general",
    ages: { from: 18 },
    needs: [],
    // Not in the abstract: both intervals.
    every: [
      { ages: { from: 18, to: 39 }, every: { from: 36, to: 60 } },
      { ages: { from: 40 }, every: always(12) },
    ],
    sources: [
      uspstf("Screening for Hypertension in Adults", "10.1001/jama.2021.4987", "2021-04-27"),
    ],
    review: null,
  },
  {
    id: "cervical",
    version: 1,
    section: "general",
    ages: { from: 21, to: 65 },
    needs: ["cervix"],
    every: [
      { ages: { from: 21, to: 29 }, every: always(36) },
      {
        ages: { from: 30, to: 65 },
        every: { from: 36, to: 60 },
        byTest: { cytology: always(36), hpv: always(60), cotest: always(60) },
      },
    ],
    averageRiskOnly: { relatives: [] },
    sources: [uspstf("Screening for Cervical Cancer", "10.1001/jama.2018.10897", "2018-08-21")],
    review: null,
  },
  {
    id: "mammogram",
    version: 1,
    section: "general",
    ages: { from: 40, to: 74 },
    needs: ["female_at_birth", "breasts"],
    every: [{ ages: { from: 40, to: 74 }, every: always(24) }],
    averageRiskOnly: { relatives: ["breast", "ovarian"] },
    sources: [uspstf("Screening for Breast Cancer", "10.1001/jama.2024.5534", "2024-06-11")],
    review: null,
  },
  {
    id: "colorectal",
    version: 1,
    section: "general",
    ages: { from: 45, to: 75 },
    needs: [],
    // Not in the abstract: the intervals of all tests.
    every: [
      {
        ages: { from: 45, to: 75 },
        every: { from: 12, to: 120 },
        byTest: {
          fit: always(12),
          gfobt: always(12),
          stool_dna: { from: 12, to: 36 },
          colonoscopy: always(120),
          ct_colonography: always(60),
          sigmoidoscopy: always(60),
        },
      },
    ],
    averageRiskOnly: { relatives: ["colorectal"] },
    sources: [uspstf("Screening for Colorectal Cancer", "10.1001/jama.2021.6238", "2021-05-18")],
    review: null,
  },
  {
    id: "lung",
    version: 1,
    section: "general",
    ages: { from: 50, to: 80 },
    needs: ["pack_years", "smokes_or_stopped"],
    every: [{ ages: { from: 50, to: 80 }, every: always(12) }],
    averageRiskOnly: { relatives: [] },
    sources: [uspstf("Screening for Lung Cancer", "10.1001/jama.2021.1117", "2021-03-09")],
    review: null,
  },
  {
    id: "prostate",
    version: 1,
    section: "general",
    ages: { from: 55, to: 69 },
    needs: ["prostate"],
    every: "discuss",
    averageRiskOnly: { relatives: [] },
    sources: [uspstf("Screening for Prostate Cancer", "10.1001/jama.2018.3710", "2018-05-08")],
    review: null,
  },
  {
    id: "diabetes",
    version: 1,
    section: "general",
    ages: { from: 35, to: 70 },
    needs: ["bmi"],
    // Not in the abstract: the interval.
    every: [{ ages: { from: 35, to: 70 }, every: always(36) }],
    sources: [
      uspstf(
        "Screening for Prediabetes and Type 2 Diabetes",
        "10.1001/jama.2021.12531",
        "2021-08-24",
      ),
    ],
    review: null,
  },
  {
    id: "bone_density",
    version: 1,
    section: "general",
    ages: { from: 65 },
    needs: ["female_at_birth"],
    every: "not_set",
    sources: [
      uspstf(
        "Screening for Osteoporosis to Prevent Fractures",
        "10.1001/jama.2024.27154",
        "2025-02-11",
      ),
    ],
    review: null,
  },
  {
    id: "aortic_aneurysm",
    version: 1,
    section: "general",
    ages: { from: 65, to: 75 },
    needs: ["male_at_birth", "ever_smoked"],
    every: "once",
    sources: [
      uspstf("Screening for Abdominal Aortic Aneurysm", "10.1001/jama.2019.18928", "2019-12-10"),
    ],
    review: null,
  },
  {
    id: "eye_exam",
    version: 1,
    section: "general",
    ages: { from: 18 },
    needs: [],
    // From other pages that quote the source, which we couldn't open. They don't agree about
    // the ages from 55.
    every: [
      { ages: { from: 18, to: 39 }, every: { from: 60, to: 120 } },
      { ages: { from: 40, to: 54 }, every: { from: 24, to: 48 } },
      { ages: { from: 55, to: 64 }, every: { from: 12, to: 36 } },
      { ages: { from: 65 }, every: { from: 12, to: 24 } },
    ],
    sources: [
      {
        organization: "American Academy of Ophthalmology",
        title: "Comprehensive Adult Medical Eye Evaluation, Preferred Practice Pattern",
        url: "https://aao.org/preferred-practice-pattern/comprehensive-adult-medical-eye-evaluation-ppp",
        date: "2025",
      },
    ],
    review: null,
  },
  {
    id: "dental",
    version: 1,
    section: "general",
    ages: { from: 18 },
    needs: [],
    // The dentist decides. A year is our reminder and not in the source, so it is never late.
    every: [{ ages: { from: 18 }, every: { from: 12, to: null } }],
    sources: [
      {
        organization: "American Dental Association",
        title: "Common Questions About Going to the Dentist",
        url: "https://www.mouthhealthy.org/dental-care/questions-about-going-to-the-dentist",
        date: "2013",
      },
    ],
    review: null,
  },
  {
    id: "hiv",
    version: 1,
    section: "sexual",
    ages: { from: 15, to: 65 },
    needs: [],
    every: "once",
    sources: [uspstf("Screening for HIV Infection", "10.1001/jama.2019.6587", "2019-06-18")],
    review: null,
  },
  {
    id: "hepatitis_c",
    version: 1,
    section: "sexual",
    ages: { from: 18, to: 79 },
    needs: [],
    every: "once",
    sources: [
      uspstf("Screening for Hepatitis C Virus Infection", "10.1001/jama.2020.1123", "2020-03-10"),
    ],
    review: null,
  },
  {
    id: "chlamydia_gonorrhea",
    version: 1,
    section: "sexual",
    ages: { from: 0, to: 24 },
    needs: ["female_at_birth", "sexually_active"],
    // Every year: from the CDC.
    every: [{ ages: { from: 0, to: 24 }, every: always(12) }],
    sources: [
      uspstf("Screening for Chlamydia and Gonorrhea", "10.1001/jama.2021.14081", "2021-09-14"),
      CDC,
    ],
    review: null,
  },
  // The sources give no single interval for a higher chance: it depends on the person.
  {
    id: "chlamydia_gonorrhea_older",
    version: 1,
    section: "sexual",
    ages: { from: 25 },
    needs: ["female_at_birth", "sexually_active", "higher_chance"],
    every: "discuss",
    sources: [
      uspstf("Screening for Chlamydia and Gonorrhea", "10.1001/jama.2021.14081", "2021-09-14"),
      CDC,
    ],
    review: null,
  },
  {
    id: "syphilis",
    version: 1,
    section: "sexual",
    ages: { from: 0 },
    needs: ["higher_chance"],
    every: "discuss",
    sources: [
      uspstf("Screening for Syphilis Infection", "10.1001/jama.2022.15322", "2022-09-27"),
      CDC,
    ],
    review: null,
  },
  {
    id: "hiv_regular",
    version: 1,
    section: "sexual",
    ages: { from: 0 },
    needs: ["higher_chance"],
    every: "discuss",
    sources: [uspstf("Screening for HIV Infection", "10.1001/jama.2019.6587", "2019-06-18"), CDC],
    review: null,
  },
];
