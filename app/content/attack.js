// MITRE ATT&CK Enterprise: the 14 tactics and a curated set of commonly seen techniques, for the lab log's
// coverage map. Each technique sits under its primary tactic (many belong to several).
// Lab entries can use any technique or sub-technique ID; sub-techniques count towards their parent here.
// ATT&CK® is a registered trademark of The MITRE Corporation. Full matrix: https://attack.mitre.org/
window.LC = window.LC || {};
LC.ATTACK = {
  tactics: [
    { id: 'TA0043', name: 'Reconnaissance' }, { id: 'TA0042', name: 'Resource Development' },
    { id: 'TA0001', name: 'Initial Access' }, { id: 'TA0002', name: 'Execution' },
    { id: 'TA0003', name: 'Persistence' }, { id: 'TA0004', name: 'Privilege Escalation' },
    { id: 'TA0005', name: 'Defense Evasion' }, { id: 'TA0006', name: 'Credential Access' },
    { id: 'TA0007', name: 'Discovery' }, { id: 'TA0008', name: 'Lateral Movement' },
    { id: 'TA0009', name: 'Collection' }, { id: 'TA0011', name: 'Command and Control' },
    { id: 'TA0010', name: 'Exfiltration' }, { id: 'TA0040', name: 'Impact' }
  ],
  techniques: [
    ['T1595', 'Active Scanning', 'TA0043'], ['T1592', 'Gather Victim Host Information', 'TA0043'],
    ['T1589', 'Gather Victim Identity Information', 'TA0043'], ['T1598', 'Phishing for Information', 'TA0043'],
    ['T1583', 'Acquire Infrastructure', 'TA0042'], ['T1588', 'Obtain Capabilities', 'TA0042'], ['T1608', 'Stage Capabilities', 'TA0042'],
    ['T1566', 'Phishing', 'TA0001'], ['T1190', 'Exploit Public-Facing Application', 'TA0001'], ['T1133', 'External Remote Services', 'TA0001'],
    ['T1078', 'Valid Accounts', 'TA0001'], ['T1189', 'Drive-by Compromise', 'TA0001'], ['T1195', 'Supply Chain Compromise', 'TA0001'],
    ['T1059', 'Command and Scripting Interpreter', 'TA0002'], ['T1204', 'User Execution', 'TA0002'],
    ['T1047', 'Windows Management Instrumentation', 'TA0002'], ['T1053', 'Scheduled Task/Job', 'TA0002'], ['T1569', 'System Services', 'TA0002'],
    ['T1547', 'Boot or Logon Autostart Execution', 'TA0003'], ['T1543', 'Create or Modify System Process', 'TA0003'],
    ['T1136', 'Create Account', 'TA0003'], ['T1098', 'Account Manipulation', 'TA0003'], ['T1505', 'Server Software Component', 'TA0003'],
    ['T1548', 'Abuse Elevation Control Mechanism', 'TA0004'], ['T1068', 'Exploitation for Privilege Escalation', 'TA0004'],
    ['T1055', 'Process Injection', 'TA0004'], ['T1134', 'Access Token Manipulation', 'TA0004'],
    ['T1070', 'Indicator Removal', 'TA0005'], ['T1027', 'Obfuscated Files or Information', 'TA0005'], ['T1218', 'System Binary Proxy Execution', 'TA0005'],
    ['T1562', 'Impair Defenses', 'TA0005'], ['T1036', 'Masquerading', 'TA0005'], ['T1112', 'Modify Registry', 'TA0005'], ['T1553', 'Subvert Trust Controls', 'TA0005'],
    ['T1003', 'OS Credential Dumping', 'TA0006'], ['T1110', 'Brute Force', 'TA0006'], ['T1558', 'Steal or Forge Kerberos Tickets', 'TA0006'],
    ['T1555', 'Credentials from Password Stores', 'TA0006'], ['T1557', 'Adversary-in-the-Middle', 'TA0006'], ['T1552', 'Unsecured Credentials', 'TA0006'],
    ['T1087', 'Account Discovery', 'TA0007'], ['T1082', 'System Information Discovery', 'TA0007'], ['T1046', 'Network Service Discovery', 'TA0007'],
    ['T1018', 'Remote System Discovery', 'TA0007'], ['T1069', 'Permission Groups Discovery', 'TA0007'], ['T1083', 'File and Directory Discovery', 'TA0007'],
    ['T1021', 'Remote Services', 'TA0008'], ['T1570', 'Lateral Tool Transfer', 'TA0008'], ['T1550', 'Use Alternate Authentication Material', 'TA0008'],
    ['T1210', 'Exploitation of Remote Services', 'TA0008'],
    ['T1005', 'Data from Local System', 'TA0009'], ['T1114', 'Email Collection', 'TA0009'], ['T1560', 'Archive Collected Data', 'TA0009'], ['T1113', 'Screen Capture', 'TA0009'],
    ['T1071', 'Application Layer Protocol', 'TA0011'], ['T1105', 'Ingress Tool Transfer', 'TA0011'], ['T1572', 'Protocol Tunneling', 'TA0011'],
    ['T1219', 'Remote Access Software', 'TA0011'], ['T1090', 'Proxy', 'TA0011'], ['T1573', 'Encrypted Channel', 'TA0011'],
    ['T1041', 'Exfiltration Over C2 Channel', 'TA0010'], ['T1567', 'Exfiltration Over Web Service', 'TA0010'],
    ['T1048', 'Exfiltration Over Alternative Protocol', 'TA0010'], ['T1020', 'Automated Exfiltration', 'TA0010'],
    ['T1486', 'Data Encrypted for Impact', 'TA0040'], ['T1490', 'Inhibit System Recovery', 'TA0040'], ['T1489', 'Service Stop', 'TA0040'],
    ['T1485', 'Data Destruction', 'TA0040'], ['T1531', 'Account Access Removal', 'TA0040']
  ].map(([id, name, tactic]) => ({ id, name, tactic }))
};
