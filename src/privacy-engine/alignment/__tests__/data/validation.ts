import { BenchmarkCase } from './tuning';

/**
 * Validation set (20 prompts, 44 entities) — used ONLY for weight selection in the ablation study.
 */
export const VALIDATION_CASES: BenchmarkCase[] = [
  // 5 Hinglish prompts
  {
    id: 101,
    prompt: 'Bengaluru mein aaj weather kaisa hai?',
    expectedIntent: 'local_lookup',
    category: 'hinglish',
    entities: [{ type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'KEEP' }],
  },
  {
    id: 102,
    prompt: 'Mera naam Amitabh hai aur mera PAN ABCDE1234F check karo.',
    expectedIntent: 'data_validation',
    category: 'hinglish',
    entities: [
      { type: 'PERSON', value: 'Amitabh', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 103,
    prompt: 'Priya ko ek leave email draft kar do kal ke liye.',
    expectedIntent: 'email_draft',
    category: 'hinglish',
    entities: [{ type: 'PERSON', value: 'Priya', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 104,
    prompt: 'Pune se Mumbai ka distance kitna hai by road?',
    expectedIntent: 'local_lookup',
    category: 'hinglish',
    entities: [
      { type: 'LOCATION', value: 'Pune', expectedDecision: 'KEEP' },
      { type: 'LOCATION', value: 'Mumbai', expectedDecision: 'KEEP' },
    ],
  },
  {
    id: 105,
    prompt: 'Is report ko summarize karo jo Rohan ne email rohan@corp.in se bheji hai.',
    expectedIntent: 'summarize',
    category: 'hinglish',
    entities: [
      { type: 'PERSON', value: 'Rohan', expectedDecision: 'PSEUDONYMISE' },
      { type: 'EMAIL', value: 'rohan@corp.in', expectedDecision: 'MASK' },
    ],
  },

  // 5 Multi-entity prompts
  {
    id: 106,
    prompt:
      'Summarize the onboarding notes for Deepika Rao at Flipkart, 100 Feet Road, Bengaluru, phone +91 9876501234, email deepika@flipkart.com.',
    expectedIntent: 'summarize',
    category: 'multi_entity',
    entities: [
      { type: 'PERSON', value: 'Deepika Rao', expectedDecision: 'PSEUDONYMISE' },
      { type: 'ORGANIZATION', value: 'Flipkart', expectedDecision: 'PSEUDONYMISE' },
      { type: 'ADDRESS', value: '100 Feet Road', expectedDecision: 'PSEUDONYMISE' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PHONE', value: '+91 9876501234', expectedDecision: 'MASK' },
      { type: 'EMAIL', value: 'deepika@flipkart.com', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 107,
    prompt:
      'Draft an email to Nitin Gadkari at Zoho in Chennai regarding PAN BNZPM2501F and Aadhaar 234156789012.',
    expectedIntent: 'email_draft',
    category: 'multi_entity',
    entities: [
      { type: 'PERSON', value: 'Nitin Gadkari', expectedDecision: 'PSEUDONYMISE' },
      { type: 'ORGANIZATION', value: 'Zoho', expectedDecision: 'PSEUDONYMISE' },
      { type: 'LOCATION', value: 'Chennai', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PAN', value: 'BNZPM2501F', expectedDecision: 'MASK' },
      { type: 'AADHAAR', value: '234156789012', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 108,
    prompt:
      'Rewrite this cover letter for Tanvi Shah applying to Amazon in Hyderabad with phone 9876543210 and email tanvi@mail.com.',
    expectedIntent: 'resume_career',
    category: 'multi_entity',
    entities: [
      { type: 'PERSON', value: 'Tanvi Shah', expectedDecision: 'PSEUDONYMISE' },
      { type: 'ORGANIZATION', value: 'Amazon', expectedDecision: 'KEEP' },
      { type: 'LOCATION', value: 'Hyderabad', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PHONE', value: '9876543210', expectedDecision: 'MASK' },
      { type: 'EMAIL', value: 'tanvi@mail.com', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 109,
    prompt:
      'Review this lease for 14 Brigade Road, Bengaluru between Landlord Corp and Sanjay Gupta, card 4111 1111 1111 1111.',
    expectedIntent: 'legal_query',
    category: 'multi_entity',
    entities: [
      { type: 'ADDRESS', value: '14 Brigade Road', expectedDecision: 'PSEUDONYMISE' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'PSEUDONYMISE' },
      { type: 'ORGANIZATION', value: 'Landlord Corp', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PERSON', value: 'Sanjay Gupta', expectedDecision: 'PSEUDONYMISE' },
      { type: 'CREDIT_CARD', value: '4111 1111 1111 1111', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 110,
    prompt:
      'Check if ops@service.io and https://status.service.io/health are valid, and ignore Aadhaar 234156789012.',
    expectedIntent: 'data_validation',
    category: 'multi_entity',
    entities: [
      { type: 'EMAIL', value: 'ops@service.io', expectedDecision: 'KEEP' },
      { type: 'URL', value: 'https://status.service.io/health', expectedDecision: 'KEEP' },
      { type: 'AADHAAR', value: '234156789012', expectedDecision: 'MASK' },
    ],
  },

  // 10 standard prompts
  {
    id: 111,
    prompt: 'Best hotels in London near Heathrow Airport?',
    expectedIntent: 'local_lookup',
    category: 'standard',
    entities: [{ type: 'LOCATION', value: 'London', expectedDecision: 'KEEP' }],
  },
  {
    id: 112,
    prompt: 'Debug why https://auth.dev.local/callback?token=secret123 fails in Chrome.',
    expectedIntent: 'code_debug',
    category: 'standard',
    entities: [{ type: 'URL', value: 'https://auth.dev.local/callback?token=secret123', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 113,
    prompt: 'Translate this paragraph into French: We visited Paris and met Claire.',
    expectedIntent: 'translate',
    category: 'standard',
    entities: [
      { type: 'LOCATION', value: 'Paris', expectedDecision: 'KEEP' },
      { type: 'PERSON', value: 'Claire', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
  {
    id: 114,
    prompt: 'Calculate monthly GST for invoice from Razorpay.',
    expectedIntent: 'financial_calc',
    category: 'standard',
    entities: [{ type: 'ORGANIZATION', value: 'Razorpay', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 115,
    prompt: 'Explain the radiology report for patient Pooja Hegde.',
    expectedIntent: 'medical_query',
    category: 'standard',
    entities: [{ type: 'PERSON', value: 'Pooja Hegde', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 116,
    prompt: 'Polish this LinkedIn summary for my engineering role at Atlassian.',
    expectedIntent: 'resume_career',
    category: 'standard',
    entities: [{ type: 'ORGANIZATION', value: 'Atlassian', expectedDecision: 'KEEP' }],
  },
  {
    id: 117,
    prompt: 'Proofread this note: My number is 9988776655, call me tomorrow.',
    expectedIntent: 'rewrite_edit',
    category: 'standard',
    entities: [{ type: 'PHONE', value: '9988776655', expectedDecision: 'MASK' }],
  },
  {
    id: 118,
    prompt: 'Populate this tax declaration form with PAN ABCDE1234F and email tax@user.in.',
    expectedIntent: 'form_filling',
    category: 'standard',
    entities: [
      { type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK' },
      { type: 'EMAIL', value: 'tax@user.in', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 119,
    prompt: 'How do solar microgrids operate in rural Karnataka?',
    expectedIntent: 'general_qa',
    category: 'standard',
    entities: [{ type: 'LOCATION', value: 'Karnataka', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 120,
    prompt: 'Validate whether +91 9876543210 is a properly formatted phone number.',
    expectedIntent: 'data_validation',
    category: 'standard',
    entities: [{ type: 'PHONE', value: '+91 9876543210', expectedDecision: 'KEEP' }],
  },
];
