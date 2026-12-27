'use strict';
'require view';
'require fxs.tabs';
'require rpc';
'require uci';
'require ui';
'require dom';
'require fs';

var callStatus = rpc.declare({ object: 'fxs', method: 'status' });
var callHistory = rpc.declare({ object: 'fxs', method: 'history', expect: { log: '' } });
var callClear = rpc.declare({ object: 'fxs', method: 'clear_history' });
var callDelete = rpc.declare({ object: 'fxs', method: 'delete_calls', params: [ 'lines' ] });
var callClick = rpc.declare({ object: 'fxs', method: 'click_call', params: [ 'number' ] });
var callRec = rpc.declare({ object: 'fxs', method: 'rec_status' });
var callRecKeep = rpc.declare({ object: 'fxs', method: 'rec_keep', params: [ 'name', 'keep' ] });
var callRecDelete = rpc.declare({ object: 'fxs', method: 'rec_delete', params: [ 'name' ] });
var callSeen = rpc.declare({ object: 'fxs', method: 'history_seen' });
var callAdd = rpc.declare({ object: 'fxs', method: 'add_number', params: [ 'kind', 'name', 'number' ] });

function dayLabel(t) {
	var d = new Date(t * 1000), today = new Date();

	today.setHours(0, 0, 0, 0);
	d.setHours(0, 0, 0, 0);
	if (d.getTime() == today.getTime())
		return _('Today');
	if (today - d == 86400000)
		return _('Yesterday');
	return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() == today.getFullYear() ? undefined : 'numeric' });
}

var PAGE = 50;

var statusText = {
	answered: _('Answered'),
	missed: _('Missed'),
	elsewhere: _('Answered on SIP'),
	blocked: _('Blocked'),
	barred: _('Not allowed'),
	failed: _('Failed'),
	cancelled: _('Not answered'),
	active: _('In progress')
};

function statusOf(c) {
	if (c.via && c.status == 'elsewhere')
		return _('Answered on %s').format(c.via);
	if (c.via && c.sip && c.status == 'answered')
		return _('Called from %s').format(c.via);
	return statusText[c.status] || c.status;
}

var css = '\
@media (min-width: 821px) {\
.fxs-app:has(.toolbar-wrapper) #view .fxs-calls .td:last-child { padding-right: 56px !important; }\
}\
.fxs-stats { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }\
.fxs-stat { flex: 1 1 120px; padding: 12px 16px; border: 1px solid rgba(128,128,128,.35); border-radius: 6px; }\
.fxs-stat .n { font-size: 1.8em; font-weight: bold; line-height: 1.3; }\
.fxs-stat .l { opacity: .75; }\
.fxs-stat .short { display: none; }\
.fxs-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }\
.fxs-bar input, .fxs-bar select { width: auto; min-width: 0; }\
.fxs-bar.fxs-custom:not(.open) { display: none; }\
.fxs-pager { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: flex-end; margin-top: 8px; }\
.fxs-in { color: #2e8b3e; }\
.fxs-out { color: #3a7bd5; }\
.fxs-bad { color: #c0392b; }\
.fxs-rec { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: flex-end; }\
.fxs-rec > span { min-width: 0; max-width: 100%; }\
.fxs-rec > span:empty { display: none; }\
.fxs-rec audio { display: block; max-width: 100%; height: 36px; }\
.fxs-day .td { font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .4px; opacity: .65; padding-top: 14px !important; text-align: left !important; }\
@media (max-width: 820px) {\
.fxs-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-bottom: 12px; }\
.fxs-stat { padding: 6px 0; text-align: center; }\
.fxs-stat .short { display: block; }\
.fxs-stat .long { display: none; }\
.fxs-stat .n { font-size: 1.2em; }\
.fxs-stat .l { font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\
.fxs-bar > .btn { flex: 1 1 auto; min-width: 0; padding: 0 6px !important; }\
.fxs-pager > span { flex: 1 1 auto; }\
.fxs-bar > span { flex: 0 0 44px; }\
.fxs-bar > input[type="date"] { flex: 1 1 calc(100% - 60px); min-width: 0; }\
.fxs-bar > input[type="search"] { flex: 1 1 50%; width: auto; }\
.fxs-bar > select { flex: 1 1 35%; width: auto; }\
.fxs-bar > .cbi-button-action, .fxs-bar > .cbi-button-negative { flex: 1 1 40%; }\
.fxs-calls .td:nth-child(2) { order: -1; flex-basis: 100% !important; font-size: 1.1em; font-weight: 600; padding-bottom: 0 !important; }\
.fxs-calls .td:nth-child(1) { flex-basis: 100% !important; opacity: .7; padding-top: 0 !important; }\
.fxs-calls .td:nth-child(3), .fxs-calls .td:nth-child(5) { flex: 0 1 auto !important; }\
.fxs-calls .td:nth-child(4) { flex: 1 1 auto !important; }\
.fxs-calls .td:nth-child(-n+3)::before, .fxs-calls .td:nth-child(5)::before { display: none !important; }\
.fxs-calls .td:nth-child(4)::before { display: inline !important; padding: 0 4px 0 0 !important; }\
.fxs-calls .td.fxs-nodur { display: none !important; }\
.fxs-calls .td:nth-child(6) { flex: 1 1 100% !important; display: flex !important; flex-wrap: wrap; gap: 6px; padding-top: 4px !important; }\
.fxs-calls .td:nth-child(6) > .btn { flex: 1 1 auto; margin: 0 !important; }\
.fxs-calls .td:nth-child(6) > .fxs-rec { flex-basis: 100%; }\
.fxs-rec { min-width: 0; justify-content: flex-start; border-top: 1px solid rgba(128,128,128,.18); padding-top: 10px; }\
.fxs-rec > span { flex: 1 1 100%; }\
.fxs-rec audio { width: 100%; }\
.fxs-rec .btn { flex: 1 1 auto; margin: 0 !important; }\
}\
@media (max-width: 370px) {\
.fxs-calls .td:nth-child(6) > .btn { flex-basis: 40%; }\
}';

