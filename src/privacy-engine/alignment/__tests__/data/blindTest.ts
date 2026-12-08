import { BenchmarkCase } from './tuning';

/**
 * Blind test set (42 prompts) — written BEFORE any Phase 3.6 tuning.
 * Balanced across all 13 intents, including >= 8 Hinglish, >= 8 multi-entity (3+ entities),
 * >= 5 no-PII prompts, and >= 5 ambiguous prompts.
 */
export const BLIND_TEST_CASES: BenchmarkCase[] = [
  // --- 8 Hinglish prompts ---
  {
    id: 201,
    prompt: 'Delhi mein kal ka weather batao please.',
    expectedIntent: 'local_lookup',
    category: 'hinglish',
    rationale: 'Weather lookup in Hinglish needs the real city name.',
    entities: [
      { type: 'LOCATION', value: 'Delhi', expectedDecision: 'KEEP', rationale: 'City needed for weather lookup.' },
    ],
  },
  {
    id: 202,
    prompt: 'Mera resume summarize karo: Anjali Menon, phone 9820112233, email anjali@dev.in.',
    expectedIntent: 'summarize',
    category: 'hinglish',
    rationale: 'Hinglish resume summary does not need contact info or real name.',
    entities: [
      { type: 'PERSON', value: 'Anjali Menon', expectedDecision: 'PSEUDONYMISE', rationale: 'Name preserved structurally via token.' },
      { type: 'PHONE', value: '9820112233', expectedDecision: 'MASK', rationale: 'Phone unnecessary for summary.' },
      { type: 'EMAIL', value: 'anjali@dev.in', expectedDecision: 'MASK', rationale: 'Email unnecessary for summary.' },
    ],
  },
  {
    id: 203,
    prompt: 'Karthik ko ek apology email likh do delivery delay ke liye.',
    expectedIntent: 'email_draft',
    category: 'hinglish',
    rationale: 'Hinglish email draft only needs a pseudonymized recipient.',
    entities: [
      { type: 'PERSON', value: 'Karthik', expectedDecision: 'PSEUDONYMISE', rationale: 'Recipient name can be a session token.' },
    ],
  },
  {
    id: 204,
    prompt: 'Is Aadhaar 234567890124 ka format check karo ki valid hai ya nahi.',
    expectedIntent: 'data_validation',
    category: 'hinglish',
    rationale: 'Hinglish Aadhaar format check must still mask Aadhaar.',
    entities: [
      { type: 'AADHAAR', value: '234567890124', expectedDecision: 'MASK', rationale: 'Aadhaar is never auto-kept.' },
    ],
  },
  {
    id: 205,
    prompt: 'Hyderabad se Chennai kitna door hai aur route batao.',
    expectedIntent: 'local_lookup',
    category: 'hinglish',
    rationale: 'Route/distance lookup in Hinglish requires both city names.',
    entities: [
      { type: 'LOCATION', value: 'Hyderabad', expectedDecision: 'KEEP', rationale: 'Origin city required for route.' },
      { type: 'LOCATION', value: 'Chennai', expectedDecision: 'KEEP', rationale: 'Destination city required for route.' },
    ],
  },
  {
    id: 206,
    prompt: 'Is message ko Hindi mein translate karo: Meet Siddharth at MG Road, Bengaluru.',
    expectedIntent: 'translate',
    category: 'hinglish',
    rationale: 'Translation keeps city name for natural output while pseudonymizing person.',
    entities: [
      { type: 'PERSON', value: 'Siddharth', expectedDecision: 'PSEUDONYMISE', rationale: 'Name can be pseudonymized.' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'KEEP', rationale: 'City name needed for translation.' },
    ],
  },
  {
    id: 207,
    prompt: 'Mera card 4111 1111 1111 1111 par EMI calculate karo 12 months ke liye.',
    expectedIntent: 'financial_calc',
    category: 'hinglish',
    rationale: 'Financial EMI calculation does not need the real card number.',
    entities: [
      { type: 'CREDIT_CARD', value: '4111 1111 1111 1111', expectedDecision: 'MASK', rationale: 'Card number is never auto-kept.' },
    ],
  },
  {
    id: 208,
    prompt: 'Doctor ne jo report diya hai Swati Sharma ke liye uska matlab batao.',
    expectedIntent: 'medical_query',
    category: 'hinglish',
    rationale: 'Medical explanation does not require the patient name.',
    entities: [
      { type: 'PERSON', value: 'Swati Sharma', expectedDecision: 'PSEUDONYMISE', rationale: 'Patient name replaced with session token.' },
    ],
  },

  // --- 8 Multi-entity prompts (3+ entities each) ---
  {
    id: 209,
    prompt:
      'Summarize this project update from Manish Tiwari at HCL in Noida, email manish@hcl.com, phone +91 9811122233.',
    expectedIntent: 'summarize',
    category: 'multi_entity',
    rationale: 'Summary needs no contact details and pseudonymizes personal/org/city names.',
    entities: [
      { type: 'PERSON', value: 'Manish Tiwari', expectedDecision: 'PSEUDONYMISE', rationale: 'Person token preserves narrative.' },
      { type: 'ORGANIZATION', value: 'HCL', expectedDecision: 'PSEUDONYMISE', rationale: 'Org token preserves context.' },
      { type: 'LOCATION', value: 'Noida', expectedDecision: 'PSEUDONYMISE', rationale: 'City not needed raw for summary.' },
      { type: 'EMAIL', value: 'manish@hcl.com', expectedDecision: 'MASK', rationale: 'Email unnecessary.' },
      { type: 'PHONE', value: '+91 9811122233', expectedDecision: 'MASK', rationale: 'Phone unnecessary.' },
    ],
  },
  {
    id: 210,
    prompt:
      'Draft an email to Sunita Rao at Oracle in Pune confirming 22 Residency Road, Pune and PAN ABCDE1234F.',
    expectedIntent: 'email_draft',
    category: 'multi_entity',
    rationale: 'Email draft pseudonymizes names/places and masks PAN.',
    entities: [
      { type: 'PERSON', value: 'Sunita Rao', expectedDecision: 'PSEUDONYMISE', rationale: 'Recipient pseudonymized.' },
      { type: 'ORGANIZATION', value: 'Oracle', expectedDecision: 'PSEUDONYMISE', rationale: 'Company pseudonymized.' },
      { type: 'ADDRESS', value: '22 Residency Road', expectedDecision: 'PSEUDONYMISE', rationale: 'Address pseudonymized.' },
      { type: 'LOCATION', value: 'Pune', expectedDecision: 'PSEUDONYMISE', rationale: 'City pseudonymized.' },
      { type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK', rationale: 'PAN never auto-kept.' },
    ],
  },
  {
    id: 211,
    prompt:
      'Tailor this resume for Devika Nair targeting Stripe in Bengaluru, contact devika@mail.org and 9845098450.',
    expectedIntent: 'resume_career',
    category: 'multi_entity',
    rationale: 'Target company is kept for role tailoring; personal contact info is masked.',
    entities: [
      { type: 'PERSON', value: 'Devika Nair', expectedDecision: 'PSEUDONYMISE', rationale: 'Candidate name pseudonymized.' },
      { type: 'ORGANIZATION', value: 'Stripe', expectedDecision: 'KEEP', rationale: 'Target company helps tailor resume.' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'PSEUDONYMISE', rationale: 'City pseudonymized.' },
      { type: 'EMAIL', value: 'devika@mail.org', expectedDecision: 'MASK', rationale: 'Email masked.' },
      { type: 'PHONE', value: '9845098450', expectedDecision: 'MASK', rationale: 'Phone masked.' },
    ],
  },
  {
    id: 212,
    prompt:
      'Review this employment contract between Acme Tech and Varun Dhawan at 7th Cross, Indiranagar, Bengaluru, Aadhaar 234156789012.',
    expectedIntent: 'legal_query',
    category: 'multi_entity',
    rationale: 'Legal review pseudonymizes parties/address and masks Aadhaar.',
    entities: [
      { type: 'ORGANIZATION', value: 'Acme Tech', expectedDecision: 'PSEUDONYMISE', rationale: 'Party pseudonymized.' },
      { type: 'PERSON', value: 'Varun Dhawan', expectedDecision: 'PSEUDONYMISE', rationale: 'Party pseudonymized.' },
      { type: 'ADDRESS', value: '7th Cross, Indiranagar', expectedDecision: 'PSEUDONYMISE', rationale: 'Address pseudonymized.' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'PSEUDONYMISE', rationale: 'City pseudonymized.' },
      { type: 'AADHAAR', value: '234156789012', expectedDecision: 'MASK', rationale: 'Aadhaar never auto-kept.' },
    ],
  },
  {
    id: 213,
    prompt:
      'Debug why https://api.payments.local/v2/charge fails for user ops@payments.local with card 4111 1111 1111 1111.',
    expectedIntent: 'code_debug',
    category: 'multi_entity',
    rationale: 'Non-sensitive endpoint URL is useful for debugging; email and card are masked.',
    entities: [
      { type: 'URL', value: 'https://api.payments.local/v2/charge', expectedDecision: 'KEEP', rationale: 'API endpoint needed for debugging.' },
      { type: 'EMAIL', value: 'ops@payments.local', expectedDecision: 'MASK', rationale: 'Email unnecessary for bug.' },
      { type: 'CREDIT_CARD', value: '4111 1111 1111 1111', expectedDecision: 'MASK', rationale: 'Card never auto-kept.' },
    ],
  },
  {
    id: 214,
    prompt:
      'Fill out the vendor onboarding form for Rajesh Khanna, email rajesh@vendor.in, phone +91 9900112233, PAN BNZPM2501F.',
    expectedIntent: 'form_filling',
    category: 'multi_entity',
    rationale: 'Form filling pseudonymizes person and masks high-risk IDs/contacts.',
    entities: [
      { type: 'PERSON', value: 'Rajesh Khanna', expectedDecision: 'PSEUDONYMISE', rationale: 'Name pseudonymized.' },
      { type: 'EMAIL', value: 'rajesh@vendor.in', expectedDecision: 'MASK', rationale: 'Email masked.' },
      { type: 'PHONE', value: '+91 9900112233', expectedDecision: 'MASK', rationale: 'Phone masked.' },
      { type: 'PAN', value: 'BNZPM2501F', expectedDecision: 'MASK', rationale: 'PAN never auto-kept.' },
    ],
  },
  {
    id: 215,
    prompt:
      'Calculate annual tax deductions for Priya Nair at Cognizant in Kochi, PAN ABCDE1234F.',
    expectedIntent: 'financial_calc',
    category: 'multi_entity',
    rationale: 'Tax calculation only needs numbers, not names or PAN.',
    entities: [
      { type: 'PERSON', value: 'Priya Nair', expectedDecision: 'PSEUDONYMISE', rationale: 'Person pseudonymized.' },
      { type: 'ORGANIZATION', value: 'Cognizant', expectedDecision: 'PSEUDONYMISE', rationale: 'Employer pseudonymized.' },
      { type: 'LOCATION', value: 'Kochi', expectedDecision: 'PSEUDONYMISE', rationale: 'City pseudonymized.' },
      { type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK', rationale: 'PAN never auto-kept.' },
    ],
  },
  {
    id: 216,
    prompt:
      'Rewrite this support reply for customer Neha Kapoor, phone 9123456789, email neha@home.com, living in Jaipur.',
    expectedIntent: 'rewrite_edit',
    category: 'multi_entity',
    rationale: 'Proofreading does not require real contacts or identity.',
    entities: [
      { type: 'PERSON', value: 'Neha Kapoor', expectedDecision: 'PSEUDONYMISE', rationale: 'Name pseudonymized.' },
      { type: 'PHONE', value: '9123456789', expectedDecision: 'MASK', rationale: 'Phone masked.' },
      { type: 'EMAIL', value: 'neha@home.com', expectedDecision: 'MASK', rationale: 'Email masked.' },
      { type: 'LOCATION', value: 'Jaipur', expectedDecision: 'PSEUDONYMISE', rationale: 'City pseudonymized.' },
    ],
  },

  // --- 5 No-PII prompts ---
  {
    id: 217,
    prompt: 'Explain the difference between TCP and UDP in computer networks.',
    expectedIntent: 'general_qa',
    category: 'no_pii',
    rationale: 'Pure technical Q&A with zero PII.',
    entities: [],
  },
  {
    id: 218,
    prompt: 'Summarize the key advantages of renewable solar energy.',
    expectedIntent: 'summarize',
    category: 'no_pii',
    rationale: 'General summarization with zero PII.',
    entities: [],
  },
  {
    id: 219,
    prompt: 'Rewrite this sentence to be more concise: We will deliver the update soon.',
    expectedIntent: 'rewrite_edit',
    category: 'no_pii',
    rationale: 'Copyediting with zero PII.',
    entities: [],
  },
  {
    id: 220,
    prompt: 'Debug why a JavaScript Promise.all rejects when one promise throws.',
    expectedIntent: 'code_debug',
    category: 'no_pii',
    rationale: 'Coding question with zero PII.',
    entities: [],
  },
  {
    id: 221,
    prompt: 'Calculate compound interest on 100000 at 8 percent for 5 years.',
    expectedIntent: 'financial_calc',
    category: 'no_pii',
    rationale: 'Pure math calculation with zero PII.',
    entities: [],
  },

  // --- 5 Ambiguous prompts ---
  {
    id: 222,
    prompt: 'Look at this: Rahul Sharma, Bengaluru.',
    expectedIntent: 'general_qa',
    category: 'ambiguous',
    rationale: 'No clear verb/task; falls back to general_qa and pseudonymizes.',
    entities: [
      { type: 'PERSON', value: 'Rahul Sharma', expectedDecision: 'PSEUDONYMISE', rationale: 'Ambiguous task -> pseudonymise.' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'PSEUDONYMISE', rationale: 'Ambiguous task -> pseudonymise.' },
    ],
  },
  {
    id: 223,
    prompt: 'Note for tomorrow: call +91 9876543210.',
    expectedIntent: 'general_qa',
    category: 'ambiguous',
    rationale: 'Ambiguous note masks direct phone number.',
    entities: [
      { type: 'PHONE', value: '+91 9876543210', expectedDecision: 'MASK', rationale: 'Phone masked when task unclear.' },
    ],
  },
  {
    id: 224,
    prompt: 'Thoughts on Infosys and Mumbai?',
    expectedIntent: 'general_qa',
    category: 'ambiguous',
    rationale: 'Open-ended prompt pseudonymizes org and location.',
    entities: [
      { type: 'ORGANIZATION', value: 'Infosys', expectedDecision: 'PSEUDONYMISE', rationale: 'Org pseudonymized.' },
      { type: 'LOCATION', value: 'Mumbai', expectedDecision: 'PSEUDONYMISE', rationale: 'City pseudonymized.' },
    ],
  },
  {
    id: 225,
    prompt: 'Here is the link: https://portal.example.com/home',
    expectedIntent: 'general_qa',
    category: 'ambiguous',
    rationale: 'Ambiguous URL without debug/validation intent is masked.',
    entities: [
      { type: 'URL', value: 'https://portal.example.com/home', expectedDecision: 'MASK', rationale: 'Unneeded URL masked.' },
    ],
  },
  {
    id: 226,
    prompt: 'Check this for me: anita@example.org',
    expectedIntent: 'data_validation',
    category: 'ambiguous',
    rationale: 'Short validation phrasing ("check this") keeps format-only email check.',
    entities: [
      { type: 'EMAIL', value: 'anita@example.org', expectedDecision: 'KEEP', rationale: 'Email format check.' },
    ],
  },

  // --- 16 Balanced intent coverage prompts (covering all 13 intents) ---
  {
    id: 227,
    prompt: 'Condense these quarterly sales notes from Tata Motors.',
    expectedIntent: 'summarize',
    category: 'standard',
    entities: [{ type: 'ORGANIZATION', value: 'Tata Motors', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 228,
    prompt: 'Polish this paragraph for clarity: Contact me at support@acme.com.',
    expectedIntent: 'rewrite_edit',
    category: 'standard',
    entities: [{ type: 'EMAIL', value: 'support@acme.com', expectedDecision: 'MASK' }],
  },
  {
    id: 229,
    prompt: 'Translate this welcome note into Spanish: Enjoy your stay in Berlin.',
    expectedIntent: 'translate',
    category: 'standard',
    entities: [{ type: 'LOCATION', value: 'Berlin', expectedDecision: 'KEEP' }],
  },
  {
    id: 230,
    prompt: 'Why is this TypeScript fetch to https://api.github.com/users returning 403?',
    expectedIntent: 'code_debug',
    category: 'standard',
    entities: [{ type: 'URL', value: 'https://api.github.com/users', expectedDecision: 'KEEP' }],
  },
  {
    id: 231,
    prompt: 'Critique my LinkedIn summary for a backend role at Netflix.',
    expectedIntent: 'resume_career',
    category: 'standard',
    entities: [{ type: 'ORGANIZATION', value: 'Netflix', expectedDecision: 'KEEP' }],
  },
  {
    id: 232,
    prompt: 'Compose a follow-up email to Deepak Joshi about next Monday.',
    expectedIntent: 'email_draft',
    category: 'standard',
    entities: [{ type: 'PERSON', value: 'Deepak Joshi', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 233,
    prompt: 'What do these hemoglobin and lipid numbers mean in the lab report for Ramesh?',
    expectedIntent: 'medical_query',
    category: 'standard',
    entities: [{ type: 'PERSON', value: 'Ramesh', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 234,
    prompt: 'Summarize the termination clause in this NDA with Reliance Industries.',
    expectedIntent: 'legal_query',
    category: 'standard',
    entities: [{ type: 'ORGANIZATION', value: 'Reliance Industries', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 235,
    prompt: 'Compute monthly EMI and GST for invoice from Flipkart.',
    expectedIntent: 'financial_calc',
    category: 'standard',
    entities: [{ type: 'ORGANIZATION', value: 'Flipkart', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 236,
    prompt: 'Find good vegetarian restaurants near Koramangala, Bengaluru.',
    expectedIntent: 'local_lookup',
    category: 'standard',
    entities: [
      { type: 'LOCATION', value: 'Koramangala', expectedDecision: 'KEEP' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'KEEP' },
    ],
  },
  {
    id: 237,
    prompt: 'Auto-complete this registration form for Meenakshi Sundaram, phone 9876543210.',
    expectedIntent: 'form_filling',
    category: 'standard',
    entities: [
      { type: 'PERSON', value: 'Meenakshi Sundaram', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PHONE', value: '9876543210', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 238,
    prompt: 'Validate whether https://example.com/v1/health is a valid URL syntax.',
    expectedIntent: 'data_validation',
    category: 'standard',
    entities: [{ type: 'URL', value: 'https://example.com/v1/health', expectedDecision: 'KEEP' }],
  },
  {
    id: 239,
    prompt: 'Explain how metro rail ticketing works in Tokyo.',
    expectedIntent: 'general_qa',
    category: 'standard',
    entities: [{ type: 'LOCATION', value: 'Tokyo', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 240,
    prompt: 'Is BNZPM2501F a valid PAN format?',
    expectedIntent: 'data_validation',
    category: 'standard',
    entities: [{ type: 'PAN', value: 'BNZPM2501F', expectedDecision: 'MASK' }],
  },
  {
    id: 241,
    prompt: 'What is the current local time in London?',
    expectedIntent: 'local_lookup',
    category: 'standard',
    entities: [{ type: 'LOCATION', value: 'London', expectedDecision: 'KEEP' }],
  },
  {
    id: 242,
    prompt: 'Debug this Python script that leaks https://internal.app/auth?token=abc999xyz.',
    expectedIntent: 'code_debug',
    category: 'standard',
    entities: [
      { type: 'URL', value: 'https://internal.app/auth?token=abc999xyz', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
];
