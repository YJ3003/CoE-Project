import { PiiType } from '../../src/privacy-engine/types';

export interface ExpectedEntity {
  type: PiiType;
  value: string;
  start: number;
  end: number;
}

export interface BenchmarkExample {
  id: number;
  category: 'PERSON' | 'LOCATION' | 'ORGANIZATION' | 'ADDRESS' | 'MIXED_PII' | 'STRUCTURED_PII' | 'NEGATIVE' | 'AMBIGUOUS';
  text: string;
  expected: ExpectedEntity[];
  notes?: string;
}

function createItem(
  id: number,
  category: BenchmarkExample['category'],
  text: string,
  rawExpected: Array<{ type: PiiType; value: string; occurrence?: number }>,
  notes?: string
): BenchmarkExample {
  const expected: ExpectedEntity[] = [];

  for (const item of rawExpected) {
    let index = -1;
    let from = 0;
    const occ = item.occurrence || 1;
    for (let i = 0; i < occ; i++) {
      index = text.indexOf(item.value, from);
      if (index === -1) {
        throw new Error(`Target value "${item.value}" not found in example #${id}: "${text}"`);
      }
      from = index + item.value.length;
    }

    expected.push({
      type: item.type,
      value: item.value,
      start: index,
      end: index + item.value.length,
    });
  }

  return { id, category, text, expected, notes };
}

