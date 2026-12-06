// Ready-made subject folders for Mind Board (psychology mode).
// `recommended` ones are pre-ticked in the setup dialog.
export const PSYCH_FIELDS = [
  {
    emoji: "🧠", color: "#a78bfa", recommended: true,
    name: "Mental Health & Clinical",
    description: "Understanding mental health conditions, how they develop, are assessed and treated.",
    categories: ["Anxiety disorders", "Depression & mood", "Trauma & PTSD", "ADHD & autism", "OCD & related", "Bipolar & psychosis", "Eating disorders", "Personality disorders", "Assessment & diagnosis"],
  },
  {
    emoji: "🛋️", color: "#14b8a6", recommended: true,
    name: "Therapy & Counselling",
    description: "Therapeutic approaches, techniques and how therapy works.",
    categories: ["CBT", "DBT", "ACT", "Psychodynamic", "Humanistic & person-centred", "Mindfulness-based", "Counselling skills"],
  },
  {
    emoji: "🌱", color: "#22c55e", recommended: true,
    name: "Coping & Wellbeing",
    description: "Positive and health psychology: stress, emotions, habits and resilience in everyday life.",
    categories: ["Stress & burnout", "Emotion regulation", "Sleep", "Self-compassion", "Habits & routines", "Resilience", "Relationships & boundaries"],
  },
  {
    emoji: "🧩", color: "#f59e0b", recommended: true,
    name: "Neurodiversity",
    description: "ADHD, autism and AuDHD: brains that work differently, strengths, challenges and support.",
    categories: ["ADHD", "Autism", "AuDHD", "Executive function", "Sensory processing", "Masking & burnout", "Support strategies"],
  },
  {
    emoji: "💭", color: "#38bdf8",
    name: "Cognitive Psychology",
    description: "How the mind takes in, stores and uses information.",
    categories: ["Memory", "Attention", "Perception", "Thinking & decisions", "Language", "Learning"],
  },
  {
    emoji: "👶", color: "#ec4899",
    name: "Developmental Psychology",
    description: "How people change across the lifespan.",
    categories: ["Infancy & childhood", "Attachment", "Adolescence", "Adulthood & ageing", "Moral & social development"],
  },
  {
    emoji: "👥", color: "#f97316",
    name: "Social Psychology",
    description: "How other people shape our thoughts, feelings and behaviour.",
    categories: ["Attitudes & persuasion", "Conformity & obedience", "Relationships", "Prejudice & stigma", "Group behaviour", "Culture"],
  },
  {
    emoji: "⚡", color: "#ef4444",
    name: "Biological Psychology",
    description: "Brain, nervous system, hormones and genes behind behaviour.",
    categories: ["Brain structures", "Neurotransmitters", "Stress response", "Psychopharmacology", "Genes & environment", "Sleep & rhythms"],
  },
  {
    emoji: "🎭", color: "#64748b",
    name: "Personality & Individual Differences",
    description: "What makes people different from one another, and how we measure it.",
    categories: ["Trait theories & Big Five", "Psychodynamic theories", "Intelligence", "Psychometrics"],
  },
  {
    emoji: "🔬", color: "#0ea5e9",
    name: "Research Methods & Statistics",
    description: "How psychology knows what it knows, and how to judge a study.",
    categories: ["Experiments", "Correlation & surveys", "Qualitative methods", "Statistics", "Ethics", "Critical appraisal"],
  },
];

// Shown on every Mind Board page, and prominently when a question suggests someone may be struggling.
export const SUPPORT_LINES = [
  { name: "Emergency (Malaysia)", contact: "999" },
  { name: "Befrienders KL — emotional support, 24 hours", contact: "03-7627 2929" },
  { name: "Talian Kasih", contact: "15999" },
];
