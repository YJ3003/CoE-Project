import { NerModelProvider, RawNerEntity } from '../types';

// Common English words, adjectives, participles, and roles to reject from PERSON
const COMMON_NON_PERSON_WORDS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'There', 'Here', 'Where', 'When', 'Why',
  'How', 'What', 'Who', 'Which', 'Please', 'Kindly', 'Thank', 'Thanks', 'Hello',
  'Dear', 'Good', 'Morning', 'Evening', 'Today', 'Tomorrow', 'Yesterday', 'Before',
  'After', 'During', 'Under', 'Above', 'Between', 'Among', 'Through', 'Without',
  'Within', 'Because', 'Although', 'However', 'Therefore', 'Furthermore', 'Moreover',
  'Sorry', 'Fine', 'Great', 'Happy', 'Sure', 'Ready', 'Looking', 'Writing', 'Working',
  'Trying', 'Calling', 'Asking', 'Currently', 'Back', 'Later', 'Now', 'Available',
  'Unable', 'Interested', 'Indian', 'American', 'Software', 'Senior', 'Junior',
  'Student', 'Engineer', 'Doctor', 'Manager', 'Developer', 'Support', 'Sales',
  'Admin', 'Service', 'Team', 'Urgent', 'Important', 'Confidential', 'Test', 'Demo',
  'Sample', 'Example', 'Draft', 'Final', 'True', 'False', 'Null', 'Undefined',
  'Error', 'Bug', 'Issue', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
  'Saturday', 'Sunday', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]);

const NON_LOCATION_WORDS = new Set([
  ...COMMON_NON_PERSON_WORDS,
  'English', 'Hindi', 'Spanish', 'French', 'German', 'Japanese', 'Chinese',
  'Home', 'Work', 'Office', 'School', 'College', 'Hospital', 'Town', 'City',
]);

const LOWERCASE_NAME_STOPWORDS = new Set([
  'and', 'or', 'but', 'from', 'in', 'at', 'for', 'with', 'by', 'to', 'of', 'on',
  'my', 'your', 'our', 'i', 'me', 'please', 'can', 'could', 'would', 'should',
  'what', 'how', 'where', 'when', 'who', 'is', 'am', 'are', 'was', 'were',
  'the', 'a', 'an', 'here', 'there', 'today', 'now', 'currently', 'working',
  'about', 'also', 'she', 'he', 'they', 'we', 'who', 'lives', 'works',
]);