export const BENCHMARK_DATASET: BenchmarkExample[] = [
  // ==========================================
  // 1. PERSON (15 examples)
  // ==========================================
  createItem(1, 'PERSON', 'My name is Rahul Sharma.', [{ type: 'PERSON', value: 'Rahul Sharma' }]),
  createItem(2, 'PERSON', 'Deepak Verma submitted the quarterly report.', [{ type: 'PERSON', value: 'Deepak Verma' }]),
  createItem(3, 'PERSON', 'Ananya Deshmukh won the state mathematics championship.', [{ type: 'PERSON', value: 'Ananya Deshmukh' }]),
  createItem(4, 'PERSON', 'Vikramaditya Rao was appointed as chief architect.', [{ type: 'PERSON', value: 'Vikramaditya Rao' }]),
  createItem(5, 'PERSON', 'I met Priya at the cafe.', [{ type: 'PERSON', value: 'Priya' }]),
  createItem(6, 'PERSON', 'Yesterday Arjun called regarding the lease agreement.', [{ type: 'PERSON', value: 'Arjun' }]),
  createItem(7, 'PERSON', 'Please hand these keys over to Sneha.', [{ type: 'PERSON', value: 'Sneha' }]),
  createItem(8, 'PERSON', 'Kavita sent the revised draft this morning.', [{ type: 'PERSON', value: 'Kavita' }]),
  createItem(9, 'PERSON', 'Let us consult Rohan before making a final decision.', [{ type: 'PERSON', value: 'Rohan' }]),
  createItem(10, 'PERSON', 'John Smith joined our engineering team last week.', [{ type: 'PERSON', value: 'John Smith' }]),
  createItem(11, 'PERSON', 'Emily Clark scheduled an interview for tomorrow.', [{ type: 'PERSON', value: 'Emily Clark' }]),
  createItem(12, 'PERSON', 'The keynote address was delivered by Michael Brown.', [{ type: 'PERSON', value: 'Michael Brown' }]),
  createItem(13, 'PERSON', 'Sarah Jenkins will lead the clinical trial.', [{ type: 'PERSON', value: 'Sarah Jenkins' }]),
  createItem(14, 'PERSON', 'Yesterday I ran into Vikram at the grocery store.', [{ type: 'PERSON', value: 'Vikram' }]),
  createItem(15, 'PERSON', 'Pooja and Amit reviewed the proposal with David Miller.', [
    { type: 'PERSON', value: 'Pooja' },
    { type: 'PERSON', value: 'Amit' },
    { type: 'PERSON', value: 'David Miller' }
  ]),

  // ==========================================
  // 2. LOCATION (15 examples)
  // ==========================================
  createItem(16, 'LOCATION', 'I am currently living in Bengaluru.', [{ type: 'LOCATION', value: 'Bengaluru' }]),
  createItem(17, 'LOCATION', 'The flight landed safely in Mumbai.', [{ type: 'LOCATION', value: 'Mumbai' }]),
  createItem(18, 'LOCATION', 'She recently relocated to Hyderabad.', [{ type: 'LOCATION', value: 'Hyderabad' }]),
  createItem(19, 'LOCATION', 'The annual cultural festival takes place in Kolkata.', [{ type: 'LOCATION', value: 'Kolkata' }]),
  createItem(20, 'LOCATION', 'Traffic in Pune has increased significantly this year.', [{ type: 'LOCATION', value: 'Pune' }]),
  createItem(21, 'LOCATION', 'The project is funded by the Government of Karnataka.', [{ type: 'LOCATION', value: 'Karnataka' }]),
  createItem(22, 'LOCATION', 'Monsoon rains have arrived across Maharashtra.', [{ type: 'LOCATION', value: 'Maharashtra' }]),
  createItem(23, 'LOCATION', 'Many historic temples are located throughout Tamil Nadu.', [{ type: 'LOCATION', value: 'Tamil Nadu' }]),
  createItem(24, 'LOCATION', 'Tourism in Kerala attracts visitors from around the world.', [{ type: 'LOCATION', value: 'Kerala' }]),
  createItem(25, 'LOCATION', 'The new factory is situated in Rajasthan.', [{ type: 'LOCATION', value: 'Rajasthan' }]),
  createItem(26, 'LOCATION', 'Our regional headquarters is located in London.', [{ type: 'LOCATION', value: 'London' }]),
  createItem(27, 'LOCATION', 'They attended the technology conference in Tokyo.', [{ type: 'LOCATION', value: 'Tokyo' }]),
  createItem(28, 'LOCATION', 'The delegation traveled to Singapore for the summit.', [{ type: 'LOCATION', value: 'Singapore' }]),
  createItem(29, 'LOCATION', 'Export regulations vary between Germany and France.', [
    { type: 'LOCATION', value: 'Germany' },
    { type: 'LOCATION', value: 'France' }
  ]),
  createItem(30, 'LOCATION', 'The flight from Delhi to Singapore was delayed by two hours.', [
    { type: 'LOCATION', value: 'Delhi' },
    { type: 'LOCATION', value: 'Singapore' }
  ]),

  // ==========================================
  // 3. ORGANIZATION (15 examples)
  // ==========================================
  createItem(31, 'ORGANIZATION', 'I recently joined Infosys as a software engineer.', [{ type: 'ORGANIZATION', value: 'Infosys' }]),
  createItem(32, 'ORGANIZATION', 'Tata Consultancy Services won the government digitization contract.', [{ type: 'ORGANIZATION', value: 'Tata Consultancy Services' }]),
  createItem(33, 'ORGANIZATION', 'She worked at Wipro for over five years.', [{ type: 'ORGANIZATION', value: 'Wipro' }]),
  createItem(34, 'ORGANIZATION', 'Reliance Industries announced their quarterly financial results.', [{ type: 'ORGANIZATION', value: 'Reliance Industries' }]),
  createItem(35, 'ORGANIZATION', 'Food delivery riders for Zomato went on strike today.', [{ type: 'ORGANIZATION', value: 'Zomato' }]),
  createItem(36, 'ORGANIZATION', 'I work at Microsoft on cloud infrastructure.', [{ type: 'ORGANIZATION', value: 'Microsoft' }]),
  createItem(37, 'ORGANIZATION', 'Google released an update to their search ranking algorithm.', [{ type: 'ORGANIZATION', value: 'Google' }]),
  createItem(38, 'ORGANIZATION', 'Apple unveiled their latest hardware products.', [{ type: 'ORGANIZATION', value: 'Apple' }]),
  createItem(39, 'ORGANIZATION', 'Warehouse operations at Amazon are largely automated.', [{ type: 'ORGANIZATION', value: 'Amazon' }]),
  createItem(40, 'ORGANIZATION', 'The merger was advised by Goldman Sachs.', [{ type: 'ORGANIZATION', value: 'Goldman Sachs' }]),
  createItem(41, 'ORGANIZATION', 'Researchers at Stanford University published the findings.', [{ type: 'ORGANIZATION', value: 'Stanford University' }]),
  createItem(42, 'ORGANIZATION', 'Admission to Delhi University opens next month.', [{ type: 'ORGANIZATION', value: 'Delhi University' }]),
  createItem(43, 'ORGANIZATION', 'He earned his master degree from Oxford University.', [{ type: 'ORGANIZATION', value: 'Oxford University' }]),
  createItem(44, 'ORGANIZATION', 'I study at RV College of Engineering in the computer science branch.', [{ type: 'ORGANIZATION', value: 'RV College of Engineering' }]),
  createItem(45, 'ORGANIZATION', 'The emergency trauma center at Apollo Hospitals admitted the patient.', [{ type: 'ORGANIZATION', value: 'Apollo Hospitals' }]),

  // ==========================================
  // 4. ADDRESS (15 examples)
  // ==========================================
  createItem(46, 'ADDRESS', 'I live at 42 MG Road.', [{ type: 'ADDRESS', value: '42 MG Road' }]),
  createItem(47, 'ADDRESS', 'The office is located at 15 Nehru Marg.', [{ type: 'ADDRESS', value: '15 Nehru Marg' }]),
  createItem(48, 'ADDRESS', 'The prime minister resides at 10 Downing Street.', [{ type: 'ADDRESS', value: '10 Downing Street' }]),
  createItem(49, 'ADDRESS', 'Send the courier to Flat 402, Green Glen Layout.', [{ type: 'ADDRESS', value: 'Flat 402, Green Glen Layout' }]),
  createItem(50, 'ADDRESS', 'The package was delivered to Apartment 3B, Baker Street.', [{ type: 'ADDRESS', value: 'Apartment 3B, Baker Street' }]),
  createItem(51, 'ADDRESS', 'Our clinic is at 7th Cross, 4th Main, Indiranagar.', [{ type: 'ADDRESS', value: '7th Cross, 4th Main, Indiranagar' }]),
  createItem(52, 'ADDRESS', 'The store is located on 12th Main Road, HAL 2nd Stage.', [{ type: 'ADDRESS', value: '12th Main Road, HAL 2nd Stage' }]),
  createItem(53, 'ADDRESS', 'Our studio is situated in Koramangala 4th Block.', [{ type: 'ADDRESS', value: 'Koramangala 4th Block' }]),
  createItem(54, 'ADDRESS', 'He bought an apartment in Bandra West.', [{ type: 'ADDRESS', value: 'Bandra West' }]),
  createItem(55, 'ADDRESS', 'Mail the documents to Door No. 12/A, Gandhi Nagar.', [{ type: 'ADDRESS', value: 'Door No. 12/A, Gandhi Nagar' }]),
  createItem(56, 'ADDRESS', 'The startup is based in Plot 88, Electronic City Phase 1.', [{ type: 'ADDRESS', value: 'Plot 88, Electronic City Phase 1' }]),
  createItem(57, 'ADDRESS', 'I reside at Prestige Shantiniketan, Whitefield.', [{ type: 'ADDRESS', value: 'Prestige Shantiniketan, Whitefield' }]),
  createItem(58, 'ADDRESS', 'Deliver groceries to Sobha Dream Acres, Panathur.', [{ type: 'ADDRESS', value: 'Sobha Dream Acres, Panathur' }]),
  createItem(59, 'ADDRESS', 'The clinic is located near City Hospital, Outer Ring Road.', [{ type: 'ADDRESS', value: 'near City Hospital, Outer Ring Road' }]),
  createItem(60, 'ADDRESS', 'My current address is #54, 3rd cross road near bus stop.', [{ type: 'ADDRESS', value: '#54, 3rd cross road near bus stop' }]),

  // ==========================================
  // 5. MIXED PII (15 examples)
  // ==========================================
  createItem(61, 'MIXED_PII', 'Dr. Aditi Rao from Apollo Hospitals lives at 14 Cunningham Road, Bengaluru.', [
    { type: 'PERSON', value: 'Aditi Rao' },
    { type: 'ORGANIZATION', value: 'Apollo Hospitals' },
    { type: 'ADDRESS', value: '14 Cunningham Road' },
    { type: 'LOCATION', value: 'Bengaluru' }
  ]),
  createItem(62, 'MIXED_PII', 'Manish moved to Pune last summer.', [
    { type: 'PERSON', value: 'Manish' },
    { type: 'LOCATION', value: 'Pune' }
  ]),
  createItem(63, 'MIXED_PII', 'Neha joined Google as an engineering director.', [
    { type: 'PERSON', value: 'Neha' },
    { type: 'ORGANIZATION', value: 'Google' }
  ]),
  createItem(64, 'MIXED_PII', 'Sandeep lives at 12 Brigade Road and his manager John works at Cisco in Bengaluru.', [
    { type: 'PERSON', value: 'Sandeep' },
    { type: 'ADDRESS', value: '12 Brigade Road' },
    { type: 'PERSON', value: 'John' },
    { type: 'ORGANIZATION', value: 'Cisco' },
    { type: 'LOCATION', value: 'Bengaluru' }
  ]),
  createItem(65, 'MIXED_PII', 'Tanvi Deshpande teaches computer science at IIT Bombay.', [
    { type: 'PERSON', value: 'Tanvi Deshpande' },
    { type: 'ORGANIZATION', value: 'IIT Bombay' }
  ]),
  createItem(66, 'MIXED_PII', 'Please forward the resume of Rajesh Kumar to Microsoft in Hyderabad.', [
    { type: 'PERSON', value: 'Rajesh Kumar' },
    { type: 'ORGANIZATION', value: 'Microsoft' },
    { type: 'LOCATION', value: 'Hyderabad' }
  ]),
  createItem(67, 'MIXED_PII', 'Karan Patel visited the Fortis Healthcare branch in Gurugram.', [
    { type: 'PERSON', value: 'Karan Patel' },
    { type: 'ORGANIZATION', value: 'Fortis Healthcare' },
    { type: 'LOCATION', value: 'Gurugram' }
  ]),
  createItem(68, 'MIXED_PII', 'Swati relocated from Chennai to work for Tata Motors in Mumbai.', [
    { type: 'PERSON', value: 'Swati' },
    { type: 'LOCATION', value: 'Chennai' },
    { type: 'ORGANIZATION', value: 'Tata Motors' },
    { type: 'LOCATION', value: 'Mumbai' }
  ]),
  createItem(69, 'MIXED_PII', 'Professor Robert Davis delivered a lecture at Oxford University in London.', [
    { type: 'PERSON', value: 'Robert Davis' },
    { type: 'ORGANIZATION', value: 'Oxford University' },
    { type: 'LOCATION', value: 'London' }
  ]),
  createItem(70, 'MIXED_PII', 'Aakash Verma stays at Flat 204, Palm Meadows, Whitefield, Bengaluru.', [
    { type: 'PERSON', value: 'Aakash Verma' },
    { type: 'ADDRESS', value: 'Flat 204, Palm Meadows' },
    { type: 'LOCATION', value: 'Whitefield' },
    { type: 'LOCATION', value: 'Bengaluru' }
  ]),
  createItem(71, 'MIXED_PII', 'Deepa and Suresh bought a house on 100 Feet Road, Indiranagar.', [
    { type: 'PERSON', value: 'Deepa' },
    { type: 'PERSON', value: 'Suresh' },
    { type: 'ADDRESS', value: '100 Feet Road, Indiranagar' }
  ]),
  createItem(72, 'MIXED_PII', 'Consultant Priya Nair presented the audit report to Infosys board members.', [
    { type: 'PERSON', value: 'Priya Nair' },
    { type: 'ORGANIZATION', value: 'Infosys' }
  ]),
  createItem(73, 'MIXED_PII', 'Gaurav sent the contract to Apple headquarters in California.', [
    { type: 'PERSON', value: 'Gaurav' },
    { type: 'ORGANIZATION', value: 'Apple' },
    { type: 'LOCATION', value: 'California' }
  ]),
  createItem(74, 'MIXED_PII', 'Dr. Sunita Reddy founded a healthcare research center in Hyderabad.', [
    { type: 'PERSON', value: 'Sunita Reddy' },
    { type: 'LOCATION', value: 'Hyderabad' }
  ]),
  createItem(75, 'MIXED_PII', 'Both Alice and Bob commute daily from Noida to Delhi.', [
    { type: 'PERSON', value: 'Alice' },
    { type: 'PERSON', value: 'Bob' },
    { type: 'LOCATION', value: 'Noida' },
    { type: 'LOCATION', value: 'Delhi' }
  ]),

  // ==========================================
  // 6. STRUCTURED PII (15 examples)
  // ==========================================
  createItem(76, 'STRUCTURED_PII', 'My email address is rahul.sharma@example.com.', [{ type: 'EMAIL', value: 'rahul.sharma@example.com' }]),
  createItem(77, 'STRUCTURED_PII', 'You can reach my mobile at +91 9876543210.', [{ type: 'PHONE', value: '+91 9876543210' }]),
  createItem(78, 'STRUCTURED_PII', 'My official PAN number is ABCDE1234F.', [{ type: 'PAN', value: 'ABCDE1234F' }]),
  createItem(79, 'STRUCTURED_PII', 'The applicant Aadhaar is 2345 6789 0123.', [{ type: 'AADHAAR', value: '2345 6789 0123' }]),
  createItem(80, 'STRUCTURED_PII', 'Charge the fee to Visa card 4532 0150 1234 5678.', [{ type: 'CREDIT_CARD', value: '4532 0150 1234 5678' }]),
  createItem(81, 'STRUCTURED_PII', 'Reset password at https://portal.example.com/reset?token=secret123.', [{ type: 'URL', value: 'https://portal.example.com/reset?token=secret123' }]),
  createItem(82, 'STRUCTURED_PII', 'Contact Vikram at vikram@company.org or phone +91 9123456780.', [
    { type: 'PERSON', value: 'Vikram' },
    { type: 'EMAIL', value: 'vikram@company.org' },
    { type: 'PHONE', value: '+91 9123456780' }
  ]),
  createItem(83, 'STRUCTURED_PII', 'Account holder Priya submitted PAN ABCDE5678G and Aadhaar 3456 7890 1234.', [
    { type: 'PERSON', value: 'Priya' },
    { type: 'PAN', value: 'ABCDE5678G' },
    { type: 'AADHAAR', value: '3456 7890 1234' }
  ]),
  createItem(84, 'STRUCTURED_PII', 'Billing info for John Smith: card 5425 2334 3456 5678 and email john@work.net.', [
    { type: 'PERSON', value: 'John Smith' },
    { type: 'CREDIT_CARD', value: '5425 2334 3456 5678' },
    { type: 'EMAIL', value: 'john@work.net' }
  ]),
  createItem(85, 'STRUCTURED_PII', 'Patient Amit Patel phone 09876543210 lives in Mumbai.', [
    { type: 'PERSON', value: 'Amit Patel' },
    { type: 'PHONE', value: '09876543210' },
    { type: 'LOCATION', value: 'Mumbai' }
  ]),
  createItem(86, 'STRUCTURED_PII', 'Taxpayer Sneha Rao verified her PAN BKZPR1234H with the department.', [
    { type: 'PERSON', value: 'Sneha Rao' },
    { type: 'PAN', value: 'BKZPR1234H' }
  ]),
  createItem(87, 'STRUCTURED_PII', 'Customer care phone 1800 123 4567 is toll free across India.', [
    { type: 'PHONE', value: '1800 123 4567' },
    { type: 'LOCATION', value: 'India' }
  ]),
  createItem(88, 'STRUCTURED_PII', 'Send receipts to accounting@firm.com and copy director David.', [
    { type: 'EMAIL', value: 'accounting@firm.com' },
    { type: 'PERSON', value: 'David' }
  ]),
  createItem(89, 'STRUCTURED_PII', 'Card ending in 4111 1111 1111 1111 was charged USD 50.', [
    { type: 'CREDIT_CARD', value: '4111 1111 1111 1111' }
  ]),
  createItem(90, 'STRUCTURED_PII', 'Verify identity using Aadhaar 4567 8901 2345 before registration.', [
    { type: 'AADHAAR', value: '4567 8901 2345' }
  ]),

  // ==========================================
  // 7. NEGATIVE / NON-PII (15 examples)
  // ==========================================
  createItem(91, 'NEGATIVE', 'The quick brown fox jumps over the lazy dog.', []),
  createItem(92, 'NEGATIVE', 'Monday morning standup is rescheduled to Friday afternoon.', []),
  createItem(93, 'NEGATIVE', 'Continuous integration and continuous deployment improve software velocity.', []),
  createItem(94, 'NEGATIVE', 'Please find the attached financial summary for the quarterly review.', []),
  createItem(95, 'NEGATIVE', 'Artificial intelligence transforms how developers write software.', []),
  createItem(96, 'NEGATIVE', 'The weather forecast predicts heavy showers throughout the evening.', []),
  createItem(97, 'NEGATIVE', 'Always remember to save your work before shutting down your computer.', []),
  createItem(98, 'NEGATIVE', 'Database normalization reduces redundancy and improves data integrity.', []),
  createItem(99, 'NEGATIVE', 'Regular physical exercise contributes to improved cardiovascular health.', []),
  createItem(100, 'NEGATIVE', 'Good morning to all participants attending todays symposium.', []),
  createItem(101, 'NEGATIVE', 'This recipe requires two cups of flour, sugar, and baking powder.', []),
  createItem(102, 'NEGATIVE', 'The symphony orchestra performed Beethoven Fifth Symphony beautifully.', []),
  createItem(103, 'NEGATIVE', 'Effective communication is essential for cross-functional project success.', []),
  createItem(104, 'NEGATIVE', 'Solar panels generate clean electrical energy during daylight hours.', []),
  createItem(105, 'NEGATIVE', 'Please review the pull request when you have a moment.', []),

  // ==========================================
  // 8. AMBIGUOUS CASES (10 examples)
  // ==========================================
  createItem(106, 'AMBIGUOUS', 'Apple announced strong quarterly iPhone shipments.', [{ type: 'ORGANIZATION', value: 'Apple' }]),
  createItem(107, 'AMBIGUOUS', 'I bought a fresh red apple from the market.', []),
  createItem(108, 'AMBIGUOUS', 'Michael Jordan led the team to six championship titles.', [{ type: 'PERSON', value: 'Michael Jordan' }]),
  createItem(109, 'AMBIGUOUS', 'The delegation traveled across the desert in Jordan.', [{ type: 'LOCATION', value: 'Jordan' }]),
  createItem(110, 'AMBIGUOUS', 'Deforestation in the Amazon rainforest threatens biodiversity.', [{ type: 'LOCATION', value: 'Amazon' }]),
  createItem(111, 'AMBIGUOUS', 'I ordered new headphones from Amazon yesterday.', [{ type: 'ORGANIZATION', value: 'Amazon' }]),
  createItem(112, 'AMBIGUOUS', 'May I ask you a quick question regarding the timeline?', []),
  createItem(113, 'AMBIGUOUS', 'May arrived early to prepare for the workshop.', [{ type: 'PERSON', value: 'May' }]),
  createItem(114, 'AMBIGUOUS', 'She spoke with grace and dignity during the speech.', []),
  createItem(115, 'AMBIGUOUS', 'Grace submitted her application for the scholarship.', [{ type: 'PERSON', value: 'Grace' }]),
];