function digits(n) {
	return (n || '').replace(/[^0-9]/g, '').slice(-9);
}

function reasonText(r, repeatMin) {
	var p = (r || '').split(' '), how = p.shift(), why = p.join(' '), name = why.replace(/^(quiet|holiday):/, '');

	if (how == 'rang')
		return why == 'important' ? _('Rang, Important contact') :
			why == 'allowed' ? _('Rang, on the Always ring list') :
			why == 'repeat' ? _('Rang, called again within %d minutes').format(repeatMin) : '';
	if (why == 'never')
		return _('Not rung, contact set to Never ring');
	if (why == 'quick')
		return how == 'busy' ? _('Turned away, quiet was on') : _('Silenced, quiet was on');
	if (!name)
		name = /^holiday:/.test(why) ? _('a holiday') : _('a window');
	if (how == 'busy')
		return _('Turned away by %s').format(name);
	if (how == 'once')
		return _('One ring only, %s').format(name);
	return _('Silenced by %s').format(name);
}

function parse(text, live) {
	var calls = [], open = {}, reason = null, sip = null;

	function close(c, t, status) {
		c.end = t;
		c.status = status || (c.connected ? 'answered' : (c.dir == 'in' ? 'missed' : 'cancelled'));
		delete open[c.number];
		if (sip === c)
			sip = null;
	}

	function closeAll(t) {
		Object.keys(open).forEach(function(k) { close(open[k], t); });
		sip = null;
	}

	function start(t, num, dir) {
		var c = { start: t, number: num, dir: dir, connected: null, end: null, status: null, lines: [] };

		if (open[num])
			close(open[num], null);
		calls.push(c);
		open[num] = c;
		return c;
	}

	(text || '').split('\n').forEach(function(line) {
		var m = line.match(/^(\d+) (\S+) ?(.*)$/), t, ev, num, c, target;

		if (!m)
			return;
		t = +m[1];
		ev = m[2];
		num = m[3].trim();
		c = target = open[num];

		switch (ev) {
		case 'dial':
			closeAll(null);
			target = start(t, num, 'out');
			break;
		case 'incoming':
			closeAll(null);
			target = start(t, num, 'in');
			break;
		case 'waiting':
			target = start(t, num, 'in');
			break;
		case 'sipin':
			closeAll(null);
			sip = target = start(t, num, 'in');
			target.connected = t;
			break;
		case 'sipdial':
		case 'sipout':
			closeAll(null);
			sip = target = start(t, num, 'out');
			if (ev == 'sipout')
				target.connected = t;
			target.sip = true;
			break;
		case 'sipanswer':
			target = sip;
			if (target)
				target.connected = t;
			break;
		case 'via':
			target = calls[calls.length - 1];
			if (target)
				target.via = num;
			break;
		case 'reason':
			reason = { text: num, line: line };
			return;
		case 'blocked':
			target = { start: t, number: num, dir: 'in', connected: null, end: t, status: 'blocked', lines: [] };
			calls.push(target);
			break;
		case 'barred':
			target = { start: t, number: num, dir: 'out', connected: null, end: t, status: 'barred', lines: [] };
			calls.push(target);
			break;
		case 'connected':
		case 'answered':
		case 'switched':
		case 'retrieved':
			if (!c)
				c = target = start(t, num, ev == 'connected' ? 'out' : 'in');
			if (!c.connected)
				c.connected = t;
			break;
		case 'failed':
		case 'missed':
		case 'elsewhere':
			if (c) {
				close(c, t, ev);
				if (ev == 'elsewhere')
					sip = c;
			}
			break;
		case 'hangup':
			target = num ? c : sip || c;
			if (target) {
				if (target === sip && target.dir == 'in') {
					target.connected = target.connected || target.end;
					close(target, t, 'elsewhere');
				} else
					close(target, t);
			}
			break;
		case 'ended':
			if (c)
				close(c, t);
			closeAll(t);
			break;
		case 'recorded':
			target = calls.length ? calls[calls.length - 1] : null;
			if (target)
				target.rec = num;
			break;
		}

		if (target && reason && (ev == 'incoming' || ev == 'waiting')) {
			target.reason = reason.text;
			target.lines.push(reason.line);
		}
		if (ev == 'incoming' || ev == 'waiting')
			reason = null;
		if (target)
			target.lines.push(line);
	});

	Object.keys(open).forEach(function(k) {
		if (live)
			open[k].status = 'active';
		else
			close(open[k], null);
	});

	return calls.reverse();
}

