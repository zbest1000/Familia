// Words that suggest that a record is about something many people keep to themselves.
// A match turns the "Sensitive" switch on in a form, where the person sees it and can
// turn it off. It never decides alone, and it never blocks saving.
//
// A clinician checks this list before each release that changes it. The names are in
// English, with the French and Spanish ones where they differ. Write them in lower case,
// without accents, and with a space for every other sign: "self harm", "huntington". Leave out
// plurals that only add "s" or "es", or turn "y" into "ies": those match too.
//
// A wrong suggestion costs the person a tap. One that is missing is worse.

const MENTAL_HEALTH = [
  "mental health|mental illness|sante mentale|salud mental",
  "psychiatry|psychiatric|psychiatrist|psychiatrie|psychiatrique|psychiatre|psiquiatria|psiquiatrico|psiquiatra",
  "psychotherapy|psychotherapist|psychologist|psychotherapie|psychologue|psicoterapia|psicologo|psicologa",
  "depression|depressive|depressed|depressif|depresion|depresivo",
  "anxiety|panic attack|panic disorder|anxiete|anxieux|trouble panique|ansiedad|trastorno de panico",
  "bipolar|bipolaire|mania|manic|manie|schizophrenia|schizophrenie|esquizofrenia|schizoaffective",
  "psychosis|psychotic|psychose|psychotique|psicosis|borderline personality|personality disorder",
  "ptsd|post traumatic stress|posttraumatic stress|stress post traumatique|estres postraumatico|tept",
  "ocd|obsessive compulsive|obsessionnel compulsif|obsesivo compulsivo",
  "adhd|attention deficit|tdah|autism|autistic|autisme|autismo|asperger",
  "eating disorder|anorexia|anorexie|bulimia|boulimie|binge eating|trouble alimentaire|trastorno alimentario",
  "suicide|suicidal|suicidaire|suicidio|suicida|self harm|self injury|automutilation|autolesion",
  // Medicines
  "ssri|snri|isrs|irsn|antidepressant|anti depressant|antidepresseur|antidepresivo|antipsychotic|antipsychotique|antipsicotico",
  "sertraline|sertralina|zoloft|fluoxetine|fluoxetina|prozac|escitalopram|lexapro|citalopram|celexa",
  "paroxetine|paroxetina|paxil|fluvoxamine|fluvoxamina|venlafaxine|venlafaxina|effexor|desvenlafaxine|pristiq",
  "duloxetine|duloxetina|cymbalta|bupropion|wellbutrin|mirtazapine|mirtazapina|remeron|trazodone|trazodona",
  "vortioxetine|vortioxetina|trintellix|amitriptyline|amitriptilina|nortriptyline|nortriptilina|buspirone|buspirona",
  "alprazolam|xanax|lorazepam|ativan|clonazepam|klonopin|diazepam|valium",
  "lithium|litio|quetiapine|quetiapina|seroquel|olanzapine|olanzapina|zyprexa|risperidone|risperidona|risperdal",
  "aripiprazole|aripiprazol|abilify|clozapine|clozapina|haloperidol|ziprasidone|ziprasidona|lurasidone|latuda",
  "paliperidone|paliperidona|methylphenidate|metilfenidato|ritalin|concerta|adderall|amphetamine|amfetamine",
  "lisdexamfetamine|lisdexanfetamina|vyvanse|atomoxetine|atomoxetina|strattera",
];

const SEXUAL_HEALTH = [
  "hiv|aids|vih|sida|human immunodeficiency virus",
  "seropositive|seropositif|seropositivite|seropositivo|seropositiva|seropositividad",
  "sti|std|sexually transmitted|sexuellement transmissible|transmision sexual|mst|ets",
  "syphilis|sifilis|gonorrhea|gonorrhoea|gonorrhee|gonorrea|chlamydia|chlamydiose|clamidia",
  "herpes|genital warts|condylome|verrugas genitales|trichomoniasis|trichomonase|tricomoniasis",
  "hpv|vph|papillomavirus|erectile dysfunction|dysfonction erectile|disfuncion erectil",
  // Medicines
  // eslint-disable-next-line no-secrets/no-secrets -- names of medicines, not a secret
  "truvada|descovy|biktarvy|genvoya|triumeq|dovato|tivicay|cabenuva|apretude|atripla|symtuza",
  "emtricitabine|emtricitabina|tenofovir|dolutegravir|bictegravir|efavirenz|raltegravir|darunavir|cabotegravir",
  "antiretroviral|anti retroviral|antiretroviraux|pre exposure prophylaxis",
  "valacyclovir|valaciclovir|valtrex|acyclovir|aciclovir|zovirax|famciclovir",
  "sildenafil|viagra|tadalafil|cialis|vardenafil|levitra",
];

