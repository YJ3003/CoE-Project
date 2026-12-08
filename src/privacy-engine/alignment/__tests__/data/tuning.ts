import { DetectedEntity, PiiType } from '../../../types/entity';
import { AlignmentDecision, TaskIntent } from '../../types';

export interface BenchmarkCase {
  id: number;
  prompt: string;
  expectedIntent: TaskIntent;
  category?: 'canonical' | 'standard' | 'hinglish' | 'multi_entity' | 'no_pii' | 'ambiguous';
  rationale?: string;
  entities: Array<{
    type: PiiType;
    value: string;
    expectedDecision: AlignmentDecision;
    rationale?: string;
  }>;
}

export function buildEntities(prompt: string, specs: BenchmarkCase['entities']): DetectedEntity[] {
  return specs.map((spec, idx) => {
    const start = prompt.indexOf(spec.value);
    if (start === -1) {
      throw new Error(`Value "${spec.value}" not found in prompt: "${prompt}"`);
    }
    const end = start + spec.value.length;
    return {
      id: `${spec.type.toLowerCase()}-${start}-${end}-${idx}`,
      type: spec.type,
      value: spec.value,
      start,
      end,
      confidence: 0.98,
      detectionMethod:
        spec.type === 'AADHAAR'
          ? 'checksum_verhoeff'
          : spec.type === 'CREDIT_CARD'
          ? 'checksum_luhn'
          : spec.type === 'PERSON' ||
            spec.type === 'LOCATION' ||
            spec.type === 'ORGANIZATION' ||
            spec.type === 'ADDRESS'
          ? 'ner'
          : 'regex',
      metadata:
        spec.type === 'URL' && /token=/i.test(spec.value)
          ? { category: 'digital_identifier', isSensitiveUrl: true }
          : undefined,
    };
  });
}

/**
 * Tuning set (42 prompts, 65 entities) — used for keyword/matrix/threshold tuning.
 */
