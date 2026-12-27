// Words that suggest that a record is about something many people keep to themselves.
// A match turns the "Sensitive" switch on in a form, where the person sees it and can
// turn it off. It never decides alone, and it never blocks saving.
//
// A clinician checks this list before each release that changes it. The names are in
// English, with the French and Spanish ones where they differ. Write them in lower case,
// without accents, and with a space for every other sign: "self harm", "huntington".

const MENTAL_HEALTH = [
  "mental health|mental illness|sante mentale|salud mental",
  "psychiatry|psychiatric|psychiatrist|psychiatrie|psychiatrique|psychiatre|psiquiatria|psiquiatrico|psiquiatra",
  "psychotherapy|psychotherapist|psychologist|psychotherapie|psychologue|psicoterapia|psicologo|psicologa",
  "depression|depressive|depressed|depressif|depresion|depresivo",
  "anxiety|panic attack|panic attacks|panic disorder|anxiete|anxieux|trouble panique|ansiedad|trastorno de panico",
  "bipolar|bipolaire|mania|manic|manie|schizophrenia|schizophrenie|esquizofrenia|schizoaffective",
  "psychosis|psychotic|psychose|psychotique|psicosis|borderline personality|personality disorder",
  "ptsd|post traumatic stress|posttraumatic stress|stress post traumatique|estres postraumatico|tept",
  "ocd|obsessive compulsive|obsessionnel compulsif|obsesivo compulsivo",
  "adhd|attention deficit|tdah|autism|autistic|autisme|autismo|asperger",
  "eating disorder|anorexia|anorexie|bulimia|boulimie|binge eating|trouble alimentaire|trastorno alimentario",
  "suicide|suicidal|suicidaire|suicidio|suicida|self harm|self injury|automutilation|autolesion|autolesiones",
  // Medicines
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
  "sti|stis|std|stds|sexually transmitted|sexuellement transmissible|transmision sexual|mst|ets",
  "syphilis|sifilis|gonorrhea|gonorrhoea|gonorrhee|gonorrea|chlamydia|chlamydiose|clamidia",
  "herpes|genital warts|condylome|condylomes|verrugas genitales|trichomoniasis|trichomonase|tricomoniasis",
  "hpv|vph|papillomavirus|erectile dysfunction|dysfonction erectile|disfuncion erectil",
  // Medicines
  // eslint-disable-next-line no-secrets/no-secrets -- names of medicines, not a secret
  "truvada|descovy|biktarvy|genvoya|triumeq|dovato|tivicay|cabenuva|apretude|atripla|symtuza",
  "emtricitabine|emtricitabina|tenofovir|dolutegravir|bictegravir|efavirenz|raltegravir|darunavir|cabotegravir",
  "antiretroviral|antiretrovirals|antiretrovirales|antiretroviraux|pre exposure prophylaxis",
  "valacyclovir|valaciclovir|valtrex|acyclovir|aciclovir|zovirax|famciclovir",
  "sildenafil|viagra|tadalafil|cialis|vardenafil|levitra",
];

const REPRODUCTIVE_HEALTH = [
  "contraception|contraceptive|contraceptives|birth control|contraceptif|contraceptive pill|anticonceptivo|anticonceptivos|anticonceptiva",
  "iud|diu|intrauterine device|sterilet|vasectomy|vasectomie|vasectomia|tubal ligation|ligature des trompes|ligadura de trompas",
  "pregnancy|pregnant|prenatal|antenatal|postpartum|postnatal|grossesse|enceinte|embarazo|embarazada|posparto",
  "abortion|avortement|aborto|ivg|miscarriage|fausse couche|stillbirth|stillborn|ectopic|ectopique|ectopico",
  "fertility|infertility|infertile|fertilite|infertilite|fertilidad|infertilidad|ivf|fiv|in vitro fertilization|egg donor|sperm donor",
  "endometriosis|endometriose|pcos|polycystic ovary|polycystic ovaries|sopk|sop",
  // Medicines
  "levonorgestrel|plan b|ulipristal|ella one|ellaone|mirena|kyleena|paragard|nexplanon|depo provera|nuvaring",
  "ethinyl estradiol|ethinylestradiol|etinilestradiol|norethindrone|noretisterona|drospirenone|drospirenona|yasmin",
  "mifepristone|mifepristona|misoprostol|clomiphene|clomifene|clomifeno|clomid",
];

const GENDER = [
  "transgender|transgenre|transgenero|transsexual|transsexuel|transexual|nonbinary|non binary|non binaire|no binario",
  "gender dysphoria|gender incongruence|dysphorie de genre|disforia de genero|gender affirming|gender affirmation|affirmation de genre|afirmacion de genero",
  "sex reassignment|gender reassignment|puberty blocker|puberty blockers|bloqueur de puberte|bloqueadores de la pubertad",
  // Medicines
  "estradiol|testosterone|testosterona|androgel|cyproterone|ciproterona",
];

const SUBSTANCE_USE = [
  "alcoholism|alcoholic|alcoholisme|alcoolisme|alcoolique|alcoholismo|alcoholico|alcohol use|alcohol abuse|alcohol dependence|alcohol withdrawal",
  "substance use|substance abuse|drug use|drug abuse|drug addiction|addiction|addicted|addictions|toxicomanie|adiccion|drogadiccion|drogodependencia",
  "opioid use|opioid dependence|opioid addiction|heroin|heroine|heroina|cocaine|cocaina|methamphetamine|metanfetamina",
  "cannabis|marijuana|marihuana|overdose|surdose|sobredosis|detox|desintoxicacion",
  // Medicines
  // eslint-disable-next-line no-secrets/no-secrets -- names of medicines, not a secret
  "methadone|metadona|buprenorphine|buprenorfina|suboxone|subutex|sublocade|naltrexone|naltrexona|vivitrol",
  "disulfiram|disulfirame|antabuse|acamprosate|acamprosato|naloxone|naloxona|narcan",
];

const GENETICS = [
  "genetic|genetics|genetique|genetico|genetica|hereditary|hereditaire|hereditario|hereditaria",
  "gene mutation|mutation|mutacion|brca|brca1|brca2|lynch syndrome|syndrome de lynch|sindrome de lynch",
  "huntington|down syndrome|down s syndrome|trisomy|trisomie|trisomia|sindrome de down|klinefelter|turner syndrome",
  "cystic fibrosis|mucoviscidose|fibrosis quistica|sickle cell|drepanocytose|anemia falciforme",
  "tay sachs|factor v leiden|fragile x|x fragile|x fragil",
];

const WORDS = [
  MENTAL_HEALTH,
  SEXUAL_HEALTH,
  REPRODUCTIVE_HEALTH,
  GENDER,
  SUBSTANCE_USE,
  GENETICS,
].flatMap((names) => names.flatMap((line) => line.split("|")));

/** Names of something else that have one of the words above in them. */
const OTHER_THINGS = [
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
];

/** Lower case words without accents, each between spaces. */
function toWords(text: string): string {
  const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return ` ${plain.replace(/[^\p{L}\p{N}]+/gu, " ")} `;
}

/**
 * Whether one of the texts holds a word from the list above, as a whole word, no matter the
 * case or accents. A suggestion only: see the top of this file.
 */
export function looksSensitive(...texts: (string | null | undefined)[]): boolean {
  return texts.some((text) => {
    if (!text) return false;
    const words = OTHER_THINGS.reduce(
      (rest, name) => rest.replaceAll(` ${name} `, " , "),
      toWords(text),
    );
    return WORDS.some((word) => words.includes(` ${word} `));
  });
}
