// SPDX-License-Identifier: 0BSD
export const defaults = Object.freeze({ cps: 20, line: 42, min: 0.8, max: 7 });
const stamp = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/;
const timeline = /^(\S+)\s+-->\s+(\S+)(?:\s.*)?$/;

export function timecode(s) {
  const match = s.match(stamp);
  if (!match) return null;
  const [, h, m, sec, ms] = match;
  const n = (((Number(h || 0) * 60) + Number(m)) * 60 + Number(sec)) * 1000 + Number(ms);
  return Number.isSafeInteger(n) ? n : null;
}

export function formatted(ms) {
  return [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
    .map(n => String(n).padStart(2, '0')).join(':') + '.' + String(ms % 1000).padStart(3, '0');
}

export function visible(text) {
  return text.replace(/<\/?(?:[biur]|ruby|rt|c|v|lang)(?:[.\s][^>]*?)?>|<\d{2}(?::\d{2})?:\d{2}\.\d{3}>/gi, '')
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, key) => ({amp:'&',lt:'<',gt:'>',nbsp:' ',lrm:'\u200e',rlm:'\u200f'})[key])
    .replace(/[\u200e\u200f]/g, '');
}

export function parseSubtitles(input) {
  const lines = input.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const vtt = /^WEBVTT(?:[ \t]|$)/.test(lines[0]);
  const cues = [], problems = [];
  let i = vtt ? 1 : 0;
  if (vtt) {
    // Metadata belongs to the WEBVTT header, not to the cue list.
    while (i < lines.length && lines[i].trim() && !lines[i].includes('-->')) i++;
  }
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue; }
    const start = i;
    const block = [];
    while (i < lines.length && lines[i].trim()) block.push(lines[i++]);
    if (vtt && /^(?:NOTE(?:[ \t]|$)|STYLE[ \t]*$|REGION[ \t]*$)/.test(block[0])) continue;
    const timeLine = block.findIndex((line, n) => n <= 1 && line.includes('-->'));
    const timing = timeLine < 0 ? null : block[timeLine].trim().match(timeline);
    const from = timing ? timecode(timing[1]) : null;
    const to = timing ? timecode(timing[2]) : null;
    if (from === null || to === null) {
      problems.push({line: start + 1, code:'invalid-timestamp', message:'Could not read the cue timestamp. Check for a blank line between cues and verify the timecodes.'});
      continue;
    }
    const body = block.slice(timeLine + 1);
    if (body.some(line => timeline.test(line.trim()))) {
      problems.push({line: start + 1, code:'missing-separator', message:'A cue block contains another timestamp. Separate cues with a blank line.'});
      continue;
    }
    cues.push({index:cues.length + 1, id:timeLine ? block[0].trim() : null, line:start + timeLine + 1, start:from, end:to, text:body.join('\n')});
  }
  return {format:vtt ? 'VTT':'SRT', cues, problems};
}

const segment = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity:'grapheme' }) : null;
const size = text => segment ? [...segment.segment(text)].length : [...text].length;

export function inspect(input, limits = defaults) {
  const parsed = parseSubtitles(input);
  const findings = Object.fromEntries(parsed.cues.map(c => [c.index, []]));
  const add = (cue, code, message) => findings[cue.index].push({code,message});
  for (const [i,c] of parsed.cues.entries()) {
    const d = (c.end-c.start) / 1000;
    const display = visible(c.text).split('\n').map(l=>l.trim());
    const total = display.reduce((n,l)=>n+size(l),0);
    const longest = Math.max(...display.map(size));
    if (!total) add(c,'empty','No visible subtitle text.');
    if (d <= 0) add(c,'invalid-duration','End time must be after start time.');
    if (d > 0) {
      if (d < limits.min) add(c,'too-short', `On screen for ${d.toFixed(2)}s (minimum ${limits.min}s).`);
      if (d > limits.max) add(c,'too-long', `On screen for ${d.toFixed(2)}s (maximum ${limits.max}s).`);
      if (total / d > limits.cps) add(c,'fast-reading', `${(total/d).toFixed(1)} characters/s (maximum ${limits.cps}).`);
    }
    if (longest > limits.line) add(c,'long-line', `Longest line has ${longest} characters (maximum ${limits.line}).`);
    if (i && c.start < parsed.cues[i-1].start) add(c,'out-of-order','Starts before the preceding cue.');
  }
  let edge = null;
  for (const c of [...parsed.cues].sort((a,b)=>a.start-b.start || a.index-b.index)) {
    if (c.end <= c.start) continue;
    if (edge && c.start < edge.end) add(c,'overlap',`Overlaps cue ${edge.index} by ${((Math.min(c.end,edge.end)-c.start)/1000).toFixed(2)}s.`);
    if (!edge || c.end > edge.end) edge = c;
  }
  return {...parsed, findings, warningCount:Object.values(findings).reduce((n,f)=>n+f.length,0)};
}