// Curated Indian first names & surnames (unambiguous in English prose; excludes English words like Dev, Ram, May, Hope)
const INDIAN_FIRST_NAMES = new Set([
  'aarav', 'aakash', 'aarti', 'aayush', 'abhay', 'abhinav', 'abhishek', 'aditi', 'aditya',
  'advait', 'ahana', 'ajay', 'akash', 'akhil', 'akshay', 'alok', 'aman', 'amar', 'amisha',
  'amit', 'amita', 'amrita', 'anand', 'ananya', 'anil', 'anirudh', 'anisha', 'anita',
  'anjali', 'ankit', 'ankita', 'ankur', 'anmol', 'ansh', 'anshul', 'anuj', 'anup', 'anupama',
  'anurag', 'anushka', 'aparna', 'archana', 'arjun', 'arnav', 'arpit', 'arpita', 'arun',
  'arvind', 'aryan', 'asha', 'ashish', 'ashok', 'ashwini', 'asmita', 'atharv', 'atul',
  'avani', 'avinash', 'ayush', 'ayushi', 'bhavna', 'bhavesh', 'bharat', 'bhargav', 'bharti',
  'chaitanya', 'chandan', 'chandni', 'charu', 'chetan', 'chirag', 'deepak', 'deepali',
  'deepika', 'devansh', 'devika', 'dhruv', 'diksha', 'dinesh', 'divya', 'diya', 'esha',
  'farhan', 'gaurav', 'gayatri', 'geeta', 'girish', 'gopal', 'govind', 'harish', 'harsh',
  'harsha', 'harshal', 'harshita', 'hema', 'hemant', 'hitesh', 'hrithik', 'ishaan', 'ishita',
  'jagdish', 'jai', 'jatin', 'jaya', 'jayant', 'jayesh', 'jignesh', 'jyoti', 'kabir',
  'kajal', 'kalpana', 'kamal', 'kamlesh', 'kanika', 'kapil', 'karan', 'kartik', 'kartikeya',
  'kaushik', 'kavita', 'kavya', 'keshav', 'khushi', 'kiran', 'kirti', 'kishan', 'kishore',
  'komal', 'krishna', 'kriti', 'kritika', 'kunal', 'lakshmi', 'lalit', 'lavanya', 'lokesh',
  'madhav', 'madhu', 'madhuri', 'mahesh', 'maithili', 'malini', 'mamta', 'manan', 'manav',
  'manish', 'manisha', 'manju', 'manoj', 'mansi', 'mayank', 'meena', 'meenakshi', 'meera',
  'megha', 'mehul', 'mihir', 'milan', 'mitali', 'mohit', 'monika', 'mridul', 'mukesh',
  'muskan', 'nadeem', 'nakul', 'namita', 'namrata', 'nandini', 'naresh', 'naveen', 'navneet',
  'neel', 'neelam', 'neeraj', 'neha', 'nidhi', 'niharika', 'nikhil', 'nikita', 'nilesh',
  'nilima', 'nimish', 'nipa', 'niraj', 'nirav', 'nisha', 'nishant', 'nitesh', 'nitin',
  'nitya', 'pallavi', 'pankaj', 'parth', 'pavan', 'pawan', 'payal', 'pooja', 'poonam',
  'prabhat', 'pradeep', 'pradnya', 'pragya', 'prajwal', 'prakash', 'pramod', 'pranav',
  'pranjal', 'prasad', 'prashant', 'pratap', 'prateek', 'prathamesh', 'pratibha', 'pratik',
  'praveen', 'preeti', 'prem', 'prerna', 'priya', 'priyanka', 'puneet', 'purva', 'pushkar',
  'rachit', 'radha', 'radhika', 'raghav', 'rahul', 'rajesh', 'rajeev', 'rajiv', 'rajni',
  'rakesh', 'ramesh', 'ramya', 'ranjan', 'ranjit', 'rashmi', 'ravi', 'ravindra', 'rekha',
  'renu', 'reshma', 'revathi', 'rhea', 'riddhi', 'rishabh', 'rishi', 'ritesh', 'ritika',
  'ritu', 'riya', 'rohan', 'rohit', 'roshni', 'ruchika', 'rudra', 'rupesh', 'rushabh',
  'sachin', 'sagar', 'sahil', 'sakshi', 'salman', 'sameer', 'samir', 'sanchit', 'sandeep',
  'sandhya', 'sangeeta', 'sanjana', 'sanjay', 'sanjeev', 'sanket', 'santosh', 'sapna',
  'sarah', 'sarika', 'sarita', 'sarthak', 'satish', 'saurabh', 'savita', 'seema', 'shagun',
  'shailesh', 'shakti', 'shalini', 'shankar', 'shantanu', 'sharad', 'shashi', 'sheetal',
  'shekhar', 'shilpa', 'shivam', 'shivani', 'shobha', 'shraddha', 'shreya', 'shreyas',
  'shrishti', 'shruti', 'shubham', 'shubhangi', 'shweta', 'siddharth', 'siddhi', 'simran',
  'sneha', 'snehal', 'soham', 'sohan', 'somya', 'sonal', 'sonali', 'sonia', 'sonu',
  'soumya', 'sourabh', 'srishti', 'subhash', 'subramanian', 'suchitra', 'sudha', 'sudhir',
  'suhas', 'sujata', 'sujit', 'sukanya', 'sulabha', 'suman', 'sumit', 'sunaina', 'sunil',
  'sunita', 'sunny', 'supriya', 'suraj', 'suresh', 'surya', 'sushant', 'sushil', 'sushma',
  'swapna', 'swapnil', 'swati', 'tanmay', 'tanvi', 'tanya', 'tarun', 'tejas', 'trisha',
  'tushar', 'uday', 'uma', 'umesh', 'urvashi', 'utkarsh', 'vaibhav', 'vaishali', 'vaishnavi',
  'vandana', 'varsha', 'varun', 'vasant', 'vasudha', 'vedant', 'venkat', 'vibha', 'vidya',
  'vijay', 'vikas', 'vikram', 'vikramaditya', 'vikrant', 'vimal', 'vinay', 'vineet',
  'vinod', 'vipin', 'vipul', 'viraj', 'virat', 'vishal', 'vishnu', 'vivek', 'vrinda',
  'yash', 'yashwant', 'yogesh', 'yuvraj', 'zoya', 'zeenat', 'zafar', 'farah', 'aisha',
  'fatima', 'imran', 'irfan', 'rizwan', 'tariq', 'yusuf', 'arjun', 'kabir', 'veer',
]);

