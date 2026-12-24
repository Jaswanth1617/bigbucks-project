/**
 * Official St. Joseph's College of Engineering morning bus route directory.
 * Final destination for every route: St. Joseph's College of Engineering main entrance (OMR, SH49A).
 */

export const ST_JOSEPH_ENTRANCE = {
  stopName: "St. Joseph's College of Engineering",
  landmark: "Main Entrance Gate (OMR, Near St. Antony's Hostel) · Arrival: 7:15 AM",
  latitude: 12.87020,
  longitude: 80.22642,
};

export interface RawStopDef {
  name: string;
  time: string; // e.g. "5:55 AM"
  lat?: number;
  lng?: number;
}

export interface CollegeRouteDef {
  routeNo: string;
  routeCode: string;
  startingPoint: string;
  colorHex: string;
  stops: Array<{
    stopName: string;
    landmark: string;
    latitude: number;
    longitude: number;
    sequenceOrder: number;
    expectedOffsetMins: number;
  }>;
}

// Curated real Chennai neighborhood/junction anchor coordinates for accurate map placement
const CHENNAI_ANCHORS: Array<[string, [number, number]]> = [
  // Final destination
  ["st. joseph", [12.87020, 80.22642]],
  ['college campus', [12.87020, 80.22642]],

  // North-West / Avadi / Ambattur
  ['anna stachu', [13.1143, 80.0975]],
  ['avadi', [13.1143, 80.0975]],
  ['thirumullaivoyal', [13.1304, 80.1314]],
  ['ambattur ot', [13.1143, 80.1548]],
  ['dunlop', [13.1066, 80.1592]],
  ['collector nagar', [13.0846, 80.1818]],
  ['jai nagar', [13.0694, 80.2055]],

  // Maduravoyal / Koyambedu / Vadapalani / West Mambalam / KK Nagar
  ['velapan chavadi', [13.0598, 80.1450]],
  ['vanagaram', [13.0604, 80.1570]],
  ['maduravoyal eari', [13.0652, 80.1670]],
  ['maduravoyal ration', [13.0657, 80.1725]],
  ['maduravoyal', [13.0656, 80.1684]],
  ['balamurali', [13.0680, 80.1820]],
  ['rail nagar', [13.0712, 80.1890]],
  ['koyampedu', [13.0694, 80.1948]],
  ['m.m.d.a', [13.0642, 80.2130]],
  ['thirunagar', [13.0558, 80.2112]],
  ['vadapalani', [13.0500, 80.2121]],
  ['ashok nagar', [13.0373, 80.2123]],
  ['g.r.t.school', [13.0345, 80.2165]],
  ['kamatchi street', [13.0332, 80.2205]],
  ['blue tank', [13.0308, 80.2248]],
  ['west mambalam', [13.0373, 80.2249]],
  ['udayam', [13.0405, 80.2095]],
  ['kasi theatre', [13.0315, 80.2110]],
  ['ambal nagar', [13.0255, 80.2125]],
  ['depot', [13.0410, 80.2040]],
  ['k.k.nagar', [13.0410, 80.1994]],
  ['pondicherry guest', [13.0422, 80.2015]],
  ['amman kovil', [13.0375, 80.2030]],

  // Red Hills / Kolathur / Perambur / Moolakadai / Vyasarpadi / Villivakkam
  ['red hills', [13.1865, 80.1999]],
  ['kolathur', [13.1240, 80.2121]],
  ['annasilai', [13.1210, 80.2195]],
  ['don bosco', [13.1180, 80.2260]],
  ['periyar nagar', [13.1145, 80.2310]],
  ['jawagar nagar', [13.1120, 80.2290]],
  ['agaram', [13.1112, 80.2348]],
  ['perambur church', [13.1098, 80.2398]],
  ['perambur r.s', [13.1072, 80.2442]],
  ['ootari', [13.0955, 80.2512]],
  ['saravana theatre', [13.0920, 80.2545]],
  ['moolakadai', [13.1277, 80.2414]],
  ['jamalia', [13.1025, 80.2495]],
  ['purasawakkam', [13.0908, 80.2545]],
  ['mr nagar', [13.1260, 80.2560]],
  ['mullai nagar', [13.1290, 80.2600]],
  ['bharthi nagar', [13.1215, 80.2575]],
  ['ambekkar college', [13.1190, 80.2588]],
  ['vyasarpadi', [13.1173, 80.2597]],
  ['g.3 police', [13.1025, 80.2625]],
  ['bhuvaneswari', [13.0965, 80.2610]],
  ['dowton', [13.0890, 80.2640]],
  ['veppari', [13.0842, 80.2630]],
  ['nehru stadium', [13.0821, 80.2704]],
  ['central railway', [13.0827, 80.2750]],
  ['kalpana hotel', [13.1045, 80.2145]],
  ['i.c.f', [13.0992, 80.2155]],
  ['railway quarters', [13.0970, 80.2210]],
  ['noor hotel', [13.0940, 80.2280]],
  ['mental hospital', [13.0848, 80.2335]],
  ['kellis', [13.0832, 80.2412]],
  ['tank', [13.0860, 80.2485]],
  ['villivakkam', [13.1086, 80.2061]],
  ['villiwakkam', [13.1086, 80.2061]],

  // Chintadripet / Triplicane / Thiruvottiyur / Royapuram / Tondiarpet / Broadway / Mylapore
  ['chindadripet', [13.0749, 80.2703]],
  ['triplican', [13.0587, 80.2756]],
  ['rathna cafe', [13.0604, 80.2722]],
  ['ice house', [13.0545, 80.2768]],
  ['school opp', [13.0495, 80.2775]],
  ['ajax', [13.1755, 80.3052]],
  ['vellanchetty', [13.1680, 80.3038]],
  ['thiruvottiyur market', [13.1604, 80.3025]],
  ['thiruvottiyur', [13.1604, 80.3025]],
  ['thearadi', [13.1538, 80.3010]],
  ['raja kadai', [13.1485, 80.2990]],
  ['toll gate', [13.1415, 80.2975]],
  ['lakshmi koil', [13.1355, 80.2962]],
  ['kasimedu', [13.1282, 80.2952]],
  ['kalmandapam', [13.1180, 80.2935]],
  ['royapuram market', [13.1135, 80.2925]],
  ['royapuram', [13.1135, 80.2925]],
  ['beach station', [13.0928, 80.2918]],
  ['agasthya', [13.1325, 80.2895]],
  ['manigundu', [13.1255, 80.2865]],
  ['thiyagaraja college', [13.1188, 80.2835]],
  ['pandiyan theatre', [13.1145, 80.2815]],
  ['mint', [13.1066, 80.2815]],
  ['standly', [13.1055, 80.2868]],
  ['arts college', [13.0998, 80.2878]],
  ['tondiarpet', [13.1260, 80.2880]],
  ['tondayarpet', [13.1260, 80.2880]],
  ['broadway', [13.0902, 80.2845]],
  ['minarva', [13.0845, 80.2832]],
  ['russian embasy', [13.0355, 80.2785]],
  ['santhome', [13.0338, 80.2775]],
  ['pattinapakkam', [13.0258, 80.2768]],
  ['light house', [13.0397, 80.2793]],
  ['royapetta', [13.0545, 80.2642]],
  ['ajantha', [13.0472, 80.2672]],
  ['manthaveli', [13.0268, 80.2645]],
  ['mandaveli', [13.0268, 80.2645]],
  ['abiramipuram', [13.0285, 80.2588]],
  ['ambirama puram', [13.0285, 80.2588]],
  ['kaliappa', [13.0272, 80.2602]],
  ['mylapore tank', [13.0336, 80.2698]],

  // Oragadam / Chengalpet / GST / Tambaram / Chromepet / Medavakkam
  ['oragadam', [12.8415, 79.9610]],
  ['padapai', [12.8855, 80.0225]],
  ['manivakkam', [12.8992, 80.0620]],
  ['mudichur', [12.9125, 80.0725]],
  ['tambaram vidya', [12.9225, 80.1180]],
  ['christ king', [12.9248, 80.1230]],
  ['chengalpet hospital', [12.6960, 79.9720]],
  ['chengalpet b.s', [12.6939, 79.9756]],
  ['chengalpet new', [12.6855, 79.9845]],
  ['chengalpet', [12.6939, 79.9756]],
  ['singaperumal koil', [12.7625, 80.0020]],
  ['maraimalai nagar', [12.7960, 80.0255]],
  ['asthinapuram', [12.9445, 80.1485]],
  ['bridge', [12.9420, 80.1460]],
  ['theatre', [12.9395, 80.1425]],
  ['minister house', [12.9365, 80.1390]],
  ['chrompet', [12.9516, 80.1462]],
  ['mit gate', [12.9478, 80.1415]],
  ['meps', [12.9405, 80.1355]],
  ['tambaram gate', [12.9249, 80.1275]],
  ['tambaram', [12.9249, 80.1275]],
  ['potheri', [12.8235, 80.0445]],
  ['guduvancherry', [12.8442, 80.0598]],
  ['urapakkam', [12.8665, 80.0702]],
  ['perungalathur', [12.9052, 80.0958]],
  ['perukalathur', [12.9052, 80.0958]],
  ['kamaraj nagar', [12.9125, 80.1180]],
  ['mahalakshmi nagar', [12.9165, 80.1350]],
  ['camp road', [12.9225, 80.1518]],
  ['balaji nagar', [12.9240, 80.1650]],
  ['eswanth nagar', [12.9225, 80.1720]],
  ['kozhli pannai', [12.9195, 80.1680]],
  ['sudarsan nagar', [12.9165, 80.1765]],
  ['v.g.p ambika', [12.9130, 80.1840]],
  ['chempakkam', [12.9228, 80.1585]],
  ['gowriwakkam', [12.9212, 80.1665]],
  ['santoshapuram', [12.9155, 80.1790]],
  ['puthu kovil', [12.9120, 80.1855]],
  ['medawakkam koot', [12.9192, 80.1930]],
  ['medawakkam', [12.9171, 80.1923]],
  ['medavakkam', [12.9171, 80.1923]],

  // Anakaputhur / Poonamallee / Porur / Guindy / Velachery / Tansi Nagar
  ['anagaputhur', [12.9815, 80.1282]],
  ['retta pilliar', [12.9845, 80.1318]],
  ['krishna nagar', [12.9865, 80.1365]],
  ['inithai mahal', [12.9885, 80.1410]],
  ['poonamallee', [13.0473, 80.0945]],
  ['karaiyan chavadi', [13.0468, 80.1112]],
  ['kumana chavadi', [13.0458, 80.1210]],
  ['kottupakkam', [13.0410, 80.1295]],
  ['iyyappanthangal', [13.0385, 80.1352]],
  ['sakthi nagar', [13.0320, 80.1585]],
  ['mugalivakkam', [13.0218, 80.1620]],
  ['ramapuram', [13.0315, 80.1808]],
  ['bai kadai', [13.0320, 80.1480]],
  ['porur', [13.0382, 80.1565]],
  ['valasaravakkam', [13.0402, 80.1725]],
  ['kesvarthini', [13.0418, 80.1800]],
  ['virugambakkam', [13.0505, 80.1940]],
  ['avachi school', [13.0480, 80.1985]],
  ['nondam bakkam', [13.0185, 80.1970]],
  ['butt road', [13.0098, 80.2015]],
  ['guindy', [13.0067, 80.2206]],
  ['check post', [13.0045, 80.2238]],
  ['thandeswaran', [12.9865, 80.2205]],
  ['vijay nagar', [12.9765, 80.2208]],
  ['erikarai', [12.9815, 80.2180]],
  ['velacherry', [12.9815, 80.2180]],
  ['tonsi nagar', [12.9780, 80.2325]],
  ['tansi nagar', [12.9780, 80.2325]],
  ['baby nagar', [12.9762, 80.2365]],
  ['kandanchavadi', [12.9718, 80.2495]],

  // Mogappair / Anna Nagar / Kilpauk / Chetpet / Loyola / Mylapore / Kodambakkam / Saidapet / T Nagar
  ['j.j.nagar', [13.0835, 80.1745]],
  ['mogapair', [13.0835, 80.1745]],
  ['golden flats', [13.0852, 80.1790]],
  ['park road', [13.0858, 80.1862]],
  ['korattur', [13.1088, 80.1832]],
  ['lucas', [13.0955, 80.1965]],
  ['anna nagar depo', [13.0880, 80.2015]],
  ['11th mani road', [13.0862, 80.2085]],
  ['arun hotel', [13.0842, 80.2145]],
  ['k-4', [13.0848, 80.2188]],
  ['lotus colony', [13.0832, 80.2248]],
  ['chinthamani', [13.0850, 80.2278]],
  ['kilpauk garden', [13.0815, 80.2320]],
  ['tailors road', [13.0775, 80.2395]],
  ['taylors road', [13.0775, 80.2395]],
  ['chepet', [13.0715, 80.2425]],
  ['chetpet', [13.0715, 80.2425]],
  ['blue star', [13.0852, 80.2142]],
  ['s.i.e.t', [13.0315, 80.2435]],
  ['metha nagar', [13.0680, 80.2225]],
  ['choolai medu', [13.0628, 80.2255]],
  ['loyala college', [13.0630, 80.2342]],
  ['valluvar kottam', [13.0532, 80.2416]],
  ['american consulate', [13.0525, 80.2512]],
  ['stellamary', [13.0472, 80.2528]],
  ['new  woodlands', [13.0455, 80.2575]],
  ['new woodlands', [13.0455, 80.2575]],
  ['yellow pages', [13.0422, 80.2610]],
  ['valluvar silai', [13.0378, 80.2648]],
  ['kodambakkam', [13.0521, 80.2255]],
  ['five lights', [13.0528, 80.2278]],
  ['ragavendra', [13.0505, 80.2295]],
  ['ranga rajapuram', [13.0485, 80.2312]],
  ['liberty', [13.0518, 80.2215]],
  ['b.b.c complex', [13.0470, 80.2335]],
  ['srinivasa theatre', [13.0285, 80.2265]],
  ['aranganathan', [13.0265, 80.2245]],
  ['kannama pettai', [13.0298, 80.2305]],
  ['cit nagar', [13.0312, 80.2342]],
  ['saidapet', [13.0213, 80.2231]],
  ['chinnamalai', [13.0125, 80.2238]],
  ['panagal', [13.0412, 80.2340]],
  ['venkat narayana', [13.0365, 80.2375]],
  ['moopanar palam', [13.0268, 80.2422]],
  ['kotturpuram', [13.0165, 80.2442]],

  // OMR / SRP / Karapakkam / Sholinganallur / Pallikaranai / Perumbakkam
  ['perungudi', [12.9615, 80.2465]],
  ['thorapakkam', [12.9416, 80.2362]],
  ['thoraipakkam', [12.9416, 80.2362]],
  ['r.r.e', [12.9332, 80.2338]],
  ['p.t.c', [12.9278, 80.2320]],
  ['karapakkam', [12.9182, 80.2298]],
  ['dollor biscuit', [12.9110, 80.2288]],
  ['sholinganallur', [12.9009, 80.2279]],
  ['ponniamman', [12.8935, 80.2272]],
  ['kumaran nagar', [12.8855, 80.2268]],

  // Nanganallur / Madipakkam / Keelkattalai / Pallikaranai
  ['n.g.o', [12.9922, 80.1932]],
  ['mount r.s', [12.9965, 80.1965]],
  ['blue bikes', [12.9870, 80.1920]],
  ['brinda nagar', [12.9825, 80.1912]],
  ['surender nagar', [12.9785, 80.1905]],
  ['vanuvampettai', [12.9725, 80.1915]],
  ['vannavampettai', [12.9725, 80.1915]],
  ['oil mill', [12.9685, 80.1945]],
  ['palavanthangal', [12.9885, 80.1865]],
  ['chidamparam', [12.9835, 80.1875]],
  ['pillaiyarkovil', [12.9790, 80.1885]],
  ['kovilam bakkam', [12.9425, 80.1882]],
  ['vallaikal', [12.9462, 80.1962]],
  ['vellakal', [12.9462, 80.1962]],
  ['uti bank', [12.9655, 80.1945]],
  ['kumaran theatre', [12.9625, 80.1990]],
  ['madipakkam koot', [12.9595, 80.2035]],
  ['kelkattalai', [12.9556, 80.1866]],
  ['koot road', [12.9460, 80.1975]],
  ['balaji dental', [12.9522, 80.2082]],
  ['pallikaranai', [12.9349, 80.2137]],
  ['perumbakkam', [12.8985, 80.1925]],

  // Besant Nagar / Adyar / Thiruvanmiyur / ECR
  ['avaai home', [13.0005, 80.2665]],
  ['rajaji bhavan', [12.9992, 80.2640]],
  ['maharaja store', [12.9978, 80.2612]],
  ['vannandurai', [12.9960, 80.2582]],
  ['spencer', [12.9922, 80.2568]],
  ['besant nagar', [13.0002, 80.2668]],
  ['ambika appalam', [12.9995, 80.2535]],
  ['indra nagar', [12.9962, 80.2528]],
  ['thiruvanmiyur', [12.9830, 80.2594]],
  ['marutheswarar', [12.9845, 80.2608]],
  ['kottivakkam', [12.9698, 80.2585]],
  ['palavakkam', [12.9615, 80.2572]],
  ['neelangarai', [12.9488, 80.2555]],
  ['r.m hospital', [12.9725, 80.2590]],

  // Kalpakkam / Anupuram / Thiruporur / Kelambakkam
  ['kalpakkam', [12.5572, 80.1725]],
  ['e.c.r', [12.6710, 80.2080]],
  ['anupuram', [12.5675, 80.1325]],
  ['thirpporur', [12.7248, 80.1865]],
  ['kelambakkam', [12.7897, 80.2194]],
];

