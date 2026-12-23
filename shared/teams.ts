/**
 * Four fictional city sides. Nobody here is a real cricketer: the demo match is
 * simulated, and we never want to put invented numbers next to a real name.
 */
export type TeamCode = 'JAI' | 'KOC' | 'KOL' | 'LKO';
export type Role = 'bat' | 'keep' | 'all' | 'pace' | 'spin';

export interface Player {
  name: string;
  /** Devanagari spelling, used by the Hindi and Marathi commentary. */
  hi: string;
  role: Role;
  hand: 'R' | 'L';
  /** 0..1 batting and bowling strength, read by the simulator only. */
  bat: number;
  bowl: number;
}

export interface Team {
  code: TeamCode;
  name: string;
  city: string;
  hi: string;
  /** Team colour on the day (light) and night (dark) theme. */
  day: string;
  night: string;
  ground: string;
  players: Player[];
}

const p = (name: string, hi: string, role: Role, hand: 'R' | 'L', bat: number, bowl = 0): Player => ({
  name, hi, role, hand, bat, bowl,
});

export const TEAMS: Record<TeamCode, Team> = {
  JAI: {
    code: 'JAI', name: 'Jaipur Peacocks', city: 'Jaipur', hi: 'जयपुर पीकॉक्स',
    day: '#00917f', night: '#00a896', ground: 'Aravalli Oval, Jaipur',
    players: [
      p('Veer Shekhawat', 'वीर शेखावत', 'bat', 'R', 0.82),
      p('Aditya Rathore', 'आदित्य राठौड़', 'bat', 'L', 0.78),
      p('Kabir Mathur', 'कबीर माथुर', 'bat', 'R', 0.88),
      p('Neel Bhandari', 'नील भंडारी', 'keep', 'R', 0.8),
      p('Samar Khichi', 'समर खींची', 'all', 'L', 0.76, 0.62),
      p('Dev Solanki', 'देव सोलंकी', 'all', 'R', 0.7, 0.7),
      p('Yash Poonia', 'यश पूनिया', 'all', 'R', 0.58, 0.66),
      p('Imran Lohar', 'इमरान लोहार', 'spin', 'R', 0.36, 0.82),
      p('Gopal Meena', 'गोपाल मीणा', 'pace', 'R', 0.28, 0.8),
      p('Tejas Gurjar', 'तेजस गुर्जर', 'pace', 'L', 0.2, 0.86),
      p('Farhan Qazi', 'फ़रहान क़ाज़ी', 'spin', 'L', 0.16, 0.78),
    ],
  },
  KOC: {
    code: 'KOC', name: 'Kochi Mariners', city: 'Kochi', hi: 'कोच्चि मरीनर्स',
    day: '#2b62e3', night: '#5b86f7', ground: 'Backwater Park, Kochi',
    players: [
      p('Arjun Menon', 'अर्जुन मेनन', 'bat', 'R', 0.84),
      p('Joel Kurian', 'जोएल कुरियन', 'bat', 'L', 0.8),
      p('Nikhil Warrier', 'निखिल वारियर', 'bat', 'R', 0.86),
      p('Rohan Pillai', 'रोहन पिल्लै', 'bat', 'R', 0.77),
      p('Basil Thomas', 'बेसिल थॉमस', 'keep', 'L', 0.79),
      p('Anand Nambiar', 'आनंद नांबियार', 'all', 'R', 0.68, 0.68),
      p('Shaan Varkey', 'शान वर्की', 'all', 'R', 0.62, 0.72),
      p('Vishnu Panicker', 'विष्णु पणिक्कर', 'spin', 'R', 0.38, 0.84),
      p('Abdul Rahim', 'अब्दुल रहीम', 'pace', 'R', 0.3, 0.8),
      p('Jithin Das', 'जितिन दास', 'pace', 'R', 0.18, 0.84),
      p('Kiran Shenoy', 'किरण शेनॉय', 'spin', 'L', 0.14, 0.76),
    ],
  },
  KOL: {
    code: 'KOL', name: 'Kolkata Trams', city: 'Kolkata', hi: 'कोलकाता ट्राम्स',
    day: '#e06400', night: '#e0720f', ground: 'Hooghly Gardens, Kolkata',
    players: [
      p('Rishav Sengupta', 'ऋषभ सेनगुप्ता', 'bat', 'L', 0.85),
      p('Ayan Mitra', 'अयान मित्रा', 'bat', 'R', 0.79),
      p('Debjit Ghoshal', 'देबजीत घोषाल', 'keep', 'R', 0.81),
      p('Sohom Lahiri', 'सोहम लाहिड़ी', 'bat', 'R', 0.83),
      p('Zaid Mondal', 'ज़ैद मंडल', 'all', 'R', 0.74, 0.6),
      p('Pritam Kundu', 'प्रीतम कुंडू', 'all', 'L', 0.66, 0.72),
      p('Tanmoy Biswas', 'तन्मय बिस्वास', 'all', 'R', 0.6, 0.68),
      p('Subho Nandi', 'शुभो नंदी', 'spin', 'L', 0.34, 0.85),
      p('Rafiq Sardar', 'रफ़ीक़ सरदार', 'pace', 'R', 0.3, 0.81),
      p('Arko Paul', 'अर्को पॉल', 'pace', 'L', 0.2, 0.85),
      p('Bikash Hazra', 'बिकाश हाज़रा', 'pace', 'R', 0.12, 0.79),
    ],
  },
  LKO: {
    code: 'LKO', name: 'Lucknow Kites', city: 'Lucknow', hi: 'लखनऊ काइट्स',
    day: '#c42a7a', night: '#e0559a', ground: 'Gomti Maidan, Lucknow',
    players: [
      p('Zubair Siddiqui', 'ज़ुबैर सिद्दीक़ी', 'bat', 'R', 0.83),
      p('Harsh Tripathi', 'हर्ष त्रिपाठी', 'bat', 'R', 0.81),
      p('Omkar Bajpai', 'ओंकार बाजपेयी', 'bat', 'L', 0.85),
      p('Raghav Awasthi', 'राघव अवस्थी', 'keep', 'R', 0.78),
      p('Faiz Ansari', 'फ़ैज़ अंसारी', 'all', 'L', 0.75, 0.64),
      p('Shivam Yaduvanshi', 'शिवम यदुवंशी', 'all', 'R', 0.7, 0.7),
      p('Lakshya Nigam', 'लक्ष्य निगम', 'all', 'R', 0.57, 0.71),
      p('Moin Kidwai', 'मोइन क़िदवई', 'spin', 'R', 0.35, 0.86),
      p('Ankur Saxena', 'अंकुर सक्सेना', 'pace', 'R', 0.27, 0.82),
      p('Deepak Chaurasia', 'दीपक चौरसिया', 'pace', 'R', 0.17, 0.83),
      p('Prince Gautam', 'प्रिंस गौतम', 'spin', 'L', 0.13, 0.77),
    ],
  },
};

/** Fixtures the demo rotates through. Jaipur v Lucknow is left out on purpose:
 *  their colours are hard to tell apart for a colour-blind fan. */
export const FIXTURES: [TeamCode, TeamCode][] = [
  ['JAI', 'KOL'], ['KOC', 'LKO'], ['KOL', 'KOC'], ['LKO', 'KOL'], ['KOC', 'JAI'],
];

export const isTeam = (c: string): c is TeamCode => Object.hasOwn(TEAMS, c);
const byName = new Map(Object.values(TEAMS).flatMap((t) => t.players.map((pl) => [pl.name, { ...pl, team: t.code }] as const)));
export const playerInfo = (name: string) => byName.get(name);
export const surname = (name: string) => name.split(' ').slice(1).join(' ') || name;
