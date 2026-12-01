// Menu screens.
import { profile, settings, saveProfile, levelProgress, resetProgress, DEFAULT_BINDINGS, ACTION_LABELS } from './storage.js';
import * as items from './items.js';
import { esc, el, avatarHTML, toast, fmtPct } from './dom.js';
import * as audio from './audio.js';
import { input, keyLabel } from './input.js';
import { TOURNAMENTS, ROUND_NAMES, activeTournament, currentOpponent, startTournament, clearTournament, isTournamentUnlocked, rankings } from './career.js';
import { LESSONS } from './tutorial.js';
import { net, serverBase, detectServer } from './net.js';
import { VENUES } from './render/court.js';
import { SIGNATURES, CELEBRATIONS, WALKOUTS, EMOTES, PRESET_NICKNAMES, CATCHPHRASES, NICK_A, NICK_B, NICK_C, cleanPersonality } from '/shared/personality.js';
import { playerModel, loadModelFromFile, clearModel } from './render/custom-model.js';
import { tierFor, TIERS } from '/shared/ranked.js';

const DIFF_LABELS = { rookie: 'Rookie', amateur: 'Amateur', pro: 'Pro', legend: 'Legend' };

function seg(name, options, value) {
  return `<div class="seg" data-seg="${esc(name)}">${options.map(([v, label]) => `<button data-v="${esc(v)}" class="${String(v) === String(value) ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`;
}
function bindSegs(root, onChange) {
  root.querySelectorAll('[data-seg]').forEach(s => s.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    s.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    audio.sfxUI('click');
    onChange(s.dataset.seg, b.dataset.v);
  }));
}
function topbar(title, sub = '') {
  return `<div class="topbar"><button class="back" data-back>← Back</button><div><h2 class="title">${esc(title)}</h2>${sub ? `<div class="subtitle">${esc(sub)}</div>` : ''}</div></div>`;
}
function playerCard() {
  const lp = levelProgress();
  return `<div class="player-card" data-go="customize">${avatarHTML(profile.avatar)}
    <div><div class="pc-name">${esc(profile.name)}</div><div class="pc-meta">Level ${lp.level} · Rating ${profile.rating.toFixed(2)}</div>
    <div class="xpbar"><i style="width:${Math.round(lp.xp / lp.need * 100)}%"></i></div></div></div>`;
}

export function errorToast(msg) { toast(msg, 5000); }

// ---------- Main menu ----------
export function mainMenu(app) {
  app.view.showStudio(profile.look, { showcase: true, personality: profile.personality });
  app.show(`<div class="menu-wrap shade">
      <h1 class="logo">Dink!</h1>
      <div class="tagline">Pickleball World Tour</div>
      <nav class="menu-list">
        <button class="menu-btn" data-go="play">Play<small>Quick match, ranked or career</small></button>
        <button class="menu-btn" data-go="multiplayer">Multiplayer<small>Online 1v1 and 2v2, private invites</small></button>
        <button class="menu-btn" data-go="practice">Practice / Tutorial<small>8 interactive lessons and free practice</small></button>
        <button class="menu-btn" data-go="customize">Customize Player<small>Look, gear and paddle</small></button>
        <button class="menu-btn" data-go="settings">Settings<small>Graphics, audio, controls</small></button>
        <button class="menu-btn" data-go="stats">Statistics<small>Your record, rankings, trophies</small></button>
      </nav>
      <div class="menu-foot">Move: WASD / arrows · Shots: J drive, K dink, L lob · Gamepad supported</div>
    </div>${playerCard()}
    <div class="plaque"><div class="pl-title">${esc(items.titleName(profile.personality.title))}</div><div class="pl-name">${esc(profile.name)}</div><div class="pl-nick">“${esc(profile.personality.nickname)}”</div></div>`, {
    init(s) {
      s.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
        audio.sfxUI('confirm');
        const go = b.dataset.go;
        ({ play: playMenu, multiplayer: multiplayerScreen, practice: practiceScreen, customize: customizeScreen, settings: settingsScreen, stats: statsScreen })[go](app);
      }));
      s.querySelector('.menu-btn')?.focus({ preventScroll: true });
    },
  });
}

// ---------- Play ----------
export function playMenu(app) {
  const a = activeTournament();
  app.show(`${topbar('Play')}<div class="content"><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">
      <button class="card hero-card" data-go="quick"><div class="big-icon">⚡</div><h3>Quick Match</h3><p>Singles or doubles against the computer. Pick the difficulty, venue and length.</p></button>
      <button class="card hero-card" data-go="career"><div class="big-icon">🏆</div><h3>Career Mode</h3><p>${a && a.status === 'playing' ? `In progress: ${esc(a.def.name)} — ${esc(ROUND_NAMES[a.round])}` : 'Climb four tournament tiers, earn ranking points, trophies and gear.'}</p></button>
      <button class="card hero-card" data-go="ranked"><div class="big-icon">🏅</div><h3>Ranked</h3><p>Player vs player only, 1v1 or 2v2. Win to climb from Bronze to Champion.</p></button>
      <button class="card hero-card" data-go="online"><div class="big-icon">🌐</div><h3>Online</h3><p>Casual matchmaking or a private match with an invite code.</p></button>
    </div></div>`, {
    init(s) {
      s.querySelector('[data-go=quick]').onclick = () => { audio.sfxUI('confirm'); quickSetup(app); };
      s.querySelector('[data-go=career]').onclick = () => { audio.sfxUI('confirm'); careerScreen(app); };
      s.querySelector('[data-go=online]').onclick = () => { audio.sfxUI('confirm'); multiplayerScreen(app); };
      s.querySelector('[data-go=ranked]').onclick = () => { audio.sfxUI('confirm'); rankedScreen(app); };
    },
  });
}

export function quickSetup(app) {
  const q = settings.lastQuick || { mode: 'singles', difficulty: 'amateur', venue: 'park', gamesToWin: 1 };
  app.show(`${topbar('Quick Match', 'Traditional side-out scoring to 11, win by 2')}<div class="content" style="max-width:760px">
      <div class="label">Format</div>${seg('mode', [['singles', 'Singles'], ['doubles', 'Doubles']], q.mode)}
      <div class="label">Opponent difficulty</div>${seg('difficulty', Object.entries(DIFF_LABELS), q.difficulty)}
      <div class="label">Venue</div>${seg('venue', Object.entries(VENUES).map(([k, v]) => [k, `${v.name} · ${v.time}`]), q.venue)}
      <div class="label">Length</div>${seg('gamesToWin', [[1, 'One game to 11'], [2, 'Best of 3 games']], q.gamesToWin)}
      <p class="muted" style="margin-top:18px;font-size:14px">In doubles you get a computer partner of the same level.</p>
      <div class="row" style="margin-top:24px"><button class="btn" data-start>Start match</button></div></div>`, {
    back: () => playMenu(app),
    init(s) {
      bindSegs(s, (k, v) => { q[k] = k === 'gamesToWin' ? Number(v) : v; });
      s.querySelector('[data-start]').onclick = () => { audio.sfxUI('confirm'); settings.lastQuick = q; app.saveSettings(); app.startQuick(q); };
    },
  });
}

