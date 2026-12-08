'use strict';
'require view';
'require poll';
'require rpc';

var callTopologyStatus = rpc.declare({
	object: 'luci.mesh_topology',
	method: 'status',
	params: [ 'force' ],
	expect: { '': {} }
});

var SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs, children) {
	var el = document.createElementNS(SVG_NS, tag);
	if (attrs) {
		Object.keys(attrs).forEach(function(k) {
			if (attrs[k] !== undefined && attrs[k] !== null)
				el.setAttribute(k, String(attrs[k]));
		});
	}
	if (Array.isArray(children)) {
		children.forEach(function(c) {
			if (c !== null && c !== undefined) {
				if (typeof c === 'string' || typeof c === 'number')
					el.appendChild(document.createTextNode(String(c)));
				else
					el.appendChild(c);
			}
		});
	}
	return el;
}

function measureTextWidth(text, fontSize) {
	text = String(text || '');
	var w = 0;
	for (var i = 0; i < text.length; i++) {
		w += text.charCodeAt(i) > 255 ? fontSize * 1.04 : fontSize * 0.62;
	}
	return w;
}

function fmtSpeed(spd) {
	spd = Number(spd || 0);
	if (spd >= 1000) return (spd / 1000).toFixed(spd % 1000 === 0 ? 0 : 1) + 'G';
	if (spd > 0) return spd + 'M';
	return '';
}

function fmtUptime(sec) {
	sec = Number(sec || 0);
	if (sec <= 0) return '';
	var d = Math.floor(sec / 86400);
	var h = Math.floor((sec % 86400) / 3600);
	var m = Math.floor((sec % 3600) / 60);
	var out = [];
	if (d > 0) out.push(d + '天');
	if (h > 0) out.push(h + '小时');
	out.push(m + '分');
	return out.join(' ');
}

function fmtBytes(b) {
	b = Number(b || 0);
	if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
	if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
	if (b >= 1024) return (b / 1024).toFixed(0) + ' KB';
	return b + ' B';
}

