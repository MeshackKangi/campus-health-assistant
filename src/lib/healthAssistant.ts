export type SymptomFormInput = {
  symptoms: string[];
  additionalDetails: string;
  duration: string;
  severity: string;
};

export type FirstAidFormInput = {
  problem: string;
  details: string;
};

type GuidanceMeta = {
  /** True when the student's own words contain a red-flag phrase. */
  emergency: boolean;
  source: 'ai' | 'builtin';
  note: string;
};

export type SymptomResult = GuidanceMeta & {
  urgency: string;
  likelyConcern: string;
  recommendations: string[];
};

export type FirstAidResult = GuidanceMeta & {
  summary: string;
  tips: string[];
  getHelp: string[];
};

/** Most to least urgent. */
export const URGENCY_LEVELS = [
  'Urgent attention suggested',
  'Medical review recommended soon',
  'Monitor and use supportive care',
];

// Plain phrase matching: "no chest pain" also matches. Over-warning is the safer mistake.
const URGENT_KEYWORDS = [
  'chest pain',
  'chest tightness',
  'trouble breathing',
  'difficulty breathing',
  'struggling to breathe',
  "can't breathe",
  'cant breathe',
  'cannot breathe',
  'not breathing',
  'shortness of breath',
  'short of breath',
  'fainting',
  'fainted',
  'passed out',
  'seizure',
  'convulsion',
  'unconscious',
  'unresponsive',
  'heavy bleeding',
  'bleeding heavily',
  "bleeding won't stop",
  'coughing blood',
  'coughing up blood',
  'vomiting blood',
  'slurred speech',
  'overdose',
  'poison',
  'suicid',
  'kill myself',
  'end my life',
  'self-harm',
  'self harm',
  'want to hurt myself',
];

export function hasRedFlags(text: string) {
  const normalized = text.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  return URGENT_KEYWORDS.some((keyword) => normalized.includes(keyword));
}

const SOON_KEYWORDS = [
  'fever',
  'vomiting',
  'dehydration',
  'severe headache',
  'infection',
  'dizziness',
  'rash',
];

function getCombinedSymptomText(input: SymptomFormInput) {
  return `${input.symptoms.join(', ')} ${input.additionalDetails}`.toLowerCase();
}

export function buildSymptomGuidance(input: SymptomFormInput): SymptomResult {
  const combinedText = getCombinedSymptomText(input);
  const emergency = hasRedFlags(combinedText);
  const isUrgent = input.severity === 'severe' || emergency;
  const needsSoonReview =
    !isUrgent &&
    (input.severity === 'moderate' ||
      input.duration === 'more-than-week' ||
      SOON_KEYWORDS.some((keyword) => combinedText.includes(keyword)));

  const urgency = isUrgent
    ? URGENCY_LEVELS[0]
    : needsSoonReview
      ? URGENCY_LEVELS[1]
      : URGENCY_LEVELS[2];

  const likelyConcern = isUrgent
    ? 'Your symptoms include signs that deserve prompt medical attention rather than self-monitoring alone.'
    : needsSoonReview
      ? 'The symptom pattern may not be an emergency, but it is strong enough to justify a clinic review soon.'
      : 'The symptom pattern sounds more suitable for early self-care and watchful monitoring unless it worsens.';

  const recommendations = isUrgent
    ? [
        'Seek urgent medical help or contact emergency care now.',
        'Do not stay alone if you feel faint, weak, or short of breath.',
        'Prepare a short summary of when the symptoms started and what has changed.',
      ]
    : needsSoonReview
      ? [
          'Book a clinic review as soon as you can, ideally within the next day or two.',
          'Rest, hydrate, and track whether the symptom intensity is increasing.',
          'Seek urgent care earlier if breathing, bleeding, confusion, or severe pain develops.',
        ]
      : [
          'Rest, hydrate, and continue monitoring how you feel over the next 24 to 48 hours.',
          'Write down any new symptoms, temperature readings, or triggers you notice.',
          'Seek care sooner if symptoms become severe, persistent, or start affecting breathing, hydration, or alertness.',
        ];

  return {
    urgency,
    likelyConcern,
    recommendations,
    emergency,
    source: 'builtin',
    note: 'Built-in guidance based on general rules, not an AI assessment or a medical diagnosis.',
  };
}

const FIRST_AID_LIBRARY: Record<
  string,
  { summary: string; tips: string[]; getHelp: string[] }
> = {
  bruises: {
    summary: 'Bruises usually improve with rest, cold compression, and gentle monitoring.',
    tips: [
      'Apply a cold pack wrapped in cloth for about 15 minutes at a time.',
      'Rest the injured area and raise it if swelling is present.',
      'Avoid massaging the bruise in the early stage.',
    ],
    getHelp: [
      'Seek medical care if swelling is severe, movement is limited, or the bruise keeps spreading quickly.',
    ],
  },
  nosebleed: {
    summary: 'Most nosebleeds improve by leaning forward and applying steady pressure.',
    tips: [
      'Sit upright, lean slightly forward, and pinch the soft part of the nose for 10 to 15 minutes.',
      'Breathe through the mouth and avoid lying flat.',
      'Do not tilt the head back because blood can run down the throat.',
    ],
    getHelp: [
      'Get urgent help if bleeding is very heavy, follows a major injury, or does not stop after repeated pressure.',
    ],
  },
  burns: {
    summary: 'Small minor burns should be cooled early and protected gently.',
    tips: [
      'Cool the burn under cool running water for up to 20 minutes.',
      'Remove tight jewelry near the area before swelling starts.',
      'Cover with a clean, non-stick dressing and avoid applying ice directly.',
    ],
    getHelp: [
      'Get urgent care for large burns, facial burns, electrical burns, or burns with severe blistering.',
    ],
  },
  cuts: {
    summary: 'Small cuts need pressure, cleaning, and protection from dirt.',
    tips: [
      'Apply direct pressure with a clean cloth to slow bleeding.',
      'Rinse gently with clean water once bleeding is controlled.',
      'Cover the wound with a clean dressing or bandage.',
    ],
    getHelp: [
      'Seek medical help if bleeding does not stop, the wound is deep, or the cut was caused by something dirty or rusty.',
    ],
  },
  sprain: {
    summary: 'Sprains often benefit from rest, cold compression, and reduced movement early on.',
    tips: [
      'Rest the joint and avoid putting too much weight on it.',
      'Apply a cold pack wrapped in cloth for short intervals.',
      'Use gentle support or compression if available and comfortable.',
    ],
    getHelp: [
      'Seek care if the joint looks deformed, cannot bear weight, or swelling and pain are severe.',
    ],
  },
};

export const FIRST_AID_PROBLEMS = [...Object.keys(FIRST_AID_LIBRARY), 'other'];

export function buildFirstAidGuidance(input: FirstAidFormInput): FirstAidResult {
  const libraryMatch = FIRST_AID_LIBRARY[input.problem] ?? {
    summary:
      'Start with scene safety, keep the person calm, and focus on the main risk like bleeding, breathing, or severe pain.',
    tips: [
      'Move away from danger before giving help if the area is unsafe.',
      'Use clean materials where possible and avoid actions that worsen pain or bleeding.',
      'Monitor the person closely while preparing for further help if needed.',
    ],
    getHelp: [
      'Seek urgent medical help if the person is struggling to breathe, losing consciousness, or bleeding heavily.',
    ],
  };

  return {
    ...libraryMatch,
    emergency: hasRedFlags(input.details),
    source: 'builtin',
    note: 'Built-in first-aid guidance. Not a substitute for emergency care.',
  };
}