const INDIAN_SURNAMES = new Set([
  'acharya', 'agarwal', 'agrawal', 'ahluwalia', 'ahuja', 'iyer', 'iyengar', 'ambedkar',
  'anand', 'arora', 'awasthi', 'babu', 'bajaj', 'bakshi', 'balakrishnan', 'banerjee',
  'bansal', 'bhat', 'bhatia', 'bhatt', 'bhattacharya', 'bhosale', 'biswas', 'bose',
  'chandra', 'chandrasekhar', 'chatterjee', 'chaudhary', 'chauhan', 'chawla', 'chopra',
  'choudhary', 'chowdhury', 'dalal', 'das', 'dasgupta', 'datta', 'dave', 'desai',
  'deshmukh', 'deshpande', 'devgan', 'dewan', 'dhar', 'dhawan', 'dhillon', 'dixit',
  'dubey', 'dutta', 'dwivedi', 'gandhi', 'ganguly', 'garg', 'ghosh', 'gill', 'goel',
  'gokhale', 'gopalakrishnan', 'goswami', 'goyal', 'grewal', 'grover', 'guha', 'gupta',
  'hegde', 'iyer', 'jain', 'jaiswal', 'jha', 'jindal', 'joshi', 'kadam', 'kakkar',
  'kalra', 'kamat', 'kamath', 'kapoor', 'kapur', 'kashyap', 'kaul', 'kaur', 'khan',
  'khanna', 'khandelwal', 'kulkarni', 'kumar', 'kurian', 'lal', 'mahajan', 'maheshwari',
  'malhotra', 'malik', 'mandal', 'mani', 'mehta', 'menon', 'mishra', 'misra', 'mittal',
  'modi', 'mohan', 'mukherjee', 'murthy', 'naidu', 'nair', 'nambiar', 'narayanan',
  'natarajan', 'nath', 'nayak', 'nayar', 'nigam', 'oberoi', 'ojha', 'pai', 'pal',
  'panchal', 'panda', 'pandey', 'pandit', 'panicker', 'pant', 'parikh', 'parmar',
  'patel', 'pathak', 'patil', 'patnaik', 'pawar', 'pillai', 'prabhu', 'prasad',
  'purohit', 'qamar', 'qureshi', 'raghavan', 'raheja', 'rai', 'raina', 'rajput',
  'ramachandran', 'raman', 'ramaswamy', 'rana', 'ranade', 'rao', 'rastogi', 'rathore',
  'raval', 'rawat', 'reddy', 'roy', 'saha', 'sahni', 'saini', 'salunkhe', 'samant',
  'sandhu', 'sanghvi', 'sankaran', 'sanyal', 'sarin', 'sarkar', 'sarma', 'saxena',
  'sen', 'sengupta', 'seth', 'sethi', 'shah', 'sharma', 'shekhar', 'shetty', 'shinde',
  'shukla', 'siddiqui', 'singh', 'singhal', 'sinha', 'soman', 'soni', 'sood',
  'srinivasan', 'srivastava', 'subramanian', 'sundaram', 'suresh', 'swamy', 'talwar',
  'tandon', 'tendulkar', 'thakur', 'tiwari', 'tripathi', 'trivedi', 'tyagi', 'upadhyay',
  'vaidya', 'varma', 'venkatesh', 'verma', 'vij', 'wagh', 'wagle', 'yadav', 'zaidi',
]);

// Institutional keywords for ORGANIZATION extraction
const ORG_PATTERNS = [
  /\b([A-Z][A-Za-z0-9.'&]+(?:\s+[A-Z][A-Za-z0-9.'&]+)*\s+(?:College(?:\s+of\s+[A-Z][a-zA-Z]+)+|University|Institute(?:\s+of\s+[A-Z][a-zA-Z]+)*|Hospital|Foundation|Laboratories|Labs|Technologies|Tech|Solutions|Systems|Enterprises|Associates|Diagnostics|Clinic|Medical\s+Center|Bank|Corporation|Corp\.?|Pvt\.?\s+Ltd\.?|Ltd\.?|Limited|Inc\.?|LLP|PLC|GmbH))\b/g,
  /\b(RV\s+College\s+of\s+Engineering)\b/gi,
  /\b(IIT\s+[A-Z][a-z]+|NIT\s+[A-Z][a-z]+|AIIMS(?:\s+[A-Z][a-z]+)?|IIM\s+[A-Z][a-z]+)\b/g,
];