function fmtClock(ts) {
	var d = ts ? new Date(ts * 1000) : new Date();
	var p = function(n) { return n < 10 ? '0' + n : '' + n; };
	return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function truncText(s, max) {
	s = String(s || '');
	return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function nodeIconGroup(type, x, y, color) {
	var g = svgEl('g', {
		transform: 'translate(' + x + ',' + y + ')',
		stroke: color,
		fill: 'none',
		'stroke-width': '1.8',
		'stroke-linecap': 'round',
		'stroke-linejoin': 'round'
	});
	if (type === 'wan') {
		g.appendChild(svgEl('circle', { cx: 12, cy: 12, r: 8.5 }));
		g.appendChild(svgEl('path', { d: 'M3.5 12h17M12 3.5a13 13 0 0 1 0 17M12 3.5a13 13 0 0 0 0 17' }));
	} else if (type === 'master' || type === 'router') {
		g.appendChild(svgEl('rect', { x: 2.5, y: 12, width: 19, height: 7.5, rx: 2 }));
		g.appendChild(svgEl('path', { d: 'M7 12V6M17 12V6M6 15.8h.01M9.5 15.8h.01M14 15.8h4' }));
	} else if (type === 'ap') {
		g.appendChild(svgEl('path', { d: 'M5 10.5a9.8 9.8 0 0 1 14 0' }));
		g.appendChild(svgEl('path', { d: 'M8.5 13.8a5 5 0 0 1 7 0' }));
		g.appendChild(svgEl('circle', { cx: 12, cy: 17.6, r: 1.5, fill: color, stroke: 'none' }));
	} else {
		g.appendChild(svgEl('rect', { x: 3.5, y: 5, width: 17, height: 11, rx: 2 }));
		g.appendChild(svgEl('path', { d: 'M8 19.5h8M12 16v3.5' }));
	}
	return g;
}

var CSS = `
.ntopo { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 4px 0 20px; }
.ntopo-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.ntopo-bar-left { display: flex; align-items: center; gap: 10px; }
.ntopo-bar-title { margin: 0; font-size: 18px; font-weight: 700; color: #0f172a; letter-spacing: -0.2px; }
.ntopo-live { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #64748b; background: #f1f5f9; padding: 3px 10px; border-radius: 999px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.ntopo-live-dot { width: 7px; height: 7px; border-radius: 50%; background: #10b981; }
.ntopo-bar-right { display: flex; align-items: center; gap: 8px; }
.ntopo-btn { display: inline-flex; align-items: center; gap: 5px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 12px; font-weight: 600; padding: 5px 12px; border-radius: 8px; cursor: pointer; transition: all .15s; line-height: 1.4; }
.ntopo-btn:hover { border-color: #94a3b8; background: #f8fafc; }
.ntopo-btn.active { border-color: #3b82f6; background: #eff6ff; color: #1d4ed8; }
.ntopo-btn:disabled { opacity: .6; cursor: wait; }

.ntopo-stage { position: relative; min-height: 520px; border-radius: 14px; border: 1px solid #e2e8f0; background-color: #f8fafc; background-image: radial-gradient(#d8e1ec 1px, transparent 1px); background-size: 20px 20px; overflow: hidden; box-shadow: inset 0 1px 2px rgba(15,23,42,.03); }
.ntopo-svg-scroll { width: 100%; overflow-x: auto; display: flex; justify-content: center; align-items: flex-start; padding: 14px 12px; min-height: 520px; box-sizing: border-box; transition: padding-left .24s cubic-bezier(.16,1,.3,1); }
@media (min-width: 760px) {
	.ntopo-stage.drawer-open .ntopo-svg-scroll { padding-left: 330px; }
}
.ntopo-svg { display: block; user-select: none; width: 100%; height: auto; }
.ntopo-node { cursor: pointer; }
.ntopo-node:hover .ntopo-card-bg { stroke: #3b82f6; }
.ntopo-node.selected .ntopo-card-bg { stroke: #2563eb; stroke-width: 2.2; }

.ntopo-drawer { position: absolute; top: 12px; left: 12px; bottom: 12px; width: 310px; max-width: calc(100% - 24px); background: rgba(255,255,255,.97); backdrop-filter: blur(10px); border: 1px solid #dbe4f0; border-radius: 12px; box-shadow: 0 12px 32px rgba(15,23,42,.13); transform: translateX(-115%); opacity: 0; pointer-events: none; transition: transform .24s cubic-bezier(.16,1,.3,1), opacity .18s ease; display: flex; flex-direction: column; z-index: 20; overflow: hidden; }
.ntopo-drawer.open { transform: translateX(0); opacity: 1; pointer-events: auto; }
.ntopo-drawer-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px; border-bottom: 1px solid #f1f5f9; background: #fff; }
.ntopo-drawer-title-wrap { min-width: 0; }
.ntopo-drawer-title { font-size: 15px; font-weight: 700; color: #0f172a; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ntopo-drawer-badges { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
.ntopo-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
.ntopo-chip-blue { background: #dbeafe; color: #1d4ed8; }
.ntopo-chip-green { background: #d1fae5; color: #047857; }
.ntopo-chip-gray { background: #f1f5f9; color: #475569; }
.ntopo-chip-red { background: #fee2e2; color: #b91c1c; }
.ntopo-close { width: 28px; height: 28px; border: none; background: #f1f5f9; color: #475569; border-radius: 8px; cursor: pointer; font-size: 16px; line-height: 1; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.ntopo-close:hover { background: #e2e8f0; color: #0f172a; }

.ntopo-drawer-body { flex: 1; overflow-y: auto; padding: 14px 16px 18px; display: flex; flex-direction: column; gap: 14px; }
.ntopo-sec-title { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: .6px; margin: 0 0 8px; }
.ntopo-kv-list { display: flex; flex-direction: column; gap: 6px; }
.ntopo-kv { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 12.5px; padding-bottom: 5px; border-bottom: 1px dashed #f1f5f9; }
.ntopo-kv-k { color: #64748b; flex-shrink: 0; }
.ntopo-kv-v { color: #0f172a; font-weight: 600; text-align: right; word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
.ntopo-kv-v.text { font-family: inherit; }

.ntopo-mem-bar { width: 100%; height: 6px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-top: 4px; }
.ntopo-mem-fill { height: 100%; background: #3b82f6; border-radius: 999px; }

.ntopo-ports-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.ntopo-port-item { border: 1px solid #e2e8f0; border-radius: 8px; padding: 7px 9px; background: #f8fafc; font-size: 11.5px; }
.ntopo-port-item.up { border-color: #a7f3d0; background: #ecfdf5; }
.ntopo-port-item.wan.up { border-color: #bfdbfe; background: #eff6ff; }
.ntopo-port-top { display: flex; justify-content: space-between; align-items: center; font-weight: 700; color: #0f172a; }
.ntopo-port-sub { font-size: 10.5px; color: #64748b; margin-top: 2px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

.ntopo-radio-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; font-size: 12px; display: flex; flex-direction: column; gap: 4px; margin-bottom: 6px; }
.ntopo-radio-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-weight: 700; }
.ntopo-radio-meta { font-size: 11px; color: #475569; display: flex; flex-wrap: wrap; gap: 8px; }

.ntopo-child-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 7px 9px; border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; cursor: pointer; margin-bottom: 6px; transition: all .12s; }
.ntopo-child-item:hover { border-color: #3b82f6; background: #f8fafc; }
.ntopo-child-name { font-size: 12.5px; font-weight: 600; color: #0f172a; }
.ntopo-child-sub { font-size: 11px; color: #64748b; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

.ntopo-action-link { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 8px 12px; border-radius: 8px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; font-size: 12.5px; font-weight: 600; text-decoration: none; box-sizing: border-box; }
.ntopo-action-link:hover { background: #dbeafe; }
`;

return view.extend({
	showOffline: false,
	selectedId: null,
	lastData: null,
	refreshing: false,

	load: function() {
		return callTopologyStatus(false);
	},

	buildGraphModel: function(data) {
		var wan = data.wan || {};
		var master = data.master || {};
		var subnodes = Array.isArray(data.subnodes) ? data.subnodes : [];
		var clients = Array.isArray(data.clients) ? data.clients : [];
		var meshLinks = Array.isArray(data.mesh_links) ? data.mesh_links : [];

		var byId = {};
		byId.wan = wan;
		byId.master = master;

		var offlineCount = 0;
		var visibleClients = [];
		clients.forEach(function(c) {
			if (!c.online) offlineCount++;
			if (c.online || this.showOffline) {
				visibleClients.push(c);
				byId[c.id] = c;
			}
		}, this);

		subnodes.forEach(function(s) {
			byId[s.id] = s;
		});

		var childrenOf = {};
		childrenOf.master = [];

		var l2Items = [];
		subnodes.forEach(function(s) {
			childrenOf[s.id] = [];
			var spdStr = fmtSpeed(s.port_speed || s.uplink_speed);
			var portLbl = s.master_port ? s.master_port.toUpperCase() : 'LAN';
			l2Items.push({
				node: s,
				sortKey: (s.master_port || 'zzz') + '-' + s.ip,
				linkType: 'wired',
				linkLabel: spdStr ? (portLbl + ' · ' + spdStr) : portLbl
			});
		});

		visibleClients.forEach(function(c) {
			if (c.parent_id && c.parent_id !== 'master' && childrenOf[c.parent_id]) {
				childrenOf[c.parent_id].push({
					node: c,
					linkType: c.link_type,
					linkLabel: c.link_label || (c.link_type === 'wifi' ? 'Wi-Fi' : '有线')
				});
			} else {
				l2Items.push({
					node: c,
					sortKey: (c.online ? (c.master_port || 'zz') : 'zzz') + '-' + (c.ip || c.name),
					linkType: c.link_type,
					linkLabel: c.link_label || (c.online ? '有线' : '离线')
				});
			}
		});

		l2Items.sort(function(a, b) {
			return a.sortKey < b.sortKey ? -1 : (a.sortKey > b.sortKey ? 1 : 0);
		});
		childrenOf.master = l2Items;

		return {
			wan: wan,
			master: master,
			subnodes: subnodes,
			clients: visibleClients,
			allClients: clients,
			offlineCount: offlineCount,
			meshLinks: meshLinks,
			childrenOf: childrenOf,
			byId: byId
		};
	},

	renderSvg: function(model) {
		var self = this;
		var childrenOf = model.childrenOf;
		var l2 = childrenOf.master || [];

		var WAN_W = 186, WAN_H = 54;
		var MST_W = 228, MST_H = 68;
		var L2_AP_W = 224, L2_AP_H = 68;
		var L2_CL_W = 204, L2_CL_H = 64;
		var L3_W = 176, L3_H = 56;
		var GAP_X = 56;
		var PAD_X = 48;

		var Y_WAN = 32;
		var Y_MST = 152;
		var Y_L2 = 308;
		var Y_L3 = 456;

		var hasL3 = false;
		var subtreeWidths = l2.map(function(item) {
			var kids = childrenOf[item.node.id] || [];
			var ownW = (item.node.type === 'ap' || item.node.type === 'router') ? L2_AP_W : L2_CL_W;
			if (kids.length > 0) {
				hasL3 = true;
				var kidsW = kids.length * L3_W + (kids.length - 1) * 20;
				return Math.max(ownW, kidsW);
			}
			return ownW;
		});

		var totalL2W = subtreeWidths.length > 0
			? subtreeWidths.reduce(function(a, b) { return a + b; }, 0) + (subtreeWidths.length - 1) * GAP_X
			: MST_W;

		var svgW = Math.max(780, totalL2W + PAD_X * 2);
		var svgH = hasL3 ? (Y_L3 + L3_H + 54) : (Y_L2 + L2_AP_H + 64);
		var centerX = svgW / 2;

		var pos = {};
		var l2Index = {};
		pos.wan = { x: centerX - WAN_W / 2, y: Y_WAN, w: WAN_W, h: WAN_H, cx: centerX, cy: Y_WAN + WAN_H / 2 };
		pos.master = { x: centerX - MST_W / 2, y: Y_MST, w: MST_W, h: MST_H, cx: centerX, cy: Y_MST + MST_H / 2 };

		var curX = centerX - totalL2W / 2;
		l2.forEach(function(item, idx) {
			var sw = subtreeWidths[idx];
			var cx = curX + sw / 2;
			var isSub = (item.node.type === 'ap' || item.node.type === 'router');
			var w = isSub ? L2_AP_W : L2_CL_W;
			var h = isSub ? L2_AP_H : L2_CL_H;
			pos[item.node.id] = { x: cx - w / 2, y: Y_L2, w: w, h: h, cx: cx, cy: Y_L2 + h / 2 };
			l2Index[item.node.id] = idx;

			var kids = childrenOf[item.node.id] || [];
			if (kids.length > 0) {
				var kidsW = kids.length * L3_W + (kids.length - 1) * 20;
				var kx = cx - kidsW / 2;
				kids.forEach(function(kItem) {
					var kcx = kx + L3_W / 2;
					pos[kItem.node.id] = { x: kx, y: Y_L3, w: L3_W, h: L3_H, cx: kcx, cy: Y_L3 + L3_H / 2 };
					kx += L3_W + 20;
				});
			}
			curX += sw + GAP_X;
		});

		var svg = svgEl('svg', {
			'class': 'ntopo-svg',
			style: "max-width:" + svgW + "px;",
			viewBox: '0 0 ' + svgW + ' ' + svgH
		});

		svg.addEventListener('click', function(ev) {
			if (ev.target === svg) self.selectNode(null);
		});

		var defs = svgEl('defs', {}, [
			svgEl('filter', { id: 'ntopo-shadow', x: '-15%', y: '-15%', width: '130%', height: '140%' }, [
				svgEl('feDropShadow', { dx: 0, dy: 3, stdDeviation: 4, 'flood-color': '#0f172a', 'flood-opacity': '0.06' })
			]),
			svgEl('filter', { id: 'ntopo-glow', x: '-20%', y: '-20%', width: '140%', height: '150%' }, [
				svgEl('feDropShadow', { dx: 0, dy: 4, stdDeviation: 6, 'flood-color': '#2563eb', 'flood-opacity': '0.22' })
			])
		]);
		svg.appendChild(defs);

		var edgesLayer = svgEl('g', { 'class': 'ntopo-edges' });
		var nodesLayer = svgEl('g', { 'class': 'ntopo-nodes' });
		svg.appendChild(edgesLayer);
		svg.appendChild(nodesLayer);

		function drawPillLabel(x, y, text, color, borderColor, bg) {
			if (!text) return;
			var estW = Math.max(38, Math.ceil(measureTextWidth(text, 10.5) + 16));
			var g = svgEl('g', {});
			g.appendChild(svgEl('rect', {
				x: x - estW / 2,
				y: y - 10,
				width: estW,
				height: 20,
				rx: 10,
				fill: bg || '#ffffff',
				stroke: borderColor || '#cbd5e1',
				'stroke-width': 1
			}));
			g.appendChild(svgEl('text', {
				x: x,
				y: y + 3.6,
				'text-anchor': 'middle',
				fill: color || '#475569',
				'font-size': 10.5,
				'font-weight': 600
			}, [ text ]));
			edgesLayer.appendChild(g);
		}

		function drawCurve(p1, p2, opts) {
			var x1 = p1.cx, y1 = p1.y + p1.h;
			var x2 = p2.cx, y2 = p2.y;
			var dy = (y2 - y1) * 0.52;
			var d = 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + (y1 + dy) + ', ' + x2 + ' ' + (y2 - dy) + ', ' + x2 + ' ' + y2;
			edgesLayer.appendChild(svgEl('path', {
				d: d,
				fill: 'none',
				stroke: opts.stroke || '#94a3b8',
				'stroke-width': opts.width || 1.8,
				'stroke-dasharray': opts.dash || null,
				opacity: opts.opacity || 1
			}));
			if (opts.label) {
				var mx = (x1 + x2) / 2;
				var my = (y1 + y2) / 2;
				drawPillLabel(mx, my, opts.label, opts.labelColor, opts.labelBorder, opts.labelBg);
			}
		}

		// Edge: WAN -> Master
		var wanSpeed = fmtSpeed(model.wan.speed);
		var wanLabel = model.wan.device
			? (model.wan.device.toUpperCase() + (wanSpeed ? ' · ' + wanSpeed : ''))
			: (model.wan.up ? 'WAN' : '断开');
		drawCurve(pos.wan, pos.master, {
			stroke: model.wan.up ? '#3b82f6' : '#cbd5e1',
			width: 2,
			dash: model.wan.up ? null : '5 4',
			label: wanLabel,
			labelColor: model.wan.up ? '#1d4ed8' : '#64748b',
			labelBorder: model.wan.up ? '#bfdbfe' : '#cbd5e1',
			labelBg: model.wan.up ? '#eff6ff' : '#f8fafc'
		});

		// Edges: Master -> L2, L2 -> L3
		l2.forEach(function(item) {
			var p2 = pos[item.node.id];
			var isAp = (item.node.type === 'ap' || item.node.type === 'router');
			var isOff = !item.node.online;
			drawCurve(pos.master, p2, {
				stroke: isOff ? '#cbd5e1' : (isAp ? '#10b981' : '#94a3b8'),
				width: isAp ? 2 : 1.6,
				dash: isOff ? '4 4' : null,
				opacity: isOff ? 0.65 : 1,
				label: item.linkLabel,
				labelColor: isOff ? '#94a3b8' : (isAp ? '#047857' : '#475569'),
				labelBorder: isOff ? '#e2e8f0' : (isAp ? '#a7f3d0' : '#cbd5e1'),
				labelBg: isOff ? '#f8fafc' : (isAp ? '#ecfdf5' : '#ffffff')
			});

			var kids = childrenOf[item.node.id] || [];
			kids.forEach(function(kItem) {
				var p3 = pos[kItem.node.id];
				var isWifi = kItem.linkType === 'wifi';
				drawCurve(p2, p3, {
					stroke: isWifi ? '#0d9488' : '#94a3b8',
					width: 1.6,
					dash: isWifi ? '5 4' : null,
					label: kItem.linkLabel,
					labelColor: isWifi ? '#0f766e' : '#475569',
					labelBorder: isWifi ? '#99f6e4' : '#cbd5e1',
					labelBg: isWifi ? '#f0fdfa' : '#ffffff'
				});
			});
		});

		// Mesh Peer Links: direct horizontal dashed line between adjacent APs, smooth arc if non-adjacent
		model.meshLinks.forEach(function(ml) {
			var a = pos[ml.from];
			var b = pos[ml.to];
			if (!a || !b) return;
			var left = a.cx < b.cx ? a : b;
			var right = a.cx < b.cx ? b : a;
			var idxDiff = Math.abs((l2Index[ml.from] || 0) - (l2Index[ml.to] || 0));

			if (idxDiff === 1) {
				var x1 = left.x + left.w;
				var x2 = right.x;
				var ym = left.cy;
				edgesLayer.appendChild(svgEl('line', {
					x1: x1, y1: ym, x2: x2, y2: ym,
					stroke: '#10b981',
					'stroke-width': 1.8,
					'stroke-dasharray': '4 3',
					opacity: 0.9
				}));
				drawPillLabel((x1 + x2) / 2, ym, ml.label || 'Mesh', '#047857', '#6ee7b7', '#ecfdf5');
			} else {
				var ax1 = left.cx, ay1 = left.y + left.h;
				var ax2 = right.cx, ay2 = right.y + right.h;
				var arcY = Math.max(ay1, ay2) + 34;
				edgesLayer.appendChild(svgEl('path', {
					d: 'M ' + ax1 + ' ' + (ay1 + 2) + ' Q ' + ((ax1 + ax2) / 2) + ' ' + (arcY + 14) + ' ' + ax2 + ' ' + (ay2 + 2),
					fill: 'none',
					stroke: '#10b981',
					'stroke-width': 1.6,
					'stroke-dasharray': '4 3',
					opacity: 0.85
				}));
				drawPillLabel((ax1 + ax2) / 2, arcY - 2, ml.label || 'Mesh', '#047857', '#6ee7b7', '#ecfdf5');
			}
		});

		function drawNodeCard(node, p, style) {
			var selected = self.selectedId === node.id;
			var g = svgEl('g', {
				'class': 'ntopo-node' + (selected ? ' selected' : ''),
				'data-id': node.id,
				transform: 'translate(' + p.x + ',' + p.y + ')',
				opacity: (node.type === 'client' && !node.online) ? 0.62 : 1
			});

			g.addEventListener('click', function(ev) {
				ev.stopPropagation();
				self.selectNode(node.id);
			});

			g.appendChild(svgEl('rect', {
				'class': 'ntopo-card-bg',
				x: 0, y: 0, width: p.w, height: p.h, rx: 12,
				fill: '#ffffff',
				stroke: selected ? '#2563eb' : (style.border || '#cbd5e1'),
				'stroke-width': selected ? 2.2 : 1.5,
				filter: selected ? 'url(#ntopo-glow)' : 'url(#ntopo-shadow)'
			}));

			g.appendChild(svgEl('rect', {
				x: 1, y: 11, width: 3.5, height: p.h - 22, rx: 2,
				fill: style.accent || '#94a3b8'
			}));

			var icY = Math.round((p.h - 32) / 2);
			g.appendChild(svgEl('rect', {
				x: 13, y: icY, width: 32, height: 32, rx: 9,
				fill: style.iconBg || '#f1f5f9'
			}));
			g.appendChild(nodeIconGroup(node.type, 17, icY + 4, style.accent || '#475569'));

			var isOnline = (node.type === 'wan') ? node.up : (node.type === 'master' ? true : node.online);
			g.appendChild(svgEl('circle', {
				cx: p.w - 13, cy: 14, r: 4,
				fill: isOnline ? '#10b981' : '#cbd5e1'
			}));

			var maxChars = p.w >= 210 ? 15 : 13;
			g.appendChild(svgEl('text', {
				x: 54,
				y: p.h <= 56 ? 24 : 26,
				fill: '#0f172a',
				'font-size': 13,
				'font-weight': 700
			}, [ truncText(node.name || node.ip || '-', maxChars) ]));

			var subTxt = node.ip || (node.type === 'wan' ? (node.up ? '已连接' : '未连接') : node.mac);
			g.appendChild(svgEl('text', {
				x: 54,
				y: p.h <= 56 ? 41 : 46,
				fill: '#64748b',
				'font-size': 11,
				'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace'
			}, [ truncText(subTxt, 15) ]));

			if (style.tag) {
				var tw = Math.max(32, Math.ceil(measureTextWidth(style.tag, 9.5) + 12));
				var tx = p.w - tw - 10;
				var ty = p.h - 23;
				g.appendChild(svgEl('rect', {
					x: tx, y: ty, width: tw, height: 16, rx: 8,
					fill: style.tagBg || '#f1f5f9'
				}));
				g.appendChild(svgEl('text', {
					x: tx + tw / 2, y: ty + 11.4,
					'text-anchor': 'middle',
					fill: style.tagColor || '#475569',
					'font-size': 9.5,
					'font-weight': 700
				}, [ style.tag ]));
			}

			nodesLayer.appendChild(g);
		}

		drawNodeCard(model.wan, pos.wan, {
			accent: model.wan.up ? '#3b82f6' : '#94a3b8',
			border: model.wan.up ? '#bfdbfe' : '#cbd5e1',
			iconBg: model.wan.up ? '#eff6ff' : '#f1f5f9'
		});

		drawNodeCard(model.master, pos.master, {
			accent: '#2563eb',
			border: '#93c5fd',
			iconBg: '#dbeafe',
			tag: '主路由',
			tagBg: '#dbeafe',
			tagColor: '#1d4ed8'
		});

		l2.forEach(function(item) {
			var n = item.node;
			var kids = childrenOf[n.id] || [];
			if (n.type === 'ap' || n.type === 'router') {
				var tagTxt = n.role + (kids.length > 0 ? ' · ' + kids.length : '');
				drawNodeCard(n, pos[n.id], {
					accent: '#10b981',
					border: '#6ee7b7',
					iconBg: '#d1fae5',
					tag: tagTxt,
					tagBg: '#d1fae5',
					tagColor: '#047857'
				});
			} else {
				drawNodeCard(n, pos[n.id], {
					accent: n.online ? '#64748b' : '#cbd5e1',
					border: '#cbd5e1',
					iconBg: '#f1f5f9',
					tag: n.online ? '有线' : '离线',
					tagBg: '#f1f5f9',
					tagColor: '#64748b'
				});
			}

			kids.forEach(function(kItem) {
				var kn = kItem.node;
				var isWifi = kItem.linkType === 'wifi';
				drawNodeCard(kn, pos[kn.id], {
					accent: isWifi ? '#0d9488' : '#64748b',
					border: isWifi ? '#99f6e4' : '#cbd5e1',
					iconBg: isWifi ? '#f0fdfa' : '#f1f5f9'
				});
			});
		});

		return svg;
	},

	kvRow: function(k, v, isText) {
		if (v === undefined || v === null || v === '') return null;
		return E('div', { 'class': 'ntopo-kv' }, [
			E('span', { 'class': 'ntopo-kv-k' }, k),
			E('span', { 'class': 'ntopo-kv-v' + (isText ? ' text' : '') }, String(v))
		]);
	},

	renderDrawerContent: function(model, nodeId) {
		var self = this;
		var node = nodeId ? model.byId[nodeId] : null;
		if (!node) return null;

		var isOnline = (node.type === 'wan') ? node.up : (node.type === 'master' ? true : node.online);
		var roleChipCls = node.type === 'master' ? 'ntopo-chip-blue'
			: ((node.type === 'ap' || node.type === 'router') ? 'ntopo-chip-green' : 'ntopo-chip-gray');

		var head = E('div', { 'class': 'ntopo-drawer-head' }, [
			E('div', { 'class': 'ntopo-drawer-title-wrap' }, [
				E('h3', { 'class': 'ntopo-drawer-title' }, node.name || node.ip || '-'),
				E('div', { 'class': 'ntopo-drawer-badges' }, [
					E('span', { 'class': 'ntopo-chip ' + roleChipCls }, node.role || node.type),
					E('span', { 'class': 'ntopo-chip ' + (isOnline ? 'ntopo-chip-green' : 'ntopo-chip-red') }, isOnline ? '在线' : '离线')
				])
			]),
			E('button', {
				'class': 'ntopo-close',
				'type': 'button',
				'title': '关闭',
				'click': function() { self.selectNode(null); }
			}, '×')
		]);

		var bodyItems = [];

		if ((node.type === 'ap' || node.type === 'router') && node.ip) {
			bodyItems.push(E('a', {
				'class': 'ntopo-action-link',
				'href': 'http://' + node.ip,
				'target': '_blank'
			}, '打开管理后台 (' + node.ip + ') ↗'));
		}

		var basicRows = [];
		if (node.type === 'wan') {
			basicRows.push(this.kvRow('接口', node.device ? node.device.toUpperCase() : ''));
			basicRows.push(this.kvRow('协议', node.proto ? node.proto.toUpperCase() : ''));
			basicRows.push(this.kvRow('IP', node.ip));
			basicRows.push(this.kvRow('网关', node.gateway));
			basicRows.push(this.kvRow('速率', node.speed > 0 ? node.speed + ' Mbps' : ''));
			basicRows.push(this.kvRow('在线时长', fmtUptime(node.uptime), true));
		} else {
			basicRows.push(this.kvRow('型号', node.model, true));
			basicRows.push(this.kvRow('固件', node.release, true));
			basicRows.push(this.kvRow('内核', node.kernel));
			basicRows.push(this.kvRow('IP', node.cidr || node.ip));
			basicRows.push(this.kvRow('WAN IP', node.wan_ip));
			basicRows.push(this.kvRow('Tailscale', node.tailscale_ip));
			basicRows.push(this.kvRow('MAC', node.mac));
			basicRows.push(this.kvRow('运行时间', fmtUptime(node.uptime), true));
		}
		basicRows = basicRows.filter(Boolean);

		if (basicRows.length > 0) {
			var secBasic = E('div', {}, [
				E('div', { 'class': 'ntopo-sec-title' }, '基本信息'),
				E('div', { 'class': 'ntopo-kv-list' }, basicRows)
			]);
			if (node.mem_total > 0) {
				secBasic.appendChild(E('div', { 'style': 'margin-top:8px;' }, [
					E('div', { 'class': 'ntopo-kv', 'style': 'border:none;padding:0;' }, [
						E('span', { 'class': 'ntopo-kv-k' }, '内存'),
						E('span', { 'class': 'ntopo-kv-v' }, node.mem_used_pct + '% / ' + Math.round(node.mem_total / 1048576) + ' MB')
					]),
					E('div', { 'class': 'ntopo-mem-bar' }, [
						E('div', { 'class': 'ntopo-mem-fill', 'style': 'width:' + Math.min(100, node.mem_used_pct || 0) + '%;' })
					])
				]));
			}
			bodyItems.push(secBasic);
		}

		var connRows = [];
		if (node.type === 'ap' || node.type === 'router') {
			var mp = node.master_port ? node.master_port.toUpperCase() : '';
			var up = node.uplink_port ? node.uplink_port.toUpperCase() : '';
			if (mp && up) connRows.push(this.kvRow('上联端口', '主 ' + mp + ' ⟷ 本机 ' + up));
			else if (mp) connRows.push(this.kvRow('主路由端口', mp));
			if (node.uplink_speed > 0 || node.port_speed > 0)
				connRows.push(this.kvRow('链路速率', (node.uplink_speed || node.port_speed) + ' Mbps'));
			if (Array.isArray(node.usteer_peers) && node.usteer_peers.length > 0)
				connRows.push(this.kvRow('Mesh 邻居', node.usteer_peers.join(', ')));
			if (node.auth_ok === false)
				connRows.push(this.kvRow('RPC 认证', '未授权', true));
		} else if (node.type === 'client') {
			var c = node.conn || {};
			if (node.link_type === 'wifi') {
				connRows.push(this.kvRow('接入节点', c.via, true));
				connRows.push(this.kvRow('SSID', (c.ssid || '-') + ' (' + (c.band || '') + ')'));
				if (c.signal) connRows.push(this.kvRow('信号', c.signal + ' dBm'));
				if (c.rx_rate || c.tx_rate)
					connRows.push(this.kvRow('速率', Math.round((c.rx_rate || 0) / 1000) + ' / ' + Math.round((c.tx_rate || 0) / 1000) + ' Mbps'));
			} else if (node.master_port) {
				connRows.push(this.kvRow('接入端口', c.via ? (c.via + ' (' + node.master_port.toUpperCase() + ')') : ('主路由 ' + node.master_port.toUpperCase()), true));
				if (c.speed > 0) connRows.push(this.kvRow('速率', c.speed + ' Mbps'));
			}
			if (node.neigh_state) connRows.push(this.kvRow('邻居状态', node.neigh_state));
		}
		connRows = connRows.filter(Boolean);
		if (connRows.length > 0) {
			bodyItems.push(E('div', {}, [
				E('div', { 'class': 'ntopo-sec-title' }, '连接'),
				E('div', { 'class': 'ntopo-kv-list' }, connRows)
			]));
		}

		if (Array.isArray(node.ports) && node.ports.length > 0) {
			var portEls = node.ports.map(function(p) {
				var cls = 'ntopo-port-item' + (p.up ? ' up' : '') + (p.role === 'WAN' ? ' wan' : '');
				return E('div', { 'class': cls }, [
					E('div', { 'class': 'ntopo-port-top' }, [
						E('span', {}, p.name.toUpperCase() + (p.role === 'WAN' ? ' (WAN)' : '')),
						E('span', { 'style': 'color:' + (p.up ? '#059669' : '#94a3b8') + ';' }, p.up ? (fmtSpeed(p.speed) || 'UP') : '未连')
					]),
					E('div', { 'class': 'ntopo-port-sub' }, '↓ ' + fmtBytes(p.rx_bytes) + '  ↑ ' + fmtBytes(p.tx_bytes))
				]);
			});
			bodyItems.push(E('div', {}, [
				E('div', { 'class': 'ntopo-sec-title' }, '网口'),
				E('div', { 'class': 'ntopo-ports-grid' }, portEls)
			]));
		}

		if (Array.isArray(node.radios) && node.radios.length > 0) {
			var radioEls = node.radios.map(function(r) {
				return E('div', { 'class': 'ntopo-radio-card' }, [
					E('div', { 'class': 'ntopo-radio-top' }, [
						E('span', {}, r.band + ' · ' + (r.ssid || '-')),
						E('span', { 'class': 'ntopo-chip ntopo-chip-green' }, (r.n_assoc || 0) + ' 终端')
					]),
					E('div', { 'class': 'ntopo-radio-meta' }, [
						E('span', {}, 'CH ' + (r.channel || '?') + (r.htmode ? ' ' + r.htmode : '')),
						r.txpower ? E('span', {}, r.txpower + ' dBm') : '',
						r.kvr ? E('span', {}, '802.11k/v/r' + (r.mobility_domain ? ' · ' + r.mobility_domain : '')) : ''
					])
				]);
			});
			bodyItems.push(E('div', {}, [
				E('div', { 'class': 'ntopo-sec-title' }, '无线'),
				E('div', {}, radioEls)
			]));
		}

		var kids = model.childrenOf[node.id] || [];
		if (kids.length > 0) {
			var kidEls = kids.map(function(kItem) {
				var kn = kItem.node;
				return E('div', {
					'class': 'ntopo-child-item',
					'click': function() { self.selectNode(kn.id); }
				}, [
					E('div', {}, [
						E('div', { 'class': 'ntopo-child-name' }, kn.name || kn.ip),
						E('div', { 'class': 'ntopo-child-sub' }, kn.ip || kn.mac)
					]),
					E('span', { 'class': 'ntopo-chip ntopo-chip-gray' }, kItem.linkLabel || kn.role)
				]);
			});
			bodyItems.push(E('div', {}, [
				E('div', { 'class': 'ntopo-sec-title' }, '下挂 (' + kids.length + ')'),
				E('div', {}, kidEls)
			]));
		}

		return [
			head,
			E('div', { 'class': 'ntopo-drawer-body' }, bodyItems)
		];
	},

	selectNode: function(id) {
		this.selectedId = id;
		this.redraw();
	},

	triggerRefresh: function(force) {
		var self = this;
		if (self.refreshing) return Promise.resolve();
		self.refreshing = true;
		var btn = document.getElementById('ntopo-refresh-btn');
		if (btn) btn.disabled = true;
		return callTopologyStatus(!!force).then(function(res) {
			if (res && res.master) {
				self.lastData = res;
				self.redraw();
			}
		}).finally(function() {
			self.refreshing = false;
			var b = document.getElementById('ntopo-refresh-btn');
			if (b) b.disabled = false;
		});
	},

	redraw: function() {
		if (!this.lastData) return;
		var model = this.buildGraphModel(this.lastData);

		if (this.selectedId && !model.byId[this.selectedId]) {
			this.selectedId = null;
		}

		var tsEl = document.getElementById('ntopo-ts');
		if (tsEl) tsEl.textContent = fmtClock(this.lastData.timestamp);

		var offBtn = document.getElementById('ntopo-off-btn');
		if (offBtn) {
			offBtn.style.display = model.offlineCount > 0 ? 'inline-flex' : 'none';
			offBtn.textContent = '离线 (' + model.offlineCount + ')';
			offBtn.className = 'ntopo-btn' + (this.showOffline ? ' active' : '');
		}

		var stageEl = document.getElementById('ntopo-stage');
		if (stageEl) {
			if (this.selectedId) stageEl.classList.add('drawer-open');
			else stageEl.classList.remove('drawer-open');
		}

		var scrollEl = document.getElementById('ntopo-svg-scroll');
		if (scrollEl) {
			scrollEl.innerHTML = '';
			scrollEl.appendChild(this.renderSvg(model));
		}

		var drawerEl = document.getElementById('ntopo-drawer');
		if (drawerEl) {
			if (this.selectedId) {
				var content = this.renderDrawerContent(model, this.selectedId);
				drawerEl.innerHTML = '';
				if (content) content.forEach(function(n) { drawerEl.appendChild(n); });
				drawerEl.classList.add('open');
			} else {
				drawerEl.classList.remove('open');
			}
		}
	},

	render: function(data) {
		var self = this;
		this.lastData = data || {};

		var root = E('div', { 'class': 'ntopo' }, [
			E('style', {}, CSS),
			E('div', { 'class': 'ntopo-bar' }, [
				E('div', { 'class': 'ntopo-bar-left' }, [
					E('h2', { 'class': 'ntopo-bar-title' }, '网络拓扑'),
					E('span', { 'class': 'ntopo-live' }, [
						E('span', { 'class': 'ntopo-live-dot' }),
						E('span', { 'id': 'ntopo-ts' }, fmtClock(this.lastData.timestamp))
					])
				]),
				E('div', { 'class': 'ntopo-bar-right' }, [
					E('button', {
						'id': 'ntopo-off-btn',
						'type': 'button',
						'class': 'ntopo-btn',
						'style': 'display:none;',
						'click': function() {
							self.showOffline = !self.showOffline;
							self.redraw();
						}
					}, '离线'),
					E('button', {
						'id': 'ntopo-refresh-btn',
						'type': 'button',
						'class': 'ntopo-btn',
						'click': function() {
							self.triggerRefresh(true);
						}
					}, '刷新')
				])
			]),
			E('div', { 'id': 'ntopo-stage', 'class': 'ntopo-stage' }, [
				E('div', { 'id': 'ntopo-drawer', 'class': 'ntopo-drawer' }),
				E('div', { 'id': 'ntopo-svg-scroll', 'class': 'ntopo-svg-scroll' })
			])
		]);

		requestAnimationFrame(function() {
			self.redraw();
		});

		poll.add(function() {
			return self.triggerRefresh(false);
		}, 5);

		return root;
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