// ---------- Career ----------
export function careerScreen(app) {
  const a = activeTournament();
  const ranks = rankings();
  const myRank = ranks.find(r => r.me);
  const rankTable = `<table class="list"><thead><tr><th>#</th><th>Player</th><th class="num">Points</th></tr></thead><tbody>
    ${ranks.filter(r => r.rank <= 10 || r.me).map(r => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td>${esc(r.name)}</td><td class="num">${r.points.toLocaleString()}</td></tr>`).join('')}</tbody></table>`;
  let main;
  if (a) {
    const opp = currentOpponent();
    const rounds = [0, 1, 2].map(ri => {
      const rd = a.rounds[ri];
      return `<div class="round"><h5>${ROUND_NAMES[ri]}</h5>${rd ? rd.map(m => `<div class="mu">${[0, 1].map(j => `<div class="${m[2] === m[j] ? 'w' : ''} ${m[j] === 'YOU' ? 'me' : ''}"><span>${esc(m[j] === 'YOU' ? profile.name : m[j])}</span><span>${m[2] === m[j] ? '✔' : ''}</span></div>`).join('')}</div>`).join('') : '<div class="muted">—</div>'}</div>`;
    }).join('');
    const status = a.status === 'champion' ? `<h3 class="ok">🏆 Champion!</h3><p class="muted">You won the ${esc(a.def.name)}.</p>`
      : a.status === 'out' ? `<h3 class="err">Eliminated in the ${esc(ROUND_NAMES[a.round])}</h3><p class="muted">Ranking points and XP have been added. Try again any time.</p>`
        : `<h3>Next: ${esc(opp.roundName)}</h3><p class="muted">vs <b>${esc(opp.name)}</b>${opp.partnerName ? ` & ${esc(opp.partnerName)}` : ''}${a.partner ? ` · your partner: <b>${esc(a.partner)}</b>` : ''}${opp.bestOf3 ? ' · best of 3 games' : ''}</p>`;
    main = `<div class="card"><div class="row" style="justify-content:space-between"><div><div class="label" style="margin-top:0">${esc(a.def.tier)} · ${esc(DIFF_LABELS[a.def.difficulty])} · ${esc(a.def.mode)}</div><h3>${esc(a.def.name)}</h3></div>
      <div>${a.status === 'playing' ? '<button class="btn" data-play>Play match</button> <button class="btn ghost small" data-abandon>Abandon</button>' : '<button class="btn" data-clear>Continue</button>'}</div></div>
      <div style="margin-top:12px">${status}</div><div class="bracket">${rounds}</div></div>`;
  } else {
    main = `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))">${TOURNAMENTS.map((t, i) => {
      const unlocked = isTournamentUnlocked(t.id);
      const wins = profile.trophies[t.id] || 0;
      return `<button class="card" data-t="${t.id}" ${unlocked ? '' : 'disabled'}><span class="tag ${unlocked ? (wins ? 'done' : '') : 'lock'}">${unlocked ? (wins ? `🏆 ×${wins}` : t.tier) : 'Locked'}</span>
        <div class="big-icon">${['🌳', '🏙️', '🏟️', '🌍'][i]}</div><h3>${esc(t.name)}</h3><p>${esc(t.desc)}</p>
        <p style="margin-top:8px">${esc(DIFF_LABELS[t.difficulty])} · ${esc(t.mode)} · Winner: ${t.points[3]} pts, ${t.xp} XP</p>
        ${unlocked ? '' : `<p class="err" style="margin-top:6px">Reach the final of the ${esc(TOURNAMENTS[i - 1].name)} to unlock</p>`}</button>`;
    }).join('')}</div>`;
  }
  app.show(`${topbar('Career', `World ranking #${myRank.rank} · ${profile.career.points.toLocaleString()} pts · ${profile.career.titles} titles`)}
    <div class="content"><div class="two-col" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)"><div>${main}</div>
    <div class="card"><h3>World Rankings</h3>${rankTable}</div></div></div>`, {
    back: () => playMenu(app),
    init(s) {
      s.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { audio.sfxUI('confirm'); startTournament(b.dataset.t); careerScreen(app); });
      s.querySelector('[data-play]')?.addEventListener('click', () => { audio.sfxUI('confirm'); app.startCareerMatch(); });
      s.querySelector('[data-clear]')?.addEventListener('click', () => { clearTournament(); careerScreen(app); });
      s.querySelector('[data-abandon]')?.addEventListener('click', () => confirmDialog('Abandon tournament?', 'Your progress in this bracket will be lost (no points awarded).', () => { clearTournament(); careerScreen(app); }));
    },
  });
}

function confirmDialog(title, text, onYes) {
  const ov = el(`<div class="overlay"><div class="dialog"><h2 class="title">${esc(title)}</h2><p class="muted">${esc(text)}</p>
    <div class="row" style="margin-top:20px"><button class="btn danger" data-y>Yes</button><button class="btn ghost" data-n>Cancel</button></div></div></div>`);
  ov.querySelector('[data-y]').onclick = () => { ov.remove(); onYes(); };
  ov.querySelector('[data-n]').onclick = () => ov.remove();
  document.getElementById('ui').appendChild(ov);
}

// ---------- Practice ----------
export function practiceScreen(app) {
  const done = profile.tutorial.completed;
  const fp = settings.lastPractice || { feed: 'Mixed', mode: 'singles', difficulty: 'amateur' };
  app.show(`${topbar('Practice & Tutorial', `${done.length}/${LESSONS.length} lessons complete · first completion of each lesson gives 150 XP`)}
    <div class="content"><div class="grid">${LESSONS.map(l => `<button class="card" data-l="${l.id}"><span class="tag ${done.includes(l.id) ? 'done' : ''}">${done.includes(l.id) ? '✔ Done' : 'Lesson ' + l.n}</span>
      <h3 style="margin-top:22px">${esc(l.title)}</h3><p>${esc(l.desc)}</p></button>`).join('')}</div>
    <div class="label" style="margin-top:30px">Free practice — no score</div>
    <div class="two-col">
      <div class="card"><h3>Ball Machine</h3><p>Endless feeds. Tracks your shots in and best streak.</p>
        <div class="label">Feed</div>${seg('feed', ['Mixed', 'Drives', 'Dinks', 'Volleys', 'Lobs', 'Deep'].map(x => [x, x]), fp.feed)}
        <div class="row" style="margin-top:16px"><button class="btn small" data-machine>Start</button></div></div>
      <div class="card"><h3>Rally vs AI</h3><p>Play points with no scoreboard. Serve alternates every rally.</p>
        <div class="label">Format</div>${seg('mode', [['singles', 'Singles'], ['doubles', 'Doubles']], fp.mode)}
        <div class="label">Difficulty</div>${seg('difficulty', Object.entries(DIFF_LABELS), fp.difficulty)}
        <div class="row" style="margin-top:16px"><button class="btn small" data-rally>Start</button></div></div>
    </div></div>`, {
    init(s) {
      s.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { audio.sfxUI('confirm'); app.startLesson(b.dataset.l); });
      bindSegs(s, (k, v) => { fp[k] = v; settings.lastPractice = fp; app.saveSettings(); });
      s.querySelector('[data-machine]').onclick = () => { audio.sfxUI('confirm'); app.startPractice({ type: 'machine', feed: fp.feed }); };
      s.querySelector('[data-rally]').onclick = () => { audio.sfxUI('confirm'); app.startPractice({ type: 'ai', mode: fp.mode, difficulty: fp.difficulty }); };
    },
  });
}

// ---------- Customize ----------
export function customizeScreen(app) {
  const draft = { ...items.DEFAULT_LOOK, ...profile.look };
  const prof = { name: profile.name, avatar: { ...profile.avatar } };
  const per = cleanPersonality(profile.personality);
  let tab = 'body';
  app.view.showStudio(draft);
  const lockedList = (key, list) => `<div class="opts">${list.map(o => {
    const ok = items.isUnlocked(o.unlock, profile);
    return `<button class="opt ${per[key] === o.id ? 'on' : ''} ${ok ? '' : 'locked'}" data-pk="${key}" data-v="${esc(o.id)}" ${ok ? '' : `data-req="${esc(items.unlockLabel(o.unlock))}"`}>${esc(o.name)}${ok ? '' : `<span class="req">🔒 ${esc(items.unlockLabel(o.unlock))}</span>`}</button>`;
  }).join('')}</div>`;
  const optList = (key, list) => `<div class="opts">${list.map(o => {
    const ok = items.isUnlocked(o.unlock, profile);
    return `<button class="opt ${draft[key] === o.id ? 'on' : ''} ${ok ? '' : 'locked'}" data-k="${key}" data-v="${esc(o.id)}" ${ok ? '' : `data-req="${esc(items.unlockLabel(o.unlock))}"`}>${esc(o.name)}${ok ? '' : `<span class="req">🔒 ${esc(items.unlockLabel(o.unlock))}</span>`}</button>`;
  }).join('')}</div>`;
  const colorList = (key, special = true) => `<div class="swatches">${items.OUTFIT_COLORS.map(c => `<button class="sw ${draft[key] === c ? 'on' : ''}" style="background:${c}" data-k="${key}" data-v="${c}" title="${c}"></button>`).join('')}
    ${special ? items.SPECIAL_COLORS.map(c => { const ok = items.isUnlocked(c.unlock, profile); return `<button class="sw ${draft[key] === c.id ? 'on' : ''} ${ok ? '' : 'locked'}" style="background:${c.color}" data-k="${key}" data-v="${c.id}" title="${esc(c.name)}${ok ? '' : ' — ' + esc(items.unlockLabel(c.unlock))}" ${ok ? '' : `data-req="${esc(c.name + ': ' + items.unlockLabel(c.unlock))}"`}></button>`; }).join('') : ''}</div>`;
  const tabs = {
    body: () => `<div class="label">Character model</div>${optList('model', items.MODELS)}
      <div class="label">Build</div>${optList('frame', items.FRAMES)}
      <div class="label">Skin tone</div><div class="swatches">${items.SKIN_TONES.map((c, i) => `<button class="sw ${draft.skin === i ? 'on' : ''}" style="background:${c}" data-k="skin" data-v="${i}" data-num="1"></button>`).join('')}</div>`,
    hair: () => `<div class="label">Hairstyle</div>${optList('hair', items.HAIRSTYLES)}
      <div class="label">Facial hair</div><div class="opts">${[['none', 'Clean shaven'], ['stubble', 'Stubble'], ['beard', 'Beard']].map(([v, n]) => `<button class="opt ${draft.facialHair === v ? 'on' : ''}" data-k="facialHair" data-v="${v}">${n}</button>`).join('')}</div>
      <div class="label">Hair color</div><div class="swatches">${items.HAIR_COLORS.map(h => { const ok = items.isUnlocked(h.unlock, profile); return `<button class="sw ${draft.hairColor === h.id ? 'on' : ''} ${ok ? '' : 'locked'}" style="background:${h.color}" data-k="hairColor" data-v="${h.id}" ${ok ? '' : `data-req="${esc(items.unlockLabel(h.unlock))}"`}></button>`; }).join('')}</div>`,
    outfit: () => `<div class="label">Shirt</div>${optList('shirt', items.SHIRT_STYLES)}
      <div class="label">Shirt color</div>${colorList('shirtColor')}
      <div class="label">Accent / trim</div>${colorList('accentColor')}
      <div class="label">Bottoms</div>${optList('bottom', items.BOTTOM_STYLES)}
      <div class="label">Bottoms color</div>${colorList('bottomColor')}
      <div class="label">Socks</div><div class="opts">${[['crew', 'Crew'], ['ankle', 'Ankle']].map(([v, n]) => `<button class="opt ${draft.socks === v ? 'on' : ''}" data-k="socks" data-v="${v}">${n}</button>`).join('')}</div>
      <div class="label">Shoes</div>${colorList('shoeColor')}
      <div class="label">Shoe soles</div>${colorList('soleColor')}`,
    gear: () => `<div class="label">Headwear</div>${optList('headwear', items.HEADWEAR)}
      <div class="label">Headwear color</div>${colorList('headwearColor')}
      <div class="label">Eyewear</div>${optList('eyewear', items.EYEWEAR)}
      <div class="label">Watch</div><div class="opts"><button class="opt ${draft.watch ? '' : 'on'}" data-k="watch" data-v="false">Off</button><button class="opt ${draft.watch ? 'on' : ''}" data-k="watch" data-v="true">On</button></div>
      <div class="label">Wristbands</div><div class="opts"><button class="opt ${draft.wristbands ? '' : 'on'}" data-k="wristbands" data-v="false">Off</button><button class="opt ${draft.wristbands ? 'on' : ''}" data-k="wristbands" data-v="true">On</button></div>`,
    paddle: () => `<div class="label">Paddle design</div>${optList('paddlePattern', items.PADDLE_PATTERNS)}
      <div class="label">Main color</div>${colorList('paddleColor')}
      <div class="label">Second color</div>${colorList('paddleColor2')}
      <p class="muted" style="font-size:13px;margin-top:14px">Pro Carbon 3D is the detailed paddle model and keeps its own finish (the colors apply to the other designs). All paddles and gear are cosmetic — every paddle plays exactly the same.</p>`,
    personality: () => {
      const sig = SIGNATURES.find(x => x.id === per.signature);
      return `<div class="label">Nickname</div><div class="row"><input class="text-in" maxlength="28" value="${esc(per.nickname)}" data-nick style="flex:1"><button class="btn ghost small" data-randnick>Random</button></div>
      <div class="preview-row">${PRESET_NICKNAMES.slice(0, 8).map(n => `<button class="opt" data-setnick="${esc(n)}" style="font-size:13px;padding:6px 8px">${esc(n)}</button>`).join('')}</div>
      <div class="label">Title</div><div class="opts">${items.TITLES.map(t => { const ok = t.test(profile); return `<button class="opt ${per.title === t.id ? 'on' : ''} ${ok ? '' : 'locked'}" data-pk="title" data-v="${t.id}" ${ok ? '' : `data-req="${esc(t.how)}"`}>${esc(t.name)}${ok ? '' : `<span class="req">🔒 ${esc(t.how)}</span>`}</button>`; }).join('')}</div>
      <div class="label">Signature shot</div>${lockedList('signature', SIGNATURES)}
      <p class="muted" style="font-size:13px;margin-top:6px">${esc(sig?.desc || '')} Good shots and winning points fill your meter during a match; press ${esc(keyLabel(settings.bindings.signature?.[0]))} to arm it for your next hit.</p>
      <div class="label">Point celebration</div>${lockedList('celebration', CELEBRATIONS)}
      <div class="row" style="margin-top:6px"><button class="btn ghost small" data-prev="celebration">▶ Preview</button></div>
      <div class="label">Walkout (player introduction)</div>${lockedList('walkout', WALKOUTS)}
      <div class="row" style="margin-top:6px"><button class="btn ghost small" data-prev="walkout">▶ Preview</button></div>
      <div class="label">Emotes (keys 1–4 between points)</div>
      ${[0, 1, 2, 3].map(i => `<div class="row" style="margin:4px 0"><span style="width:22px">${i + 1}</span><select class="text-in" data-emote="${i}" style="flex:1">${EMOTES.map(e => `<option value="${e.id}" ${per.emotes[i] === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select><button class="btn ghost small" data-prev-emote="${i}">▶</button></div>`).join('')}
      <div class="label">Catchphrase</div><select class="text-in" data-catch style="width:100%">${CATCHPHRASES.map(c => `<option ${per.catchphrase === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
    },
    model: () => {
      const m = playerModel();
      return `<div class="label">Use your own 3D model</div>
      <p class="muted" style="font-size:14px;line-height:1.5">Import a <b>.glb</b> file (for Tripo: open your model → Download → GLB; pick the rigged/animated version if offered). Your model replaces the built-in body in matches and on the menu. If the file includes idle/walk/run animations they play automatically; otherwise the model moves as a whole while the paddle swings.</p>
      <input type="file" accept=".glb,.gltf,model/gltf-binary" data-file style="margin:10px 0;color:var(--muted)">
      <div data-model-status class="muted" style="font-size:14px">${m ? `Loaded: ${m.info.meshes} mesh(es), ${m.info.tris.toLocaleString()} triangles${m.info.clips.length ? `, animations: ${esc(m.info.clips.join(', '))}` : ', no animations'}${m.saved ? ' · saved on this device' : ' · <span class="err">this browser blocks storage here, so it lasts until you reload</span>'}` : 'No model imported yet.'}</div>
      ${m ? `<div class="label">Use it</div><div class="opts"><button class="opt ${draft.useCustomModel ? 'on' : ''}" data-k="useCustomModel" data-v="true">My 3D model</button><button class="opt ${draft.useCustomModel ? '' : 'on'}" data-k="useCustomModel" data-v="false">Built-in character</button></div>
      <div class="label">Facing direction fix</div><div class="opts">${[0, 90, 180, 270].map(d => `<button class="opt ${(draft.modelYaw || 0) === d ? 'on' : ''}" data-k="modelYaw" data-v="${d}" data-num="1">${d}°</button>`).join('')}</div>
      <div class="row" style="margin-top:14px"><button class="btn ghost small" data-clear-model>Remove model</button></div>` : ''}
      <p class="muted" style="font-size:12px;margin-top:14px">Your model shows on your screen. In online matches other players see your built-in character, since model files are too large to send mid-match.</p>`;
    },
    profile: () => `<div class="label">Player name</div><input class="text-in" maxlength="16" value="${esc(prof.name)}" data-name style="width:100%">
      <div class="label">Profile picture</div>${seg('avtype', [['portrait', 'Character portrait'], ['icon', 'Icon']], prof.avatar.type)}
      <div class="label">Icon</div><div class="swatches">${items.AVATAR_ICONS.map(i => `<button class="sw ${prof.avatar.icon === i ? 'on' : ''}" style="background:${esc(prof.avatar.color)};font-size:18px" data-icon="${esc(i)}">${esc(i)}</button>`).join('')}</div>
      <div class="label">Icon background</div><div class="swatches">${items.OUTFIT_COLORS.map(c => `<button class="sw ${prof.avatar.color === c ? 'on' : ''}" style="background:${c}" data-avc="${c}"></button>`).join('')}</div>
      <p class="muted" style="font-size:13px;margin-top:14px">The character portrait is snapped from your current look when you save.</p>`,
  };
  const s = app.show(`<div class="cust"><div class="cust-stage"><div class="topbar" style="position:absolute;top:0;left:0"><button class="back" data-back>← Back</button><h2 class="title">Customize</h2></div>
      <div class="drag-hint">Drag to rotate</div>
      <div class="stage-tools"><button class="btn ghost small" data-tool="swing">Swing</button><button class="btn ghost small" data-tool="zoom">Zoom</button><button class="btn ghost small" data-tool="random">Randomize</button></div></div>
    <div class="cust-panel"><div class="tabs" style="padding:12px 16px 0">${['body', 'hair', 'outfit', 'gear', 'paddle', 'personality', 'model', 'profile'].map(t => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="scroll"></div>
      <div class="cust-foot"><span class="muted" style="margin-right:auto;font-size:13px">Level ${profile.level} · unlock more by leveling up and winning tournaments</span><button class="btn ghost small" data-cancel>Cancel</button><button class="btn small" data-save>Save</button></div></div></div>`, {
    back: () => { app.view.mode = 'menu'; mainMenu(app); },
  });
  const scroll = s.querySelector('.scroll');
  const renderTab = () => {
    scroll.innerHTML = tabs[tab]();
    bindSegs(scroll, (k, v) => { if (k === 'avtype') prof.avatar.type = v; });
    const nameIn = scroll.querySelector('[data-name]');
    if (nameIn) nameIn.addEventListener('input', () => { prof.name = nameIn.value; });
    scroll.querySelector('[data-nick]')?.addEventListener('input', e => { per.nickname = e.target.value; });
    scroll.querySelector('[data-catch]')?.addEventListener('change', e => { per.catchphrase = e.target.value; });
    scroll.querySelectorAll('[data-emote]').forEach(sel => sel.addEventListener('change', () => { per.emotes[Number(sel.dataset.emote)] = sel.value; app.view.studioPreview('emote', sel.value); }));
    const fileIn = scroll.querySelector('[data-file]');
    if (fileIn) fileIn.addEventListener('change', async () => {
      const f = fileIn.files[0];
      if (!f) return;
      const st = scroll.querySelector('[data-model-status]');
      st.textContent = 'Loading model…';
      try {
        await loadModelFromFile(f);
        draft.useCustomModel = true;
        app.view.showStudio(draft);
        audio.sfxUI('confirm');
        renderTab();
      } catch (err) { st.innerHTML = `<span class="err">${esc(err.message)}</span>`; audio.sfxUI('error'); }
    });
  };
  renderTab();
  s.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    s.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
    audio.sfxUI('click');
    renderTab();
  });
  scroll.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.req) { toast(`Locked — ${b.dataset.req}`); audio.sfxUI('error'); return; }
    if (b.dataset.pk) { per[b.dataset.pk] = b.dataset.v; audio.sfxUI('click'); if (b.dataset.pk === 'celebration' || b.dataset.pk === 'walkout') app.view.studioPreview(b.dataset.pk, b.dataset.v); renderTab(); return; }
    if (b.dataset.prev) { app.view.studioPreview(b.dataset.prev, per[b.dataset.prev]); return; }
    if (b.dataset.prevEmote) { app.view.studioPreview('emote', per.emotes[Number(b.dataset.prevEmote)]); return; }
    if (b.dataset.setnick) { per.nickname = b.dataset.setnick; renderTab(); return; }
    if (b.dataset.randnick !== undefined) { const pk = a => a[Math.floor(Math.random() * a.length)]; per.nickname = `${pk(NICK_A)} ${pk(NICK_B)} ${pk(NICK_C)}`; renderTab(); return; }
    if (b.dataset.clearModel !== undefined) { clearModel().then(() => { draft.useCustomModel = false; app.view.showStudio(draft); renderTab(); }); return; }
    if (b.dataset.icon) { prof.avatar.icon = b.dataset.icon; prof.avatar.type = 'icon'; renderTab(); audio.sfxUI('click'); return; }
    if (b.dataset.avc) { prof.avatar.color = b.dataset.avc; renderTab(); audio.sfxUI('click'); return; }
    if (!b.dataset.k) return;
    let v = b.dataset.v;
    if (b.dataset.num) v = Number(v);
    if (v === 'true') v = true; if (v === 'false') v = false;
    draft[b.dataset.k] = v;
    audio.sfxUI('click');
    app.view.showStudio(draft);
    renderTab();
  });
  // Rotate by dragging the stage
  const stage = s.querySelector('.cust-stage');
  let dragging = false, lastX = 0;
  stage.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; dragging = true; lastX = e.clientX; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', e => { if (!dragging) return; app.view.studio.rot += (e.clientX - lastX) * 0.012; lastX = e.clientX; });
  stage.addEventListener('pointerup', () => { dragging = false; });
  stage.addEventListener('wheel', e => { app.view.studio.zoom = Math.max(0, Math.min(1, app.view.studio.zoom - e.deltaY * 0.001)); }, { passive: true });
  s.querySelector('.stage-tools').addEventListener('click', e => {
    const t = e.target.closest('[data-tool]')?.dataset.tool;
    if (!t) return;
    audio.sfxUI('click');
    if (t === 'swing') app.view.studioSwing();
    if (t === 'zoom') app.view.studio.zoom = app.view.studio.zoom > 0.5 ? 0 : 1;
    if (t === 'random') {
      const r = items.randomLook();
      Object.assign(draft, r);
      app.view.showStudio(draft);
      renderTab();
    }
  });
  s.querySelector('[data-cancel]').onclick = () => { audio.sfxUI('back'); app.view.mode = 'menu'; mainMenu(app); };
  s.querySelector('[data-save]').onclick = () => {
    profile.look = { ...draft };
    profile.personality = cleanPersonality(per);
    profile.name = (prof.name || '').replace(/[<>]/g, '').trim().slice(0, 16) || profile.name;
    profile.avatar = { ...prof.avatar };
    try { profile.avatar.portrait = app.view.capturePortrait({ ...draft, useCustomModel: false }, 96); } catch (err) { console.warn(err); profile.avatar.type = 'icon'; }
    saveProfile();
    audio.sfxUI('confirm');
    toast('Player saved');
    app.view.mode = 'menu';
    mainMenu(app);
  };
}