function lookupCoords(stopName: string, fallback: [number, number]): [number, number] {
  const lower = stopName.toLowerCase();
  for (const [key, coords] of CHENNAI_ANCHORS) {
    if (lower.includes(key)) return coords;
  }
  return fallback;
}

function parseMinutes(timeStr: string): number {
  const m = timeStr.match(/(\d{1,2})[.:](\d{2})/);
  if (!m) return 0;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (hh < 12 && !timeStr.toLowerCase().includes('am') && hh >= 1 && hh <= 4) {
    hh += 12;
  }
  return hh * 60 + mm;
}

function formatDisplayTime(raw: string): string {
  const m = raw.match(/(\d{1,2})[.:](\d{2})/);
  if (!m) return raw.trim();
  return `${m[1]}:${m[2]} AM`;
}

const ROUTE_COLORS = ['#7C3AED', '#5B21B6', '#6D28D9', '#0D9488', '#4F46E5', '#2563EB', '#9333EA'];

type RawRoute = {
  routeNo: string;
  code: string;
  startingPoint: string;
  stops: Array<[string, string]>; // [stopName, rawTime]
};

const RAW_ROUTES: RawRoute[] = [
  { routeNo: '11', code: 'RT-11', startingPoint: 'Avadi', stops: [['Anna Stachu', '5.55'], ['Thirumullaivoyal', '5.57'], ['Ambattur OT', '6.00'], ['Dunlop Ambethgar Stachu', '6.02'], ['Collector Nagar', '6.15'], ['Jai Nagar', '6.25'], ['College Campus', '7.15']] },
  { routeNo: '12', code: 'RT-12', startingPoint: 'Maduravoyal', stops: [['Velapan Chavadi', '6.00'], ['Vanagaram', '6.05'], ['Maduravoyal Eari Karai', '6.07'], ['Maduravoyal Ration Shop', '6.10'], ['Balamurali Theatre', '6.15'], ['Rail Nagar', '6.17'], ['Koyampedu Majestic Tower', '6.20'], ['Jai Nagar', '6.22'], ['M.M.D.A', '6.25'], ['Thirunagar', '6.27'], ['Vadapalani', '6.30'], ['College Campus', '7.15']] },
  { routeNo: '13', code: 'RT-13', startingPoint: 'West Mambalam', stops: [['Ashok Nagar Nagathamman Koil', '6.35'], ['G.R.T.School 7th Avenue', '6.40'], ['Kamatchi Street Signal', '6.43'], ['Blue Tank', '6.50'], ['College Campus', '7.15']] },
  { routeNo: '56', code: 'RT-56', startingPoint: 'K.K.Nagar Depot', stops: [['Depot', '6.25'], ['Udayam', '6.27'], ['Kasi Theatre', '6.30'], ['Ambal Nagar', '6.32'], ['College Campus', '7.15']] },
  { routeNo: '21', code: 'RT-21', startingPoint: 'Red Hills', stops: [['Kolathur', '6.00'], ['Annasilai', '6.03'], ['Don Bosco School', '6.05'], ['Periyar Nagar', '6.08'], ['Jawagar Nagar', '6.10'], ['Agaram', '6.15'], ['Perambur Church', '6.20'], ['Ootari Police Station', '6.25'], ['Saravana Theatre', '6.27'], ['College Campus', '7.15']] },
  { routeNo: '22', code: 'RT-22', startingPoint: 'Moolakadai', stops: [['Moolakadai', '6.10'], ['Perambur R.S', '6.15'], ['Jamalia', '6.20'], ['Purasawakkam Tank', '6.25'], ['College Campus', '7.15']] },
  { routeNo: '23', code: 'RT-23', startingPoint: 'MKP Nagar', stops: [['MR Nagar', '6.05'], ['Mullai Nagar E.B', '6.10'], ['Bharthi Nagar Bus Stand', '6.15'], ['Ambekkar College', '6.18'], ['Vyasarpadi', '6.20'], ['G.3 Police Station', '6.25'], ['Bhuvaneswari Theatre', '6.28'], ['Dowton', '6.30'], ['Veppari', '6.33'], ['Nehru Stadium', '6.35'], ['Central Railway Office', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '24', code: 'RT-24', startingPoint: 'Villivakkam', stops: [['Villivakkam', '6.15'], ['Kalpana Hotel', '6.20'], ['I.C.F.', '6.22'], ['Railway Quarters', '6.23'], ['Noor Hotel', '6.24'], ['Mental Hospital', '6.25'], ['Kellis', '6.27'], ['Tank', '6.30'], ['College Campus', '7.15']] },
  { routeNo: '25', code: 'RT-25', startingPoint: 'Chindadripet', stops: [['Chindadripet', '6.20'], ['Triplican Police Station', '6.25'], ['Rathna Cafe', '6.27'], ['ICE House Mask', '6.31'], ['School Opp', '6.33'], ['College Campus', '7.15']] },
  { routeNo: '31', code: 'RT-31', startingPoint: 'Thiruvottiyur', stops: [['Ajax', '6.00'], ['Vellanchetty School', '6.02'], ['Thiruvottiyur Market', '6.03'], ['Thearadi', '6.05'], ['Raja Kadai', '6.10'], ['Toll Gate', '6.12'], ['Lakshmi Koil', '6.13'], ['Kasimedu', '6.15'], ['College Campus', '7.15']] },
  { routeNo: '31/A', code: 'RT-31A', startingPoint: 'Royapuram', stops: [['Kalmandapam', '6.25'], ['Royapuram Market', '6.28'], ['Beach Station', '6.30'], ['College Campus', '7.15']] },
  { routeNo: '32', code: 'RT-32', startingPoint: 'Tondayarpet', stops: [['Tondiarpet', '6.10'], ['Agasthya', '6.12'], ['Manigundu', '6.15'], ['Thiyagaraja College', '6.17'], ['Pandiyan Theatre', '6.19'], ['Mint', '6.20'], ['Standly', '6.22'], ['Arts College', '6.24'], ['College Campus', '7.15']] },
  { routeNo: '33 A', code: 'RT-33A', startingPoint: 'Broadway', stops: [['Broadway', '6.20'], ['Minarva', '6.22'], ['College Campus', '7.15']] },
  { routeNo: '33', code: 'RT-33', startingPoint: 'Light House', stops: [['Russian Embasy', '6.42'], ['Santhome', '6.45'], ['Pattinapakkam', '6.47'], ['College Campus', '7.15']] },
  { routeNo: '34', code: 'RT-34', startingPoint: 'Royapetta', stops: [['Royapetta', '6.35'], ['Ajantha', '6.35'], ['Manthaveli Depo', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '40', code: 'RT-40', startingPoint: 'Oragadam', stops: [['Oragadam', '6.00'], ['Padapai', '6.10'], ['Manivakkam', '6.15'], ['Mudichur', '6.18'], ['Tambaram Vidya', '6.25'], ['Christ King', '6.30'], ['College Campus', '7.15']] },
  { routeNo: '41', code: 'RT-41', startingPoint: 'Chengalpet', stops: [['Chengalpet Hospital', '6.10'], ['Chengalpet B.S', '6.15'], ['Chengalpet New B.S', '6.20'], ['Singaperumal Koil', '6.30'], ['Maraimalai Nagar', '6.20'], ['College Campus', '7.15']] },
  { routeNo: '42', code: 'RT-42', startingPoint: 'Asthinapuram', stops: [['Asthinapuram Bus Stand', '6.30'], ['Bridge', '6.35'], ['Theatre', '6.40'], ['Minister House', '6.45'], ['College Campus', '7.15']] },
  { routeNo: '43', code: 'RT-43', startingPoint: 'Chrompet', stops: [['Chrompet', '6.35'], ['MIT Gate', '6.37'], ['MEPS Signal', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '44', code: 'RT-44', startingPoint: 'Tambaram Gate', stops: [['Tambaram Gate', '6.50'], ['College Campus', '7.15']] },
  { routeNo: '45', code: 'RT-45', startingPoint: 'Potheri', stops: [['Potheri', '6.25'], ['Guduvancherry', '6.30'], ['Urapakkam', '6.35'], ['Perukalathur', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '41/A', code: 'RT-41A', startingPoint: 'Perungalathur', stops: [['Perungalathur R.S', '6.40'], ['Kamaraj Nagar', '6.55'], ['Mahalakshmi Nagar', '7.00'], ['College Campus', '7.15']] },
  { routeNo: '46', code: 'RT-46', startingPoint: 'Camp Road', stops: [['Camp Road', '6.55'], ['College Campus', '7.15']] },
  { routeNo: '47', code: 'RT-47', startingPoint: 'Balaji Nagar', stops: [['Balaji Nagar', '6.40'], ['Eswanth Nagar', '6.45'], ['College Campus', '7.15']] },
  { routeNo: '47 A', code: 'RT-47A', startingPoint: 'Kozhli Pannai', stops: [['Kozhli Pannai', '6.40'], ['Sudarsan Nagar', '6.43'], ['V.G.P Ambika Garden', '6.45'], ['College Campus', '7.15']] },
  { routeNo: '48', code: 'RT-48', startingPoint: 'Chempakkam', stops: [['Chempakkam', '6.55'], ['Gowriwakkam', '6.57'], ['Santoshapuram', '7.00'], ['College Campus', '7.15']] },
  { routeNo: '48 A', code: 'RT-48A', startingPoint: 'Puthu Kovil', stops: [['Puthu Kovil', '6.45'], ['College Campus', '7.15']] },
  { routeNo: '49', code: 'RT-49', startingPoint: 'Medawakkam', stops: [['Medawakkam', '6.55'], ['College Campus', '7.15']] },
  { routeNo: '49 A', code: 'RT-49A', startingPoint: 'Medawakkam Koot Road', stops: [['Medawakkam Koot Road', '6.50'], ['Indian Bank', '6.52'], ['College Campus', '7.15']] },
  { routeNo: '50', code: 'RT-50', startingPoint: 'Anagaputhur', stops: [['Anagaputhur', '6.15'], ['Indian Bank', '6.20'], ['Retta Pilliar Kovil', '6.21'], ['Krishna Nagar', '6.22'], ['Inithai Mahal', '6.24'], ['College Campus', '7.15']] },
  { routeNo: '51', code: 'RT-51', startingPoint: 'Poonamallee', stops: [['Poonamallee B.S', '6.10'], ['Karaiyan Chavadi', '6.12'], ['Kumana Chavadi', '6.13'], ['KottuPakkam', '6.15'], ['Iyyappanthangal Depo', '6.17'], ['Sakthi Nagar', '6.22'], ['Mugalivakkam', '6.25'], ['Ramapuram', '6.27'], ['College Campus', '7.15']] },
  { routeNo: '52', code: 'RT-52', startingPoint: 'Porur', stops: [['Bai Kadai', '6.15'], ['Mugalivakkam', '6.17'], ['Porur', '6.25'], ['Valasaravakkam', '6.27'], ['Kesvarthini', '6.30'], ['Virugambakkam', '6.32'], ['Avachi School', '6.35'], ['College Campus', '7.15']] },
  { routeNo: '53', code: 'RT-53', startingPoint: 'K.K.Nagar', stops: [['Pondicherry Guest House', '6.25'], ['Amman Kovil', '6.30'], ['College Campus', '7.15']] },
  { routeNo: '54', code: 'RT-54', startingPoint: 'Guindy', stops: [['Nondam bakkam', '6.20'], ['Butt Road', '6.22'], ['Guindy Balaji Hospital', '6.24'], ['Check Post', '6.30'], ['Thandeswaran', '6.32'], ['Vijay Nagar B.S', '6.35'], ['College Campus', '7.15']] },
  { routeNo: '57', code: 'RT-57', startingPoint: 'Velacherry Bypass', stops: [['Erikarai', '6.35'], ['Petrol Bunk', '6.37'], ['Velacherry Railway Station', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '55', code: 'RT-55', startingPoint: 'Tansi Nagar', stops: [['Tonsi Nagar', '6.40'], ['Baby Nagar', '6.45'], ['KandanChavadi Bypass', '6.48'], ['College Campus', '7.15']] },
  { routeNo: '61', code: 'RT-61', startingPoint: 'Mogapair', stops: [['J.J.Nagar Bus Stand', '6.10'], ['Golden Flats', '6.15'], ['Petrol Bank', '6.17'], ['Collector Nagar', '6.20'], ['Park Road', '6.22'], ['College Campus', '7.15']] },
  { routeNo: '12B', code: 'RT-12B', startingPoint: 'Anna Nagar West', stops: [['Oragadam', '6.00'], ['Korattur', '6.05'], ['Lucas', '6.10'], ['Anna Nagar Depo', '6.15'], ['11th Main Road', '6.18'], ['Arun Hotel', '6.25'], ['College Campus', '7.15']] },
  { routeNo: '62', code: 'RT-62', startingPoint: 'K-4 Police Station', stops: [['K-4', '6.15'], ['Lotus Colony', '6.22'], ['Chinthamani Signal', '6.30'], ['Kilpauk Garden', '6.32'], ['Tailors Road', '6.35'], ['Chepet', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '63', code: 'RT-63', startingPoint: 'Blue Star', stops: [['Blue Star', '6.20'], ['Taylors Road', '6.22'], ['Chetpet', '6.25'], ['S.I.E.T', '6.27'], ['College Campus', '7.15']] },
  { routeNo: '64', code: 'RT-64', startingPoint: 'Metha Nagar', stops: [['Metha Nagar', '6.25'], ['Choolai Medu', '6.28'], ['Loyala College', '6.30'], ['College Campus', '7.15']] },
  { routeNo: '65', code: 'RT-65', startingPoint: 'Valluvar Kottam', stops: [['Valluvar Kottam Bala Travels', '6.30'], ['American Consulate', '6.32'], ["Stellamary's", '6.35'], ['New Woodlands', '6.37'], ['Yellow Pages', '6.39'], ['Valluvar Silai', '6.42'], ['Mylapore Tank', '6.45'], ['College Campus', '7.15']] },
  { routeNo: '67', code: 'RT-67', startingPoint: 'Kaliappa Hospital', stops: [['Abiramipuram Police station', '6.30'], ['Kaliappa Hospital', '6.35'], ['Ambirama Puram Police Station', '6.40'], ['Mandaveli Police Station', '6.45'], ['Mandaveli Depot', '6.48'], ['College Campus', '7.15']] },
  { routeNo: '71', code: 'RT-71', startingPoint: 'Kodambakkam (Five Lights)', stops: [['Kodambakkam R3 Police Station', '6.20'], ['Indian Bank', '6.32'], ['Five Lights', '6.35'], ['Ragavendra Kalyana Mandapam', '6.37'], ['Ranga Rajapuram', '6.40'], ['Liberty', '6.43'], ['Bharat Petrol Bunk', '6.45'], ['B.B.C Complex', '6.46'], ['College Campus', '7.15']] },
  { routeNo: '72', code: 'RT-72', startingPoint: 'Saidapet', stops: [['Srinivasa Theatre', '6.30'], ['Aranganathan Sub Way', '6.33'], ['Kannama pettai', '6.38'], ['CIT Nagar', '6.14'], ['Saidapet Honda Showroom', '6.45'], ['Saidapet Signal', '6.47'], ['Saidapet Subway', '6.49'], ['Chinnamalai', '6.50'], ['College Campus', '7.15']] },
  { routeNo: '74', code: 'RT-74', startingPoint: 'Panagal Park', stops: [['Panagalpark', '6.40'], ['Venkat Narayana Signal', '6.45'], ['Moopanar Palam', '6.50'], ['Kotturpuram', '6.55'], ['College Campus', '7.15']] },
  { routeNo: '77', code: 'RT-77', startingPoint: 'S.R.P', stops: [['Kandanchavadi', '6.55'], ['Perungudi', '6.58'], ['Thorapakkam', '7.00'], ['R.R.E', '7.02'], ['P.T.C', '7.04'], ['College Campus', '7.15']] },
  { routeNo: '77 A', code: 'RT-77A', startingPoint: 'Karapakkam', stops: [['Karapakkam', '6.55'], ['Dollor Biscuit Company', '6.57'], ['Sholinganallur', '7.00'], ['Ponniamman Kovil', '7.03'], ['Kumaran Nagar', '7.05'], ['College Campus', '7.15']] },
  { routeNo: '81', code: 'RT-81', startingPoint: 'N.G.O. Colony', stops: [['N.G.O Colony', '6.35'], ['Mount R.S', '6.40'], ['Blue Bikes', '6.42'], ['Brinda Nagar', '6.45'], ['Surender Nagar', '6.47'], ['Vanuvampettai', '6.50'], ['Oil Mill', '6.55'], ['College Campus', '7.15']] },
  { routeNo: '82', code: 'RT-82', startingPoint: 'Nanganallur', stops: [['Palavanthangal Subway', '6.35'], ['Chidamparam Stores', '6.37'], ['PillaiyarKovil', '6.40'], ['VannavamPettai', '6.42'], ['Kovilam bakkam', '6.50'], ['Vallaikal', '6.52'], ['College Campus', '7.15']] },
  { routeNo: '83', code: 'RT-83', startingPoint: 'UTI Bank', stops: [['UTI Bank', '6.35'], ['Ponniyamman Kovil', '6.40'], ['Petrol Bunk', '6.45'], ['College Campus', '7.15']] },
  { routeNo: '84', code: 'RT-84', startingPoint: 'Kumaran Theatre', stops: [['Kumaran Theatre', '6.35'], ['Madipakkam Koot Road', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '85', code: 'RT-85', startingPoint: 'Kelkattalai', stops: [['Kelkattalai', '6.45'], ['College Campus', '7.15']] },
  { routeNo: '85 A', code: 'RT-85A', startingPoint: 'Vellakal', stops: [['Vellakal', '6.50'], ['Koot Road', '6.53'], ['College Campus', '7.15']] },
  { routeNo: '86', code: 'RT-86', startingPoint: 'Balaji Dental Hospital', stops: [['Balaji Dental Hospital', '6.45'], ['Pallikaranai', '6.50'], ['Medavakkam', '7.00'], ['Perumbakkam', '7.02'], ['College Campus', '7.15']] },
  { routeNo: '91', code: 'RT-91', startingPoint: 'Besant Nagar', stops: [['Avaai Home', '6.40'], ['Rajaji Bhavan', '6.43'], ['Maharaja Store', '6.45'], ['Vannandurai', '6.47'], ['Spencer', '6.50'], ['College Campus', '7.15']] },
  { routeNo: '92', code: 'RT-92', startingPoint: 'Ambika Appalam', stops: [['Ambika Appalam', '6.35'], ['Indra Nagar', '6.40'], ['College Campus', '7.15']] },
  { routeNo: '96', code: 'RT-96', startingPoint: 'Thiruvanmiyur Signal', stops: [['Thiruvanmiyur Signal', '6.50'], ['Depot', '6.53'], ['Marutheswarar Kovil', '6.55'], ['College Campus', '7.15']] },
  { routeNo: '97', code: 'RT-97', startingPoint: 'R.M Hospital', stops: [['Kottivakkam', '6.52'], ['Palavakkam', '6.55'], ['Neelangarai', '6.57'], ['College Campus', '7.15']] },
  { routeNo: '98', code: 'RT-98', startingPoint: 'R.M Hospital', stops: [['Kottivakkam', '6.52'], ['Palavakkam', '6.55'], ['Neelangarai', '6.57'], ['College Campus', '7.15']] },
  { routeNo: '99', code: 'RT-99', startingPoint: 'Kottivakkam', stops: [['Kottivakkam', '6.52'], ['Palavakkam', '6.55'], ['Neelangarai', '6.57'], ['College Campus', '7.15']] },
  { routeNo: '101', code: 'RT-101', startingPoint: 'Kalpakkam', stops: [['Kalpakkam', '6.05'], ['E.C.R', '6.35'], ['College Campus', '7.15']] },
  { routeNo: '102', code: 'RT-102', startingPoint: 'Anupuram', stops: [['Anupuram', '6.10'], ['College Campus', '7.15']] },
  { routeNo: '101 A', code: 'RT-101A', startingPoint: 'Thirpporur', stops: [['Thirpporur', '6.35'], ['Kelambakkam', '6.45'], ['College Campus', '7.15']] },
];

export const ST_JOSEPH_ROUTES: CollegeRouteDef[] = RAW_ROUTES.map((raw, idx) => {
  const startFallback = lookupCoords(raw.startingPoint, [12.95, 80.22]);
  const firstMins = parseMinutes(raw.stops[0]?.[1] ?? '6.00');
  let prevCoords: [number, number] = startFallback;

  const stops = raw.stops.map(([stopName, rawTime], sIdx) => {
    const isCollege = stopName.toLowerCase().includes('college campus');
    const coords = isCollege
      ? ([ST_JOSEPH_ENTRANCE.latitude, ST_JOSEPH_ENTRANCE.longitude] as [number, number])
      : lookupCoords(stopName, prevCoords);
    prevCoords = coords;
    const displayTime = formatDisplayTime(rawTime);
    const offset = Math.max(0, parseMinutes(rawTime) - firstMins);

    return {
      stopName: isCollege ? ST_JOSEPH_ENTRANCE.stopName : stopName,
      landmark: isCollege
        ? `Main Entrance Gate (OMR, Near St. Antony's Hostel) · Arrival: ${displayTime}`
        : `Pickup: ${displayTime} · Route ${raw.routeNo}`,
      latitude: coords[0],
      longitude: coords[1],
      sequenceOrder: sIdx + 1,
      expectedOffsetMins: offset,
    };
  });

  return {
    routeNo: raw.routeNo,
    routeCode: raw.code,
    startingPoint: raw.startingPoint,
    colorHex: ROUTE_COLORS[idx % ROUTE_COLORS.length],
    stops,
  };
});
