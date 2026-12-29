import type {
  Analysis,
  CaseEvent,
  CaseMeasurement,
  CaseStatus,
  CorrectiveAction,
  Incident,
  IncidentCategory,
  IncidentResearch,
  NotificationItem,
  Pollutant,
  Station,
} from '@/lib/types';
import {
  DEMO_EXTRA_STAFF,
  DEMO_OFFICER_ACCOUNT,
  DEMO_RESIDENT_ACCOUNT,
} from './constants';

export interface DemoReading {
  id: string;
  stationId: string;
  domain: 'air' | 'water' | 'noise';
  metric: string; // 'PM2.5' | 'PM10' | 'Turbidity' | 'pH' | 'Sound Level'
  unit: string; // 'µg/m³' | 'NTU' | 'pH' | 'dB(A)'
  value: number;
  measuredAt: string;
  averagingPeriod: string;
  source: string;
}

export interface DemoWorkspace {
  seedVersion: string;
  initializedAt: string;
  stations: Station[];
  readings: DemoReading[];
  incidents: Incident[];
  measurements: CaseMeasurement[];
  events: CaseEvent[];
  analyses: Analysis[];
  tasks: CorrectiveAction[];
  notifications: (NotificationItem & { userId: string })[];
  research?: IncidentResearch[];
}

/** Deterministic Mulberry32 PRNG for reproducible 90-day datasets */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoDaysAgo(anchorMs: number, daysAgo: number, hourUtc = 6): string {
  const d = new Date(anchorMs);
  d.setUTCDate(d.getUTCDate() - Math.floor(daysAgo));
  d.setUTCHours(hourUtc, 0, 0, 0);
  const clamped = Math.min(d.getTime(), anchorMs);
  return new Date(clamped).toISOString();
}

