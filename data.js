/**
 * HEZZI Club — Structured Editorial & Dashboard Data
 */

window.HEZZI_DATA = {
  stories: [
    {
      id: 'acatenango-2026',
      chapter: 'Chapter 01',
      location: 'Antigua, Guatemala',
      date: 'March 2026',
      tag: 'Volcano Hike',
      title: 'Acatenango Basecamp & Fuego Hike',
      image: 'assets/acatenango_hero.jpg',
      imagePosition: 'center 72%',
      alt: 'Sunrise view from Acatenango ridge overlooking Volcán de Fuego with hikers along the ridgeline in Guatemala',
      excerpt:
        'Steep inclines, Tiger Balm Extra Strength, only 40 minutes at basecamp, and a brutal Fuego push — until the clouds broke to show eruptions.',
      stats: [
        { value: '3,976 m', label: 'Acatenango Peak' },
        { value: '40 min', label: 'Basecamp Reset' },
        { value: 'Mar 2026', label: '2-Day Grind' },
      ],
      body: [
        'We went to Guatemala to see an active volcano up close. The incline hit hard right from the first and second leg — legs and knees were burning, and Tiger Balm Extra Strength was basically what kept me moving up the trail.',
        'Once we reached basecamp, we only had 40 minutes to catch our breath before heading back out for Fuego that evening. I seriously considered skipping it, but the whole HEZZI crew was going and I couldn’t pass up the chance.',
        'High winds and thick clouds rolled in and blocked the view at first — a brutal grind for the Mental Axe. Then on the way back down, the sky finally cleared and we caught eruptions lighting up the dark. The sunrise hike the next morning made the entire trip worth it.',
      ],
      highlights: [
        'Steep first and second leg — Tiger Balm Extra Strength kept the knees going',
        '40-minute reset at basecamp before pushing Fuego with the HEZZI crew',
        'Clouds cleared on the descent to reveal Volcán de Fuego eruptions',
        'Sunrise hike the next morning sealed the trip',
      ],
      gallery: [
        { src: 'assets/acatenango_fuego.jpg', alt: 'Volcán de Fuego erupting glowing lava at night', position: 'center 54%' },
        { src: 'assets/acatenango_sunrise.jpg', alt: 'Hiker celebrating at sunrise with Volcán de Fuego smoking behind', position: 'center 42%' },
        { src: 'assets/acatenango_crew.jpg', alt: 'HEZZI crew posing together along the ridge in Guatemala', position: 'center 78%' },
      ],
      stravaUrl: 'https://www.strava.com/activities/17667880246',
      stravaLabel: 'View on Strava',
    },
    {
      id: 'toronto-tcs-2026',
      chapter: 'Chapter 02',
      location: 'Toronto, Ontario',
      date: 'October 2026',
      tag: 'Road Marathon',
      title: 'Toronto TCS Waterfront Marathon',
      image: 'assets/toronto_marathon.jpg',
      alt: 'Runners in black, white, gray, and forest green apparel racing along Toronto waterfront with the CN Tower in autumn morning mist',
      excerpt:
        'Four months of disciplined long runs and early Saturday miles came together along Toronto’s Lake Shore course — backed by loud HEZZI cheer squads from start to finish.',
      stats: [
        { value: '42.2 km', label: 'Full Distance' },
        { value: 'Oct 2026', label: 'Race Season' },
        { value: 'Toronto', label: 'Home Course' },
      ],
      body: [
        'There is nothing quite like racing on home streets in October. The Toronto TCS Waterfront Marathon brought our runners, first-time marathoners, pacers, and sideline supporters together along one unforgettable autumn morning.',
        'Training blocks start months before race day — early alarm clocks, rainy Tuesday intervals, recovery stretches in the park, and honest accountability inside the group chat. By the time runners lined up beneath the skyline mist, the hardest work was already done.',
        'Whether chasing a personal best or crossing a finish line for the very first time, the 2026 Waterfront Marathon captured HEZZI’s core belief: individual discipline hits deeper when a community moves beside you.',
      ],
      highlights: [
        'Full 42.2 km marathon & 21.1 km half-marathon course along Lake Shore Blvd',
        'Community shakeout runs, fueling prep, and post-race recovery meetup',
        'HEZZI cheer zone energy pushing teammates through the late kilometres',
        'Editorial placeholder — add official member finish times & race gallery links',
      ],
    },
  ],

  roadmap: [
    {
      phase: 'Phase 01',
      title: 'Clerk Member Authentication',
      desc: 'Secure sign-in powered by Clerk with Google OAuth and email & password accounts.',
      status: 'done',
      badge: 'Active',
    },
    {
      phase: 'Phase 02',
      title: 'Wearable & Activity Integrations',
      desc: 'Connect Garmin, Strava, Apple Health, and Wyze Scale S to sync mileage, elevation, and recovery automatically.',
      status: 'current',
      badge: 'In Development',
    },
    {
      phase: 'Phase 03',
      title: 'Shared Goals & Season Challenges',
      desc: 'Opt-in team distance milestones, hike prep blocks, and marathon build dashboards without toxic leaderboards.',
      status: 'planned',
      badge: 'Planned',
    },
    {
      phase: 'Phase 04',
      title: 'Recovery, Mobility & Habit Logs',
      desc: 'Simple weekly check-ins covering sleep, strength, mobility work, and community accountability prompts.',
      status: 'planned',
      badge: 'Planned',
    },
  ],

  integrations: [
    { name: 'Garmin Connect', note: 'Running, hiking & heart rate sync', status: 'Soon' },
    { name: 'Strava', note: 'Club routes & weekly mileage logs', status: 'Soon' },
    { name: 'Apple Health', note: 'Daily movement & sleep trends', status: 'Soon' },
    { name: 'Wyze Scale S', note: 'Body composition check-ins', status: 'Soon' },
  ],

  events: [
    {
      id: 'winter-shakeout-10k',
      month: 'JAN',
      day: '18',
      year: '2027',
      category: 'Runs',
      title: 'Toronto Waterfront Winter 10K Shakeout',
      location: 'Harbourfront, Toronto ON',
      time: '8:30 AM EST',
      spotsLabel: 'Open Registration',
      description:
        'A conversational-pace group 10K (plus optional 5K turnaround) to kick off the 2027 training calendar, followed by warm coffee and stretching.',
      divisions: ['5K Conversational Pace', '10K Easy Group (6:00/km)', '10K Tempo Pack (5:00/km)'],
    },
    {
      id: 'spring-invitational-2027',
      month: 'MAR',
      day: '14',
      year: '2027',
      category: 'Tournaments',
      title: "Spring '27 HEZZI Basketball Invitational",
      location: 'GTA Community Sports Complex',
      time: '9:00 AM – 6:00 PM EST',
      spotsLabel: 'Team & Free Agent Spots',
      description:
        'Our signature community hoops tournament welcoming competitive and recreational divisions. 100% of proceeds support local youth wellness programming.',
      divisions: ['Competitive 5v5 Team', 'Recreational 5v5 Team', 'Individual Free Agent'],
    },
    {
      id: 'mobility-recovery-summit',
      month: 'APR',
      day: '11',
      year: '2027',
      category: 'Wellness',
      title: 'Mobility, Breathwork & Recovery Summit',
      location: 'High Park / Toronto Community Hub',
      time: '10:00 AM – 1:00 PM EST',
      spotsLabel: 'Limited Capacity',
      description:
        'A guided morning session focused on joint longevity, runner strength drills, breathwork recovery, and practical nutrition habits.',
      divisions: ['General Member Pass', 'Volunteer / Support Crew'],
    },
    {
      id: 'charity-5k-run',
      month: 'JUN',
      day: '06',
      year: '2027',
      category: 'Runs',
      title: 'HEZZI Community Charity 5K Fun Run',
      location: 'Martin Goodman Trail, Toronto',
      time: '8:00 AM EST',
      spotsLabel: 'All Levels Welcome',
      description:
        'Walk, jog, or race along the lakefront to fund accessible youth sports equipment and community fitness sessions across the GTA.',
      divisions: ['5K Run', '5K Community Walk', 'Cheer & Volunteer Crew'],
    },
    {
      id: 'endurance-prep-hike',
      month: 'AUG',
      day: '22',
      year: '2027',
      category: 'Hikes',
      title: 'Escarpment Elevation Prep Hike',
      location: 'Bruce Trail / Niagara Escarpment',
      time: '7:30 AM EST',
      spotsLabel: 'Early RSVP Open',
      description:
        'Inspired by our 2026 Acatenango trip — a full-day pack hike building trail endurance, pacing discipline, and outdoor readiness.',
      divisions: ['Standard Ridge Loop (12 km)', 'Extended Pack Loop (18 km)'],
    },
    {
      id: 'fall-marathon-block',
      month: 'OCT',
      day: '17',
      year: '2027',
      category: 'Runs',
      title: '2027 Toronto TCS Waterfront Marathon Crew',
      location: 'Lake Shore Blvd, Toronto ON',
      time: '8:45 AM EST',
      spotsLabel: 'Interest & Pacer List',
      description:
        'Join the official HEZZI cheer squad, summer marathon build group, or share your bib entry to coordinate race-day meetups.',
      divisions: ['Full Marathon Runner', 'Half Marathon Runner', '5K Runner', 'Sideline Cheer Squad'],
    },
  ],

  archives: [
    {
      id: 'summer-23-champions',
      title: "Summer '23 Champions",
      year: '2023',
      category: 'Champions & Seasons',
      image: 'assets/tournament_archive.jpg',
      alt: 'Players competing under warm gym lighting during a community basketball tournament',
      summary: 'Finals showcase celebrating the squads and volunteers who defined our Summer 2023 championship run.',
      details:
        'A defining moment in early HEZZI tournament history — packed bleachers, intense playoff matchups, and strong community energy from opening tip to the championship trophy presentation.',
      highlights: [
        'Full playoff bracket recap & finals highlight reel slot',
        'Championship roster credits & MVP spotlights',
        'Ready to link your Google Drive / cloud album for member viewing',
      ],
    },
    {
      id: 'fall-24-champions',
      title: "Fall '24 Champions",
      year: '2024',
      category: 'Champions & Seasons',
      image: 'assets/tournament_archive.jpg',
      alt: 'Indoor hardwood basketball game action representing Fall 24 championship archive',
      summary: 'Expanded divisions, sharper competition, and unforgettable late-game finishes from the Fall 2024 season.',
      details:
        'With returning core teams and fresh community faces, Fall 2024 elevated our tournament format with structured officiating, cleaner scheduling, and media coverage throughout the bracket.',
      highlights: [
        'Championship & runner-up team gallery slot',
        'Community referee & scorekeeper appreciation notes',
        'Ready for final standings table and game film links',
      ],
    },
    {
      id: 'season-1-3-archive',
      title: 'Seasons 1 – 3 Foundations',
      year: '2022–2024',
      category: 'Champions & Seasons',
      image: 'assets/toronto_marathon.jpg',
      alt: 'Athletic community moving together representing early HEZZI seasons',
      summary: 'The inaugural seasons that grew HEZZI from casual run & hoops sessions into an organized non-profit movement.',
      details:
        'Preserving the roots of HEZZI Club — Season 1 launch nights, Season 2 momentum, and Season 3 expansion events that set the blueprint for every tournament and wellness event today.',
      highlights: [
        'Season 1, Season 2, and Season 3 photo folders',
        'Original roster stories and milestone community moments',
        'Historical archive ready for uploaded media assets',
      ],
    },
    {
      id: 'charity-fundraisers',
      title: 'Charity Fundraisers & 5Ks',
      year: '2023–2026',
      category: 'Charity Events',
      image: 'assets/charity_run.jpg',
      alt: 'Diverse runners smiling and crossing a tree-lined charity 5K finish line',
      summary: 'Giving back through sport — community drives, charity runs, and youth-focused fundraising tournaments.',
      details:
        '100% of net proceeds raised through HEZZI charity events are reinvested directly into local athletic initiatives, accessible community programming, and youth sports opportunities.',
      highlights: [
        'Annual charity run & drive recap archive',
        'Community partner acknowledgments and impact totals',
        'Upload slot for event photos and thank-you recaps',
      ],
    },
    {
      id: 'wellness-summits',
      title: 'Wellness & Mobility Summits',
      year: '2024–2026',
      category: 'Wellness Summits',
      image: 'assets/community_summit.jpg',
      alt: 'Community club members stretching outdoors in a green Toronto park at sunrise',
      summary: 'Workshops focused on sustainable movement, recovery, breathwork, nutrition, and lifelong health habits.',
      details:
        'Our summits bridge the gap between competitive intensity and long-term wellbeing — creating welcoming spaces where newcomers and experienced athletes learn side by side.',
      highlights: [
        'Outdoor park mobility sessions and recovery guides',
        'Guest coach recaps and nutrition session notes',
        'Photo & resource deck slot for registered members',
      ],
    },
    {
      id: 'acatenango-archive',
      title: '2026 Guatemala Expedition',
      year: '2026',
      category: 'Wellness Summits',
      image: 'assets/acatenango_hero.jpg',
      imagePosition: 'center 72%',
      alt: 'Sunrise view from Acatenango ridge overlooking Volcán de Fuego with hikers along the ridgeline',
      summary: 'Real photos and recap from the March 2026 Acatenango Basecamp & Fuego hike featured on Home.',
      details:
        'Steep inclines, Tiger Balm Extra Strength, only 40 minutes at basecamp before pushing Fuego with the HEZZI crew, night eruptions once the clouds cleared, and a sunrise ridge hike the next morning.',
      highlights: [
        'Featured in the 2026 Wellness Story on the Home tab',
        'Includes Fuego eruption, sunrise, and HEZZI crew photos',
        'Linked to the Strava activity recap',
      ],
    },
  ],

  faqs: [
    {
      q: 'How can I sign in or create a HEZZI Club account?',
      a: 'You can either use "Sign in with Google" or create an account with your email and password on the Sign Up tab. Both methods give you access to event registrations, tournament archives, and the upcoming Wellness Tracking Portal.',
    },
    {
      q: 'When will the Wellness Tracking Portal launch?',
      a: 'The portal is actively in development right now. You can view the build roadmap on the Wellness Portal tab, vote on the wearable integrations you want first (Garmin, Strava, Apple Health, Wyze Scale S), and join the beta waitlist.',
    },
    {
      q: 'How can I submit photos or updates for the 2026 Wellness Story or Archives?',
      a: 'Send a message through the Contact form below with the category set to "Media / Story Submission" and include a link to your photo folder, or reach out to us at info@hezziclub.com.',
    },
    {
      q: 'Is HEZZI Club a non-profit organization?',
      a: 'Yes. HEZZI is a non-profit community movement centered on wellness through sports. Funds raised through events and initiatives go back into local tournaments, wellness workshops, and accessible youth programming.',
    },
  ],
};
