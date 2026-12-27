'use strict';
'require view';
'require fxs.tabs';
'require form';
'require uci';

function speedFor(number) {
	return number && uci.sections('fxs', 'speed').find(function(s) { return s.number == number; });
}

return view.extend({
	render: function() {
		var m, s, o;

		m = new form.Map('fxs', _('Phonebook'),
			_('Edit a contact to assign speed dial or choose how the RJ11 phone rings. FSK caller ID can display names in plain English letters.'));

		s = m.section(form.GridSection, 'contact');
		s.anonymous = true;
		s.addremove = true;
		s.nodescriptions = true;
		var renderGrid = s.renderContents;
		s.renderContents = function(ids, nodes) {
			var box = renderGrid.call(this, ids, nodes), table = box.querySelector('table');
			var search = E('input', { 'type': 'search', 'class': 'cbi-input-text fxs-search',
				'placeholder': _('Find a name or number'), 'aria-label': _('Search contacts') });
			var rows = box.querySelectorAll('tr[data-sid]');
			var empty = E('p', { 'hidden': '' }, _('No matching contacts.'));

			if (!table || !rows.length)
				return box;
			search.addEventListener('input', function() {
				var q = search.value.trim().toLowerCase(), count = 0;
				rows.forEach(function(row) {
					var c = uci.get('fxs', row.dataset.sid) || {};
					row.hidden = !((c.name || '') + ' ' + (c.number || '')).toLowerCase().includes(q);
					if (!row.hidden)
						count++;
				});
				empty.hidden = count > 0;
			});
			table.before(search, empty);
			return box;
		};

		o = s.option(form.Value, 'name', _('Name'));
		o.rmempty = false;
		o.validate = function(section_id, value) {
			if (!value)
				return _('Enter a name');
			return new TextEncoder().encode(value).length <= 47 && !/[\t\r\n]/.test(value) ? true : _('This name is too long');
		};

		o = s.option(form.Value, 'number', _('Number'));
		o.placeholder = '0771234567';
		o.rmempty = false;
		o.validate = function(section_id, value) {
			return /^\+?[0-9]{3,20}$/.test(value || '') ? true : _('Enter a phone number');
		};

		o = s.option(form.Value, 'speed_code', _('Speed dial'), _('Enter a code from 0 to 999. Dial * followed by the code and #. Clear the code to remove the shortcut.'));
		o.placeholder = _('Optional');
		o.datatype = 'and(uinteger,maxlength(3))';
		o.load = function(id) {
			this.shortcuts = this.shortcuts || {};
			this.names = this.names || {};
			this.names[id] = uci.get('fxs', id, 'name');
			this.shortcuts[id] = speedFor(uci.get('fxs', id, 'number'));
			return this.shortcuts[id] ? this.shortcuts[id].code : '';
		};
		o.validate = function(id, value) {
			var own = (this.shortcuts || {})[id];
			if (!value)
				return true;
			return uci.sections('fxs', 'speed').some(function(s) {
				return s.code == value && (!own || own['.name'] != s['.name']);
			}) ? _('This code is already used') : true;
		};
		o.forcewrite = true;
		o.write = function(id, value) {
			var own = (this.shortcuts || {})[id], sid = own ? own['.name'] : uci.add('fxs', 'speed');
			uci.set('fxs', sid, 'number', this.section.formvalue(id, 'number'));
			if (!own || !own.name || own.name == this.names[id])
				uci.set('fxs', sid, 'name', this.section.formvalue(id, 'name'));
			uci.set('fxs', sid, 'code', value);
		};
		o.remove = function(id) {
			var own = (this.shortcuts || {})[id];
			if (own)
				uci.remove('fxs', own['.name']);
		};

		o = s.option(form.ListValue, 'ring', _('Ring'));
		o.value('default', _('Same as Settings'));
		o.value('standard', _('Standard (2 s ring, 4 s pause)'));
		o.value('short', _('Short (1 s ring, 4 s pause)'));
		o.value('double', _('Double ring'));
		o.default = 'default';

		o = s.option(form.ListValue, 'priority', _('Do not disturb'));
		o.value('normal', _('Follow the windows'));
		o.value('important', _('Important, always rings'));
		o.value('never', _('Never ring, only show in the history'));
		o.default = 'normal';

		return m.render();
	}
});
