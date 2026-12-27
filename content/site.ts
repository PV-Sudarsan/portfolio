/**
 * Every fact, sentence and link on the site lives in this file.
 * An empty text is left out on the page.
 */

export interface Project {
  slug: string;
  /** Full name, as on the resume. */
  name: string;
  /** Shorter name painted on the side of its container. */
  paint: string;
  /** One line, from the resume. */
  line: string;
  /** What kind of thing it is, in a word or two. */
  field: string;
  /** Which drawing goes on its cover. */
  cover: 'storage' | 'store' | 'stream' | 'ai' | 'phone' | 'chat' | 'phish' | 'parking' | 'switch' | 'tools' | 'school';
  /** Address of the live project, if it can be shown. Hidden while empty. */
  link: string;
}

export interface Role {
  period: string;
  title: string;
  company: string;
  points: string[];
}

/** The security work since December 2025. */
const security = {
  period: 'December 2025 to now',
  /** The job title. Hidden while empty. */
  title: '',
  company: 'HabileSec India Private Limited',
  /** Used as the heading for this job until the title is filled in. */
  untitled: 'Security, cloud and DevOps',
  points: [
    'Security operations centre (SOC)',
    'Vulnerability assessment and penetration testing (VAPT)',
    'Microsoft 365 administration',
    'Cloud and DevOps',
    'Linux security',
    'Windows Server security',
  ],
};

