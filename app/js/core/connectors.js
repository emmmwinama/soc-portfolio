// Your connected services, used only in the online version and only when you press a button:
//   Indeed           job search and job details (LC.jobs)
//   Google Calendar  schedule a study session (LC.calendar)
// The local app has offline fallbacks: job-search links and a downloadable .ics calendar file.
window.LC = window.LC || {};

LC.connectorError = function (e, server) {
  const code = e && e.code;
  return ({
    server_not_connected: `Connect ${server} in your online account under Settings → Connectors, then try again.`,
    selection_required: `You have more than one ${server} connector. Choose one when asked, then try again.`,
    needs_reauth: `Reconnect ${server} in your online account under Settings → Connectors.`,
    not_in_manifest: `${server} isn't allowed for this page. You can allow it from the page's permissions.`,
    consent_required: `${server} wasn't allowed. Press the button again to be asked again.`,
    blocked_by_policy: `Your organisation's policy blocks ${server} here.`,
    approval_required: `Your organisation requires approval for ${server} calls, which this page can't request.`,
    server_unavailable: `${server} isn't responding right now. Try again in a moment.`,
    rate_limited: 'Too many requests. Wait a moment and try again.',
    tool_error: `${server} reported a problem: ${(e && e.message) || 'unknown error'}`,
    not_granted: 'Connectors aren\'t available in this view.',
    capability_disabled: 'Connectors aren\'t available in this view.'
  })[code] || `${server} request failed${e && e.message ? ': ' + e.message : ''}.`;
};