// Major locations (Indian metros, states, tourist hubs, and global cities/countries)
const KNOWN_LOCATIONS = new Set([
  'bengaluru', 'bangalore', 'mumbai', 'delhi', 'new delhi', 'hyderabad', 'chennai',
  'kolkata', 'pune', 'ahmedabad', 'jaipur', 'gurugram', 'gurgaon', 'noida',
  'greater noida', 'faridabad', 'ghaziabad', 'thane', 'navi mumbai', 'mysuru', 'mysore',
  'kochi', 'cochin', 'coimbatore', 'indore', 'bhopal', 'lucknow', 'chandigarh',
  'surat', 'nagpur', 'visakhapatnam', 'vizag', 'patna', 'bhubaneswar',
  'thiruvananthapuram', 'trivandrum', 'mangalore', 'mangaluru', 'vadodara', 'goa',
  'shimla', 'manali', 'udaipur', 'jodhpur', 'varanasi', 'agra', 'amritsar',
  'dehradun', 'guwahati', 'ranchi', 'raipur', 'madurai', 'nashik', 'rajkot',
  'kanpur', 'pondicherry', 'puducherry', 'ooty', 'coorg', 'kodagu', 'ladakh', 'leh',
  'srinagar', 'rishikesh', 'haridwar', 'tirupati', 'vijayawada',
  'karnataka', 'maharashtra', 'tamil nadu', 'telangana', 'kerala', 'gujarat',
  'rajasthan', 'uttar pradesh', 'madhya pradesh', 'west bengal', 'punjab',
  'haryana', 'bihar', 'odisha', 'assam', 'india',
  'london', 'new york', 'san francisco', 'california', 'singapore', 'tokyo',
  'berlin', 'paris', 'toronto', 'vancouver', 'seattle', 'boston', 'chicago',
  'los angeles', 'austin', 'miami', 'dallas', 'houston', 'sydney', 'melbourne',
  'amsterdam', 'zurich', 'geneva', 'frankfurt', 'munich', 'seoul', 'beijing',
  'shanghai', 'hong kong', 'bangkok', 'kuala lumpur', 'dublin', 'dubai',
  'abu dhabi', 'doha', 'riyadh', 'cairo', 'cape town', 'rome', 'milan',
  'madrid', 'barcelona', 'lisbon', 'vienna', 'prague', 'united states',
  'united kingdom', 'canada', 'germany', 'france', 'japan', 'australia',
  'spain', 'italy', 'switzerland', 'netherlands', 'sweden', 'norway', 'ireland',
  'new zealand', 'south korea', 'thailand', 'indonesia', 'vietnam', 'uae', 'usa',
]);

const KNOWN_LOCATIONS_SORTED = Array.from(KNOWN_LOCATIONS).sort((a, b) => b.length - a.length);
const KNOWN_LOCATION_REGEX = new RegExp(
  `\\b(${KNOWN_LOCATIONS_SORTED.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|')})\\b`,
  'gi'
);

const CONTEXTUAL_LOCATION_REGEX = /\b(?:weather(?:\s+like)?\s+(?:in|at|for)|forecast\s+(?:in|for)|temperature\s+(?:in|at)|aqi\s+(?:in|at)|traffic\s+(?:in|at)|time\s+in|hotels?\s+(?:in|near)|restaurants?\s+(?:in|near)|cafes?\s+(?:in|near)|flights?\s+(?:to|from)|trains?\s+(?:to|from)|directions?\s+to|route\s+to|how\s+far\s+is|distance\s+(?:to|from)|live\s+in|reside\s+in|staying\s+in|based\s+in|located\s+in)\s+([A-Z][a-z]{2,20}(?:\s+[A-Z][a-z]{2,20}){0,2})\b/g;

export class FastLocalProvider implements NerModelProvider {
  readonly id = 'provider-fast-local-ner';
  readonly name = 'Fast Local Contextual NER Provider';

  isReady(): boolean {
    return true;
  }

  async extractEntities(text: string): Promise<RawNerEntity[]> {
    const results: RawNerEntity[] = [];
    if (!text || text.trim().length === 0) return results;

    // 1. Extract PERSON entities
    this.extractPersons(text, results);

    // 2. Extract ORGANIZATION entities
    this.extractOrganizations(text, results);

    // 3. Extract LOCATION entities
    this.extractLocations(text, results);

    return results;
  }