export const site = {
  name: 'Sudarsan P',
  first: 'Sudarsan',
  role: 'DevOps and DevSecOps engineer',
  // the address printed on the resume; used for link previews and search engines
  url: 'https://pvs-apps.in',
  tagline: ['I built the city.', 'Now I guard it.'],
  description:
    'Linux, AWS, containers and pipelines since 2021. SOC, VAPT, Microsoft 365 and server security since December 2025.',

  contact: {
    email: 'sudarsanjuhi@gmail.com',
    linkedin: 'https://www.linkedin.com/in/sudarsanpalaniappan',
    /** Hidden while empty. */
    phone: '',
    resume: '/Sudarsan-P-Resume.pdf',
  },

  portrait: {
    src: '/portrait.webp',
    rim: '/portrait-rim.webp',
    w: 1089,
    h: 1311,
    alt: 'Sudarsan, smiling, in glasses and a black shirt with arms folded',
  },

  about: {
    heading: 'I keep systems running, and keep strangers out of them.',
    body: [
      'I work across Linux administration, cloud architecture, networking and DevOps automation. I have delivered more than 40 projects in cloud and on-premises environments.',
      'Since December 2025 I have been at HabileSec India Private Limited, on the security side as well: SOC, VAPT, Microsoft 365 administration, cloud, DevOps, and securing Linux and Windows Server.',
    ],
  },

  build: {
    heading: 'Building since 2021',
    intro: 'Freelance DevOps, cloud and Linux engineer, 2021 to 2025. I worked with clients on requirements, deployment strategy and best practices.',
    points: [
      { name: 'Pipelines', text: 'CI/CD with Jenkins, GitHub Actions and AWS CodePipeline, automating builds, tests and deployments.' },
      { name: 'Infrastructure as code', text: 'AWS provisioned and managed with Terraform, so every environment comes up the same way.' },
      { name: 'Containers', text: 'Applications packaged with Docker, stored in secured ECR repositories and run on AWS ECS.' },
      { name: 'Servers', text: 'Linux tuned for performance, security and high availability, with Nginx as the reverse proxy.' },
      { name: 'Watching it run', text: 'Monitoring and logging set up to catch problems early.' },
    ],
    /** Painted on the signs over the city streets. */
    signs: ['Linux', 'Docker', 'Terraform', 'Jenkins', 'AWS', 'Nginx', 'GitHub Actions'],
  },

  route: {
    heading: 'Studying, interning, teaching',
    stations: [
      {
        year: '2020',
        period: 'June 2020 to June 2023',
        title: 'Diploma in Computer Engineering',
        place: 'Sakthi Polytechnic College, Erode',
        text: 'Finished with 94%.',
      },
      {
        year: '2023',
        period: 'March to May 2023',
        title: 'AWS Cloud Virtual Intern',
        place: 'EduSkills, AWS and AICTE',
        text: 'Hands-on work with EC2, S3, IAM, ECR and ECS in real AWS projects, following cloud security best practices.',
      },
      {
        year: '2024',
        period: '2024',
        title: 'Cybersecurity Intern',
        place: 'Ediglobe',
        text: 'Security assessments and phishing awareness campaigns.',
      },
      {
        year: '2025',
        period: 'From October 2025',
        title: 'Cloud and DevOps Instructor',
        place: 'Tripillar Solutions',
        text: 'Hands-on training, lab environments and project mentoring for students and IT professionals.',
      },
    ],
  },

  blackout: {
    heading: 'Everything that gets built gets attacked.',
    body: 'A pipeline ships mistakes as fast as it ships features. Sooner or later, somebody tries the doors.',
    /** On the button for visitors who want to raise the shield themselves. Scrolling on does it too. */
    raise: 'Hold to raise the shield',
  },

  shield: {
    heading: 'So DevOps became DevSecOps.',
    body: 'In December 2025 I took on security as well. This is what the work covers now.',
    job: security,
  },

  guard: {
    soc: {
      heading: 'Watch everything',
      name: 'Security operations centre',
      short: 'SOC',
      body: 'Reading logs and alerts, working out which ones matter, and acting on those first.',
      demo: 'The screens show made-up sample data.',
    },
    vapt: {
      heading: 'Break in first',
      name: 'Vulnerability assessment and penetration testing',
      short: 'VAPT',
      body: 'With permission, finding the way in before somebody else does, then showing how to close it.',
      tools: ['Nmap', 'Burp Suite', 'Metasploit'],
    },
    identity: {
      heading: 'Check every badge',
      name: 'Microsoft 365 administration',
      short: 'Microsoft 365',
      body: 'Who can sign in, from where, and what they can reach once they are inside.',
    },
    vaults: {
      heading: 'Lock what is left',
      name: 'Linux, Windows Server and cloud security',
      body: 'Closing whatever does not need to be open, on the servers and in the cloud account around them.',
      doors: ['Linux', 'Windows Server', 'Cloud'],
    },
  },

  toolkit: {
    heading: 'What I work with',
    groups: [
      { name: 'Security', items: ['SOC', 'VAPT', 'Microsoft 365 administration', 'Cloud security', 'Linux security', 'Windows Server security', 'Metasploit', 'Nmap', 'Burp Suite'] },
      { name: 'Cloud and DevOps', items: ['Linux', 'AWS (EC2, S3, IAM, RDS, ECR, ECS)', 'Docker', 'Terraform', 'Jenkins', 'GitHub Actions', 'AWS CodePipeline'] },
      { name: 'Servers and tools', items: ['Nginx', 'Apache', 'Virtualisation (VMware)', 'AWS CLI', 'Networking', 'Visual Studio Code', 'Photoshop'] },
      { name: 'Code', items: ['Bash', 'C#', 'JavaScript', 'HTML', 'MySQL', 'Python (basic)'] },
      { name: 'Frameworks', items: ['Flutter', 'Magento', 'ESPHome'] },
      { name: 'Other skills', items: ['Home automation', 'IoT hardware design', 'Photography', 'Video editing'] },
    ],
  },

  yard: {
    heading: 'What has shipped',
    body: 'Eleven of the more than 40 projects I have delivered. Open one for a closer look.',
  },

  // a project with a `link` gets a button that opens it
  projects: [
    { slug: 'giga-drive', name: 'Giga-Drive & S-Drive', paint: 'Giga-Drive', line: 'Secure file storage and sharing platforms.', field: 'Storage', cover: 'storage', link: '' },
    { slug: 'shopking', name: 'ShopKing E-commerce', paint: 'ShopKing', line: 'Scalable online store with a mobile app.', field: 'E-commerce', cover: 'store', link: '' },
    { slug: 'cineflex', name: 'CineFlex', paint: 'CineFlex', line: 'Movie streaming with personalised recommendations.', field: 'Streaming', cover: 'stream', link: '' },
    { slug: 'private-ai', name: 'Private AI', paint: 'Private AI', line: 'Privacy-focused AI automation.', field: 'AI', cover: 'ai', link: '' },
    { slug: 'customer-care-ivr', name: 'Customer Care IVR', paint: 'Care IVR', line: 'Automated phone support system.', field: 'Telephony', cover: 'phone', link: '' },
    { slug: 'ai-chatbots', name: 'AI Chatbots', paint: 'AI Chatbots', line: 'Customer support bots using NLP and OpenAI.', field: 'AI', cover: 'chat', link: '' },
    { slug: 'phishing-awareness', name: 'Phishing Awareness Campaign', paint: 'Phishing', line: 'Cybersecurity training for employees, run as a simulated campaign.', field: 'Security', cover: 'phish', link: '' },
    { slug: 'smart-car-parking', name: 'Smart Car Parking', paint: 'Smart Park', line: 'IoT parking management using RFID.', field: 'IoT', cover: 'parking', link: '' },
    { slug: 'smart-switch', name: 'Home Assistant Smart Switch', paint: 'Smart Switch', line: 'WiFi smart home device for Home Assistant.', field: 'IoT', cover: 'switch', link: '' },
    { slug: 'toolbox', name: 'Toolbox', paint: 'Toolbox', line: 'Web platform with productivity tools.', field: 'Web', cover: 'tools', link: '' },
    { slug: 'school-management', name: 'School Management System', paint: 'School', line: 'End-to-end school administration with a mobile app.', field: 'Education', cover: 'school', link: '' },
  ] satisfies Project[] as Project[],

  proof: {
    heading: 'A perfect score',
    body: '1000 out of 1000 on the AWS Certified Cloud Practitioner exam (CLF-C02).',
    certificates: [
      { name: 'AWS Certified Cloud Practitioner', by: 'AWS, scored 1000 out of 1000' },
      { name: 'AWS Cloud Virtual Internship', by: 'EduSkills, AWS and AICTE' },
      { name: 'AWS Data Analyst Certification', by: 'EduSkills, AWS and AICTE' },
      { name: 'Cybersecurity Virtual Internship', by: 'Ediglobe, IIT' },
    ],
    awards: ['Best Outstanding Student Award', 'Second place, National Level ISTA Project Expo'],
  },

  finale: {
    heading: 'Let’s talk.',
    body: 'Write to me by email or on LinkedIn.',
  },
};

/** Heading for the December 2025 job: the real title once known, a plain description until then. */
export const securityHeading = () => site.shield.job.title || site.shield.job.untitled;