const REPRODUCTIVE_HEALTH = [
  "contraception|contraceptive|birth control|contraceptif|anticonceptivo|anticonceptiva",
  "iud|diu|intrauterine device|sterilet|vasectomy|vasectomie|vasectomia|tubal ligation|ligature des trompes|ligadura de trompas",
  "pregnancy|pregnant|prenatal|antenatal|postpartum|postnatal|grossesse|enceinte|embarazo|embarazada|posparto",
  "abortion|avortement|aborto|ivg|miscarriage|fausse couche|stillbirth|stillborn|ectopic|ectopique|ectopico",
  "fertility|infertility|infertile|fertilite|infertilite|fertilidad|infertilidad|ivf|fiv|in vitro fertilization|egg donor|sperm donor",
  "endometriosis|endometriose|pcos|polycystic ovary|sopk|ovario poliquistico|ovarios poliquisticos",
  // Medicines
  "levonorgestrel|plan b|ulipristal|ella one|ellaone|mirena|kyleena|paragard|nexplanon|depo provera|nuvaring",
  "ethinyl estradiol|ethinylestradiol|etinilestradiol|norethindrone|noretisterona|drospirenone|drospirenona|yasmin",
  "mifepristone|mifepristona|misoprostol|clomiphene|clomifene|clomifeno|clomid",
];

const GENDER = [
  "transgender|transgenre|transgenero|transsexual|transsexuel|transexual|nonbinary|non binary|non binaire|no binario",
  "gender dysphoria|gender incongruence|dysphorie de genre|disforia de genero|gender affirming|gender affirmation|affirmation de genre|afirmacion de genero",
  "sex reassignment|gender reassignment|puberty blocker|bloqueur de puberte|bloqueadores de la pubertad",
  // Medicines
  "estradiol|testosterone|testosterona|androgel|cyproterone|ciproterona",
];

const SUBSTANCE_USE = [
  "alcoholism|alcoholic|alcoholisme|alcoolisme|alcoolique|alcoholismo|alcoholico|alcohol use|alcohol misuse|alcohol abuse|alcohol dependence|alcohol withdrawal",
  "substance use|substance misuse|substance abuse|drug use|drug misuse|drug abuse|drug addiction|addiction|addicted|toxicomanie|adiccion|drogadiccion|drogodependencia",
  "opioid|opioide|opiate|opiace|opiaceo|heroin|heroine|heroina|cocaine|cocaina|methamphetamine|metanfetamina",
  "cannabis|marijuana|marihuana|overdose|surdose|sobredosis|detox|desintoxicacion",
  // Medicines
  // eslint-disable-next-line no-secrets/no-secrets -- names of medicines, not a secret
  "methadone|metadona|buprenorphine|buprenorfina|suboxone|subutex|sublocade|naltrexone|naltrexona|vivitrol",
  "disulfiram|disulfirame|antabuse|acamprosate|acamprosato|naloxone|naloxona|narcan",
];

const GENETICS = [
  "genetic|genetique|genetico|genetica|hereditary|hereditaire|hereditario|hereditaria",
  "gene mutation|mutation|mutacion|brca|lynch syndrome|syndrome de lynch|sindrome de lynch",
  "huntington|down syndrome|down s syndrome|trisomy|trisomie|trisomia|sindrome de down|klinefelter|turner syndrome",
  "cystic fibrosis|mucoviscidose|fibrosis quistica|sickle cell|drepanocytose|anemia falciforme",
  "tay sachs|factor v leiden|fragile x|x fragile|x fragil",
];