  private extractPersons(text: string, results: RawNerEntity[]): void {
    const isRejectedWord = (word: string): boolean =>
      COMMON_NON_PERSON_WORDS.has(word) ||
      KNOWN_LOCATIONS.has(word.toLowerCase()) ||
      LOWERCASE_NAME_STOPWORDS.has(word.toLowerCase());

    const addPerson = (personName: string, start: number, clue: string, confidence = 0.95) => {
      const end = start + personName.length;
      if (results.some((r) => Math.max(r.start, start) < Math.min(r.end, end))) return;
      results.push({
        type: 'PERSON',
        value: personName,
        start,
        end,
        confidence,
        metadata: { category: 'personal', contextClue: clue, detectionMethod: 'rule' },
      });
    };

    // Pattern 1: Capitalized contextual & relational introductions
    // ("My name is X", "My friend's name is X", "His name is X", "Someone named X", "Dr. X", "I am X")
    const introRegex = /\b(?:(?:(?:[Mm]y|[Yy]our|[Hh]is|[Hh]er|[Tt]heir|[Oo]ur|[Aa])\s+(?:best\s+)?(?:friend|colleague|coworker|manager|boss|teammate|partner|spouse|wife|husband|brother|sister|father|mother|dad|mom|son|daughter|uncle|aunt|cousin|doctor|teacher|professor|client|customer|patient|student|neighbou?r|roommate|mentor|lead)(?:'s|s')?\s+name\s+is|(?:[Mm]y|[Hh]is|[Hh]er|[Tt]heir)\s+name\s+is|(?:someone|anyone|person|guy|girl|man|woman)\s+(?:named|called)|[Tt]his\s+is|[Cc]all\s+me|[Cc]ontact|[Dd]r\.|[Mm]r\.|[Mm]s\.|[Mm]rs\.|(?:[Ff]ull\s+)?[Nn]ame\s*:|[Pp]atient(?:\s+[Nn]ame)?\s*:|[Aa]pplicant(?:\s+[Nn]ame)?\s*:|[Ee]mployee(?:\s+[Nn]ame)?\s*:)\s+|[Ii](?:'m|\s+am)\s+)([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,3})\b/g;
    for (const match of text.matchAll(introRegex)) {
      if (match.index === undefined) continue;
      const fullMatch = match[0];
      const personName = match[1].trim();
      const start = match.index + (fullMatch.length - personName.length);

      const words = personName.split(/\s+/);
      if (words.some((w) => isRejectedWord(w))) continue;

      addPerson(personName, start, 'name_intro');
    }

    // Pattern 2: Lowercase explicit introductions ("my name is x", "my friend's name is x y", "his name is x")
    const lowerIntroRegex = /\b(?:(?:my|your|his|her|their|our)\s+(?:(?:best\s+)?(?:friend|colleague|coworker|manager|boss|teammate|partner|spouse|wife|husband|brother|sister|father|mother|dad|mom|son|daughter|cousin|doctor|mentor)(?:'s|s')?\s+)?name\s+is)\s+([a-z]{2,20}(?:\s+[a-z]{2,20})?)\b/g;
    for (const match of text.matchAll(lowerIntroRegex)) {
      if (match.index === undefined) continue;
      const fullMatch = match[0];
      const rawSpan = match[1].trim();
      const tokens = rawSpan.split(/\s+/);
      const keptTokens: string[] = [];
      for (const tok of tokens) {
        if (LOWERCASE_NAME_STOPWORDS.has(tok) || KNOWN_LOCATIONS.has(tok)) break;
        keptTokens.push(tok);
      }
      if (keptTokens.length === 0) continue;
      const personName = keptTokens.join(' ');
      const start = match.index + (fullMatch.length - rawSpan.length);
      addPerson(personName, start, 'name_intro_lowercase');
    }

    // Pattern 3: Relational / salutation cues ("my friend X", "Dear X", "Hi X", "CC X", "Email X")
    const relationalRegex = /\b(?:[Mm]y\s+(?:best\s+)?(?:friend|colleague|coworker|manager|boss|teammate|partner|spouse|wife|husband|brother|sister|cousin|mentor)|[Dd]ear|[Hh]i|[Hh]ello|[Cc][Cc])\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,2})\b/g;
    for (const match of text.matchAll(relationalRegex)) {
      if (match.index === undefined) continue;
      const fullMatch = match[0];
      const personName = match[1].trim();
      const words = personName.split(/\s+/);
      if (words.some((w) => isRejectedWord(w))) continue;
      const start = match.index + (fullMatch.length - personName.length);
      addPerson(personName, start, 'relational_cue', 0.88);
    }

    // Pattern 4: Indian Name Gazetteer (two-word "First Last" or standalone unambiguous Indian first name)
    const twoWordCapRegex = /\b([A-Z][a-z]{1,20})\s+([A-Z][a-z]{1,20})\b/g;
    for (const match of text.matchAll(twoWordCapRegex)) {
      if (match.index === undefined) continue;
      const first = match[1];
      const second = match[2];
      if (isRejectedWord(first) || isRejectedWord(second)) continue;

      const fLower = first.toLowerCase();
      const sLower = second.toLowerCase();
      if (
        INDIAN_FIRST_NAMES.has(fLower) ||
        INDIAN_SURNAMES.has(sLower) ||
        INDIAN_SURNAMES.has(fLower)
      ) {
        addPerson(`${first} ${second}`, match.index, 'indian_name_gazetteer', 0.9);
      }
    }

    const singleCapRegex = /\b([A-Z][a-z]{2,20})\b/g;
    for (const match of text.matchAll(singleCapRegex)) {
      if (match.index === undefined) continue;
      const word = match[1];
      if (isRejectedWord(word)) continue;
      if (INDIAN_FIRST_NAMES.has(word.toLowerCase())) {
        addPerson(word, match.index, 'indian_first_name', 0.85);
      }
    }

    // Pattern 5: Conjunction propagation ("<PERSON_1> and Priya" / "<PERSON_1> & Rohan")
    // Iterate over a snapshot of currently detected PERSON entities
    const detectedPersons = results.filter((r) => r.type === 'PERSON');
    for (const person of detectedPersons) {
      const tail = text.slice(person.end);
      const conjMatch = tail.match(/^\s+(?:and|&)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,2})\b/);
      if (conjMatch && conjMatch.index !== undefined) {
        const nextName = conjMatch[1].trim();
        const words = nextName.split(/\s+/);
        if (!words.some((w) => isRejectedWord(w))) {
          const offsetInTail = conjMatch[0].length - nextName.length;
          addPerson(nextName, person.end + offsetInTail, 'person_conjunction', 0.88);
        }
      }
    }
  }

  private extractOrganizations(text: string, results: RawNerEntity[]): void {
    for (const pattern of ORG_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        if (match.index === undefined) continue;
        const val = match[1].trim();
        const start = match.index;
        const end = start + val.length;

        results.push({
          type: 'ORGANIZATION',
          value: val,
          start,
          end,
          confidence: 0.94,
          metadata: { category: 'organization', detectionMethod: 'rule' }
        });
      }
    }
  }

  private extractLocations(text: string, results: RawNerEntity[]): void {
    const addLocation = (candidate: string, start: number, confidence: number) => {
      const end = start + candidate.length;
      const overlapsExisting = results.some(
        (r) =>
          (r.type === 'ORGANIZATION' || r.type === 'PERSON' || r.type === 'LOCATION') &&
          Math.max(r.start, start) < Math.min(r.end, end)
      );
      if (!overlapsExisting) {
        results.push({
          type: 'LOCATION',
          value: candidate,
          start,
          end,
          confidence,
          metadata: { category: 'location', detectionMethod: 'rule' },
        });
      }
    };

    // 1. Known cities, states, and countries (case-insensitive, longest match first)
    for (const match of text.matchAll(KNOWN_LOCATION_REGEX)) {
      if (match.index === undefined) continue;
      const candidate = match[1];
      addLocation(candidate, match.index, 0.95);
    }

    // 2. Contextual fallback for capitalized local/smaller places (e.g. "weather in Koramangala")
    for (const match of text.matchAll(CONTEXTUAL_LOCATION_REGEX)) {
      if (match.index === undefined) continue;
      const candidate = match[1].trim();
      const words = candidate.split(/\s+/);
      if (words.some((w) => NON_LOCATION_WORDS.has(w))) continue;
      const start = match.index + match[0].lastIndexOf(candidate);
      addLocation(candidate, start, 0.88);
    }
  }
}
