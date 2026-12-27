import { securityHeading, site } from './site';

/**
 * The longer wording for the PDF resume. Contact details, skills, projects,
 * certificates and awards come from content/site.ts. After a change, run
 * `npm run resume` to write public/Sudarsan-P-Resume.pdf again.
 */
export const resume = {
  summary:
    'Cloud, Linux and DevOps engineer with over three years of experience, working in security and DevSecOps at HabileSec India Private Limited since December 2025. I have delivered more than 40 projects across cloud and on-premises environments, and I work with AWS (EC2, S3, IAM, RDS, ECR, ECS), Terraform, Docker and CI/CD pipelines. My work now also covers security operations (SOC), vulnerability assessment and penetration testing (VAPT), Microsoft 365 administration, cloud and DevOps, and the security of Linux and Windows Server systems. AWS Certified Cloud Practitioner with a score of 1000 out of 1000.',
  jobs: [
    {
      title: `${securityHeading()}${site.shield.job.title ? ',' : ' at'} ${site.shield.job.company}`,
      when: site.shield.job.period,
      points: site.shield.job.points,
      short: true,
    },
    {
      title: 'Cloud and DevOps Instructor, Tripillar Solutions',
      when: site.route.stations[3].period,
      points: [
        'Deliver hands-on training in cloud and DevOps to students and IT professionals, focused on real-world applications.',
        'Manage lab environments and guide learners through end-to-end deployment, troubleshooting and best practices.',
        'Mentor participants on industry standards and project-based learning to build practical, job-ready skills.',
      ],
    },
    {
      title: 'DevOps, Cloud and Linux Engineer, freelance',
      when: '2021 to 2025',
      points: [
        'Designed, implemented and maintained CI/CD pipelines with Jenkins, GitHub Actions and AWS CodePipeline to automate builds, tests and deployments.',
        'Provisioned and managed AWS infrastructure with Terraform for scalable, consistent deployments.',
        'Containerised applications with Docker and deployed them on AWS ECS; configured and secured the ECR repositories behind them.',
        'Managed and optimised Linux servers for performance, security and high availability.',
        'Configured and maintained Nginx as a reverse proxy for high-performance web services.',
        'Deployed more than 40 projects across cloud and hybrid environments, optimising performance and cost.',
        'Worked with clients to assess infrastructure requirements, define deployment strategies and apply best practices in DevOps, cloud security and networking.',
        'Set up monitoring and logging for proactive performance and reliability improvements.',
        'Developed self-hosted IoT solutions with Home Assistant, including smart home automation.',
      ],
    },
    {
      title: 'Cybersecurity Intern, Ediglobe',
      when: '2024',
      points: ['Conducted security assessments and ran phishing awareness campaigns.', 'Applied cybersecurity best practices to strengthen system defences.'],
    },
    {
      title: 'AWS Cloud Virtual Intern, EduSkills',
      when: 'March to May 2023',
      points: ['Gained hands-on experience with EC2, S3, IAM, ECR and ECS, and applied cloud security best practices.', 'Contributed to real-world AWS projects involving cloud deployments and infrastructure management.'],
    },
  ] as { title: string; when: string; points: string[]; short?: boolean }[],
};