function dateDaysOffset(anchorMs: number, offsetDays: number): string {
  const d = new Date(anchorMs);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export const DEMO_STATIONS: Station[] = [
  { id: 'demo-stn-andheri', name: 'Andheri East Hub (Demo)', city: 'Mumbai', state: 'Maharashtra', lat: 19.1197, lng: 72.8464 },
  { id: 'demo-stn-kurla', name: 'Kurla Depot Node (Demo)', city: 'Mumbai', state: 'Maharashtra', lat: 19.0726, lng: 72.8845 },
  { id: 'demo-stn-powai', name: 'Powai Lakefront (Demo)', city: 'Mumbai', state: 'Maharashtra', lat: 19.1277, lng: 72.9056 },
  { id: 'demo-stn-bandra', name: 'Bandra West Point (Demo)', city: 'Mumbai', state: 'Maharashtra', lat: 19.0596, lng: 72.8295 },
  { id: 'demo-stn-chembur', name: 'Chembur Corridor (Demo)', city: 'Mumbai', state: 'Maharashtra', lat: 19.0522, lng: 72.9005 },
  { id: 'demo-stn-pune', name: 'Shivajinagar Node (Demo)', city: 'Pune', state: 'Maharashtra', lat: 18.5308, lng: 73.8475 },
  { id: 'demo-stn-delhi', name: 'Anand Vihar Sector (Demo)', city: 'Delhi', state: 'Delhi', lat: 28.6469, lng: 77.3164 },
  { id: 'demo-stn-bengaluru', name: 'Silk Board Junction (Demo)', city: 'Bengaluru', state: 'Karnataka', lat: 12.9177, lng: 77.6238 },
  { id: 'demo-stn-chennai', name: 'Manali Industrial (Demo)', city: 'Chennai', state: 'Tamil Nadu', lat: 13.1645, lng: 80.2628 },
  { id: 'demo-stn-hyderabad', name: 'Sanathnagar Hub (Demo)', city: 'Hyderabad', state: 'Telangana', lat: 17.4563, lng: 78.4419 },
  { id: 'demo-stn-kolkata', name: 'Ballygunge Point (Demo)', city: 'Kolkata', state: 'West Bengal', lat: 22.528, lng: 88.3659 },
  { id: 'demo-stn-jaipur', name: 'Adarsh Nagar Node (Demo)', city: 'Jaipur', state: 'Rajasthan', lat: 26.8982, lng: 75.8292 },
  { id: 'demo-stn-lucknow', name: 'Lalbagh Central (Demo)', city: 'Lucknow', state: 'Uttar Pradesh', lat: 26.8467, lng: 80.9462 },
  { id: 'demo-stn-bhopal', name: 'TT Nagar Station (Demo)', city: 'Bhopal', state: 'Madhya Pradesh', lat: 23.2332, lng: 77.4028 },
  { id: 'demo-stn-ahmedabad', name: 'Maninagar East (Demo)', city: 'Ahmedabad', state: 'Gujarat', lat: 22.9962, lng: 72.6031 },
];

const NEIGHBOURHOODS: { area: string; lat: number; lng: number; stationId: string }[] = [
  { area: 'Andheri East, Mumbai, Maharashtra', lat: 19.1197, lng: 72.8464, stationId: 'demo-stn-andheri' },
  { area: 'Kurla West, Mumbai, Maharashtra', lat: 19.0726, lng: 72.8845, stationId: 'demo-stn-kurla' },
  { area: 'Powai, Mumbai, Maharashtra', lat: 19.1277, lng: 72.9056, stationId: 'demo-stn-powai' },
  { area: 'Bandra West, Mumbai, Maharashtra', lat: 19.0596, lng: 72.8295, stationId: 'demo-stn-bandra' },
  { area: 'Chembur, Mumbai, Maharashtra', lat: 19.0522, lng: 72.9005, stationId: 'demo-stn-chembur' },
  { area: 'Shivajinagar, Pune, Maharashtra', lat: 18.5308, lng: 73.8475, stationId: 'demo-stn-pune' },
  { area: 'Anand Vihar, East Delhi, Delhi', lat: 28.6469, lng: 77.3164, stationId: 'demo-stn-delhi' },
  { area: 'BTM Layout, Bengaluru, Karnataka', lat: 12.9177, lng: 77.6238, stationId: 'demo-stn-bengaluru' },
  { area: 'Manali, Chennai, Tamil Nadu', lat: 13.1645, lng: 80.2628, stationId: 'demo-stn-chennai' },
  { area: 'Sanathnagar, Hyderabad, Telangana', lat: 17.4563, lng: 78.4419, stationId: 'demo-stn-hyderabad' },
  { area: 'Ballygunge, Kolkata, West Bengal', lat: 22.528, lng: 88.3659, stationId: 'demo-stn-kolkata' },
  { area: 'Adarsh Nagar, Jaipur, Rajasthan', lat: 26.8982, lng: 75.8292, stationId: 'demo-stn-jaipur' },
  { area: 'Lalbagh, Lucknow, Uttar Pradesh', lat: 26.8467, lng: 80.9462, stationId: 'demo-stn-lucknow' },
  { area: 'TT Nagar, Bhopal, Madhya Pradesh', lat: 23.2332, lng: 77.4028, stationId: 'demo-stn-bhopal' },
  { area: 'Maninagar, Ahmedabad, Gujarat', lat: 22.9962, lng: 72.6031, stationId: 'demo-stn-ahmedabad' },
];

interface IncidentTemplate {
  category: IncidentCategory;
  title: string;
  desc: string;
  obs: string[];
  pollutant?: Pollutant | null;
  val?: number | null;
  unit?: string;
  metric?: string;
  avg?: string | null;
  urgent?: boolean;
  urgentReason?: string;
  monitoring?: boolean;
}

const TEMPLATES: IncidentTemplate[] = [
  // 14 Air
  { category: 'air', title: 'Construction dust plume near metro corridor', desc: 'Dry debris transport without tarpaulin cover causing visible haze along the pedestrian walkway.', obs: ['Construction dust', 'Poor visibility'], pollutant: 'PM10', val: 142, avg: '24h', urgent: true, urgentReason: 'Repeat dust spike reported by nearby residents' },
  { category: 'air', title: 'Morning smoke near residential blocks', desc: 'Hazy white-grey smoke drifting across lower floors between 6:30 AM and 8:00 AM.', obs: ['Smoke', 'Unusual smell'], pollutant: 'PM2.5', val: 88, avg: '24h', urgent: true, urgentReason: 'Sustained elevated PM2.5 reading flagged for inspection' },
  { category: 'air', title: 'Heavy diesel exhaust during peak queue', desc: 'Congested signal junction with idling heavy goods vehicles and poor dispersion.', obs: ['Vehicle exhaust', 'Poor visibility'], pollutant: 'PM2.5', val: 64, avg: 'spot' },
  { category: 'air', title: 'Evening haze and burning smell along nullah edge', desc: 'Noticeable smoky odour reported across three apartment lanes after sunset.', obs: ['Smoke', 'Unusual smell'], pollutant: null, val: null },
  { category: 'air', title: 'Loose demolition dust from unpaved plot', desc: 'Strong afternoon breeze carrying fine silt across adjacent bus stop.', obs: ['Construction dust'], pollutant: 'PM10', val: 118, avg: '24h' },
  { category: 'air', title: 'Intermittent acrid odour near depot lane', desc: 'Residents report pungent odour late evenings; source not yet verified.', obs: ['Unusual smell'], pollutant: null, val: null },
  { category: 'air', title: 'Fine dust buildup on balconies near highway ramp', desc: 'Observation-only complaint requesting baseline comparison and street sweeping review.', obs: ['Construction dust'], pollutant: null, val: null, monitoring: true },
  { category: 'air', title: 'Elevated PM2.5 reading from handheld check', desc: 'Unverified personal monitor showed elevated fine particles during calm morning wind.', obs: ['Poor visibility'], pollutant: 'PM2.5', val: 60, avg: '24h' },
  { category: 'air', title: 'Visible grey plume drifting east after rain break', desc: 'Short-lived haze observed for 40 minutes near mixed commercial zone.', obs: ['Smoke'], pollutant: null, val: null },
  { category: 'air', title: 'Road resurfacing dust clouds', desc: 'Milling work proceeding without water misting during dry afternoon hours.', obs: ['Construction dust', 'Poor visibility'], pollutant: 'PM10', val: 109, avg: 'spot' },
  { category: 'air', title: 'Morning mist mixed with vehicle smoke', desc: 'Low visibility reported along service road during morning school hours.', obs: ['Vehicle exhaust', 'Poor visibility'], pollutant: 'PM2.5', val: 52, avg: '24h', monitoring: true },
  { category: 'air', title: 'Particulate spike near transfer yard', desc: 'Loading activity kicked up visible coarse dust near the perimeter wall.', obs: ['Construction dust'], pollutant: 'PM10', val: 165, avg: '24h' },
  { category: 'air', title: 'Smoky haze near open market lane', desc: 'Suspected small-scale biomass burning observed after closing hours.', obs: ['Smoke'], pollutant: null, val: null },
  { category: 'air', title: 'Baseline air follow-up near park perimeter', desc: 'Scheduled verification check after dust-suppression netting was installed.', obs: ['Unsure / Other'], pollutant: 'PM2.5', val: 38, avg: '24h', monitoring: true },

  // 10 Water
  { category: 'water', title: 'Discoloured stormwater discharge at culvert', desc: 'Cloudy greyish outflow entering surface channel after morning surge.', obs: ['Discoloured discharge'], metric: 'Turbidity', val: 18.4, unit: 'NTU', urgent: true, urgentReason: 'Active discoloured outfall requires rapid water sampling' },
  { category: 'water', title: 'Surface foam patches along lake embankment', desc: 'White frothy streaks accumulating near inlet grate along walking path.', obs: ['Surface foam', 'Strong odour'], metric: 'pH', val: 8.6, unit: 'pH', urgent: true, urgentReason: 'Repeated foam accumulation near recreational lake edge' },
  { category: 'water', title: 'Oily sheen near storm drain outlet', desc: 'Thin iridescent film visible across roughly 10 metres near road culvert.', obs: ['Oily sheen'] },
  { category: 'water', title: 'Strong chemical odour near drainage trench', desc: 'Sharp odour detected by joggers near low-lying stormwater channel.', obs: ['Strong odour'] },
  { category: 'water', title: 'Muddy runoff from excavation trench', desc: 'Unfiltered silt-laden water flowing onto roadside storm gutter.', obs: ['Discoloured discharge'], metric: 'Turbidity', val: 24.2, unit: 'NTU' },
  { category: 'water', title: 'Persistent green algal film near steps', desc: 'Thick surface mat observed along sheltered edge of retention pond.', obs: ['Discoloured discharge'], monitoring: true },
  { category: 'water', title: 'Unusual dark trickle from side drain', desc: 'Observation submitted with note requesting joint sampling with local ward team.', obs: ['Discoloured discharge'] },
  { category: 'water', title: 'Stagnant pooling with sour odour', desc: 'Slow drainage beneath overpass producing odour during warm afternoons.', obs: ['Strong odour'] },
  { category: 'water', title: 'Floating sheen observed near tidal creek edge', desc: 'Patchy sheen noticed during low tide near footpath bridge.', obs: ['Oily sheen'], metric: 'Turbidity', val: 11.5, unit: 'NTU', monitoring: true },
  { category: 'water', title: 'Cloudy discharge follow-up inspection', desc: 'Water clarity improved compared to prior week; confirmatory sample pending.', obs: ['Discoloured discharge'], metric: 'pH', val: 7.2, unit: 'pH' },

  // 9 Waste & Land
  { category: 'waste', title: 'Open burning of dry leaves and plastic', desc: 'Smouldering heap beside service road producing dark plumes at dusk.', obs: ['Open burning', 'Smouldering waste'], urgent: true, urgentReason: 'Active open burning beside residential perimeter' },
  { category: 'waste', title: 'Illegal construction rubble dumping', desc: 'Mixed concrete chunks and broken tiles left along vacant embankment.', obs: ['Construction debris', 'Open dumping'] },
  { category: 'waste', title: 'Overflowing community waste containers', desc: 'Skipped morning pickup leaving uncollected bags spilling onto pavement.', obs: ['Open dumping'] },
  { category: 'waste', title: 'Smouldering garden waste heap', desc: 'Low flame and lingering smoke noticed near corner compound wall.', obs: ['Smouldering waste'] },
  { category: 'waste', title: 'Leachate seepage beside sorting bay', desc: 'Dark moisture trail extending from temporary collection point toward gutter.', obs: ['Leachate / seepage'] },
  { category: 'waste', title: 'Discarded packaging piles behind market', desc: 'Cardboard and plastic film accumulating overnight near service lane.', obs: ['Open dumping'] },
  { category: 'waste', title: 'Debris blocking roadside stormwater grate', desc: 'Sand bags and broken paver blocks restricting drain flow.', obs: ['Construction debris'] },
  { category: 'waste', title: 'Mixed waste dumped along boundary fence', desc: 'Recurring weekend dumping reported by morning walkers.', obs: ['Open dumping'], monitoring: true },
  { category: 'waste', title: 'Cleared dumping site follow-up check', desc: 'Debris lifted by civic crew; monitoring against repeat tipping.', obs: ['Open dumping'], monitoring: true },

  // 7 Noise
  { category: 'noise', title: 'Late-night piling noise past 11 PM', desc: 'Sustained metallic hammering audible inside adjacent residential flats.', obs: ['Late-night construction'], metric: 'Sound Level', val: 74, unit: 'dB(A)' },
  { category: 'noise', title: 'Continuous commercial generator hum', desc: 'Backup diesel generator operating overnight in narrow courtyard.', obs: ['Industrial machinery'], metric: 'Sound Level', val: 68, unit: 'dB(A)' },
  { category: 'noise', title: 'Unusually loud loading ramp activity at 4 AM', desc: 'Heavy metal shutters and reversing beepers disturbing quiet hours.', obs: ['Traffic / horn cluster'] },
  { category: 'noise', title: 'Amplified loudspeaker music late evening', desc: 'Event speakers audible several blocks past permitted hours.', obs: ['Loudspeaker'] },
  { category: 'noise', title: 'Persistent air-compressor vibration', desc: 'High-pitched rhythmic hiss from ground-floor workshop bay.', obs: ['Industrial machinery'], metric: 'Sound Level', val: 63, unit: 'dB(A)' },
  { category: 'noise', title: 'Early-morning honking cluster at bottleneck', desc: 'Sustained horn noise outside school entrance before 8 AM.', obs: ['Traffic / horn cluster'] },
  { category: 'noise', title: 'Post-mitigation acoustic barrier check', desc: 'Site installed temporary acoustic sheets; follow-up night log planned.', obs: ['Late-night construction'], metric: 'Sound Level', val: 58, unit: 'dB(A)', monitoring: true },
];

export function buildDemoWorkspace(nowIso?: string): DemoWorkspace {
  const anchorMs = nowIso ? Date.parse(nowIso) : Date.now();
  const rng = mulberry32(20261221);

  // 1) 90-day reproducible nationwide readings (Air PM2.5/PM10, Water Turbidity/pH, Noise dB(A))
  // 1) 90-day reproducible nationalwide demo readings (Air PM2.5/PM10, Water Turbidity/pH, Noise dB(A))
  // 1) 90-day reproducible nationwide readings (Air PM2.5/PM10, Water Turbidity/pH, Noise dB(A))
  const readings: DemoReading[] = [];
  for (const stn of DEMO_STATIONS) {
    const basePm25 = stn.id.includes('chembur') ? 54 : stn.id.includes('kurla') ? 49 : stn.id.includes('powai') ? 31 : 40;
    const basePm10 = basePm25 * 1.95;

    for (let d = 89; d >= 0; d--) {
      const ts = isoDaysAgo(anchorMs, d, 6);
      const dow = new Date(ts).getUTCDay();
      const weekendDip = dow === 0 || dow === 6 ? -6 : 0;
      const seasonalWave = Math.sin((d / 90) * Math.PI * 2) * 8;
      const spike = d === 6 || d === 34 ? 42 : 0;

      // Occasional honest missing gaps (~5%)
      if (rng() > 0.05) {
        const pm25 = Math.max(12, +(basePm25 + weekendDip + seasonalWave + spike + (rng() - 0.5) * 14).toFixed(1));
        readings.push({
          id: `${stn.id}-pm25-${d}`,
          stationId: stn.id,
          domain: 'air',
          metric: 'PM2.5',
          unit: 'µg/m³',
          value: pm25,
          measuredAt: ts,
          averagingPeriod: '24h',
          source: 'Demo synthetic 24h series (not live sensor)',
        });
      }
      if (rng() > 0.06) {
        const pm10 = Math.max(25, +(basePm10 + weekendDip * 1.4 + seasonalWave * 1.5 + spike * 1.6 + (rng() - 0.5) * 26).toFixed(1));
        readings.push({
          id: `${stn.id}-pm10-${d}`,
          stationId: stn.id,
          domain: 'air',
          metric: 'PM10',
          unit: 'µg/m³',
          value: pm10,
          measuredAt: ts,
          averagingPeriod: '24h',
          source: 'Demo synthetic 24h series (not live sensor)',
        });
      }
    }

    // Water turbidity & pH on Powai + Kurla
    if (stn.id === 'demo-stn-powai' || stn.id === 'demo-stn-kurla') {
      for (let d = 88; d >= 0; d -= 3) {
        const ts = isoDaysAgo(anchorMs, d, 9);
        readings.push({
          id: `${stn.id}-turb-${d}`,
          stationId: stn.id,
          domain: 'water',
          metric: 'Turbidity',
          unit: 'NTU',
          value: Math.max(1.5, +((stn.id.includes('kurla') ? 11.5 : 4.2) + (d === 9 ? 12 : 0) + (rng() - 0.5) * 4).toFixed(1)),
          measuredAt: ts,
          averagingPeriod: 'grab_sample',
          source: 'Demo synthetic grab sample',
        });
        readings.push({
          id: `${stn.id}-ph-${d}`,
          stationId: stn.id,
          domain: 'water',
          metric: 'pH',
          unit: 'pH',
          value: +(7.2 + (stn.id.includes('kurla') ? 0.5 : 0.1) + (rng() - 0.5) * 0.8).toFixed(2),
          measuredAt: ts,
          averagingPeriod: 'grab_sample',
          source: 'Demo synthetic grab sample',
        });
      }
    }

    // Noise dB(A) on Andheri + Bandra
    if (stn.id === 'demo-stn-andheri' || stn.id === 'demo-stn-bandra') {
      for (let d = 89; d >= 0; d -= 2) {
        const ts = isoDaysAgo(anchorMs, d, 22);
        readings.push({
          id: `${stn.id}-noise-${d}`,
          stationId: stn.id,
          domain: 'noise',
          metric: 'Sound Level',
          unit: 'dB(A)',
          value: Math.max(46, +((stn.id.includes('andheri') ? 63 : 56) + (d === 4 ? 14 : 0) + (rng() - 0.5) * 9).toFixed(1)),
          measuredAt: ts,
          averagingPeriod: '1h',
          source: 'Demo synthetic Leq sample',
        });
      }
    }
  }

  // 2) Exact 40 unique incidents:
  //    - Indices 0..11 (12 incidents) owned by Aditi Sharma:
  //        3 open (0,1,2), 4 under_review (3,4,5,6), 3 action_taken (7,8,9), 2 closed (10,11)
  //    - Exactly 15 assigned to Arjun Mehta (indices 0,1,3,4,5,7,8,10,14,15,18,24,25,31,32) -> contains all 5 urgent cases!
  const aditiStatuses: CaseStatus[] = [
    'open', 'open', 'open',
    'under_review', 'under_review', 'under_review', 'under_review',
    'action_taken', 'action_taken', 'action_taken',
    'closed', 'closed',
  ];
  const arjunSet = new Set([0, 1, 3, 4, 5, 7, 8, 10, 14, 15, 18, 24, 25, 31, 32]);
  const kavitaSet = new Set([6, 9, 11, 16, 20, 26, 33]);
  const rohanSet = new Set([19, 27, 34, 38]);

  const incidents: Incident[] = [];
  const measurements: CaseMeasurement[] = [];
  const events: CaseEvent[] = [];
  const analyses: Analysis[] = [];

  TEMPLATES.forEach((tpl, idx) => {
    const id = `demo-case-${String(idx + 1).padStart(3, '0')}`;
    const loc = NEIGHBOURHOODS[idx % NEIGHBOURHOODS.length];
    const isAditi = idx < 12;
    const status: CaseStatus = isAditi
      ? aditiStatuses[idx]
      : idx % 5 === 0
      ? 'closed'
      : idx % 4 === 0
      ? 'action_taken'
      : idx % 3 === 0
      ? 'under_review'
      : 'open';

    let assignedOfficerId: string | null = null;
    let assignedOfficerName: string | null = null;
    if (arjunSet.has(idx)) {
      assignedOfficerId = DEMO_OFFICER_ACCOUNT.id;
      assignedOfficerName = DEMO_OFFICER_ACCOUNT.name;
    } else if (kavitaSet.has(idx)) {
      assignedOfficerId = DEMO_EXTRA_STAFF[0].id;
      assignedOfficerName = DEMO_EXTRA_STAFF[0].displayName;
    } else if (rohanSet.has(idx)) {
      assignedOfficerId = DEMO_EXTRA_STAFF[1].id;
      assignedOfficerName = DEMO_EXTRA_STAFF[1].displayName;
    }

    const createdAt = isoDaysAgo(anchorMs, 1 + idx * 1.4, 8);
    const updatedAt = isoDaysAgo(anchorMs, Math.max(0, Math.floor(idx * 0.5)), 11);

    incidents.push({
      id,
      title: tpl.title,
      description: `${tpl.desc} [Demo record — synthetic nationwide data.]`,
      category: tpl.category,
      pollutant: tpl.category === 'air' ? (tpl.pollutant ?? null) : null,
      reportedValue: tpl.category === 'air' && tpl.val !== undefined ? tpl.val : null,
      stationId: tpl.category === 'air' ? loc.stationId : null,
      locationName: loc.area,
      lat: +(loc.lat + (rng() - 0.5) * 0.01).toFixed(4),
      lng: +(loc.lng + (rng() - 0.5) * 0.01).toFixed(4),
      imageUrl: null,
      status,
      observationTypes: tpl.obs,
      observedAt: createdAt,
      measurementSource: tpl.val !== undefined && tpl.val !== null ? 'demo_synthetic_entry' : null,
      averagingPeriod: tpl.avg ?? null,
      reporterId: isAditi ? DEMO_RESIDENT_ACCOUNT.id : null,
      assignedOfficerId,
      assignedOfficerName,
      isUrgent: Boolean(tpl.urgent),
      urgentReason: tpl.urgentReason ?? null,
      monitoringRequired: Boolean(tpl.monitoring),
      isDemo: true,
      version: status === 'closed' ? 4 : status === 'action_taken' ? 3 : status === 'under_review' ? 2 : 1,
      createdAt,
      updatedAt,
    });

    if (tpl.category !== 'air' && tpl.val !== undefined && tpl.val !== null) {
      measurements.push({
        id: `demo-meas-${idx + 1}`,
        incidentId: id,
        metric: tpl.metric || tpl.category,
        value: tpl.val,
        unit: tpl.unit || '',
        observedAt: createdAt,
        source: 'demo_field_observation',
        averagingPeriod: tpl.avg ?? 'spot',
        context: `Demonstration ${tpl.category} observation at ${loc.area}`,
        verificationState: 'unverified',
      });
    }

    // Chronological event history
    events.push({
      id: `demo-ev-${idx + 1}-rep`,
      incidentId: id,
      kind: 'report',
      text: `Report submitted: ${tpl.title}`,
      imageUrl: null,
      fromStatus: null,
      toStatus: null,
      visibility: 'resident',
      actorId: isAditi ? DEMO_RESIDENT_ACCOUNT.id : null,
      actorRole: isAditi ? 'resident' : 'guest',
      createdAt,
    });

    if (assignedOfficerId) {
      events.push({
        id: `demo-ev-${idx + 1}-asgn`,
        incidentId: id,
        kind: 'assignment',
        text: `Assigned to ${assignedOfficerName}`,
        imageUrl: null,
        fromStatus: null,
        toStatus: null,
        visibility: 'internal',
        actorId: DEMO_OFFICER_ACCOUNT.id,
        actorRole: 'officer',
        createdAt: isoDaysAgo(anchorMs, Math.max(0, Math.floor(idx * 0.9)), 9),
      });
    }

    if (status === 'under_review' || status === 'action_taken' || status === 'closed') {
      events.push({
        id: `demo-ev-${idx + 1}-rev`,
        incidentId: id,
        kind: 'status_change',
        text: 'Initial triage completed; field verification queued.',
        imageUrl: null,
        fromStatus: 'open',
        toStatus: 'under_review',
        visibility: 'resident',
        actorId: assignedOfficerId ?? DEMO_OFFICER_ACCOUNT.id,
        actorRole: 'officer',
        createdAt: isoDaysAgo(anchorMs, Math.max(0, Math.floor(idx * 0.7)), 10),
      });
    }

    if (status === 'action_taken' || status === 'closed') {
      events.push({
        id: `demo-ev-${idx + 1}-act`,
        incidentId: id,
        kind: 'action',
        text: 'Field team inspected site perimeter and issued preventive guidance (demo record).',
        imageUrl: null,
        fromStatus: null,
        toStatus: null,
        visibility: 'resident',
        actorId: assignedOfficerId ?? DEMO_OFFICER_ACCOUNT.id,
        actorRole: 'officer',
        createdAt: isoDaysAgo(anchorMs, Math.max(0, Math.floor(idx * 0.5)), 12),
      });
      events.push({
        id: `demo-ev-${idx + 1}-st2`,
        incidentId: id,
        kind: 'status_change',
        text: 'Field response documented.',
        imageUrl: null,
        fromStatus: 'under_review',
        toStatus: 'action_taken',
        visibility: 'resident',
        actorId: assignedOfficerId ?? DEMO_OFFICER_ACCOUNT.id,
        actorRole: 'officer',
        createdAt: isoDaysAgo(anchorMs, Math.max(0, Math.floor(idx * 0.4)), 13),
      });
    }

    if (status === 'closed') {
      events.push({
        id: `demo-ev-${idx + 1}-cls`,
        incidentId: id,
        kind: 'status_change',
        text: 'Follow-up check completed and case closed (demo record).',
        imageUrl: null,
        fromStatus: 'action_taken',
        toStatus: 'closed',
        visibility: 'resident',
        actorId: assignedOfficerId ?? DEMO_OFFICER_ACCOUNT.id,
        actorRole: 'officer',
        createdAt: isoDaysAgo(anchorMs, Math.max(0, Math.floor(idx * 0.2)), 15),
      });
    }
  });

  // 3) Exactly 20 corrective tasks (4 overdue, mix of pending / in_progress / completed)
  const taskSpecs: { caseIdx: number; title: string; status: CorrectiveAction['status']; dueOffset: number; assigneeId: string; assigneeName: string }[] = [
    // 4 Overdue tasks
    { caseIdx: 0, title: 'Inspect tarpaulin covering at construction gate', status: 'pending', dueOffset: -3, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 1, title: 'Collect calibrated PM2.5 spot check at dawn', status: 'in_progress', dueOffset: -2, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 14, title: 'Take culvert grab sample for turbidity lab check', status: 'pending', dueOffset: -4, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 24, title: 'Verify open-burning extinguishment and perimeter fence', status: 'in_progress', dueOffset: -1, assigneeId: DEMO_EXTRA_STAFF[0].id, assigneeName: DEMO_EXTRA_STAFF[0].displayName },
    // Remaining 16 tasks
    { caseIdx: 3, title: 'Check evening odour wind direction log', status: 'pending', dueOffset: 2, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 4, title: 'Photograph loose silt piles after afternoon breeze', status: 'in_progress', dueOffset: 3, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 5, title: 'Coordinate depot check with ward inspector', status: 'pending', dueOffset: 4, assigneeId: DEMO_EXTRA_STAFF[0].id, assigneeName: DEMO_EXTRA_STAFF[0].displayName },
    { caseIdx: 7, title: 'Log handheld monitor calibration sheet', status: 'completed', dueOffset: -1, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 8, title: 'Review adjacent junction traffic log', status: 'completed', dueOffset: -2, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 10, title: 'Confirm follow-up PM2.5 reading stability', status: 'completed', dueOffset: -3, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 11, title: 'Archive site inspection notes', status: 'completed', dueOffset: -4, assigneeId: DEMO_EXTRA_STAFF[0].id, assigneeName: DEMO_EXTRA_STAFF[0].displayName },
    { caseIdx: 15, title: 'Document foam extent near lake inlet grate', status: 'completed', dueOffset: -2, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 18, title: 'Inspect excavation silt trap installation', status: 'pending', dueOffset: 2, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 19, title: 'Schedule repeat clarity check post rainfall', status: 'pending', dueOffset: 5, assigneeId: DEMO_EXTRA_STAFF[1].id, assigneeName: DEMO_EXTRA_STAFF[1].displayName },
    { caseIdx: 25, title: 'Issue debris removal reminder to site supervisor', status: 'completed', dueOffset: -1, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 26, title: 'Confirm missed collection pickup completion', status: 'completed', dueOffset: -2, assigneeId: DEMO_EXTRA_STAFF[0].id, assigneeName: DEMO_EXTRA_STAFF[0].displayName },
    { caseIdx: 27, title: 'Verify green waste segregation bin placement', status: 'pending', dueOffset: 6, assigneeId: DEMO_EXTRA_STAFF[1].id, assigneeName: DEMO_EXTRA_STAFF[1].displayName },
    { caseIdx: 31, title: 'Check night work permit window after 10 PM', status: 'in_progress', dueOffset: 1, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 32, title: 'Verify acoustic enclosure around generator', status: 'pending', dueOffset: 3, assigneeId: DEMO_OFFICER_ACCOUNT.id, assigneeName: DEMO_OFFICER_ACCOUNT.name },
    { caseIdx: 34, title: 'Log calibrated Leq sound level check', status: 'completed', dueOffset: -1, assigneeId: DEMO_EXTRA_STAFF[1].id, assigneeName: DEMO_EXTRA_STAFF[1].displayName },
  ];

  const tasks: CorrectiveAction[] = taskSpecs.map((spec, i) => {
    const incId = incidents[spec.caseIdx].id;
    const dueDate = dateDaysOffset(anchorMs, spec.dueOffset);
    const ts = isoDaysAgo(anchorMs, Math.max(0, 5 - (i % 4)), 10);
    return {
      id: `demo-task-${String(i + 1).padStart(3, '0')}`,
      incidentId: incId,
      title: spec.title,
      assigneeId: spec.assigneeId,
      assigneeName: spec.assigneeName,
      dueDate,
      status: spec.status,
      createdBy: DEMO_OFFICER_ACCOUNT.id,
      revision: 1,
      completedAt: spec.status === 'completed' ? isoDaysAgo(anchorMs, 1, 14) : null,
      createdAt: ts,
      updatedAt: ts,
    };
  });

  // 4) 8 Resident Notifications (Aditi) & 12 Officer Notifications (Arjun)
  const notifications: (NotificationItem & { userId: string })[] = [
    ...Array.from({ length: 8 }, (_, i) => ({
      id: `demo-notif-res-${i + 1}`,
      userId: DEMO_RESIDENT_ACCOUNT.id,
      incidentId: incidents[i].id,
      incidentTitle: incidents[i].title,
      kind: i % 2 === 0 ? 'status_change' : 'action',
      message:
        i < 3
          ? `Update on "${incidents[i].title}": queued for review.`
          : `Action note posted on "${incidents[i].title}".`,
      createdAt: isoDaysAgo(anchorMs, i, 12),
      read: i >= 4, // 4 unread
    })),
    ...Array.from({ length: 12 }, (_, i) => {
      const assignedIds = Array.from(arjunSet);
      const inc = incidents[assignedIds[i % assignedIds.length]];
      return {
        id: `demo-notif-off-${i + 1}`,
        userId: DEMO_OFFICER_ACCOUNT.id,
        incidentId: inc.id,
        incidentTitle: inc.title,
        kind: i < 4 ? 'overdue' : i % 2 === 0 ? 'assignment' : 'task',
        message:
          i < 4
            ? `Overdue task reminder on "${inc.title}".`
            : `Case update assigned: "${inc.title}".`,
        createdAt: isoDaysAgo(anchorMs, Math.floor(i / 2), 9),
        read: i >= 6, // 6 unread
      };
    }),
  ];

  // Sort events newest-first consistently
  events.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  return {
    seedVersion: '2026-12-21-v1',
    initializedAt: new Date(anchorMs).toISOString(),
    stations: DEMO_STATIONS,
    readings,
    incidents,
    measurements,
    events,
    analyses,
    tasks,
    notifications,
  };
}