// ---------- Settings ----------
export function settingsScreen(app) {
  let tab = 'graphics';
  const row = (name, hint, control) => `<div class="set-row"><div><div class="name">${esc(name)}</div>${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</div>${control}</div>`;
  const toggle = key => `<button class="toggle ${settings[key] ? 'on' : ''}" data-toggle="${key}" aria-label="${key}"></button>`;
  const range = (key, min, max, step) => `<input type="range" min="${min}" max="${max}" step="${step}" value="${settings[key]}" data-range="${key}">`;
  const tabs = {
    graphics: () => row('Graphics quality', 'Shadows, resolution and detail', seg('quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], settings.quality))
      + row('Resolution scale', 'Lower for more speed on slower machines', range('resScale', 0.5, 1, 0.05))
      + row('Camera distance', 'Lower = more zoomed in during matches', range('camDist', 0.75, 1.5, 0.05))
      + row('Field of view', '', range('fov', 38, 70, 1))
      + row('Camera shake', 'On smashes', toggle('shake')),
    audio: () => row('Master volume', '', range('master', 0, 1, 0.05)) + row('Music', 'Menu music', range('music', 0, 1, 0.05))
      + row('Sound effects', 'Paddle, ball, net', range('sfx', 0, 1, 0.05)) + row('Crowd', 'Ambience and cheers', range('crowd', 0, 1, 0.05))
      + row('Referee voice', 'Calls the score before each serve (uses your browser\'s speech)', toggle('announcer')),
    gameplay: () => row('Camera', 'Broadcast follows the play, Close sits behind you, High is overhead', seg('camera', [['broadcast', 'Broadcast'], ['close', 'Close'], ['high', 'High']], settings.camera))
      + row('Ball landing marker', 'A ring where incoming balls will bounce (red = going out)', toggle('landingMarker'))
      + row('Timing ring', 'Shows when to swing for a PERFECT hit', toggle('timingRing'))
      + row('Shot assist', 'Automatically starts a shot when the ball is near — good for beginners', toggle('shotAssist'))
      + row('Control hints', 'Show the key guide at the start of matches', toggle('showHints'))
      + row('Movement sensitivity', 'Top running speed from full input', range('moveSens', 0.6, 1, 0.05))
      + row('Stick sensitivity', 'Gamepad analog response', range('stickSens', 0.6, 1.6, 0.05))
      + row('Mouse aim', 'Point at the far court to aim; a reticle shows the target', toggle('mouseAim'))
      + row('Mouse shots', 'Left click = drive, right click = dink, middle = lob', toggle('mouseShots'))
      + row('Player introductions', 'Walkout intros before each match (skippable)', toggle('intros')),
    controls: () => `<p class="muted" style="font-size:14px">Click a key to rebind it, then press the new key. Each action has two slots.</p>`
      + Object.keys(ACTION_LABELS).map(a => row(ACTION_LABELS[a], '', `<div class="row">${[0, 1].map(i => `<button class="key-btn" data-bind="${a}" data-i="${i}">${esc(keyLabel(settings.bindings[a]?.[i]))}</button>`).join('')}</div>`)).join('')
      + `<p class="muted" style="font-size:14px;margin-top:16px">Gamepad: left stick / d-pad move · A drive · X or B dink · Y lob · bumpers slice · Start pause.</p>
        <button class="btn ghost small" data-reset-keys>Reset to defaults</button>`,
    online: () => `<p class="muted" style="font-size:14px">${serverBase() ? `Connected to the server at <b>${esc(serverBase())}</b>.` : 'Online play needs the DINK! server (see the README). If you opened the game from the server, leave this blank.'}</p>`
      + row('Server URL', 'For example https://your-game.onrender.com — leave blank to use this page\'s server', `<div class="row"><input class="text-in" data-server value="${esc(settings.serverUrl)}" placeholder="https://…" style="width:280px"><button class="btn small" data-test>Test</button></div>`)
      + '<p data-test-out class="muted"></p>',
    data: () => row('Reset progress', 'Clears level, stats, career and trophies. Keeps your name and look.', '<button class="btn danger small" data-wipe>Reset</button>'),
  };
  const s = app.show(`${topbar('Settings')}<div class="content" style="max-width:860px"><div class="tabs">${Object.keys(tabs).map(t => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t}</button>`).join('')}</div><div class="body"></div></div>`);
  const body = s.querySelector('.body');
  const render = () => {
    body.innerHTML = tabs[tab]();
    bindSegs(body, (k, v) => { settings[k] = v; app.saveSettings(); if (k === 'quality') app.view.applyQuality(); });
  };
  render();
  s.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    s.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
    render();
  });
  body.addEventListener('click', e => {
    const t = e.target.closest('[data-toggle]');
    if (t) { settings[t.dataset.toggle] = !settings[t.dataset.toggle]; t.classList.toggle('on'); app.saveSettings(); audio.sfxUI('click'); return; }
    const kb = e.target.closest('[data-bind]');
    if (kb) {
      kb.classList.add('listening'); kb.textContent = 'Press a key…';
      input.captureNext(code => {
        const a = kb.dataset.bind, i = Number(kb.dataset.i);
        const list = [...(settings.bindings[a] || [])];
        if (code === 'Backspace' || code === 'Delete') list.splice(i, 1);
        else {
          // A key can only do one thing: remove it from other actions
          for (const other of Object.keys(settings.bindings)) settings.bindings[other] = settings.bindings[other].filter(c => c !== code);
          list[i] = code;
        }
        settings.bindings[a] = list.filter(Boolean);
        app.saveSettings();
        render();
      });
      return;
    }
    if (e.target.closest('[data-reset-keys]')) { settings.bindings = JSON.parse(JSON.stringify(DEFAULT_BINDINGS)); app.saveSettings(); render(); }
    if (e.target.closest('[data-wipe]')) confirmDialog('Reset all progress?', 'This cannot be undone.', () => { resetProgress(); toast('Progress reset'); });
    if (e.target.closest('[data-test]')) {
      const out = body.querySelector('[data-test-out]');
      settings.serverUrl = body.querySelector('[data-server]').value.trim();
      app.saveSettings();
      const base = serverBase();
      if (!base) { out.textContent = 'No server configured.'; return; }
      out.textContent = 'Testing…';
      fetch(base + '/api/health').then(r => r.json()).then(j => { out.innerHTML = `<span class="ok">Server is up — ${j.players} player(s) online.</span>`; })
        .catch(() => { out.innerHTML = '<span class="err">Could not reach that server. Check the URL, and note that some hosts (like a sandboxed preview) block outside connections.</span>'; });
    }
  });
  body.addEventListener('input', e => {
    const r = e.target.closest('[data-range]');
    if (!r) return;
    settings[r.dataset.range] = Number(r.value);
    app.saveSettings();
    if (r.dataset.range === 'resScale' || r.dataset.range === 'fov') app.view.applyQuality();
  });
  body.addEventListener('change', e => { if (e.target.matches('[data-server]')) { settings.serverUrl = e.target.value.trim(); app.saveSettings(); } });
}

// ---------- Statistics ----------
export function statsScreen(app) {
  const st = profile.stats;
  const lp = levelProgress();
  const shots = [['Drives', st.drives], ['Dinks', st.dinks], ['Volleys', st.volleys], ['Lobs', st.lobs], ['Smashes', st.smashes]];
  const maxShot = Math.max(1, ...shots.map(x => x[1] || 0));
  const ranks = rankings();
  const me = ranks.find(r => r.me);
  const modes = [['Quick match', st.byMode.quick], ['Career', st.byMode.career], ['Online', st.byMode.online], ['Ranked', st.byMode.ranked || { w: 0, l: 0 }]];
  app.show(`${topbar('Statistics', `${profile.name} · Level ${lp.level}`)}<div class="content">
    <div class="kpis">
      <div class="kpi"><b>${lp.level}</b><span>Level · ${lp.xp}/${lp.need} XP</span></div>
      <div class="kpi"><b>${profile.rating.toFixed(2)}</b><span>Skill rating</span></div>
      <div class="kpi"><b>#${me.rank}</b><span>World ranking</span></div>
      <div class="kpi"><b>${st.wins}-${st.losses}</b><span>Win-loss</span></div>
      <div class="kpi"><b>${fmtPct(st.wins, st.matches)}</b><span>Win rate</span></div>
      <div class="kpi"><b>${fmtPct(st.pointsWon, st.pointsWon + st.pointsLost)}</b><span>Points won</span></div>
      <div class="kpi"><b>${st.aces}</b><span>Aces</span></div>
      <div class="kpi"><b>${st.winners}</b><span>Winners</span></div>
      <div class="kpi"><b>${st.errors}</b><span>Errors</span></div>
      <div class="kpi"><b>${st.kitchenFaults}</b><span>Kitchen faults</span></div>
      <div class="kpi"><b>${st.longestRally}</b><span>Longest rally</span></div>
      <div class="kpi"><b>${profile.career.titles}</b><span>Titles</span></div>
    </div>
    <div class="two-col" style="margin-top:16px">
      <div class="card"><h3>Shot mix</h3>${shots.map(([n, v]) => `<div class="bar-row"><span>${n}</span><div class="track"><i style="width:${Math.round((v || 0) / maxShot * 100)}%"></i></div><span class="num" style="text-align:right">${v || 0}</span></div>`).join('')}
        <h3 style="margin-top:18px">Record by mode</h3><table class="list"><tbody>${modes.map(([n, r]) => `<tr><td>${n}</td><td class="num">${r.w}-${r.l}</td><td class="num">${fmtPct(r.w, r.w + r.l)}</td></tr>`).join('')}</tbody></table>
        <h3 style="margin-top:18px">Trophies</h3><p>${Object.keys(items.TROPHY_NAMES).map(k => `${profile.trophies[k] ? '🏆' : '▫️'} ${esc(items.TROPHY_NAMES[k])}${profile.trophies[k] > 1 ? ' ×' + profile.trophies[k] : ''}`).join('<br>')}</p></div>
      <div class="card"><h3>Recent matches</h3>${profile.recent.length ? `<table class="list"><thead><tr><th>Result</th><th>Opponent</th><th>Mode</th><th class="num">Score</th></tr></thead><tbody>
        ${profile.recent.map(r => `<tr><td class="${r.won ? 'ok' : 'err'}">${r.won ? 'W' : 'L'}</td><td>${esc(r.opp)}</td><td>${esc(r.mode)}</td><td class="num">${esc(r.score)}</td></tr>`).join('')}</tbody></table>` : '<p>No matches yet — go play one!</p>'}
        <h3 style="margin-top:18px">World rankings</h3><table class="list"><tbody>${ranks.filter(r => r.rank <= 8 || r.me).map(r => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td>${esc(r.name)}</td><td class="num">${r.points.toLocaleString()}</td></tr>`).join('')}</tbody></table>
        <div data-online></div></div>
    </div></div>`, {
    init(s) {
      const base = serverBase();
      if (!base) return;
      fetch(base + '/api/leaderboard').then(r => r.json()).then(list => {
        const box = s.querySelector('[data-online]');
        if (!box || !Array.isArray(list)) return;
        box.innerHTML = `<h3 style="margin-top:18px">Online leaderboard</h3>${list.length ? `<table class="list"><thead><tr><th>#</th><th>Player</th><th class="num">Rating</th><th class="num">W-L</th></tr></thead><tbody>${list.slice(0, 10).map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="num">${esc(p.rating)}</td><td class="num">${esc(p.wins)}-${esc(p.losses)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No online matches played on this server yet.</p>'}`;
      }).catch(() => {});
    },
  });
}

// ---------- Results ----------
export function resultsScreen(app, r) {
  const ms = r.myStats, os = r.oppStats;
  const rows = [['Points won', 'pointsWon'], ['Perfect hits', 'perfects'], ['Winners', 'winners'], ['Aces', 'aces'], ['Errors', 'errors'], ['Smashes', 'smashes'], ['Volleys', 'volleys'], ['Dinks', 'dinks'], ['Kitchen faults', 'kitchenFaults']];
  const c = r.ctx.career;
  let careerHTML = '';
  if (c) {
    careerHTML = `<div class="card" style="margin-top:14px">${c.champion ? '<h3 class="ok">🏆 Tournament champion!</h3>' : c.eliminated ? `<h3 class="err">Out in the ${esc(c.roundName)}</h3>` : `<h3>Through to the ${esc(ROUND_NAMES[ROUND_NAMES.indexOf(c.roundName) + 1])}</h3>`}
      ${c.points ? `<p>+${c.points} ranking points${c.xp ? ` · +${c.xp} tournament XP` : ''}</p>` : ''}${c.unlockedTournament ? `<p class="ok">Unlocked: ${esc(c.unlockedTournament)}</p>` : ''}</div>`;
  }
  const unlocks = [...(r.unlocks || []), ...(c?.unlocks || [])];
  const lp = levelProgress();
  const s = app.show(`<div class="shade-full" style="position:absolute;inset:0;display:grid;place-items:center;overflow-y:auto;padding:30px 0"><div class="dialog results">
    <div class="res-banner ${r.won ? 'win' : 'lose'}">${r.won ? 'Victory' : 'Defeat'}</div>
    <div class="res-score">${r.games && (r.games[0] + r.games[1]) > 1 ? `Games ${r.games[0]}-${r.games[1]} · ` : ''}${r.score[0]} – ${r.score[1]} <span class="muted" style="font-size:20px">vs ${esc(r.oppName)}</span></div>
    <table class="cmp"><tbody><tr><td style="color:var(--sky)">You</td><td></td><td style="color:var(--coral)">Opp</td></tr>
      ${rows.map(([n, k]) => `<tr><td>${ms[k] || 0}</td><td>${n}</td><td>${os[k] || 0}</td></tr>`).join('')}
      <tr><td colspan="3" style="text-align:center;font-size:15px;font-family:var(--body);font-weight:500;color:var(--muted)">Longest rally: ${r.longestRally} shots</td></tr></tbody></table>
    <div class="xp-gain"><div class="row" style="justify-content:space-between"><b>+${r.xp} XP</b><span class="muted">Level ${lp.level} · ${lp.xp}/${lp.need}</span></div>
      <div class="xpbar" style="width:100%;height:10px"><i style="width:${Math.round(lp.xp / lp.need * 100)}%"></i></div>
      ${r.levels ? `<p class="ok">Level up! You reached level ${lp.level}.</p>` : ''}
      ${r.ranked ? `<p style="font-size:16px"><b style="color:${esc(r.ranked.tier.color)}">${esc(r.ranked.tier.name)}</b> · ranked rating ${esc(r.ranked.rating)} (${r.ranked.delta >= 0 ? '+' : ''}${esc(r.ranked.delta)})${r.ranked.promoted === 'up' ? ' · <span class="ok">Promoted!</span>' : r.ranked.promoted === 'down' ? ' · <span class="err">Demoted</span>' : ''}</p>` : ''}
      <p class="muted" style="font-size:14px">Skill rating ${profile.rating.toFixed(2)} (${r.ratingDelta >= 0 ? '+' : ''}${r.ratingDelta.toFixed(2)})${r.onlineRating ? ` · Online rating ${r.onlineRating} (${r.onlineDelta >= 0 ? '+' : ''}${r.onlineDelta})` : ''}</p>
      ${unlocks.length ? `<div class="label">New unlocks</div><div class="unlock-list">${unlocks.map(u => `<span class="unlock-chip">${esc(u.cat)}: ${esc(u.name)}</span>`).join('')}</div>` : ''}</div>
    ${careerHTML}
    <div class="row" style="justify-content:center;margin-top:18px">
      ${r.ctx.again ? '<button class="btn" data-a="again">Rematch</button>' : ''}
      ${r.ctx.mode === 'career' ? '<button class="btn" data-a="career">Continue</button>' : ''}
      ${r.ctx.mode === 'online' && r.ctx.lobbyBack && mp.room ? '<button class="btn" data-a="lobby">Back to lobby</button>' : ''}
      ${r.ranked ? '<button class="btn" data-a="ranked">Ranked</button>' : ''}
      ${r.ctx.mode === 'online' && !r.ranked ? '<button class="btn ghost" data-a="mp">Multiplayer menu</button>' : ''}
      <button class="btn ghost" data-a="menu">Main menu</button></div></div></div>`, {
    init(s2) {
      if (unlocks.length) audio.sfxUI('unlock');
      s2.addEventListener('click', e => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (!a) return;
        audio.sfxUI('confirm');
        if (a === 'again') r.ctx.again();
        if (a === 'career') app.toMenu('career');
        if (a === 'menu') { if (mp.room) net.send('leave'); mp.room = null; app.toMenu(); }
        if (a === 'mp') { if (mp.room) net.send('leave'); mp.room = null; app.toMenu('multiplayer'); }
        if (a === 'lobby') { app.toMenu('none'); lobbyScreen(app); }
        if (a === 'ranked') { app.toMenu('none'); rankedScreen(app); }
      });
    },
  });
  return s;
}

// ---------- Multiplayer ----------
const mp = { room: null, bound: false, queue: null, chat: [] };

function renderChat() {
  const box = document.querySelector('.chat');
  if (!box) return;
  box.textContent = '';
  for (const m of mp.chat) {
    const d = document.createElement('div');
    const b = document.createElement('b'); b.textContent = m.from + ': ';
    d.append(b, document.createTextNode(m.text));
    box.appendChild(d);
  }
  box.scrollTop = box.scrollHeight;
}

function bindNet(app) {
  if (mp.bound) return;
  mp.bound = true;
  net.on('lobby', m => {
    mp.room = m.room;
    mp.queue = null;
    document.getElementById('queue-ov')?.remove();
    if (!app.session) lobbyScreen(app);
  });
  net.on('queued', m => { mp.queue = m; updateQueueOverlay(app); });
  net.on('left', () => { mp.room = null; mp.chat = []; });
  net.on('error', m => { toast(m.message, 4000); audio.sfxUI('error'); });
  net.on('chat', m => { mp.chat.push({ from: m.from, text: m.text }); mp.chat = mp.chat.slice(-50); renderChat(); });
  net.on('matchStart', m => {
    document.getElementById('queue-ov')?.remove();
    app.startOnline(m, !!(mp.room && mp.room.isPrivate));
  });
  net.on('disconnected', () => {
    mp.room = null;
    if (!app.session) { toast('Disconnected from the server'); if (document.querySelector('[data-mp]')) multiplayerScreen(app); }
  });
}

function updateQueueOverlay(app) {
  let ov = document.getElementById('queue-ov');
  const q = mp.queue;
  if (!q) { ov?.remove(); return; }
  if (!ov) {
    ov = el('<div class="overlay" id="queue-ov"><div class="dialog" style="text-align:center"><div class="spinner" style="margin:0 auto 18px"></div><h2 class="title" style="margin-bottom:6px">Finding a match</h2><p class="muted" data-q></p><button class="btn ghost small" data-cancel style="margin-top:16px">Cancel</button></div></div>');
    ov.querySelector('[data-cancel]').onclick = () => { net.send('cancelQueue'); mp.queue = null; ov.remove(); };
    document.getElementById('ui').appendChild(ov);
  }
  const label = q.mode.startsWith('r') ? `Ranked ${q.mode.slice(1).toUpperCase()}` : `${q.mode.toUpperCase()} public queue`;
  ov.querySelector('[data-q]').textContent = q.ranked
    ? `${label} · ${q.waiting} searching. Looking for players rated ${q.rating - q.range}–${q.rating + q.range}; the range widens the longer you wait.`
    : `${label} · ${q.waiting}/${q.need} players. Share the game link with friends to fill it faster.`;
}

export async function multiplayerScreen(app) {
  bindNet(app);
  if (!serverBase()) await detectServer();
  const base = serverBase();
  const s = app.show(`${topbar('Multiplayer', 'Online matches are run by the game server, so everyone sees the same rally')}<div class="content" data-mp><div data-body><div class="spinner"></div></div></div>`);
  const body = s.querySelector('[data-body]');
  if (!base) {
    body.innerHTML = `<div class="card" style="max-width:760px"><h3>Online play needs the game server</h3>
      <p>You're running the single-file version, which can't open network connections. To play people online:</p>
      <ol style="color:var(--muted);line-height:1.7;font-size:15px"><li>In the game folder run <code>npm install</code> then <code>npm start</code>.</li>
      <li>Open <b>http://localhost:3000</b> — friends on your Wi-Fi use <b>http://YOUR-IP:3000</b>.</li>
      <li>To play over the internet, deploy the folder (it includes a one-click <code>render.yaml</code>) and share that URL.</li></ol>
      <p style="margin-top:10px">Already have a server running somewhere else? Enter its address:</p>
      <div class="row" style="margin-top:8px"><input class="text-in" data-url placeholder="https://your-server.example.com" style="width:320px"><button class="btn small" data-save>Connect</button></div></div>`;
    body.querySelector('[data-save]').onclick = () => { settings.serverUrl = body.querySelector('[data-url]').value.trim(); app.saveSettings(); multiplayerScreen(app); };
    return;
  }
  net.connect().then(() => {
    if (!document.body.contains(body)) return;
    body.innerHTML = `<div class="two-col" style="grid-template-columns:minmax(0,3fr) minmax(0,2fr)"><div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr))">
        <button class="card hero-card" data-q="1v1"><div class="big-icon">🎯</div><h3>Public 1v1</h3><p>Matchmaking against another player.</p></button>
        <button class="card hero-card" data-q="2v2"><div class="big-icon">🤝</div><h3>Public 2v2</h3><p>Four players, two teams.</p></button>
      </div>
      <div class="card" style="margin-top:16px"><h3>Private match</h3><p>Create a room and send your friends the invite code.</p>
        <div class="row" style="margin-top:12px"><button class="btn small" data-create="1v1">Create 1v1</button><button class="btn small" data-create="2v2">Create 2v2</button></div>
        <div class="label">Join with a code</div><div class="row"><input class="text-in" data-code maxlength="5" placeholder="ABCDE" style="width:150px;text-transform:uppercase;letter-spacing:.2em"><button class="btn ghost small" data-join>Join</button></div></div>
    </div><div class="card"><h3>Online leaderboard</h3><div data-lb class="muted">Loading…</div>
      <p class="muted" style="font-size:13px;margin-top:12px">Server: ${esc(base)} · ping <span data-ping>${net.latency}</span> ms</p></div></div>`;
    body.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { audio.sfxUI('confirm'); net.send('queue', { mode: b.dataset.q }); mp.queue = { mode: b.dataset.q, waiting: 1, need: b.dataset.q === '2v2' ? 4 : 2 }; updateQueueOverlay(app); });
    body.querySelectorAll('[data-create]').forEach(b => b.onclick = () => { audio.sfxUI('confirm'); net.send('create', { mode: b.dataset.create }); });
    const join = () => { const code = body.querySelector('[data-code]').value.trim(); if (code.length < 5) return toast('Invite codes are 5 characters'); net.send('join', { code }); };
    body.querySelector('[data-join]').onclick = join;
    body.querySelector('[data-code]').addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
    fetch(base + '/api/leaderboard').then(r => r.json()).then(list => {
      const lb = body.querySelector('[data-lb]');
      if (!lb) return;
      lb.innerHTML = list.length ? `<table class="list"><thead><tr><th>#</th><th>Player</th><th class="num">Rating</th><th class="num">W-L</th></tr></thead><tbody>${list.slice(0, 12).map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="num">${esc(p.rating)}</td><td class="num">${esc(p.wins)}-${esc(p.losses)}</td></tr>`).join('')}</tbody></table>` : 'No online matches yet — be the first.';
    }).catch(() => {});
  }).catch(() => {
    if (!document.body.contains(body)) return;
    body.innerHTML = `<div class="card" style="max-width:640px"><h3 class="err">Can't reach the server</h3><p>Tried ${esc(base)}. Make sure <code>npm start</code> is running (or your deployed server is awake), then try again.</p>
      <div class="row" style="margin-top:14px"><button class="btn small" data-retry>Retry</button></div></div>`;
    body.querySelector('[data-retry]').onclick = () => multiplayerScreen(app);
  });
}

export function lobbyScreen(app) {
  const room = mp.room;
  if (!room) return multiplayerScreen(app);
  const meId = net.id;
  const isHost = room.host === meId;
  const mine = room.slots.find(sl => sl.player && sl.player.id === meId);
  const humans = room.slots.filter(sl => sl.player).length;
  const allReady = room.slots.every(sl => !sl.player || sl.player.ready || sl.player.id === room.host);
  const slotHTML = (sl, i) => {
    if (sl.player) return `<div class="slot">${avatarHTML(sl.player.avatar, 'sm')}<b>${esc(sl.player.name)}</b>${sl.player.id === room.host ? ' <span class="muted">(host)</span>' : ''}
      <span class="ready ${sl.player.ready || sl.player.id === room.host ? 'ok' : 'muted'}">${sl.player.id === room.host ? 'HOST' : sl.player.ready ? 'READY' : 'NOT READY'}</span></div>`;
    return `<button class="slot empty" data-slot="${i}" style="width:100%;font:inherit;color:var(--muted);background:transparent">${room.isPrivate ? `Open — CPU (${esc(DIFF_LABELS[room.aiDifficulty])}) if empty · click to move here` : 'Waiting…'}</button>`;
  };
  const team = t => room.slots.map((sl, i) => sl.team === t ? slotHTML(sl, i) : '').join('');
  const s = app.show(`${topbar(room.isPrivate ? 'Private Lobby' : 'Match Found', `${room.mode.toUpperCase()} · ${VENUES[room.venue]?.name || ''}`)}<div class="content">
    ${room.isPrivate ? `<div class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><div><div class="label" style="margin-top:0">Invite code</div><div class="code-box">${esc(room.code)}</div></div>
      <div class="stack" style="align-items:flex-end"><button class="btn ghost small" data-copy>Copy code</button><span class="muted" style="font-size:13px">Friends choose Multiplayer → Join with a code</span></div></div></div>` : '<div class="card" style="margin-bottom:16px;text-align:center"><div class="spinner" style="margin:0 auto 10px"></div><h3>Starting in a moment…</h3></div>'}
    <div class="slots"><div><div class="label" style="color:var(--sky)">Team 1</div>${team(0)}</div><div><div class="label" style="color:var(--coral)">Team 2</div>${team(1)}</div></div>
    ${room.isPrivate ? `<div class="two-col" style="margin-top:12px"><div class="card">
        ${isHost ? `<div class="label" style="margin-top:0">CPU difficulty for empty slots</div>${seg('aiDifficulty', Object.entries(DIFF_LABELS), room.aiDifficulty)}
          <div class="label">Venue</div>${seg('venue', Object.entries(VENUES).map(([k, v]) => [k, v.name]), room.venue)}
          <div class="row" style="margin-top:16px"><button class="btn" data-start ${humans >= 2 && allReady ? '' : 'disabled'}>Start match</button></div>
          <p class="muted" style="font-size:13px">${humans < 2 ? 'Waiting for at least one more player to join.' : allReady ? 'Everyone is ready.' : 'Waiting for players to ready up.'}</p>`
        : `<div class="row"><button class="btn" data-ready>${mine?.player.ready ? 'Not ready' : 'Ready'}</button></div><p class="muted" style="font-size:13px;margin-top:10px">The host starts the match when everyone is ready.</p>`}
        <div class="row" style="margin-top:12px"><button class="btn ghost small" data-leave>Leave lobby</button></div></div>
      <div class="card"><h3>Chat</h3><div class="chat"></div><div class="row" style="margin-top:8px"><input class="text-in" data-chat maxlength="140" placeholder="Say something…" style="flex:1"><button class="btn small" data-send>Send</button></div></div></div>` : ''}
    </div>`, {
    back: () => { net.send('leave'); mp.room = null; multiplayerScreen(app); },
    init(s2) {
      setTimeout(renderChat, 0);
      bindSegs(s2, (k, v) => net.send('settings', { [k]: v }));
      s2.querySelector('[data-copy]')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(room.code).then(() => toast('Code copied')).catch(() => toast(`Code: ${room.code}`));
      });
      s2.querySelector('[data-start]')?.addEventListener('click', () => net.send('start'));
      s2.querySelector('[data-ready]')?.addEventListener('click', () => net.send('ready', { ready: !mine?.player.ready }));
      s2.querySelector('[data-leave]')?.addEventListener('click', () => { net.send('leave'); mp.room = null; multiplayerScreen(app); });
      s2.querySelectorAll('[data-slot]').forEach(b => b.addEventListener('click', () => net.send('slot', { slot: Number(b.dataset.slot) })));
      const send = () => { const i = s2.querySelector('[data-chat]'); if (i.value.trim()) net.send('chat', { text: i.value }); i.value = ''; };
      s2.querySelector('[data-send]')?.addEventListener('click', send);
      s2.querySelector('[data-chat]')?.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
    },
  });
  return s;
}

// ---------- Ranked (player vs player only) ----------
function playerKeyValue() { try { return localStorage.getItem('dink.key') || ''; } catch { return ''; } }

export async function rankedScreen(app) {
  bindNet(app);
  const s = app.show(`${topbar('Ranked', 'Player vs player only — no computer opponents or partners')}<div class="content" data-mp><div data-body><div class="spinner"></div></div></div>`, { back: () => playMenu(app) });
  const body = s.querySelector('[data-body]');
  if (!serverBase()) await detectServer();
  const base = serverBase();
  if (!base) {
    body.innerHTML = `<div class="card" style="max-width:760px"><h3>Ranked needs the game server</h3><p>Ranked matches are played against real people through the DINK! server. Run <code>npm start</code> and open <b>http://localhost:3000</b>, or open your deployed server's URL, then come back here.</p></div>`;
    return;
  }
  try { await net.connect(); } catch {
    body.innerHTML = `<div class="card" style="max-width:640px"><h3 class="err">Can't reach the server</h3><p>Tried ${esc(base)}.</p><div class="row" style="margin-top:12px"><button class="btn small" data-retry>Retry</button></div></div>`;
    body.querySelector('[data-retry]').onclick = () => rankedScreen(app);
    return;
  }
  let me = null, lb = [];
  try { me = await (await fetch(`${base}/api/ranked/me?key=${encodeURIComponent(playerKeyValue())}`)).json(); } catch { /* offline */ }
  try { lb = await (await fetch(`${base}/api/ranked/leaderboard`)).json(); } catch { /* offline */ }
  if (!document.body.contains(body)) return;
  const r = me || { rating: 1200, wins: 0, losses: 0, tier: tierFor(1200) };
  const tier = r.tier || tierFor(r.rating);
  const pct = tier.next ? Math.round(((r.rating - tier.min) / (tier.next.at - tier.min)) * 100) : 100;
  body.innerHTML = `<div class="two-col" style="grid-template-columns:minmax(0,3fr) minmax(0,2fr)"><div>
    <div class="card"><div class="row" style="gap:18px">
      <div class="rank-badge" style="--tc:${esc(tier.color)}">${esc(tier.name[0])}</div>
      <div style="flex:1"><div class="label" style="margin:0">Your rank</div><h3 style="color:${esc(tier.color)}">${esc(tier.name)}</h3>
        <p>Rating <b>${esc(r.rating)}</b> · ${esc(r.wins)}W – ${esc(r.losses)}L${r.position ? ` · #${esc(r.position)} of ${esc(r.players)}` : ' · unranked until your first match'}</p>
        <div class="xpbar" style="width:100%;margin-top:8px"><i style="width:${Math.max(0, Math.min(100, pct))}%;background:${esc(tier.color)}"></i></div>
        <p class="muted" style="font-size:13px;margin-top:6px">${tier.next ? `${esc(tier.next.at - r.rating)} rating to ${esc(tier.next.name)}` : 'Top tier reached'}</p></div></div></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(220px,1fr));margin-top:16px">
      <button class="card hero-card" data-rq="r1v1"><div class="big-icon">⚔️</div><h3>Ranked 1v1</h3><p>${esc(me?.searching?.r1v1 ?? 0)} searching now</p></button>
      <button class="card hero-card" data-rq="r2v2"><div class="big-icon">🤝</div><h3>Ranked 2v2</h3><p>${esc(me?.searching?.r2v2 ?? 0)} searching now · teams balanced by rating</p></button>
    </div>
    <p class="muted" style="font-size:13px;margin-top:12px">Matchmaking pairs you with the closest-rated players and widens the range every second you wait. Leaving a ranked match counts as a loss. One game to 11, win by 2, in the Championship Arena.</p>
    <div class="card" style="margin-top:12px"><h3>Tiers</h3><p>${TIERS.map(t => `<span style="color:${t.color};font-weight:700">${t.name}</span> ${t.min || ''}`).join(' · ')}</p></div>
  </div><div class="card"><h3>Ranked leaderboard</h3>${lb.length ? `<table class="list"><thead><tr><th>#</th><th>Player</th><th>Tier</th><th class="num">Rating</th><th class="num">W-L</th></tr></thead><tbody>${lb.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${esc(p.tier)}</td><td class="num">${esc(p.rating)}</td><td class="num">${esc(p.wins)}-${esc(p.losses)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No ranked matches yet on this server.</p>'}</div></div>`;
  body.querySelectorAll('[data-rq]').forEach(b => b.onclick = () => {
    audio.sfxUI('confirm');
    net.send('queue', { mode: b.dataset.rq });
    mp.queue = { mode: b.dataset.rq, waiting: 1, need: b.dataset.rq === 'r2v2' ? 4 : 2, ranked: true, rating: r.rating, range: 100 };
    updateQueueOverlay(app);
  });
}
