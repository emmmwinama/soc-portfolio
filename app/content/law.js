// The law a SOC analyst in Malawi works under: the main rules, who to report to, and what each part means for your practice.
// Written from the text of each document, not from summaries. Plain-language study notes, not legal advice.
// rules: { name, status, url, points: [[section, what it says and what it means for you]] }; reports: [[when, who, how, url]]
window.LC = window.LC || {};
LC.LAW = {
  id: 'law-mw', name: 'Law in Malawi', quiz: 'mwlaw', checked: '31 December 2026',
  note: 'Study notes, not legal advice. Laws change, so read the current text and ask a lawyer before you rely on any of this.',
  rules: [
    { name: 'Electronic Transactions and Cyber Security Act, 2016', status: 'Act No. 33 of 2016, in force since 1 June 2017', url: 'https://malawilii.org/akn/mw/act/2016/33/eng@2017-12-31', points: [
      ['Section 84(3)', 'Accessing or intercepting data without permission, or going beyond the permission you have, is a crime: a fine and five years in prison. This is why a written scope matters. One system outside it is enough.'],
      ['Section 84(5)', 'Making, sharing or having tools or passwords meant for breaking security, with intent to use them unlawfully, is a crime. Keep hacking tools in your lab, and keep notes that show what they are for.'],
      ['Section 84(7) and section 90', 'Denial of service is a crime, even when it is partial. Never load-test or flood a system that isn\'t yours.'],
      ['Section 84(8) and (9)', 'Passing data or access codes to someone not entitled to them is a crime. So is knowingly receiving data you aren\'t authorised to have. Don\'t download leaked databases to "check" them.'],
      ['Section 84(10)', 'If the data concerns national security or an essential service, the sentence is 10 to 15 years.'],
      ['Section 89', 'Hacking a computer system, or knowingly spreading a virus, brings a fine and seven years in prison.'],
      ['Sections 91 and 92', 'Section 91 covers unsolicited messages sent for illegal trade or activity. Section 92 covers internet fraud: ten years in prison.'],
      ['Section 93', 'Attempting an offence is also a crime. Helping someone else commit one carries the full penalty.'],
      ['Section 6', 'Sets up Malawi CERT, the national incident response team, inside the regulator MACRA.'],
      ['Sections 52 and 67', 'Businesses that provide encryption products or services must register. This is about suppliers. Check it before you sell a security product.'] ] },
    { name: 'Data Protection Act, 2024', status: 'Act No. 3 of 2024. MACRA is the Data Protection Authority (section 4)', url: 'https://www.dpa.mw/downloads/', points: [
      ['Section 36', 'The organisation must tell the Authority within 72 hours of becoming aware of a personal data breach. If some facts are missing, it reports now and adds them later. It must also keep a record of every breach.'],
      ['Section 36(5)', 'A company processing data for someone else, such as an outsourced SOC, must tell its client within 72 hours.'],
      ['Section 37', 'If the breach is a high risk to people, they must be told too, also within 72 hours.'],
      ['Section 35', 'Personal data must be protected with suitable security. Encryption is one of the measures named.'],
      ['Section 38', 'Personal data can leave Malawi only with adequate protection or under a listed exception. Think of this before sending logs to a foreign cloud SIEM or uploading a file to a public sandbox.'],
      ['Registration', 'Organisations that handle the data of more than 10,000 people in Malawi count as "of significant importance" and must register with the Authority.'] ] },
    { name: 'Reserve Bank guidelines on information and cybersecurity risk, for banks', status: 'Issued by the Registrar of Financial Institutions, October 2019', url: 'https://www.rbm.mw/Supervision/GetContentFile/?ContentID=35422', points: [
      ['1.2.12', 'A bank must report every information and cyber incident to the Registrar immediately, as it happens.'],
      ['5.3', 'Incidents need severity levels, an escalation path, tested plans and an emergency response team.'],
      ['7.3', 'Banks must scan for vulnerabilities regularly and run a penetration test at least once a year.'],
      ['7.5', 'Banks must monitor for attacks, review security logs regularly and protect those logs. This is SOC work, required by the regulator.'] ] }
  ],
  reports: [
    ['You see or suffer a cyber incident', 'Malawi CERT', 'reporting@mwcert.mw, or call 261 toll-free', 'https://www.mwcert.mw/report-incident/'],
    ['Personal data was lost, stolen or exposed', 'Data Protection Authority, within 72 hours', 'info@dpa.mw', 'https://www.dpa.mw/'],
    ['You work for a bank', 'Registrar of Financial Institutions, immediately', 'Through your bank\'s own reporting line', 'https://www.rbm.mw/'],
    ['Someone committed a crime under the 2016 Act', 'MACRA (section 96) or the police', 'Keep the evidence as it is and write down who handled it', 'https://macra.mw/']
  ],
  first: 'As an analyst you don\'t report to a regulator yourself. Tell your team lead or legal contact fast, with the time you first knew, because the 72 hours run from when the organisation became aware.',
  coming: [
    'In October 2026 the government said it hopes to bring a cybercrime bill to Parliament in the February to April 2027 session, and to review the 2016 Act.',
    'A draft Cybersecurity Bill from 2024 would make organisations report incidents within 24 hours. It is a draft. The 24-hour rule is not in the 2016 Act, although some websites say it is.'
  ]
};