function duration(c) {
	var s, h, m;

	if (!c.connected || !c.end || c.end < c.connected)
		return '-';
	s = c.end - c.connected;
	h = Math.floor(s / 3600);
	m = Math.floor(s / 60) % 60;
	s = s % 60;
	return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function dayStart(v) {
	var p = (v || '').split('-');

	return p.length == 3 ? new Date(+p[0], +p[1] - 1, +p[2]).getTime() / 1000 : null;
}

function isoDay(d) {
	var m = d.getMonth() + 1, day = d.getDate();

	return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}

function isMissed(c) {
	return c.dir == 'in' && c.status == 'missed';
}

return view.extend({
	load: function() {
		return Promise.all([
			callHistory(),
			callStatus().catch(function() { return {}; }),
			uci.load('fxs'),
			L.resolveDefault(callRec(), {})
		]);
	},

	recFiles: function(st) {
		var map = {};

		(st.files || []).forEach(function(f) {
			f.active = !!+st.active && st.last == f.name;
			map[f.name] = f;
		});
		return map;
	},

	recBlob: function(f) {
		return fs.read_direct(f.path, 'blob').then(function(b) {
			if (b.size <= 44 || (f.size && b.size < f.size))
				throw new Error(_('Incomplete recording. Refresh the page and try again.'));
			return b.slice(0, 44).arrayBuffer().then(function(header) {
				var h = new DataView(header), size = b.size - 44;

				if (h.getUint32(0) != 0x52494646 || h.getUint32(8) != 0x57415645 ||
				    h.getUint32(36) != 0x64617461 || h.getUint16(20, true) != 1)
					throw new Error(_('Invalid WAV recording.'));
				h.setUint32(4, size + 36, true);
				h.setUint32(40, size, true);
				return new Blob([ header, b.slice(44) ], { type: 'audio/wav' });
			});
		});
	},

	playRec: function(f, box) {
		return this.recBlob(f).then(function(blob) {
			var a = E('audio', { 'controls': '', 'autoplay': '', 'src': URL.createObjectURL(blob) });

			a.addEventListener('loadedmetadata', function() { URL.revokeObjectURL(a.src); }, { once: true });
			dom.content(box, a);
		}).catch(function(e) {
			dom.content(box, E('em', _('Could not load the recording: %s').format(e.message)));
		});
	},

	saveRec: function(f) {
		return this.recBlob(f).then(function(blob) {
			var a = E('a', { 'href': URL.createObjectURL(blob), 'download': f.name, 'style': 'display:none' });

			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			window.setTimeout(function() { URL.revokeObjectURL(a.href); }, 60000);
		}).catch(function(e) {
			ui.addNotification(null, E('p', e.message), 'warning');
		});
	},

	keepRec: function(f) {
		return callRecKeep(f.name, !f.keep).then(L.bind(function(r) {
			if (r && r.result)
				f.keep = !f.keep;
			this.refresh();
		}, this));
	},

	deleteRec: function(f) {
		ui.showModal(_('Delete recording'), [
			E('p', _('Delete this recording? The call stays in the history.')),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')),
				' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': L.bind(function() {
					return callRecDelete(f.name).then(L.bind(function(r) {
						ui.hideModal();
						if (r && r.result)
							delete this.recMap[f.name];
						else
							ui.addNotification(null, E('p', r && r.error == 'busy' ? _('This call is still being recorded.') : _('Could not delete the recording.')));
						this.refresh();
					}, this));
				}, this) }, _('Delete'))
			])
		]);
	},

	recCell: function(c) {
		var f = c.rec && this.recMap[c.rec], box;

		if (!c.rec)
			return '';
		if (!f)
			return E('div', { 'class': 'fxs-rec' }, E('em', _('Recording not found. It may be on a USB stick that is not plugged in, or it was removed.')));
		if (f.active)
			return E('div', { 'class': 'fxs-rec' }, _('Recording in progress. Refresh after the call ends.'));
		box = E('span');
		return E('div', { 'class': 'fxs-rec' }, [
			box,
			E('button', { 'class': 'btn cbi-button-action', 'click': ui.createHandlerFn(this, 'playRec', f, box) }, _('Play')),
			E('button', { 'class': 'btn', 'click': ui.createHandlerFn(this, 'saveRec', f) }, _('Download')),
			E('button', {
				'class': 'btn',
				'title': _('Kept recordings are never removed to make room'),
				'click': ui.createHandlerFn(this, 'keepRec', f)
			}, f.keep ? _('Kept') : _('Keep')),
			E('button', { 'class': 'btn cbi-button-remove', 'click': L.bind(this.deleteRec, this, f) }, _('Delete recording'))
		]);
	},

	names: function() {
		var map = {};

		[ 'speed', 'block', 'contact' ].forEach(function(type) {
			uci.sections('fxs', type).forEach(function(s) {
				if (s.name && s.number)
					map[digits(s.number)] = s.name;
			});
		});
		return map;
	},

	filtered: function(withType) {
		var from = dayStart(this.from.value),
		    to = dayStart(this.to.value),
		    q = this.search.value.replace(/[^0-9]/g, '').slice(-9),
		    qn = this.search.value.trim().toLowerCase(),
		    type = this.type.value,
		    names = this.nameMap;

		return this.calls.filter(function(c) {
			if (from != null && c.start < from)
				return false;
			if (to != null && c.start >= to + 86400)
				return false;
			if (qn && !(q && c.number.replace(/[^0-9]/g, '').indexOf(q) >= 0) &&
			    !((names[digits(c.number)] || '').toLowerCase().indexOf(qn) >= 0))
				return false;
			if (!withType || type == 'all')
				return true;
			if (type == 'missed')
				return isMissed(c);
			if (type == 'blocked')
				return c.status == 'blocked';
			return c.dir == type && c.status != 'blocked';
		});
	},

	refresh: function() {
		var all = this.filtered(false),
		    rows = this.filtered(true),
		    pages = Math.max(1, Math.ceil(rows.length / PAGE)),
		    names = this.nameMap,
		    count = function(f) { return all.filter(f).length; };

		if (this.page >= pages)
			this.page = pages - 1;

		dom.content(this.stats, [
			[ _('Total calls'), all.length, _('Total') ],
			[ _('Incoming'), count(function(c) { return c.dir == 'in' && c.status != 'blocked'; }), _('In') ],
			[ _('Outgoing'), count(function(c) { return c.dir == 'out'; }), _('Out') ],
			[ _('Missed'), count(isMissed) ],
			[ _('Blocked'), count(function(c) { return c.status == 'blocked'; }) ]
		].map(function(s) {
			return E('div', { 'class': 'fxs-stat' }, [
				E('div', { 'class': 'n' }, String(s[1])),
				E('div', { 'class': 'l', 'title': s[0] }, s[2] ? [
					E('span', { 'class': 'long' }, s[0]), E('span', { 'class': 'short' }, s[2])
				] : s[0])
			]);
		}));

		var head = E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th' }, _('Time')),
			E('th', { 'class': 'th' }, _('Number')),
			E('th', { 'class': 'th' }, _('Type')),
			E('th', { 'class': 'th' }, _('Duration')),
			E('th', { 'class': 'th' }, _('Status')),
			E('th', { 'class': 'th' })
		]);

		var lastDay = null, blocked = {};

		uci.sections('fxs', 'block').forEach(function(s) {
			if (s.number)
				blocked[digits(s.number)] = true;
		});

		var body = [];

		rows.slice(this.page * PAGE, (this.page + 1) * PAGE).forEach(function(c) {
			var name = names[digits(c.number)],
			    bad = c.status == 'missed' || c.status == 'blocked' || c.status == 'failed',
			    day = dayLabel(c.start),
			    dialable = /^\+?[0-9*#]{1,23}$/.test(c.number);

			if (day != lastDay) {
				body.push(E('tr', { 'class': 'tr fxs-day' }, E('td', { 'class': 'td', 'colspan': 6 }, day)));
				lastDay = day;
			}

			body.push(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td', 'data-title': _('Time') }, new Date(c.start * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
				E('td', { 'class': 'td', 'data-title': _('Number') }, name ? [ E('strong', name), E('br'), c.number ] : (c.number || _('Private number'))),
				E('td', { 'class': 'td', 'data-title': _('Type') }, E('span', { 'class': c.dir == 'in' ? 'fxs-in' : 'fxs-out' },
					c.dir == 'in' ? '↙ ' + _('Incoming') : '↗ ' + _('Outgoing'))),
				E('td', { 'class': duration(c) == '-' ? 'td fxs-nodur' : 'td', 'data-title': _('Duration') }, duration(c)),
				E('td', { 'class': 'td', 'data-title': _('Status') }, [
					E('span', { 'class': bad ? 'fxs-bad' : '' }, statusOf(c)),
					c.reason && reasonText(c.reason, +(uci.get('fxs', 'main', 'dnd_repeat') || 3)) ?
						E('div', { 'style': 'opacity: .75; font-size: .9em' }, reasonText(c.reason, +(uci.get('fxs', 'main', 'dnd_repeat') || 3))) : ''
				]),
				E('td', { 'class': 'td right' }, c.status == 'active' ? '' : [
					dialable && this.canDial ? E('button', {
						'class': 'btn cbi-button-action',
						'title': _('Ring the phone and call this number when you lift the handset'),
						'click': L.bind(this.clickCall, this, c)
					}, _('Call')) : '',
					' ',
					E('button', {
						'class': 'btn cbi-button-remove',
						'title': _('Delete this call'),
						'click': L.bind(this.deleteCall, this, c)
					}, _('Delete')),
					dialable && !name ? ' ' : '',
					dialable && !name ? E('button', {
						'class': 'btn cbi-button-positive',
						'title': _('Add this number to the phonebook'),
						'click': L.bind(this.addContact, this, c)
					}, _('Add contact')) : '',
					dialable && !blocked[digits(c.number)] && c.dir == 'in' ? ' ' : '',
					dialable && !blocked[digits(c.number)] && c.dir == 'in' ? E('button', {
						'class': 'btn cbi-button-negative',
						'title': _('Reject calls from this number'),
						'click': L.bind(this.blockNumber, this, c, name)
					}, _('Block')) : '',
					this.recCell(c)
				])
			]));
		}, this);

		if (!body.length)
			body = [ E('tr', { 'class': 'tr placeholder' }, E('td', { 'class': 'td', 'colspan': 6 }, E('em', _('No calls match the filters.')))) ];

		dom.content(this.table, [ head ].concat(body));

		this.prev.disabled = this.page <= 0;
		this.next.disabled = this.page >= pages - 1;
		dom.content(this.pageInfo, _('%d calls, page %d of %d').format(rows.length, this.page + 1, pages));
	},

	setRange: function(days) {
		var now = new Date();

		this.to.value = days == null ? '' : isoDay(now);
		this.from.value = days == null ? '' : isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1));
		this.page = 0;
		this.refresh();
	},

	exportCsv: function() {
		var names = this.nameMap,
		    lines = [ [ 'Date', 'Time', 'Number', 'Name', 'Type', 'Duration', 'Status' ].join(',') ];

		this.filtered(true).forEach(function(c) {
			var d = new Date(c.start * 1000);

			lines.push([
				isoDay(d), d.toTimeString().slice(0, 8), c.number, names[digits(c.number)] || '',
				c.dir == 'in' ? 'Incoming' : 'Outgoing', duration(c), c.status
			].map(function(v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','));
		});

		var a = E('a', {
			'href': URL.createObjectURL(new Blob([ lines.join('\r\n') + '\r\n' ], { type: 'text/csv' })),
			'download': 'call-history-' + isoDay(new Date()) + '.csv'
		});
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
	},

	clickCall: function(c) {
		return callClick(c.number).then(function(r) {
			if (r && r.result)
				ui.addNotification(null, E('p', _('The phone is ringing. Lift the handset within 30 seconds to call %s.').format(c.number)), 'info');
			else
				ui.addNotification(null, E('p', r && r.error == 'busy' ? _('The phone is in use.') : _('The phone service is not running.')));
		});
	},

	saved: function(r, done) {
		var err = { exists: _('This number is already there.'), name: _('Enter a name of up to 47 letters.'), number: _('This is not a phone number.') };

		if (!r || !r.result) {
			ui.addNotification(null, E('p', err[r && r.error] || _('Could not save the number.')));
			return;
		}
		ui.hideModal();
		ui.addNotification(null, E('p', done), 'info');
		uci.unload('fxs');
		return uci.load('fxs').then(L.bind(function() {
			this.nameMap = this.names();
			this.refresh();
		}, this));
	},

	addContact: function(c) {
		var input = E('input', { 'class': 'cbi-input-text', 'type': 'text', 'placeholder': _('Name'), 'style': 'width: 100%' });

		ui.showModal(_('Add contact'), [
			E('p', _('Name for %s').format(c.number)),
			input,
			E('div', { 'class': 'right', 'style': 'margin-top: 12px' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')),
				' ',
				E('button', { 'class': 'btn cbi-button-positive', 'click': ui.createHandlerFn(this, function() {
					return callAdd('contact', input.value.trim(), c.number).then(L.bind(function(r) {
						return this.saved(r, _('%s added to the phonebook.').format(input.value.trim()));
					}, this));
				}) }, _('Save'))
			])
		]);
		input.focus();
	},

	blockNumber: function(c, name) {
		ui.showModal(_('Block number'), [
			E('p', _('Reject all calls from %s? You can remove it on the Blocked numbers page.').format(name || c.number)),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')),
				' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': ui.createHandlerFn(this, function() {
					return callAdd('block', name || '', c.number).then(L.bind(function(r) {
						return this.saved(r, _('%s is blocked.').format(name || c.number));
					}, this));
				}) }, _('Block'))
			])
		]);
	},

	deleteCall: function(c) {
		var name = this.nameMap[digits(c.number)];

		ui.showModal(_('Delete call'), [
			E('p', _('Delete the call with %s on %s from the history?').format(name || c.number || _('Private number'), new Date(c.start * 1000).toLocaleString())),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')),
				' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': L.bind(function() {
					return callDelete(c.lines).then(L.bind(function() {
						ui.hideModal();
						this.calls = this.calls.filter(function(x) { return x !== c; });
						this.refresh();
					}, this));
				}, this) }, _('Delete'))
			])
		]);
	},

	clearHistory: function() {
		ui.showModal(_('Clear call history'), [
			E('p', _('This deletes every call in the history. It cannot be undone.')),
			E('div', { 'class': 'right' }, [
				E('button', { 'class': 'btn', 'click': ui.hideModal }, _('Cancel')),
				' ',
				E('button', { 'class': 'btn cbi-button-negative', 'click': L.bind(function() {
					return callClear().then(L.bind(function() {
						ui.hideModal();
						this.calls = [];
						this.page = 0;
						this.refresh();
					}, this));
				}, this) }, _('Delete all'))
			])
		]);
	},

	render: function(data) {
		var st = data[1] || {},
		    live = st.sipcall || [ 'calling', 'talking', 'ringing' ].indexOf(st.state) >= 0,
		    update = L.bind(function() { this.page = 0; this.refresh(); }, this);

		this.canDial = st.enabled !== false;
		this.calls = parse(data[0], live);
		this.nameMap = this.names();
		this.recMap = this.recFiles(data[3] || {});
		this.page = 0;
		L.resolveDefault(callSeen(), null);

		this.from = E('input', { 'type': 'date', 'class': 'cbi-input-text', 'change': update });
		this.to = E('input', { 'type': 'date', 'class': 'cbi-input-text', 'change': update });
		this.search = E('input', { 'type': 'search', 'class': 'cbi-input-text', 'placeholder': _('Name or number'), 'input': update });
		this.type = E('select', { 'class': 'cbi-input-select', 'change': update }, [
			E('option', { 'value': 'all' }, _('All calls')),
			E('option', { 'value': 'in' }, _('Incoming')),
			E('option', { 'value': 'out' }, _('Outgoing')),
			E('option', { 'value': 'missed' }, _('Missed')),
			E('option', { 'value': 'blocked' }, _('Blocked'))
		]);
		this.stats = E('div', { 'class': 'fxs-stats' });
		this.table = E('table', { 'class': 'table fxs-table fxs-calls' });
		this.pageInfo = E('span');
		this.prev = E('button', { 'class': 'btn', 'click': L.bind(function() { this.page--; this.refresh(); }, this) }, '‹ ' + _('Newer'));
		this.next = E('button', { 'class': 'btn', 'click': L.bind(function() { this.page++; this.refresh(); }, this) }, _('Older') + ' ›');

		var range = function(label, days) {
			return E('button', { 'class': 'btn cbi-button', 'click': L.bind(this.setRange, this, days) }, label);
		}.bind(this);

		var custom;
		var view = E([], [
			E('style', css),
			E('h2', _('Call history')),
			E('div', { 'class': 'cbi-map-descr' }, _('Calls made and received on the phone port. Names come from your speed dial and blocked numbers.')),
			E('div', { 'class': 'cbi-section' }, [
				this.stats,
				E('div', { 'class': 'fxs-bar' }, [
					range(_('Today'), 1),
					range(_('7 days'), 7),
					range(_('30 days'), 30),
					range(_('All'), null),
					E('button', { 'class': 'btn cbi-button', 'aria-expanded': 'false', 'click': function() {
						var open = custom.classList.toggle('open');
						this.setAttribute('aria-expanded', String(open));
					} }, _('Custom'))
				]),
				custom = E('div', { 'class': 'fxs-bar fxs-custom' }, [
					E('span', _('From')), this.from,
					E('span', _('To')), this.to
				]),
				E('div', { 'class': 'fxs-bar' }, [
					this.search,
					this.type,
					E('button', { 'class': 'btn cbi-button-action', 'click': L.bind(this.exportCsv, this) }, _('Export CSV')),
					E('button', { 'class': 'btn cbi-button-negative', 'click': L.bind(this.clearHistory, this) }, _('Clear history'))
				]),
				this.table,
				E('div', { 'class': 'fxs-pager' }, [ this.pageInfo, this.prev, this.next ])
			])
		]);

		this.refresh();
		return view;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