/** Names of laboratory tests, and their short forms. What the lists above have is not repeated. */
const LAB_TESTS = [
  // Pregnancy
  "hcg|bhcg|chorionic gonadotropin|chorionic gonadotrophin|gonadotrophine chorionique|gonadotropina corionica",
  // Infections that are passed on through sex or blood
  "rpr|rapid plasma reagin|vdrl|fta abs|treponemal|treponema|gonorrhoeae|hsv",
  "cd 4|viral load|charge virale|carga viral",
  "hepatitis b|hepatitis c|hep b|hep c|hepatite b|hepatite c|hbv|hcv|vhb|vhc|hbsag|hbeag",
  // Alcohol and drugs
  "alcohol|alcool|ethanol|etanol|etoh|ethyl glucuronide|etg|phosphatidylethanol|peth",
  "drug screen|drug screening|drug test|drug testing|drugs of abuse|toxicology|toxicologie|toxicologia",
  "depistage de drogues|prueba de drogas|thc|fentanyl",
  "benzodiazepine|benzodiazepina|barbiturate|barbiturique|barbiturico",
];

/** A kind of visit. In a longer text, it is mostly another one, such as "physical therapy". */
const WHOLE_TEXTS = new Set(["therapy", "therapie", "terapia"]);

const NAMES = [
  MENTAL_HEALTH,
  SEXUAL_HEALTH,
  REPRODUCTIVE_HEALTH,
  GENDER,
  SUBSTANCE_USE,
  GENETICS,
  LAB_TESTS,
].flatMap((names) => names.flatMap((line) => line.split("|")));
const WITH_PLURALS = new Set(
  NAMES.flatMap((name) => [name, `${name}s`, `${name}es`, name.replace(/y$/, "ies")]),
);
const MOST_WORDS = Math.max(...NAMES.map((name) => name.split(" ").length));

/** Names of something else that have one of the words above in them. */
const OTHER_THINGS = [
  "first aids",
  "hearing aids",
  "walking aids",
  "mobility aids",
  "sleep aids",
  "band aids",
  "herpes zoster",
  "st depression",
  "st segment depression",
  "respiratory depression",
  "non alcoholic",
  "alcoholic gel",
  "alcoholic hand gel",
  "alcoholic hand rub",
  "alcoholic solution",
  "rubbing alcohol",
  "isopropyl alcohol",
  "alcohol swab",
  "alcohol swabs",
  "alcohol wipe",
  "alcohol wipes",
  "alcohol pad",
  "alcohol pads",
  "alcohol prep",
  "cetyl alcohol",
  "alcohol free",
  "hepatitis b vaccine",
  // "Standard"
  "std dose",
  "std dosage",
  "std strength",
];

/** Its words in lower case, without accents. "H.I.V." is one word, and "HIV2" is two. */
function toWords(text: string): string[] {
  const plain = text
    .normalize("NFKD")
    // Accents, and signs that nobody can see, such as a soft hyphen
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .toLowerCase();
  // Without a lookbehind, which older browsers can't read.
  return plain
    .replace(
      /(^|[^\p{L}\p{N}])((?:\p{L}\.)+\p{L})(?![\p{L}\p{N}])/gu,
      (_, before: string, letters: string) => [before, ...letters.split(".")].join(""),
    )
    .replace(/(\p{L})(\p{N})/gu, "$1 $2")
    .replace(/(\p{N})(\p{L})/gu, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * The words and names from the list above that the texts hold, as whole words, no matter the
 * case or accents. Give each field on its own, also the type of a visit.
 */
export function sensitiveWords(...texts: (string | null | undefined)[]): string[] {
  const found = texts.flatMap((text) => {
    if (!text) return [];
    const all = toWords(text).join(" ");
    if (WHOLE_TEXTS.has(all)) return [all];
    const words = OTHER_THINGS.reduce(
      (rest, name) => rest.replaceAll(` ${name} `, " , "),
      ` ${all} `,
    ).split(" ");
    return words.flatMap((_, start) =>
      Array.from({ length: MOST_WORDS }, (_, more) =>
        words.slice(start, start + more + 1).join(" "),
      ).filter((name) => WITH_PLURALS.has(name)),
    );
  });
  return [...new Set(found)];
}

/** Whether there are any. A suggestion only: see the top of this file. */
export const looksSensitive = (...texts: (string | null | undefined)[]): boolean =>
  sensitiveWords(...texts).length > 0;