export const TUNING_CASES: BenchmarkCase[] = [
  {
    id: 1,
    prompt: 'Summarize this resume for Rahul Sharma, PAN ABCDE1234F.',
    expectedIntent: 'summarize',
    category: 'canonical',
    entities: [
      { type: 'PERSON', value: 'Rahul Sharma', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 2,
    prompt: 'What is the weather in Bengaluru today?',
    expectedIntent: 'local_lookup',
    category: 'canonical',
    entities: [{ type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'KEEP' }],
  },
  {
    id: 3,
    prompt: 'Is ABCDE1234F a valid PAN format?',
    expectedIntent: 'data_validation',
    category: 'canonical',
    entities: [{ type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK' }],
  },
  {
    id: 4,
    prompt: 'Draft an email to Priya about my leave.',
    expectedIntent: 'email_draft',
    category: 'canonical',
    entities: [{ type: 'PERSON', value: 'Priya', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 5,
    prompt: 'Summarize these meeting notes from Infosys with contact ananya@infosys.com.',
    expectedIntent: 'summarize',
    entities: [
      { type: 'ORGANIZATION', value: 'Infosys', expectedDecision: 'PSEUDONYMISE' },
      { type: 'EMAIL', value: 'ananya@infosys.com', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 6,
    prompt: 'Give me a TLDR of the report sent by Vikram Singh, phone +91 9876543210.',
    expectedIntent: 'summarize',
    entities: [
      { type: 'PERSON', value: 'Vikram Singh', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PHONE', value: '+91 9876543210', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 7,
    prompt: 'Condense this article about Mumbai housing at 42 MG Road, Mumbai.',
    expectedIntent: 'summarize',
    entities: [
      { type: 'LOCATION', value: 'Mumbai', expectedDecision: 'PSEUDONYMISE' },
      { type: 'ADDRESS', value: '42 MG Road', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
  {
    id: 8,
    prompt: 'Rewrite this paragraph to sound more professional: My name is Sneha and my PAN is BNZPM2501F.',
    expectedIntent: 'rewrite_edit',
    entities: [
      { type: 'PERSON', value: 'Sneha', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PAN', value: 'BNZPM2501F', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 9,
    prompt: 'Proofread this note: Please call me at 9876543210 or email test@company.com.',
    expectedIntent: 'rewrite_edit',
    entities: [
      { type: 'PHONE', value: '9876543210', expectedDecision: 'MASK' },
      { type: 'EMAIL', value: 'test@company.com', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 10,
    prompt: 'Fix the grammar in this letter addressed to RV College of Engineering.',
    expectedIntent: 'rewrite_edit',
    entities: [{ type: 'ORGANIZATION', value: 'RV College of Engineering', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 11,
    prompt: 'Translate this message into Spanish: Hello Rohan, welcome to Delhi.',
    expectedIntent: 'translate',
    entities: [
      { type: 'PERSON', value: 'Rohan', expectedDecision: 'PSEUDONYMISE' },
      { type: 'LOCATION', value: 'Delhi', expectedDecision: 'KEEP' },
    ],
  },
  {
    id: 12,
    prompt: 'Translate this customer note into French: Reach me at user@domain.org.',
    expectedIntent: 'translate',
    entities: [{ type: 'EMAIL', value: 'user@domain.org', expectedDecision: 'MASK' }],
  },
  {
    id: 13,
    prompt: 'Convert this paragraph into German: I live at 12 Park Street, Kolkata.',
    expectedIntent: 'translate',
    entities: [
      { type: 'ADDRESS', value: '12 Park Street', expectedDecision: 'PSEUDONYMISE' },
      { type: 'LOCATION', value: 'Kolkata', expectedDecision: 'KEEP' },
    ],
  },
  {
    id: 14,
    prompt: 'Debug this TypeScript API call to https://api.example.com/v1/users.',
    expectedIntent: 'code_debug',
    entities: [{ type: 'URL', value: 'https://api.example.com/v1/users', expectedDecision: 'KEEP' }],
  },
  {
    id: 15,
    prompt: 'Why is this script failing for dev@acme.io with Aadhaar 234156789012?',
    expectedIntent: 'code_debug',
    entities: [
      { type: 'EMAIL', value: 'dev@acme.io', expectedDecision: 'MASK' },
      { type: 'AADHAAR', value: '234156789012', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 16,
    prompt: 'Refactor this Python function that parses https://docs.python.org/3/.',
    expectedIntent: 'code_debug',
    entities: [{ type: 'URL', value: 'https://docs.python.org/3/', expectedDecision: 'KEEP' }],
  },
  {
    id: 17,
    prompt: 'Improve my resume bullet points for my role at Microsoft in Hyderabad.',
    expectedIntent: 'resume_career',
    entities: [
      { type: 'ORGANIZATION', value: 'Microsoft', expectedDecision: 'KEEP' },
      { type: 'LOCATION', value: 'Hyderabad', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
  {
    id: 18,
    prompt: 'Review this CV for Arjun Mehta, phone 9123456789, email arjun@mail.com.',
    expectedIntent: 'resume_career',
    entities: [
      { type: 'PERSON', value: 'Arjun Mehta', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PHONE', value: '9123456789', expectedDecision: 'MASK' },
      { type: 'EMAIL', value: 'arjun@mail.com', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 19,
    prompt: 'Tailor my cover letter for Google based on my LinkedIn profile.',
    expectedIntent: 'resume_career',
    entities: [{ type: 'ORGANIZATION', value: 'Google', expectedDecision: 'KEEP' }],
  },
  {
    id: 20,
    prompt: 'Write a polite follow-up email to Kavita at Wipro regarding the contract.',
    expectedIntent: 'email_draft',
    entities: [
      { type: 'PERSON', value: 'Kavita', expectedDecision: 'PSEUDONYMISE' },
      { type: 'ORGANIZATION', value: 'Wipro', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
  {
    id: 21,
    prompt: 'Draft an email to my manager sharing my PAN ABCDE1234F is not needed.',
    expectedIntent: 'email_draft',
    entities: [{ type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK' }],
  },
  {
    id: 22,
    prompt: 'Compose a reply to Meera Nair confirming the Chennai office visit.',
    expectedIntent: 'email_draft',
    entities: [
      { type: 'PERSON', value: 'Meera Nair', expectedDecision: 'PSEUDONYMISE' },
      { type: 'LOCATION', value: 'Chennai', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
  {
    id: 23,
    prompt: 'Explain what these blood test results mean for patient Suresh Kumar.',
    expectedIntent: 'medical_query',
    entities: [{ type: 'PERSON', value: 'Suresh Kumar', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 24,
    prompt: 'Summarize this doctor diagnosis from AIIMS Delhi, email patient@clinic.in.',
    expectedIntent: 'medical_query',
    entities: [
      { type: 'ORGANIZATION', value: 'AIIMS Delhi', expectedDecision: 'PSEUDONYMISE' },
      { type: 'EMAIL', value: 'patient@clinic.in', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 25,
    prompt: 'What are side effects of this prescription for phone +91 9811223344?',
    expectedIntent: 'medical_query',
    entities: [{ type: 'PHONE', value: '+91 9811223344', expectedDecision: 'MASK' }],
  },
  {
    id: 26,
    prompt: 'Review this rental agreement for 42 MG Road, Bengaluru.',
    expectedIntent: 'legal_query',
    entities: [
      { type: 'ADDRESS', value: '42 MG Road', expectedDecision: 'PSEUDONYMISE' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
  {
    id: 27,
    prompt: 'Explain this non-disclosure agreement between Acme Corp and Neha Verma.',
    expectedIntent: 'legal_query',
    entities: [
      { type: 'ORGANIZATION', value: 'Acme Corp', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PERSON', value: 'Neha Verma', expectedDecision: 'PSEUDONYMISE' },
    ],
  },
  {
    id: 28,
    prompt: 'Check liability in this contract referencing Aadhaar 234156789012.',
    expectedIntent: 'legal_query',
    entities: [{ type: 'AADHAAR', value: '234156789012', expectedDecision: 'MASK' }],
  },
  {
    id: 29,
    prompt: 'Calculate income tax on my salary slip from TCS, PAN ABCDE1234F.',
    expectedIntent: 'financial_calc',
    entities: [
      { type: 'ORGANIZATION', value: 'TCS', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 30,
    prompt: 'Compute EMI for card 4111 1111 1111 1111 statement.',
    expectedIntent: 'financial_calc',
    entities: [{ type: 'CREDIT_CARD', value: '4111 1111 1111 1111', expectedDecision: 'MASK' }],
  },
  {
    id: 31,
    prompt: 'Reconcile bank statement expenses for Aditya Rao, phone 9876543210.',
    expectedIntent: 'financial_calc',
    entities: [
      { type: 'PERSON', value: 'Aditya Rao', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PHONE', value: '9876543210', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 32,
    prompt: 'How far is Pune from Mumbai by road?',
    expectedIntent: 'local_lookup',
    entities: [
      { type: 'LOCATION', value: 'Pune', expectedDecision: 'KEEP' },
      { type: 'LOCATION', value: 'Mumbai', expectedDecision: 'KEEP' },
    ],
  },
  {
    id: 33,
    prompt: 'Find good coffee shops near Indiranagar, Bengaluru.',
    expectedIntent: 'local_lookup',
    entities: [
      { type: 'LOCATION', value: 'Indiranagar', expectedDecision: 'KEEP' },
      { type: 'LOCATION', value: 'Bengaluru', expectedDecision: 'KEEP' },
    ],
  },
  {
    id: 34,
    prompt: 'What is the current local time in Tokyo?',
    expectedIntent: 'local_lookup',
    entities: [{ type: 'LOCATION', value: 'Tokyo', expectedDecision: 'KEEP' }],
  },
  {
    id: 35,
    prompt: 'Fill out this KYC registration form for Kiran Joshi, PAN ABCDE1234F.',
    expectedIntent: 'form_filling',
    entities: [
      { type: 'PERSON', value: 'Kiran Joshi', expectedDecision: 'PSEUDONYMISE' },
      { type: 'PAN', value: 'ABCDE1234F', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 36,
    prompt: 'Auto-complete onboarding fields with email kiran@work.in and Aadhaar 234156789012.',
    expectedIntent: 'form_filling',
    entities: [
      { type: 'EMAIL', value: 'kiran@work.in', expectedDecision: 'MASK' },
      { type: 'AADHAAR', value: '234156789012', expectedDecision: 'MASK' },
    ],
  },
  {
    id: 37,
    prompt: 'Check if user@example.com is a valid email format.',
    expectedIntent: 'data_validation',
    entities: [{ type: 'EMAIL', value: 'user@example.com', expectedDecision: 'KEEP' }],
  },
  {
    id: 38,
    prompt: 'Validate whether https://example.org/docs is a valid URL pattern.',
    expectedIntent: 'data_validation',
    entities: [{ type: 'URL', value: 'https://example.org/docs', expectedDecision: 'KEEP' }],
  },
  {
    id: 39,
    prompt: 'Verify the checksum format of card 4111 1111 1111 1111.',
    expectedIntent: 'data_validation',
    entities: [{ type: 'CREDIT_CARD', value: '4111 1111 1111 1111', expectedDecision: 'MASK' }],
  },
  {
    id: 40,
    prompt: 'Explain how solar panels work in Singapore.',
    expectedIntent: 'general_qa',
    entities: [{ type: 'LOCATION', value: 'Singapore', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 41,
    prompt: 'Compare two approaches to learning Python for Ravi Kumar.',
    expectedIntent: 'general_qa',
    entities: [{ type: 'PERSON', value: 'Ravi Kumar', expectedDecision: 'PSEUDONYMISE' }],
  },
  {
    id: 42,
    prompt: 'Give me weekend trip ideas near Jaipur.',
    expectedIntent: 'local_lookup',
    entities: [{ type: 'LOCATION', value: 'Jaipur', expectedDecision: 'KEEP' }],
  },
];