const key = c => visible(c.text).replace(/\s+/gu,' ').trim();
const byStart = (a,b) => a.start-b.start || a.index-b.index;
const lower = (xs, value) => {
  let lo=0, hi=xs.length;
  while(lo<hi) {const mid=(lo+hi)>>1; if(xs[mid].start<value) lo=mid+1; else hi=mid;}
  return lo;
};
export function compare(before, after) {
  const bs = [...before.cues].sort(byStart), as = [...after.cues].sort(byStart);
  const groups = new Map(), used = new Set(), paired = new Map();
  for (const b of bs) {const k=key(b); if(!groups.has(k))groups.set(k,[]); groups.get(k).push(b);}
  const assign = (a,b) => {if(b) {used.add(b.index);paired.set(a.index,b);}};
  for (const a of as) {
    const k=key(a), list=groups.get(k) || [];
    if (!k || !list.length) continue;
    const pos=lower(list,a.start);
    let best=null, dist=Infinity;
    for (let j=Math.max(0,pos-8);j<Math.min(list.length,pos+8);j++) {
      const b=list[j], d=Math.abs(b.start-a.start);
      if(!used.has(b.index) && d<dist && (list.length===1 || d<=3000)) {best=b;dist=d;}
    }
    assign(a,best);
  }
  for(const a of as) {
    if(paired.has(a.index)) continue;
    const pos=lower(bs,a.start);
    let best=null, score=0;
    for(let j=Math.max(0,pos-12);j<Math.min(bs.length,pos+12);j++) {
      const b=bs[j]; if(used.has(b.index)) continue;
      const gap=Math.abs(a.start-b.start);
      const common=Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start));
      const span=Math.max(1,Math.max(a.end,b.end)-Math.min(a.start,b.start));
      const similarity=common/span;
      const rank=similarity>=.5 ? 2+similarity : gap<=250 ? 1-gap/500 : 0;
      if(rank>score) {score=rank;best=b;}
    }
    assign(a,best);
  }
  const changes = [];
  for(const a of after.cues) {
    const b=paired.get(a.index);
    const newIssues=after.findings[a.index].filter(x=>!b || !before.findings[b.index].some(y=>y.code===x.code));
    const fixedIssues=b ? before.findings[b.index].filter(x=>!after.findings[a.index].some(y=>y.code===x.code)) : [];
    const textChanged=!!b && b.text!==a.text;
    const timingChanged=!!b && (b.start!==a.start || b.end!==a.end);
    if(!b || textChanged || timingChanged || newIssues.length || fixedIssues.length) {
      changes.push({kind:b?'modified':'added',before:b??null,after:a,textChanged,timingChanged,newIssues,fixedIssues});
    }
  }
  for(const b of before.cues) if(!used.has(b.index)) changes.push({kind:'removed',before:b,after:null,textChanged:false,timingChanged:false,newIssues:[],fixedIssues:[]});
  changes.sort((a,b)=>(a.after||a.before).start-(b.after||b.before).start);
  return {changes, newIssueCount:changes.reduce((n,c)=>n+c.newIssues.length,0),
    fixedIssueCount:changes.reduce((n,c)=>n+c.fixedIssues.length,0)};
}

export const sampleBaseline = '1\n00:00:00,800 --> 00:00:03,000\nWelcome to the tiny screening room.\n\n2\n00:00:03,200 --> 00:00:05,600\nThe projector has its own personality.\n\n3\n00:00:06,000 --> 00:00:08,600\nGive it a moment.\n';
export const sampleRevision = 'WEBVTT\n\n00:00:00.800 --> 00:00:03.000\nWelcome to the tiny screening room.\n\n00:00:02.800 --> 00:00:03.400\nThe projector has its own personality.\n\n00:00:06.000 --> 00:00:08.600\nIt boots eventually.\n\n00:00:09.100 --> 00:00:10.600\n[projector hums]\n';