// ---------- jobs (B1) ----------
LC.jobs = (function () {
  const SERVER = 'Indeed';
  function available() { return !!LC.cloud.mcp; }

  // The connector returns markdown blocks: "**Job Title:** …\n**Job Id:** …\n**Company:** …"
  function parse(payload) {
    const text = typeof payload === 'string' ? payload : payload && typeof payload.result === 'string' ? payload.result : JSON.stringify(payload || '');
    const keyMap = { 'job title': 'title', 'job id': 'id', 'company': 'company', 'location': 'location', 'posted on': 'posted',
      'job type': 'type', 'compensation': 'pay', 'view job url': 'url', 'apply url': 'url', 'url': 'url' };
    return text.split(/(?=\*\*Job Title:\*\*)/).map(block => {
      const job = {};
      block.replace(/\*\*([^*:]+):\*\*\s*([^\n]*)/g, (_, k, v) => {
        const key = keyMap[k.trim().toLowerCase()];
        if (key && !job[key]) job[key] = v.trim();
        return '';
      });
      if (job.pay === 'N/A') job.pay = '';
      if (job.type === 'N/A') job.type = '';
      if (job.url && !/^https:\/\//i.test(job.url)) job.url = '';   // only ever link to https
      return job;
    }).filter(j => j.title);
  }

  async function search(q) {
    const r = await LC.cloud.mcp.callTool(SERVER, 'search_jobs', { search: q.search, location: q.location, country_code: q.country });
    return parse(r.payload !== undefined ? r.payload : r.content && r.content[0] && r.content[0].text);
  }
  async function details(id) {
    const r = await LC.cloud.mcp.callTool(SERVER, 'get_job_details', { job_id: id });
    const p = r.payload !== undefined ? r.payload : r.content && r.content[0] && r.content[0].text;
    return typeof p === 'string' ? p : p && typeof p.result === 'string' ? p.result : JSON.stringify(p);
  }

  // Skills employers list for SOC roles, each tied to the plan tasks that build it.
  const SKILLS = [
    { label: 'SIEM (Splunk, Sentinel, QRadar, Elastic, Wazuh)', re: /\bsiem\b|splunk|sentinel|qradar|elastic|wazuh|logrhythm|arcsight/i, tasks: ['s2-splunk', 's2-bots', 's2-sc200', 's3-wazuh'] },
    { label: 'Query languages (SPL, KQL)', re: /\bspl\b|\bkql\b|kusto|search processing language/i, tasks: ['s2-splunk', 's2-sc200'] },
    { label: 'Incident response', re: /incident (response|handling)|\bir\b|triage/i, tasks: ['s2-nist', 's2-antisyphon', 's2-btlo'] },
    { label: 'Windows logs and Active Directory', re: /windows (event|log)|active directory|\bad\b|event log/i, tasks: ['s1-ad', 's3-dc', 's3-sysmon'] },
    { label: 'Linux', re: /\blinux\b|unix|bash/i, tasks: ['s1-bandit', 's1-tlcl', 's1-linuxjourney'] },
    { label: 'Networking and packet analysis', re: /tcp\/ip|networking|network protocols|wireshark|packet|pcap|firewall/i, tasks: ['s1-messer', 's1-mta', 's1-tcpip'] },
    { label: 'Scripting (Python, PowerShell)', re: /python|powershell|scripting|automation/i, tasks: ['s1-atbs', 's1-ps'] },
    { label: 'MITRE ATT&CK', re: /att&ck|mitre/i, tasks: ['s2-attack'] },
    { label: 'Detection engineering (Sigma, YARA, use cases)', re: /sigma|yara|detection (rules|engineering|content)|use cases/i, tasks: ['s2-sigma', 's3-detect'] },
    { label: 'EDR (Defender, CrowdStrike, SentinelOne)', re: /\bedr\b|defender|crowdstrike|sentinelone|carbon black|xdr/i, tasks: ['s2-sc200'] },
    { label: 'Threat intelligence', re: /threat intel|\bcti\b|ioc|indicators of compromise/i, tasks: ['s4-arcx', 's2-dfir'] },
    { label: 'Digital forensics', re: /forensic|dfir|memory analysis|volatility/i, tasks: ['s4-ez', 's4-vol'] },
    { label: 'Cloud security (AWS, Azure, GCP)', re: /\baws\b|azure|gcp|google cloud|cloud security/i, tasks: ['s4-flaws'] },
    { label: 'Phishing and email security', re: /phishing|email security|e-mail/i, tasks: ['s2-btlo', 's2-cd'] },
    { label: 'Vulnerability management', re: /vulnerability (management|scanning)|nessus|qualys|rapid7|tenable/i, tasks: [] },
    // Certificates: the free ones in the plan, plus anything you said you already hold (Settings → "I already know the basics").
    { label: 'Security certifications', re: /security\+|cysa|btl1|gcih|gsec|cissp|\bcc\b|isc2/i, tasks: ['s0-cc', 's0-secplus', 'p-fortinet', 'p-sbt', 'p-attackiq'],
      proof: () => (LC.catalog.level() === 'basics' && LC.store.settings().credentials ? 'You hold: ' + LC.store.settings().credentials : '') },
  ];

  // Which listed skills you already have evidence for, which are in progress, and which are gaps.
  function fit(description) {
    const progress = LC.store.get('progress');
    return SKILLS.filter(s => s.re.test(description)).map(s => {
      const inPlan = s.tasks.filter(id => LC.catalog.task(id));   // Stage 0 tasks only exist for beginners
      const st = inPlan.map(id => progress[id]);
      const done = st.filter(x => x === 'done').length;
      const proof = typeof s.proof === 'function' ? s.proof() : '';
      const level = proof || done ? 'have' : st.includes('doing') ? 'doing' : 'gap';
      const next = inPlan.map(id => LC.catalog.task(id)).find(t => progress[t.id] !== 'done');
      return { skill: Object.assign({}, s, { proof }), level, done, total: inPlan.length, next };
    });
  }

  function searchLinks(q) {
    const k = encodeURIComponent(q.search), l = encodeURIComponent(q.location);
    return [
      ['Indeed', `https://www.indeed.com/jobs?q=${k}&l=${l}`],
      ['LinkedIn', `https://www.linkedin.com/jobs/search/?keywords=${k}&location=${l}`],
      ['Remote-only boards (We Work Remotely)', `https://weworkremotely.com/remote-jobs/search?term=${k}`]
    ];
  }

  return { available, search, details, fit, searchLinks, parse, SKILLS, SERVER };
})();

// ---------- calendar (B2) ----------
LC.calendar = (function () {
  const SERVER = 'Google Calendar';
  const { el } = LC.ui;
  const DAYS = [['MO', 'Mon'], ['TU', 'Tue'], ['WE', 'Wed'], ['TH', 'Thu'], ['FR', 'Fri'], ['SA', 'Sat'], ['SU', 'Sun']];

  function pad(n) { return String(n).padStart(2, '0'); }
  // 2026-10-04T18:00:00+02:00, in this computer's time zone
  function isoLocal(d) {
    const off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', a = Math.abs(off);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  }
  function icsDate(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function icsText(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }

  function ics(ev) {
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SOC Path//Study plan//EN', 'BEGIN:VEVENT',
      `UID:${LC.ui.uid()}@socpath.local`, `DTSTAMP:${icsDate(new Date())}`,
      `DTSTART:${icsDate(ev.start)}`, `DTEND:${icsDate(ev.end)}`,
      ev.rrule ? ev.rrule : null,
      `SUMMARY:${icsText(ev.title)}`, `DESCRIPTION:${icsText(ev.details)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Study time', 'TRIGGER:-PT10M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  }

  // Opens the scheduling dialog. item: { title, details }
  function schedule(item) {
    const s = LC.store.settings();
    const date = el('input', { type: 'date', id: 'cal-date', value: LC.ui.dayKey(Date.now()) });
    const time = el('input', { type: 'time', id: 'cal-time', value: s.studyTime || '18:00' });
    const mins = el('input', { type: 'number', id: 'cal-mins', min: 15, max: 480, step: 15, value: s.dailyGoal || 45 });
    const title = el('input', { type: 'text', id: 'cal-title', maxlength: 120, value: item.title });
    const repeat = el('input', { type: 'checkbox', id: 'cal-repeat' });
    const dayBoxes = DAYS.map(([code, label]) => {
      const cb = el('input', { type: 'checkbox', id: 'cal-d-' + code, value: code, checked: !['SA', 'SU'].includes(code) });
      return el('label', { class: 'check', style: { marginTop: 0 } }, cb, ' ' + label);
    });
    const days = el('div', { class: 'chips', hidden: true }, dayBoxes);
    repeat.addEventListener('change', () => { days.hidden = !repeat.checked; });
    const status = el('p', { class: 'small', 'aria-live': 'polite' });
    const viaCalendar = !!LC.cloud.mcp;
    const go = el('button', { class: 'btn primary', type: 'button' }, viaCalendar ? 'Add to Google Calendar' : (LC.cloud.hosted ? 'Show event details' : 'Download calendar file'));
    const m = LC.ui.modal('Schedule study time', [
      el('div', { class: 'form-grid' },
        el('label', { for: 'cal-title' }, 'Title'), title,
        el('label', { for: 'cal-date' }, 'Date'), date,
        el('label', { for: 'cal-time' }, 'Start time'), time,
        el('label', { for: 'cal-mins' }, 'Minutes'), mins,
        el('label', { for: 'cal-repeat' }, 'Repeat weekly'), el('div', {}, repeat, days)),
      el('p', { class: 'fine' }, viaCalendar ? 'Creates the event in your primary Google Calendar through your connected account.'
        : 'Saves an .ics file that Google Calendar, Outlook and Apple Calendar can all import.'),
      status,
      el('div', { class: 'row end' }, go)
    ]);
    go.addEventListener('click', async () => {
      const [y, mo, d] = date.value.split('-').map(Number);
      const [hh, mm] = (time.value || '18:00').split(':').map(Number);
      if (!y || !mo || !d) { status.textContent = 'Pick a date.'; return; }
      const start = new Date(y, mo - 1, d, hh, mm);
      const end = new Date(start.getTime() + LC.ui.clamp(Number(mins.value) || 45, 15, 480) * 60000);
      const byday = repeat.checked ? Array.from(days.querySelectorAll('input:checked')).map(c => c.value) : [];
      if (repeat.checked && !byday.length) { status.textContent = 'Pick at least one day, or untick Repeat weekly.'; return; }
      const rrule = byday.length ? `RRULE:FREQ=WEEKLY;BYDAY=${byday.join(',')}` : null;
      const ev = { title: title.value.trim() || item.title, details: item.details || '', start, end, rrule };
      if (viaCalendar) {
        go.disabled = true; status.textContent = 'Adding to your calendar…';
        try {
          const input = { summary: ev.title, description: ev.details, startTime: isoLocal(start), endTime: isoLocal(end) };
          if (rrule) input.recurrenceData = [rrule];
          await LC.cloud.mcp.callTool(SERVER, 'create_event', input);
          m.close();
          LC.ui.toast('Added to Google Calendar');
        } catch (e) {
          // A failed or timed-out write may still have run: check the calendar before pressing again.
          status.textContent = LC.connectorError(e, SERVER) + (e && (e.code === 'server_unavailable' || e.code === 'upstream_error') ? ' Check your calendar before trying again, in case it was added.' : '');
          go.disabled = false;
        }
      } else if (LC.cloud.hosted) {
        const text = `${ev.title}\n${start.toLocaleString()} – ${end.toLocaleTimeString()}${rrule ? '\nRepeats: ' + byday.join(', ') : ''}\n\n${ev.details}`;
        const pre = el('pre', { class: 'logbox' }, text);
        status.replaceChildren(el('span', {}, 'Calendar files can\'t be saved from this page. Copy the details, or connect Google Calendar in your online account under Settings → Connectors.'), pre,
          el('button', { class: 'btn small', type: 'button', onclick: () => LC.ui.copy(text, pre) }, 'Copy'));
      } else {
        LC.ui.download(LC.ui.slug(ev.title) + '.ics', ics(ev), 'text/calendar');
        m.close();
      }
    });
  }

  return { schedule, ics, isoLocal, SERVER };
})();
